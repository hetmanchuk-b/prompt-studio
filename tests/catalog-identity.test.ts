import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { fileURLToPath } from "node:url";
import { expect, onTestFinished, test } from "vitest";
import { catalogIdentity } from "../src/server/catalog-identity.js";

function fixture() {
  const db = new Database(":memory:");
  onTestFinished(() => {
    db.close();
  });
  migrate(drizzle(db), {
    migrationsFolder: fileURLToPath(new URL("../migrations/", import.meta.url)),
  });
  db.pragma("foreign_keys = ON");
  db.exec(`
    INSERT INTO catalog_sources VALUES (1,'first','v1','v1'),(2,'second','v2',NULL);
    INSERT INTO catalog_tags(tag_key,id,source_id,external_id,name,category) VALUES
      (1,'a',1,'42','lake_view',0),(2,'b',1,NULL,'shore',3),
      (3,'c',2,'42','lake_view',4),(4,'d',NULL,NULL,'lake_view',5);
    INSERT INTO catalog_aliases VALUES (1,'source',0,'lake'),(1,'user',0,'lake');
  `);
  return db;
}

test("S2-1: identity is source-specific and independent of search or display", () => {
  const db = fixture();
  const resolve = catalogIdentity(db);
  for (const [sourceId, id] of [
    [1, "a"],
    [2, "c"],
    [null, "d"],
  ] as const)
    expect(resolve({ sourceId, name: "lake_view" })).toEqual({
      kind: "match",
      id,
    });
  for (const name of ["lake view", "LAKE_VIEW", "lake"])
    expect(resolve({ sourceId: 1, name })).toEqual({ kind: "new" });
  for (const name of [" ", "lake\0view", "\ud800"])
    expect(() => resolve({ sourceId: 1, name })).toThrow(
      "Invalid catalog identity",
    );
  expect(db.prepare("SELECT * FROM tags").all()).toEqual([]);
});

test("S2-1: external IDs survive renames and cannot claim occupied names", () => {
  const resolve = catalogIdentity(fixture());
  const incoming = { sourceId: 1, externalId: "42" };
  expect(resolve({ ...incoming, name: "new_name" })).toEqual({
    kind: "match",
    id: "a",
  });
  expect(resolve({ ...incoming, sourceId: 2, name: "new_name" })).toEqual({
    kind: "match",
    id: "c",
  });
  expect(resolve({ ...incoming, name: "shore" })).toEqual({
    kind: "conflict",
    occupiedBy: "b",
  });
  expect(resolve({ ...incoming, externalId: "43", name: "lake_view" })).toEqual(
    { kind: "conflict", occupiedBy: "a" },
  );
  expect(resolve({ ...incoming, externalId: "43", name: "shore" })).toEqual({
    kind: "conflict",
    occupiedBy: "b",
  });
  expect(resolve({ ...incoming, externalId: "43", name: "free" })).toEqual({
    kind: "new",
  });
});

test("S2-1: source statistics, implications and personal links remain distinct", () => {
  const db = fixture();
  db.exec(`
    INSERT INTO catalog_pairs VALUES (1,1,2,7);
    INSERT INTO catalog_implications VALUES (1,2,1);
    INSERT INTO catalog_user_relations VALUES (1,2,'related');
    INSERT INTO tags VALUES ('personal','lake_view');
    INSERT INTO catalog_personal(tag_key,library_tag_id) VALUES (1,'personal'),(3,'personal');
    DELETE FROM catalog_aliases WHERE origin='source';
  `);
  expect(db.prepare("SELECT origin FROM catalog_aliases").all()).toEqual([
    { origin: "user" },
  ]);
  for (const values of ["1,2,1,7", "1,1,2,8", "1,1,1,7", "1,1,3,7", "1,1,2,0"])
    expect(() =>
      db.exec(`INSERT INTO catalog_pairs VALUES (${values})`),
    ).toThrow(/constraint/i);
  expect(() =>
    db.exec("INSERT INTO catalog_user_relations VALUES (1,2,'incompatible')"),
  ).toThrow(/constraint/i);
  expect(() =>
    db.exec("INSERT INTO catalog_implications VALUES (1,1,3)"),
  ).toThrow(/constraint/i);
  expect(() => db.exec("DELETE FROM tags")).toThrow(/constraint/i);
  expect(db.pragma("foreign_key_check")).toEqual([]);
});
