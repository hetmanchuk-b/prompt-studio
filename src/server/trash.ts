import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import type { Category } from "../shared/category.js";
import type { TrashEntry, LibrarySnapshot } from "../shared/trash.js";
import { CardError, type cardStore } from "./cards.js";
import type { categoryStore } from "./categories.js";
import { resumeMemberships } from "./trash-links.js";

export function trashStore(
  db: Database.Database,
  cards: ReturnType<typeof cardStore>,
  categories: ReturnType<typeof categoryStore>,
) {
  const entries = db.prepare<[], TrashEntry>(`
 SELECT e.id,e.title,e.deleted_at AS deletedAt,json_array_length(e.categories) AS categoryCount,
 CASE WHEN json_array_length(e.categories)=0 THEN 'card' ELSE 'category' END AS kind,
 (SELECT count(*) FROM trash_cards t WHERE t.entry_id=e.id) AS cardCount,
 CASE WHEN json_array_length(e.categories)=0 THEN
 (SELECT p.id FROM trash_cards t JOIN card_previews p ON p.card_id=t.card_id WHERE t.entry_id=e.id) END AS previewId
 FROM trash_entries e ORDER BY deleted_at DESC,e.rowid DESC`);
  const insert = db.prepare("INSERT INTO trash_entries VALUES (?,?,?,?)");
  const hide = db.prepare(
    "INSERT INTO trash_cards(card_id,entry_id) VALUES (?,?)",
  );
  const archived = db
    .prepare<[string], string>(
      "SELECT categories FROM trash_entries WHERE id=?",
    )
    .pluck();
  const suspendCard = db.prepare(
    "INSERT INTO suspended_memberships(card_id,category_id,membership_order,position) SELECT card_id,category_id,membership_order,position FROM card_categories WHERE card_id=?",
  );
  const suspendCategory = db.prepare(
    "INSERT INTO suspended_memberships(card_id,category_id,membership_order,position) SELECT card_id,category_id,membership_order,position FROM card_categories WHERE category_id=?",
  );
  const unlinkCard = db.prepare("DELETE FROM card_categories WHERE card_id=?");
  const unlinkCategory = db.prepare(
    "DELETE FROM card_categories WHERE category_id=?",
  );
  const remove = db.prepare("DELETE FROM categories WHERE id=?");
  const members = db
    .prepare<[string], string>(
      "SELECT card_id FROM card_categories WHERE category_id=? ORDER BY position",
    )
    .pluck();
  function record(title: string, rows: Category[]) {
    const id = randomUUID();
    insert.run(id, title, new Date().toISOString(), JSON.stringify(rows));
    return id;
  }
  function read(id: string) {
    const json = archived.get(id);
    if (!json) throw new CardError(404, "Trash entry not found.");
    return JSON.parse(json) as Category[];
  }
  function write<T extends unknown[]>(fn: (...args: T) => void) {
    return db.transaction((...args: T): LibrarySnapshot => {
      fn(...args);
      return {
        cards: cards.list(),
        categories: categories.list(),
        trash: entries.all(),
      };
    }).immediate;
  }
  const detach = write((ids: string[], categoryId: string) => {
    for (const id of ids) {
      const card = cards.get(id);
      if (!card.categoryIds.includes(categoryId))
        throw new CardError(400, "Missing membership.");
      cards.update(id, {
        categoryIds: card.categoryIds.filter((link) => link !== categoryId),
      });
    }
  });
  const discard = write((ids: string[]) => {
    for (const id of ids) {
      const card = cards.get(id);
      suspendCard.run(id);
      unlinkCard.run(id);
      hide.run(id, record(card.title, []));
    }
  });

  function promote(root: Category, tree: Category[]) {
    const children = tree.filter((c) => c.parentId === root.id);
    for (const id of members.all(root.id)) {
      const links = cards
        .get(id)
        .categoryIds.flatMap((link) =>
          link === root.id ? (root.parentId ? [root.parentId] : []) : [link],
        );
      cards.update(id, { categoryIds: [...new Set(links)] });
    }
    db.prepare(
      "UPDATE categories SET position=position+? WHERE parent_id IS ? AND position>?",
    ).run(children.length - 1, root.parentId, root.position);
    const reparent = db.prepare(
      "UPDATE categories SET parent_id=?,position=? WHERE id=?",
    );
    children.forEach((child, i) =>
      reparent.run(root.parentId, root.position + i, child.id),
    );
    remove.run(root.id);
    record(root.name, [root]);
  }
  const deleteCategory = write((id: string, mode: "promote" | "branch") => {
    const tree = categories.list();
    const root = tree.find((c) => c.id === id);
    if (!root) throw new CardError(404, "Category not found.");
    if (mode === "promote") return promote(root, tree);
    const branch = new Set([id]);
    for (const c of tree)
      if (c.parentId && branch.has(c.parentId)) branch.add(c.id);
    const rows = tree.filter((c) => branch.has(c.id));
    const entry = record(root.name, rows);
    const affected = new Set<string>();
    for (const c of rows) {
      for (const card of members.all(c.id)) affected.add(card);
      suspendCategory.run(c.id);
      unlinkCategory.run(c.id);
    }
    const survives = db.prepare(
      "SELECT 1 FROM card_categories WHERE card_id=?",
    );
    for (const card of affected) if (!survives.get(card)) hide.run(card, entry);
    for (const c of rows.reverse()) remove.run(c.id);
    db.prepare(
      "UPDATE categories SET position=position-1 WHERE parent_id IS ? AND position>?",
    ).run(root.parentId, root.position);
  });

  const forget = db.prepare("DELETE FROM trash_entries WHERE id=?");
  const restore = write((id: string) => {
    const rows = read(id);
    const root = rows[0];
    if (root) {
      const tree = categories.list();
      if (!tree.some((c) => c.id === root.parentId)) root.parentId = null;
      root.position = Math.min(
        root.position,
        tree.filter((c) => c.parentId === root.parentId).length,
      );
      db.prepare(
        "UPDATE categories SET position=position+1 WHERE parent_id IS ? AND position>=?",
      ).run(root.parentId, root.position);
      const put = db.prepare(
        "INSERT INTO categories(id,name,description,icon,color,parent_id,position) VALUES (@id,@name,@description,@icon,@color,@parentId,@position)",
      );
      for (const row of rows) put.run(row);
      // A shared card hidden by a later branch removal is live again.
      // Explicit card entries still require their own restore.
      db.prepare(
        `DELETE FROM trash_cards WHERE entry_id IN
        (SELECT id FROM trash_entries WHERE json_array_length(categories)>0)
        AND card_id IN (SELECT s.card_id FROM suspended_memberships s
          JOIN categories c ON c.id=s.category_id)`,
      ).run();
    }
    db.prepare("DELETE FROM trash_cards WHERE entry_id=?").run(id);
    resumeMemberships(db);
    forget.run(id);
  });
  const purge = write((id: string) => {
    const rows = read(id);
    const drop = db.prepare(
      "DELETE FROM suspended_memberships WHERE category_id=?",
    );
    for (const row of rows) drop.run(row.id);
    if (rows.length) {
      // Only cards exclusive to this branch may be purged with it.
      db.prepare(
        `WITH owners AS MATERIALIZED (
        SELECT s.card_id, min(e.id) AS other FROM trash_entries e, json_each(e.categories) j
        JOIN suspended_memberships s ON s.category_id=json_extract(j.value,'$.id')
        WHERE e.id<>? GROUP BY s.card_id
      ) UPDATE trash_cards SET entry_id=owners.other FROM owners
      WHERE trash_cards.entry_id=? AND trash_cards.card_id=owners.card_id`,
      ).run(id, id);
    }
    db.prepare(
      "DELETE FROM cards WHERE id IN (SELECT card_id FROM trash_cards WHERE entry_id=?)",
    ).run(id);
    forget.run(id);
  });
  return {
    list: () => entries.all(),
    discard,
    detach,
    deleteCategory,
    restore,
    purge,
  };
}
