import type Database from "better-sqlite3";
import { toUSVString } from "node:util";
import { normalizeAliases } from "../domain/aliases.js";
import type { Tag, TagRelation } from "../shared/tag.js";

export class TagError extends Error {
  constructor(
    readonly statusCode: 400 | 404,
    message: string,
  ) {
    super(message);
  }
}

export function tagStore(db: Database.Database) {
  type Header = Pick<Tag, "id" | "name">;
  const all = db.prepare<[], Header>(
    "SELECT id,name FROM tags ORDER BY name,id",
  );
  const byId = db.prepare<[string], Header>(
    "SELECT id,name FROM tags WHERE id = ?",
  );
  const aliases = db
    .prepare<[string], string>(
      "SELECT alias FROM tag_aliases WHERE tag_id = ? ORDER BY position",
    )
    .pluck();
  const relations = db.prepare<[string, string], TagRelation>(`
    SELECT target_id AS tagId,type FROM tag_relations WHERE source_id = ?
    UNION ALL
    SELECT source_id AS tagId,type FROM tag_relations WHERE target_id = ?
    ORDER BY tagId`);

  function requireTag(id: string): Header {
    if (!id || id.includes("\0") || toUSVString(id) !== id)
      throw new TagError(400, "Invalid tag ID.");
    const tag = byId.get(id);
    if (!tag) throw new TagError(404, "Tag not found.");
    return tag;
  }

  function read(tag: Header): Tag {
    return {
      ...tag,
      aliases: aliases.all(tag.id),
      relations: relations.all(tag.id, tag.id),
    };
  }

  const clearAliases = db.prepare("DELETE FROM tag_aliases WHERE tag_id = ?");
  const insertAlias = db.prepare(
    "INSERT INTO tag_aliases (tag_id,position,alias) VALUES (?,?,?)",
  );
  const update = db.transaction((id: string, input: string[]) => {
    const tag = requireTag(id);
    let normalized: string[];
    try {
      normalized = normalizeAliases(input);
    } catch {
      throw new TagError(400, "Invalid tag aliases.");
    }
    clearAliases.run(id);
    normalized.forEach((alias, position) =>
      insertAlias.run(id, position, alias),
    );
    return read(tag);
  });

  const existingRelation = db.prepare(
    "SELECT 1 FROM tag_relations WHERE source_id = ? AND target_id = ?",
  );
  const insertRelation = db.prepare(
    "INSERT INTO tag_relations (source_id,target_id,type) VALUES (?,?,?)",
  );
  const deleteRelation = db.prepare(
    "DELETE FROM tag_relations WHERE source_id = ? AND target_id = ?",
  );

  function pair(id: string, targetId: string): [string, string] {
    requireTag(targetId);
    if (id === targetId)
      throw new TagError(400, "A tag cannot link to itself.");
    // Store one ordered pair so both directions always have the same type.
    return id < targetId ? [id, targetId] : [targetId, id];
  }

  const addRelation = db.transaction((id: string, relation: TagRelation) => {
    const tag = requireTag(id);
    const ids = pair(id, relation.tagId);
    if (relation.type !== "related" && relation.type !== "incompatible")
      throw new TagError(400, "Invalid relation type.");
    if (existingRelation.get(...ids))
      throw new TagError(400, "Tags already have a relation.");
    insertRelation.run(...ids, relation.type);
    return read(tag);
  });

  const removeRelation = db.transaction((id: string, targetId: string) => {
    const tag = requireTag(id);
    if (!deleteRelation.run(...pair(id, targetId)).changes)
      throw new TagError(404, "Tag relation not found.");
    return read(tag);
  });

  return {
    list: db.transaction(() => all.all().map(read)).deferred,
    update: update.immediate,
    addRelation: addRelation.immediate,
    removeRelation: removeRelation.immediate,
  };
}
