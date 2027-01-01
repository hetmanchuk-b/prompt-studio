import { refreshCatalogIndex } from "./catalog-index.ts";
import type Database from "better-sqlite3";
import { packageNotice } from "./catalog-notice.ts";
import { packageSource } from "../shared/catalog-import.ts";
import { randomUUID } from "node:crypto";
import type { ImportPreview } from "../shared/catalog-import.js";

interface Source {
  id: number;
  revision: string;
  pairs_revision: string | null;
}
function source(db: Database.Database, key: string) {
  return db
    .prepare<[string], Source>(
      "SELECT id,revision,pairs_revision FROM catalog_sources WHERE source_key=?",
    )
    .get(key);
}

const missing = `source_id=? AND outdated=0 AND NOT EXISTS (
  SELECT 1 FROM stage.incoming i WHERE i.name=catalog_tags.name AND i.conflict=0
)`;

// Both CSV layouts lack external IDs. Match the exact binary source/name key.
export function compare(
  db: Database.Database,
  key: string,
  report: ImportPreview,
) {
  report.pairs.covered = db
    .prepare(
      `SELECT count(*) FROM (
    SELECT a FROM stage.statistics WHERE conflict=0 UNION SELECT b FROM stage.statistics WHERE conflict=0
  )`,
    )
    .pluck()
    .get() as number;
  report.retireBlocked = report.replace && report.tags.rejected > 0;
  return db.transaction(() => {
    const before = source(db, key);
    const id = before?.id ?? null;
    report.clearsPairs = !!before?.pairs_revision && !report.pairs.accepted;
    const totals = db
      .prepare<[number | null], { added: number; same: number; valid: number }>(
        `
      SELECT count(*) valid, count(*) FILTER(WHERE t.tag_key IS NULL) added,
        count(*) FILTER(WHERE t.outdated=0 AND t.category=i.category AND t.post_count=i.posts
          AND i.aliases=(SELECT json_group_array(alias ORDER BY position)
            FROM catalog_aliases WHERE tag_key=t.tag_key AND origin='source')) same
      FROM stage.incoming i LEFT JOIN catalog_tags t ON t.source_id=? AND t.name=i.name
      WHERE i.conflict=0`,
      )
      .get(id)!;
    report.tags.new = totals.added;
    report.tags.unchanged = totals.same;
    report.tags.updated = totals.valid - totals.added - totals.same;
    if (before && report.replace && !report.retireBlocked && totals.valid)
      report.tags.outdated = db
        .prepare("SELECT count(*) FROM catalog_tags WHERE " + missing)
        .pluck()
        .get(id) as number;
    return before;
  })();
}

export function activate(
  db: Database.Database,
  key: string,
  revision: string,
  before: Source | undefined,
  report: ImportPreview,
) {
  db.function("new_catalog_id", () => randomUUID());
  db.transaction(() => {
    const current = source(db, key);
    if (current?.id !== before?.id || current?.revision !== before?.revision)
      throw new Error("Stale catalog preview");
    const hasPairs = report.pairs.accepted > 0;
    const id = db
      .prepare<[string, string, string | null], { id: number }>(
        `
      INSERT INTO catalog_sources(source_key,revision,pairs_revision) VALUES (?,?,?)
      ON CONFLICT(source_key) DO UPDATE SET revision=excluded.revision,pairs_revision=excluded.pairs_revision
      RETURNING id`,
      )
      .get(key, revision, hasPairs ? revision : null)!.id;
    if (key === packageSource)
      db.prepare(
        "INSERT INTO catalog_source_notices(source_id,revision,notice) VALUES (?,?,?) ON CONFLICT(source_id,revision) DO NOTHING",
      ).run(id, revision, packageNotice);
    if (report.tags.outdated)
      db.prepare("UPDATE catalog_tags SET outdated=1 WHERE " + missing).run(id);
    db.prepare(
      `
      INSERT INTO catalog_tags(id,source_id,name,category,post_count)
      SELECT new_catalog_id(),?,name,category,posts FROM stage.incoming WHERE conflict=0
      ON CONFLICT(source_id,name) DO UPDATE SET category=excluded.category,post_count=excluded.post_count,outdated=0
    `,
    ).run(id);
    db.exec(
      "CREATE TEMP TABLE mapping(row INTEGER PRIMARY KEY,tag_key INTEGER)",
    );
    db.prepare(
      `INSERT INTO mapping
      SELECT i.row,t.tag_key FROM stage.incoming i JOIN catalog_tags t ON t.source_id=? AND t.name=i.name
      WHERE i.conflict=0`,
    ).run(id);
    db.exec(`
      DELETE FROM catalog_aliases WHERE origin='source' AND tag_key IN (SELECT tag_key FROM mapping);
      INSERT INTO catalog_aliases(tag_key,origin,position,alias)
        SELECT m.tag_key,'source',j.key,j.value FROM mapping m JOIN stage.incoming i USING(row),json_each(i.aliases) j;
    `);
    db.prepare("DELETE FROM catalog_pairs WHERE source_id=?").run(id);
    if (hasPairs) {
      const inserted = db
        .prepare(
          `
        INSERT INTO catalog_pairs(source_id,tag_a,tag_b,pair_count)
        SELECT ?,min(x.tag_key,y.tag_key),max(x.tag_key,y.tag_key),p.frequency
        FROM stage.statistics p JOIN mapping x ON p.a=x.row JOIN mapping y ON p.b=y.row
        WHERE p.conflict=0`,
        )
        .run(id);
      if (inserted.changes !== report.pairs.accepted)
        throw new Error("Incomplete statistics");
    }
    refreshCatalogIndex(db);
  }).immediate();
}
