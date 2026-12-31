import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { categoryStore } from "../src/server/categories.js";
import { preorder } from "../src/domain/categories.js";
import type { Category } from "../src/shared/category.js";

test("S1-2: a failed move rolls back both sibling groups", () => {
  const db = new Database(":memory:");
  try {
    migrate(drizzle(db), {
      migrationsFolder: fileURLToPath(
        new URL("../migrations/", import.meta.url),
      ),
    });
    const store = categoryStore(db);
    const branch = store.create({ name: "Branch" });
    const destination = store.create({ name: "Destination" });
    store.create({ parentId: destination.id, name: "Child" });
    const before = store.list();

    // Fail after closing the old gap and opening the new one.
    db.exec(`CREATE TRIGGER reject_move BEFORE UPDATE OF parent_id ON categories
      BEGIN SELECT RAISE(ABORT, 'simulated write failure'); END`);
    expect(() =>
      store.update(branch.id, {
        parentId: destination.id,
        position: 0,
        name: "Changed",
      }),
    ).toThrow("simulated write failure");
    expect(store.list()).toEqual(before);
  } finally {
    db.close();
  }
});

test("S1-2: listing deep branches does not depend on the call stack", () => {
  const rows = Array.from({ length: 15000 }, (_, i): Category => ({
    id: String(i),
    parentId: i ? String(i - 1) : null,
    position: 0,
    name: "Branch",
    icon: null,
    color: null,
    description: null,
  }));
  const ordered = preorder(rows.reverse());
  expect(ordered.length).toBe(rows.length);
  expect(ordered.at(-1)?.id).toBe("14999");
});
