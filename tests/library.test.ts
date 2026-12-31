import { expect, test } from "vitest";
import {
  categoryChoices,
  filterCards,
  visibleRows,
} from "../src/client/library/tree.js";
import { editLiteral } from "../src/client/library/text.js";
import type { Card } from "../src/shared/card.js";

const categories = [
  { id: "a", name: "Light", parentId: null },
  { id: "b", name: "Soft", parentId: "a" },
  { id: "c", name: "Color", parentId: null },
  { id: "d", name: "Soft", parentId: "c" },
].map((c) => ({
  ...c,
  position: 0,
  icon: null,
  description: null,
  color: null,
}));

test("S1-5: duplicate names show their branch in pickers and collapse independently", () => {
  expect(categoryChoices(categories).map((c) => c.name)).toEqual([
    "Light",
    "Light / Soft",
    "Color",
    "Color / Soft",
  ]);
  expect(
    visibleRows(categories, new Set(["a"])).map((r) => r.category.id),
  ).toEqual(["a", "c", "d"]);
});

test("S1-5: category views follow membership order without repeating descendants", () => {
  const card = (
    id: string,
    categoryPositions: Record<string, number>,
  ): Card => ({
    id,
    favorite: false,
    aliases: [],
    previewId: null,
    categoryPositions,
    categoryIds: Object.keys(categoryPositions),
    title: id,
    parts: [{ kind: "text", text: id }],
    description: null,
    notes: null,
    defaultWeight: null,
    createdAt: "",
    updatedAt: "",
  });
  const older = card("older", { a: 1, b: 0 });
  const newer = card("newer", { a: 0 });
  const nested = card("nested", { b: 1 });
  const cards = [older, nested, newer];
  expect(filterCards(cards, categories, "a", false)).toEqual([newer, older]);
  expect(filterCards(cards, categories, "a", true)).toEqual([
    newer,
    older,
    nested,
  ]);
  expect(filterCards(cards, categories, "b", false)).toEqual([older, nested]);
});

test("S1-5: editing literal text preserves mixed stored line endings around the change", () => {
  const source = "a\r\nb\rc\n";
  expect(editLiteral(source, "a\nb\nc\n!")).toBe(source + "!");
  expect(editLiteral(source, "a\nline\nx\nc\n")).toBe("a\r\nline\nx\rc\n");
  expect(editLiteral(source, "ab\nc\n")).toBe("ab\rc\n");
});
