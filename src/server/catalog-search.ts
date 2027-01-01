import type Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { toUSVString } from "node:util";
import type {
  CatalogSearch,
  CatalogHit,
  CatalogPage,
} from "../shared/catalog-search.js";
import {
  normalizeSearch,
  refreshCatalogIndex,
  trigrams,
} from "./catalog-index.js";

const matches = [
  "exact",
  "alias",
  "prefix",
  "word",
  "partial",
  "browse",
] as const;
type Row = Omit<CatalogHit, "hidden" | "outdated" | "inLibrary" | "match"> & {
  hidden: number;
  outdated: number;
  inLibrary: number;
  tagKey: number;
  priority: number;
};

export class SearchError extends Error {
  constructor(readonly code: 400 | 409) {
    super("Invalid catalog search");
  }
}

function nextKey(input: CatalogSearch, query: string) {
  const {
    categories,
    minPosts,
    maxPosts,
    hidden = false,
    outdated = false,
    inLibrary,
  } = input;
  return createHash("sha256")
    .update(
      JSON.stringify([
        query,
        categories,
        minPosts,
        maxPosts,
        hidden,
        outdated,
        inLibrary,
      ]),
    )
    .digest("base64url");
}

export function catalogSearch(db: Database.Database) {
  db.pragma("cache_size=-32768");
  return db.transaction((input: CatalogSearch): CatalogPage => {
    const query = normalizeSearch(input.query ?? "");
    const terms = query ? query.split(" ") : [];
    if (
      terms.length > 16 ||
      query.includes("\0") ||
      toUSVString(query) !== query ||
      (input.minPosts ?? 0) > (input.maxPosts ?? Infinity)
    )
      throw new SearchError(400);

    refreshCatalogIndex(db);
    const epoch = db
      .prepare("SELECT version FROM catalog_search_version")
      .pluck()
      .get() as number;
    const key = nextKey(input, query);
    const limit = input.limit ?? 100;
    const params: Record<string, string | number> = {
      hidden: Number(input.hidden ?? false),
      outdated: Number(input.outdated ?? false),
      take: limit + 1,
    };
    const where = ["t.outdated=@outdated", "coalesce(p.hidden,0)=@hidden"];
    if (input.inLibrary !== undefined)
      where.push(
        input.inLibrary
          ? "p.library_tag_id IS NOT NULL"
          : "p.library_tag_id IS NULL",
      );
    if (input.categories) {
      if (!input.categories.length) return { items: [], next: null };
      where.push("t.category IN (SELECT value FROM json_each(@categories))");
      params.categories = JSON.stringify(input.categories);
    }
    if (input.minPosts !== undefined) {
      where.push("t.post_count>=@min");
      params.min = input.minPosts;
    }
    if (input.maxPosts !== undefined) {
      where.push("t.post_count<=@max");
      params.max = input.maxPosts;
    }

    const personalOnly = !query && (input.hidden || input.inLibrary);
    let from = personalOnly
      ? "catalog_personal p CROSS JOIN catalog_tags t ON t.tag_key=p.tag_key"
      : "catalog_tags t";
    let rank = "5";
    if (query) {
      // Drive the join from FTS matches instead of scanning the popularity index.
      from = `catalog_terms CROSS JOIN catalog_documents d ON d.tag_key=catalog_terms.rowid
        CROSS JOIN catalog_tags t ON t.tag_key=d.tag_key`;
      const distinct = [...new Set(terms)];
      params.fts = distinct
        .map((term) => '"' + trigrams(term).replaceAll('"', '""') + '"')
        .join(" AND ");
      params.query = query;
      const whole = distinct.map((term, i) => {
        params["term" + i] = term;
        return (
          "instr(' '||d.canonical||replace(d.aliases,char(10),' '),' '||@term" +
          i +
          "||' ')>0"
        );
      });
      rank = `CASE WHEN d.canonical=@query THEN 0
        WHEN instr(d.aliases,char(10)||@query||char(10)) THEN 1
        WHEN instr(d.canonical,@query)=1 THEN 2
        WHEN ${whole.join(" AND ")} THEN 3 ELSE 4 END`;
    }
    if (input.cursor !== undefined) {
      const [version, hash, priority, tag, extra] = input.cursor.split(".");
      if (
        extra !== undefined ||
        !version ||
        !/^\d+$/.test(version) ||
        !hash ||
        !priority ||
        !/^[0-5]$/.test(priority) ||
        !tag ||
        !/^[1-9]\d*$/.test(tag) ||
        !Number.isSafeInteger(Number(tag))
      )
        throw new SearchError(400);
      if (Number(version) !== epoch || hash !== key) throw new SearchError(409);
      params.tag = Number(tag);
      params.rank = Number(priority);
      where.push(`(priority,-coalesce(t.post_count,-1),t.name,t.id) >
        (SELECT @rank,-coalesce(post_count,-1),name,id FROM catalog_tags WHERE tag_key=@tag)`);
    }
    function select(tables: string, predicate: string) {
      return db
        .prepare<[typeof params], Row>(
          `
      SELECT t.tag_key tagKey,t.id,t.name,t.category,t.post_count postCount,t.outdated,
        p.display_name displayName,coalesce(p.hidden,0) hidden,p.library_tag_id IS NOT NULL inLibrary,
        s.source_key source,${rank} priority
      FROM ${tables}
      ${personalOnly ? "" : "LEFT JOIN catalog_personal p ON t.tag_key=p.tag_key"}
      LEFT JOIN catalog_sources s ON t.source_id=s.id
      WHERE ${predicate} AND ${where.join(" AND ")}
      ORDER BY ${query ? "priority," : ""}-coalesce(t.post_count,-1),t.name,t.id
      LIMIT @take`,
        )
        .all(params);
    }

    // For broad queries try a bounded window in the same popularity order.
    // It is conclusive only when even the extra row is in the best possible
    // tier. Otherwise an unseen exact match or prefix might outrank this page.
    let rows: Row[] | undefined;
    if (query && !input.cursor && !input.hidden && !input.inLibrary) {
      const first = db
        .prepare<[string], string>(
          "SELECT canonical FROM catalog_documents WHERE canonical>=? ORDER BY canonical LIMIT 1",
        )
        .pluck()
        .get(query);
      if (
        first !== query &&
        !db
          .prepare(
            "SELECT 1 FROM catalog_alias_lookup WHERE spelling=? LIMIT 1",
          )
          .get(query)
      ) {
        const best = first?.startsWith(query) ? 2 : 3;
        const sample = select(
          `(SELECT * FROM catalog_tags WHERE outdated=@outdated
            ORDER BY -coalesce(post_count,-1),name,id LIMIT 1024) t
            CROSS JOIN catalog_documents d ON t.tag_key=d.tag_key`,
          `priority=${best}`,
        );
        if (sample.length > limit) rows = sample;
      }
    }
    rows ??= select(from, query ? "catalog_terms MATCH @fts" : "1");
    const last = rows[limit - 1];
    const next =
      rows.length > limit && last
        ? [epoch, key, last.priority, last.tagKey].join(".")
        : null;
    const items = rows.slice(0, limit).map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category,
      postCount: row.postCount,
      displayName: row.displayName,
      source: row.source,
      hidden: !!row.hidden,
      outdated: !!row.outdated,
      inLibrary: !!row.inLibrary,
      match: matches[row.priority]!,
    }));
    return { items, next };
  });
}
