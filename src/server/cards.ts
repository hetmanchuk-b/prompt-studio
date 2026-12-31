import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { toUSVString } from "node:util";
import { normalizeAliases } from "../domain/aliases.js";
import { effectiveWeight } from "../domain/weights.js";
import type { Card, CardPatch, NewCard, PartInput } from "../shared/card.js";
import type { Preview } from "./previews.js";

export class CardError extends Error {
  constructor(
    readonly statusCode: 400 | 404 | 413,
    message: string,
  ) {
    super(message);
  }
}

function checkText(text: string | null) {
  if (text !== null && (text.includes("\0") || toUSVString(text) !== text))
    throw new CardError(400, "Invalid card text.");
}

function checkWeight(weight: number | null) {
  if (weight !== null && !Number.isFinite(weight))
    throw new CardError(400, "Invalid weight.");
}

type Prepared<T> = Omit<T, "preview"> & {
  preview?: Preview | null | undefined;
};
type Header = Omit<
  Card,
  "parts" | "categoryIds" | "categoryPositions" | "aliases" | "favorite"
> & { favorite: number };
type PartRow =
  | { literal: string; tagId: null }
  | { literal: null; tagId: string; name: string; weight: number | null };

export function cardStore(db: Database.Database) {
  const header = db.prepare<[string], Header>(`
    SELECT id,title,favorite,description,notes,default_weight AS defaultWeight,
      created_at AS createdAt,updated_at AS updatedAt,
      (SELECT id FROM card_previews WHERE card_id = cards.id) AS previewId
    FROM active_cards AS cards WHERE id = ?`);
  const parts = db.prepare<[string], PartRow>(`
    SELECT p.literal,p.tag_id AS tagId,t.name,p.weight
    FROM card_parts p LEFT JOIN tags t ON p.tag_id = t.id
    WHERE p.card_id = ? ORDER BY p.position`);
  const memberships = db.prepare<[string], { id: string; position: number }>(
    "SELECT category_id AS id, position FROM card_categories WHERE card_id = ? ORDER BY membership_order",
  );

  const aliasesFor = db
    .prepare<[string], string>(
      "SELECT alias FROM card_aliases WHERE card_id=? ORDER BY position",
    )
    .pluck();
  const clearAliases = db.prepare("DELETE FROM card_aliases WHERE card_id=?");
  const addAlias = db.prepare(
    "INSERT INTO card_aliases(card_id,position,alias) VALUES (?,?,?)",
  );
  function replaceAliases(id: string, aliases: string[]) {
    let values: string[];
    try {
      values = normalizeAliases(aliases);
    } catch {
      throw new CardError(400, "Invalid card aliases.");
    }
    clearAliases.run(id);
    values.forEach((alias, index) => addAlias.run(id, index, alias));
  }

  function read(id: string): Card {
    checkText(id);
    const row = header.get(id);
    if (!row) throw new CardError(404, "Card not found.");
    const links = memberships.all(id);
    return {
      ...row,
      favorite: Boolean(row.favorite),
      aliases: aliasesFor.all(id),
      categoryIds: links.map((link) => link.id),
      categoryPositions: Object.fromEntries(
        links.map((link) => [link.id, link.position]),
      ),
      parts: parts.all(id).map((part) =>
        part.tagId === null
          ? { kind: "text", text: part.literal }
          : {
              kind: "tag",
              tagId: part.tagId,
              name: part.name,
              weight: part.weight,
              effectiveWeight: effectiveWeight(part.weight, row.defaultWeight),
            },
      ),
    };
  }

  const byId = db
    .prepare<[string], string>("SELECT name FROM tags WHERE id = ?")
    .pluck();
  const byName = db
    .prepare<[string], string>("SELECT id FROM tags WHERE name = ?")
    .pluck();
  const insertTag = db.prepare("INSERT INTO tags (id,name) VALUES (?,?)");
  const clearParts = db.prepare("DELETE FROM card_parts WHERE card_id = ?");
  const insertPart = db.prepare(
    "INSERT INTO card_parts (card_id,position,tag_id,literal,weight) VALUES (?,?,?,?,?)",
  );

  function resolveTag(part: Extract<PartInput, { kind: "tag" }>) {
    const name = part.name?.trim();
    if (name !== undefined) checkText(name);
    if (part.tagId !== undefined) {
      checkText(part.tagId);
      const actual = byId.get(part.tagId);
      if (!actual) throw new CardError(404, "Tag not found.");
      if (name !== undefined && actual !== name)
        throw new CardError(400, "Tag ID and name disagree.");
      return part.tagId;
    }
    if (!name) throw new CardError(400, "Enter a tag name.");
    const existing = byName.get(name);
    if (existing) return existing;
    const id = randomUUID();
    insertTag.run(id, name);
    return id;
  }

  function replaceParts(id: string, items: PartInput[]) {
    if (!items.some((part) => part.kind === "tag" || part.text.trim()))
      throw new CardError(400, "Enter a prompt value.");
    clearParts.run(id);
    items.forEach((part, index) => {
      if (part.kind === "text") {
        checkText(part.text);
        insertPart.run(id, index, null, part.text, null);
      } else {
        const weight = part.weight ?? null;
        checkWeight(weight);
        insertPart.run(id, index, resolveTag(part), null, weight);
      }
    });
  }

  const hasCategory = db.prepare("SELECT 1 FROM categories WHERE id = ?");
  const detach = db.prepare(
    "DELETE FROM card_categories WHERE card_id = ? AND category_id = ?",
  );
  const attach = db.prepare(`
    INSERT INTO card_categories (card_id,category_id,membership_order,position)
    VALUES (@id,@categoryId,@ordinal,
      (SELECT COALESCE(MAX(position)+1,0) FROM card_categories WHERE category_id = @categoryId))
    ON CONFLICT(card_id,category_id) DO UPDATE SET membership_order = excluded.membership_order`);

  function setCategories(id: string, ids: string[]) {
    ids.forEach(checkText);
    const keep = new Set(ids);
    for (const { id: previous } of memberships.all(id)) {
      if (!keep.has(previous)) detach.run(id, previous);
    }
    ids.forEach((categoryId, ordinal) => {
      if (!hasCategory.get(categoryId))
        throw new CardError(404, "Category not found.");
      attach.run({ id, categoryId, ordinal });
    });
  }

  const save = db.prepare(`
    INSERT INTO cards (id,title,favorite,description,notes,default_weight,created_at,updated_at)
    VALUES (@id,@title,@favorite,@description,@notes,@defaultWeight,@createdAt,@updatedAt)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title, favorite=excluded.favorite, description=excluded.description,
      notes=excluded.notes, default_weight=excluded.default_weight, updated_at=excluded.updated_at`);

  const full = db
    .prepare<[string], Buffer>("SELECT image FROM card_previews WHERE id = ?")
    .pluck();
  const thumb = db
    .prepare<[string], Buffer>(
      "SELECT thumbnail FROM card_previews WHERE id = ?",
    )
    .pluck();
  const removePreview = db.prepare(
    "DELETE FROM card_previews WHERE card_id = ?",
  );
  const savePreview = db.prepare(`
    INSERT INTO card_previews (id,card_id,image,thumbnail) VALUES (?,?,?,?)
    ON CONFLICT(card_id) DO UPDATE SET id=excluded.id,image=excluded.image,thumbnail=excluded.thumbnail`);
  const write = db.transaction(
    (id: string | null, patch: Prepared<CardPatch>) => {
      checkText(id);
      const current = id === null ? undefined : header.get(id);
      if (id !== null && !current) throw new CardError(404, "Card not found.");
      const now = new Date().toISOString();
      const { parts, categoryIds, preview, aliases, favorite, ...fields } =
        patch;
      const row: Header = {
        previewId: null,
        title: "",
        description: null,
        notes: null,
        defaultWeight: null,
        ...current,
        ...fields,
        favorite:
          favorite === undefined ? (current?.favorite ?? 0) : Number(favorite),
        id: id ?? randomUUID(),
        createdAt: current?.createdAt ?? now,
        updatedAt: now,
      };
      row.title = row.title.trim();
      if (!row.title) throw new CardError(400, "Enter a card title.");
      checkText(row.title);
      checkText(row.description);
      checkText(row.notes);
      checkWeight(row.defaultWeight);
      save.run(row);
      if (preview === null) removePreview.run(row.id);
      else if (preview)
        savePreview.run(randomUUID(), row.id, preview.image, preview.thumbnail);
      if (aliases) replaceAliases(row.id, aliases);
      if (parts) replaceParts(row.id, parts);
      if (categoryIds) setCategories(row.id, categoryIds);
      return read(row.id);
    },
  );
  const ids = db
    .prepare<[], string>("SELECT id FROM active_cards ORDER BY created_at,id")
    .pluck();
  return {
    get: db.transaction(read).deferred,
    list: db.transaction(() => ids.all().map(read)).deferred,
    preview: (id: string, thumbnail: boolean) =>
      (thumbnail ? thumb : full).get(id),
    create: (input: Prepared<NewCard>) => write.immediate(null, input),
    update: (id: string, patch: Prepared<CardPatch>) =>
      write.immediate(id, patch),
  };
}
