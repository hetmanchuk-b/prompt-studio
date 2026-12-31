import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { categoryStore } from "../src/server/categories.js";
import { cardStore } from "../src/server/cards.js";
import { effectiveWeight, stepWeight } from "../src/domain/weights.js";

test("S1-3: changing the primary category preserves each category's independent order", ({
  onTestFinished,
}) => {
  const db = new Database(":memory:");
  onTestFinished(() => {
    db.close();
  });
  migrate(drizzle(db), {
    migrationsFolder: fileURLToPath(new URL("../migrations/", import.meta.url)),
  });
  const categories = categoryStore(db);
  const a = categories.create({ name: "A" }).id;
  const b = categories.create({ name: "B" }).id;
  const store = cardStore(db);
  const parts = [{ kind: "tag", name: "fog" }] as const;
  const first = store.create({
    title: "First",
    categoryIds: [a],
    parts: [...parts],
  });
  const second = store.create({
    title: "Second",
    categoryIds: [a, b],
    parts: [...parts],
  });
  const saved = store.update(first.id, { categoryIds: [b, a] });
  expect(saved.categoryIds).toEqual([b, a]);
  const order = db
    .prepare(
      "SELECT card_id FROM card_categories WHERE category_id = ? ORDER BY position",
    )
    .pluck();
  expect(order.all(a)).toEqual([first.id, second.id]);
  expect(order.all(b)).toEqual([second.id, first.id]);

  // A late failure must roll back metadata, new tags, parts and memberships.
  expect(() =>
    store.update(first.id, {
      title: "Changed",
      parts: [{ kind: "tag", name: "temporary" }],
      categoryIds: [a, "missing"],
    }),
  ).toThrow("Category not found");
  expect(store.get(first.id)).toEqual(saved);
  expect(db.prepare("SELECT name FROM tags").pluck().all()).toEqual(["fog"]);
  expect(order.all(b)).toEqual([second.id, first.id]);
  expect(store.update(first.id, { categoryIds: [] }).categoryIds).toEqual([]);
  expect(store.get(second.id)).toEqual(second);
});

test("S1-4: decimal steps preserve direct input precision and zero is explicit", () => {
  expect(effectiveWeight(0, 1.5)).toBe(0);
  expect(effectiveWeight(null, 0)).toBe(0);
  expect(stepWeight(1.125, 0.05)).toBe(1.175);
  expect(stepWeight(1.1, -0.1)).toBe(1);
  let weight = 0;
  for (let i = 0; i < 20; i++) weight = stepWeight(weight, 0.05);
  expect(weight).toBe(1);
  expect(stepWeight(stepWeight(weight, 0.1), -0.05)).toBe(1.05);
  expect(() => stepWeight(Infinity, 0.1)).toThrow();
});
