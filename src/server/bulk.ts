import type Database from "better-sqlite3";
import { toUSVString } from "node:util";
import type { BulkAction } from "../shared/bulk.js";
import type { Card } from "../shared/card.js";
import { CardError, type cardStore } from "./cards.js";

export function bulkStore(
  db: Database.Database,
  cards: ReturnType<typeof cardStore>,
) {
  const hasCategory = db.prepare("SELECT 1 FROM categories WHERE id = ?");
  const directMembers = db
    .prepare<[string], string>(
      "SELECT card_id FROM card_categories WHERE category_id = ? ORDER BY position",
    )
    .pluck();
  const temporaryOffset = db.prepare<[string], { offset: number }>(
    "SELECT MAX(position) + 1 AS offset FROM card_categories WHERE category_id = ?",
  );
  const shiftPositions = db.prepare(
    "UPDATE card_categories SET position = position + ? WHERE category_id = ?",
  );
  const setPosition = db.prepare(
    "UPDATE card_categories SET position = ? WHERE category_id = ? AND card_id = ?",
  );

  function checkCategory(id: string) {
    if (!id || id.includes("\0") || toUSVString(id) !== id)
      throw new CardError(400, "Invalid category ID.");
    if (!hasCategory.get(id)) throw new CardError(404, "Category not found.");
  }

  function duplicate(card: Card, suffix: string) {
    let preview;
    if (card.previewId) {
      const image = cards.preview(card.previewId, false);
      const thumbnail = cards.preview(card.previewId, true);
      if (!image || !thumbnail) throw new Error("Missing preview data.");
      preview = { image, thumbnail };
    }
    return cards.create({
      title: card.title + suffix,
      description: card.description,
      notes: card.notes,
      favorite: card.favorite,
      defaultWeight: card.defaultWeight,
      aliases: card.aliases,
      parts: card.parts,
      categoryIds: card.categoryIds,
      preview,
    });
  }

  function reorder(ids: string[], categoryId: string, position: number) {
    const selected = new Set(ids);
    const members = directMembers.all(categoryId);
    const remaining = members.filter((id) => !selected.has(id));
    if (remaining.length + ids.length !== members.length)
      throw new CardError(400, "Cards must belong to the selected category.");
    if (
      !Number.isSafeInteger(position) ||
      position < 0 ||
      position > remaining.length
    )
      throw new CardError(400, "Invalid card position.");
    const ordered = [
      ...remaining.slice(0, position),
      ...ids,
      ...remaining.slice(position),
    ];
    // Move positions out of the destination range before assigning final positions.
    shiftPositions.run(temporaryOffset.get(categoryId)!.offset, categoryId);
    ordered.forEach((id, index) => setPosition.run(index, categoryId, id));
    return ordered.map(cards.get);
  }

  const run = db.transaction((input: BulkAction) => {
    if (!input.ids.length || new Set(input.ids).size !== input.ids.length)
      throw new CardError(400, "Select distinct cards.");
    if ("categoryId" in input) checkCategory(input.categoryId);
    if (input.action === "move" && input.sourceId !== undefined)
      checkCategory(input.sourceId);
    if (input.action === "move" && input.sourceIds) {
      if (
        input.sourceId !== undefined ||
        input.sourceIds.length !== input.ids.length
      )
        throw new CardError(400, "Invalid source list.");
      new Set(input.sourceIds).forEach(checkCategory);
    }
    const selected = input.ids.map(cards.get);
    if (input.action === "reorder")
      return reorder(input.ids, input.categoryId, input.position);

    return selected.map((card, index) => {
      switch (input.action) {
        case "favorite":
          return card.favorite === input.favorite
            ? card
            : cards.update(card.id, { favorite: input.favorite });
        case "duplicate":
          return duplicate(card, input.suffix);
        case "add":
          return card.categoryIds.includes(input.categoryId)
            ? card
            : cards.update(card.id, {
                categoryIds: [...card.categoryIds, input.categoryId],
              });
        case "move": {
          const source =
            input.sourceIds?.[index] ?? input.sourceId ?? card.categoryIds[0];
          if (source !== undefined && !card.categoryIds.includes(source))
            throw new CardError(
              400,
              "Card does not belong to the source category.",
            );
          if (source === input.categoryId) return card;
          const categoryIds =
            source === undefined
              ? [input.categoryId]
              : [
                  ...new Set(
                    card.categoryIds.map((id) =>
                      id === source ? input.categoryId : id,
                    ),
                  ),
                ];
          return cards.update(card.id, { categoryIds });
        }
      }
    });
  });

  return { run: run.immediate };
}
