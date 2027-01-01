import type { TagRelation } from "../shared/tag.js";
import { catalogRecommendations } from "./catalog-recommendations.js";
import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { toUSVString } from "node:util";
import { normalizeAliases } from "../domain/aliases.js";
import type {
  CatalogTag,
  CatalogTagPatch,
  NewCatalogTag,
} from "../shared/catalog-tag.js";
import { refreshCatalogIndex } from "./catalog-index.js";

export class CatalogTagError extends Error {
  constructor(readonly statusCode: 400 | 404 | 409) {
    super("Invalid catalog tag request.");
  }
}

type Header = Omit<
  CatalogTag,
  | "aliases"
  | "sourceAliases"
  | "cards"
  | "relations"
  | "hidden"
  | "outdated"
  | "inLibrary"
> & {
  tagKey: number;
  hidden: number;
  outdated: number;
  libraryTagId: string | null;
};

function checkText(value: string | null) {
  if (value !== null && (value.includes("\0") || toUSVString(value) !== value))
    throw new CatalogTagError(400);
}

export function catalogTags(db: Database.Database) {
  const byId = db.prepare<[string], Header>(`
    SELECT t.id,t.tag_key tagKey,t.name,t.category,t.post_count postCount,t.outdated,
      s.source_key source,p.display_name displayName,p.description,p.notes,
      coalesce(p.hidden,0) hidden,p.library_tag_id libraryTagId
    FROM catalog_tags t LEFT JOIN catalog_sources s ON t.source_id=s.id
    LEFT JOIN catalog_personal p USING(tag_key) WHERE t.id=?
  `);
  const aliases = db
    .prepare<[number, "source" | "user"], string>(
      `
    SELECT alias FROM catalog_aliases WHERE tag_key=? AND origin=? ORDER BY position
  `,
    )
    .pluck();
  const cards = db.prepare<[string | null], CatalogTag["cards"][number]>(`
    SELECT DISTINCT c.id,c.title FROM card_parts p JOIN active_cards c ON c.id=p.card_id
    WHERE p.tag_id=? ORDER BY c.title,c.id
  `);
  const relations = db.prepare<
    [number, number],
    CatalogTag["relations"][number]
  >(`
    SELECT t.id,t.name,r.type FROM catalog_user_relations r JOIN catalog_tags t ON t.tag_key=r.tag_b
    WHERE r.tag_a=?
    UNION ALL
    SELECT t.id,t.name,r.type FROM catalog_user_relations r JOIN catalog_tags t ON t.tag_key=r.tag_a
    WHERE r.tag_b=? ORDER BY name,id
  `);

  function requireTag(id: string): Header {
    checkText(id);
    if (!id.trim()) throw new CatalogTagError(400);
    const row = byId.get(id);
    if (!row) throw new CatalogTagError(404);
    return row;
  }

  function read(id: string): CatalogTag {
    const { tagKey, libraryTagId, hidden, outdated, ...fields } =
      requireTag(id);
    return {
      ...fields,
      hidden: Boolean(hidden),
      outdated: Boolean(outdated),
      inLibrary: libraryTagId !== null,
      aliases: aliases.all(tagKey, "user"),
      sourceAliases: aliases.all(tagKey, "source"),
      cards: cards.all(libraryTagId),
      relations: relations.all(tagKey, tagKey),
    };
  }

  const manualName = db.prepare<[string], { id: string }>(
    "SELECT id FROM catalog_tags WHERE source_id IS NULL AND name=?",
  );
  const insert = db.prepare(
    "INSERT INTO catalog_tags(id,name,category) VALUES(?,?,?)",
  );
  const updateName = db.prepare(
    "UPDATE catalog_tags SET name=?,category=? WHERE tag_key=?",
  );
  const savePersonal = db.prepare(`
    INSERT INTO catalog_personal(tag_key,display_name,description,notes,hidden)
    VALUES(?,?,?,?,?) ON CONFLICT(tag_key) DO UPDATE SET display_name=excluded.display_name,
      description=excluded.description,notes=excluded.notes,hidden=excluded.hidden
  `);
  const clearAliases = db.prepare(
    "DELETE FROM catalog_aliases WHERE tag_key=? AND origin='user'",
  );
  const insertAlias = db.prepare(
    "INSERT INTO catalog_aliases(tag_key,origin,position,alias) VALUES(?,'user',?,?)",
  );

  function checkName(name: string, id: string) {
    checkText(name);
    if (!name.trim()) throw new CatalogTagError(400);
    const existing = manualName.get(name);
    if (existing && existing.id !== id) throw new CatalogTagError(409);
  }

  function writePersonal(row: Header, input: CatalogTagPatch) {
    const {
      displayName = row.displayName,
      description = row.description,
      notes = row.notes,
      hidden = Boolean(row.hidden),
    } = input;
    checkText(displayName);
    checkText(description);
    checkText(notes);
    savePersonal.run(
      row.tagKey,
      displayName,
      description,
      notes,
      Number(hidden),
    );
    if (input.aliases !== undefined) {
      let values: string[];
      try {
        values = normalizeAliases(input.aliases);
      } catch {
        throw new CatalogTagError(400);
      }
      clearAliases.run(row.tagKey);
      values.forEach((alias, position) =>
        insertAlias.run(row.tagKey, position, alias),
      );
    }
  }

  const create = db.transaction((input: NewCatalogTag) => {
    const id = randomUUID();
    const name = input.name.trim();
    checkName(name, id);
    insert.run(id, name, input.category);
    writePersonal(requireTag(id), input);
    refreshCatalogIndex(db);
    return read(id);
  });

  const update = db.transaction((id: string, input: CatalogTagPatch) => {
    const row = requireTag(id);
    if (input.name !== undefined || input.category !== undefined) {
      if (row.source !== null) throw new CatalogTagError(400);
      const name = input.name?.trim() ?? row.name;
      const category = input.category ?? row.category;
      checkName(name, id);
      updateName.run(name, category, row.tagKey);
    }
    writePersonal(row, input);
    refreshCatalogIndex(db);
    return read(id);
  });

  const suggest = catalogRecommendations(db);
  const recommendations = db.transaction((id: string) => {
    const tag = requireTag(id);
    return suggest(tag.tagKey, tag.postCount);
  });

  const addPair = db.prepare(
    "INSERT INTO catalog_user_relations(tag_a,tag_b,type) VALUES(?,?,?) ON CONFLICT(tag_a,tag_b) DO NOTHING",
  );
  const removePair = db.prepare(
    "DELETE FROM catalog_user_relations WHERE tag_a=? AND tag_b=?",
  );
  function pairKeys(id: string, target: string): [number, number] {
    const a = requireTag(id).tagKey;
    const b = requireTag(target).tagKey;
    if (a === b) throw new CatalogTagError(400);
    return a < b ? [a, b] : [b, a];
  }
  const addRelation = db.transaction((id: string, relation: TagRelation) => {
    if (!addPair.run(...pairKeys(id, relation.tagId), relation.type).changes)
      throw new CatalogTagError(400);
    return read(id);
  });
  const removeRelation = db.transaction((id: string, target: string) => {
    if (!removePair.run(...pairKeys(id, target)).changes)
      throw new CatalogTagError(404);
    return read(id);
  });

  return {
    recommendations: recommendations.deferred,
    addRelation: addRelation.immediate,
    removeRelation: removeRelation.immediate,
    get: db.transaction(read).deferred,
    create: create.immediate,
    update: update.immediate,
  };
}
