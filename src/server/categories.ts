import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { toUSVString } from "node:util";
import { preorder } from "../domain/categories.js";
import type {
  Category,
  CategoryPatch,
  NewCategory,
} from "../shared/category.js";

const fields =
  "id, name, description, icon, color, parent_id AS parentId, position";

export class CategoryError extends Error {
  constructor(
    readonly statusCode: 400 | 404 | 409,
    message: string,
  ) {
    super(message);
  }
}

export function categoryStore(db: Database.Database) {
  const all = db.prepare<[], Category>(
    `SELECT ${fields} FROM categories ORDER BY parent_id, position`,
  );
  const byId = db.prepare<[string], Category>(
    `SELECT ${fields} FROM categories WHERE id = ?`,
  );
  const ancestors = db.prepare<[string, string]>(`
    WITH RECURSIVE chain(id) AS (
      SELECT ?
      UNION
      SELECT c.parent_id FROM categories c JOIN chain ON c.id = chain.id
      WHERE c.parent_id IS NOT NULL
    )
    SELECT 1 FROM chain WHERE id = ?
  `);
  const count = db.prepare<[string | null, string], { total: number }>(
    "SELECT count(*) AS total FROM categories WHERE parent_id IS ? AND id <> ?",
  );
  const closeGap = db.prepare(
    "UPDATE categories SET position = position - 1 WHERE parent_id IS ? AND position > ?",
  );
  const makeRoom = db.prepare(
    "UPDATE categories SET position = position + 1 WHERE parent_id IS ? AND position >= ? AND id <> ?",
  );
  const save = db.prepare(`
    INSERT INTO categories (id, name, description, icon, color, parent_id, position)
    VALUES (@id, @name, @description, @icon, @color, @parentId, @position)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name,
      description = excluded.description, icon = excluded.icon,
      color = excluded.color, parent_id = excluded.parent_id, position = excluded.position
  `);

  const write = db.transaction((id: string | null, patch: CategoryPatch) => {
    const current = id === null ? undefined : byId.get(id);
    if (id !== null && !current)
      throw new CategoryError(404, "Category not found.");
    const row: Category = {
      id: id ?? randomUUID(),
      name: "",
      description: null,
      icon: null,
      color: null,
      parentId: null,
      position: 0,
      ...current,
      ...patch,
    };
    row.name = row.name.trim();
    if (!row.name) throw new CategoryError(400, "Enter a category name.");
    for (const text of [row.name, row.description]) {
      if (
        text !== null &&
        (text.includes("\0") || toUSVString(text) !== text)
      ) {
        throw new CategoryError(400, "Invalid category text.");
      }
    }

    const newParent = !current || current.parentId !== row.parentId;
    if (newParent && row.parentId !== null) {
      if (!byId.get(row.parentId))
        throw new CategoryError(404, "Parent category not found.");
      if (current && ancestors.get(row.parentId, row.id)) {
        throw new CategoryError(409, "A category cannot contain itself.");
      }
    }

    if (newParent || row.position !== current?.position) {
      // The destination index refers to the list after removing this branch.
      const last = count.get(row.parentId, row.id)!.total;
      row.position = patch.position ?? last;
      if (row.position > last)
        throw new CategoryError(400, "Invalid sibling position.");
      if (current) closeGap.run(current.parentId, current.position);
      makeRoom.run(row.parentId, row.position, row.id);
    }
    save.run(row);
    return row;
  });

  return {
    list: () => preorder(all.all()),
    create: (input: NewCategory) => write.immediate(null, input),
    update: (id: string, patch: CategoryPatch) => write.immediate(id, patch),
  };
}
