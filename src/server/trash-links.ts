import type Database from "better-sqlite3";

type Link = {
  card_id: string;
  category_id: string;
  membership_order: number;
  position: number;
};

// A card and its category can be restored from separate entries in either order.
export function resumeMemberships(db: Database.Database) {
  const ready = db
    .prepare<[], Link>(
      `SELECT s.* FROM suspended_memberships s
   JOIN active_cards a ON a.id=s.card_id JOIN categories c ON c.id=s.category_id
   ORDER BY s.position,s.membership_order`,
    )
    .all();
  const occupied = db.prepare(
    "SELECT 1 FROM card_categories WHERE category_id=? AND position=?",
  );
  const tail = db
    .prepare<[string, number], string>(
      "SELECT card_id FROM card_categories WHERE category_id=? AND position>=? ORDER BY position DESC",
    )
    .pluck();
  const shift = db.prepare(
    "UPDATE card_categories SET position=position+1 WHERE card_id=? AND category_id=?",
  );
  const hasOrdinal = db.prepare(
    "SELECT 1 FROM card_categories WHERE card_id=? AND membership_order=?",
  );
  const bump = db.prepare(
    "UPDATE card_categories SET membership_order=membership_order+1 WHERE card_id=? AND membership_order>=?",
  );
  const insert = db.prepare(
    "INSERT INTO card_categories(card_id,category_id,membership_order,position) VALUES (@card_id,@category_id,@membership_order,@position)",
  );
  const forget = db.prepare(
    "DELETE FROM suspended_memberships WHERE card_id=? AND category_id=?",
  );
  for (const row of ready) {
    const { card_id: card, category_id: category, position } = row;
    // Work backwards to honor the unique position constraint after live reordering.
    if (occupied.get(category, position))
      for (const id of tail.all(category, position)) shift.run(id, category);
    if (hasOrdinal.get(card, row.membership_order))
      bump.run(card, row.membership_order);
    insert.run(row);
    forget.run(card, category);
  }
}
