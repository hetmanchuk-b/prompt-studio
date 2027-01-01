import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";
import type { CatalogTag } from "../src/shared/catalog-tag.js";

type Server = ReturnType<typeof createServer>;
type Recommendations = {
  available: boolean;
  items: {
    id: string;
    name: string;
    pairCount: number;
    score: number | null;
  }[];
};
const path = "/api/catalog/tags";

function database<T>(profile: string, run: (db: Database.Database) => T): T {
  const db = new Database(join(profile, "studio.sqlite"), {
    fileMustExist: true,
  });
  try {
    db.pragma("foreign_keys = ON");
    return run(db);
  } finally {
    db.close();
  }
}

async function fixture(
  run: (server: Server, profile: string) => Promise<void>,
) {
  const profile = mkdtempSync(join(tmpdir(), "studio-catalog-relations-"));
  const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: profile });
  try {
    await server.ready();
    database(profile, (db) =>
      db.exec(`
        INSERT INTO catalog_sources(id,source_key,revision,pairs_revision) VALUES
          (1,'synthetic','v1','v1'),(2,'other','v1',NULL);
        INSERT INTO catalog_tags(tag_key,id,source_id,name,category,post_count,outdated) VALUES
          (1,'selected',1,'selected',0,100,0),
          (2,'alpha',1,'alpha',0,25,0),
          (3,'beta',1,'beta',0,100,0),
          (4,'gamma',1,'gamma',0,100,0),
          (5,'delta',1,'delta',0,100,0),
          (6,'unknown',1,'unknown',0,NULL,0),
          (7,'zero',1,'zero',0,0,0),
          (8,'inconsistent',1,'inconsistent',0,2,0),
          (9,'hidden',1,'hidden',0,100,0),
          (10,'outdated',1,'outdated',0,100,1),
          (11,'other',2,'other',0,100,0),
          (12,'manual',NULL,'manual',0,NULL,0);
        INSERT INTO catalog_personal(tag_key,hidden) VALUES (9,1);
        INSERT INTO catalog_pairs VALUES
          (1,1,2,5),(1,1,3,10),(1,1,4,10),(1,1,5,10),
          (1,1,6,4),(1,1,7,3),(1,1,8,3),(1,1,9,50),(1,1,10,60);
        INSERT INTO tags VALUES ('library-tag','selected');
        INSERT INTO catalog_personal(tag_key,library_tag_id) VALUES (1,'library-tag');
        INSERT INTO cards(id,title,created_at,updated_at) VALUES
          ('card','Synthetic card','2026-01-01','2026-01-01');
        INSERT INTO card_parts VALUES ('card',0,'library-tag',NULL,1.2);
      `),
    );
    await run(server, profile);
  } finally {
    await server.close();
    rmSync(profile, { recursive: true, force: true });
  }
}

async function recommendations(server: Server, id: string) {
  const response = await server.inject({
    method: "GET",
    url: `${path}/${id}/recommendations`,
  });
  expect(response.statusCode).toBe(200);
  return response.json<Recommendations>();
}

async function get(server: Server, id: string) {
  const response = await server.inject({ method: "GET", url: `${path}/${id}` });
  expect(response.statusCode).toBe(200);
  return response.json<CatalogTag>();
}

function add(server: Server, id: string, payload: object) {
  return server.inject({
    method: "POST",
    url: `${path}/${id}/relations`,
    payload,
  });
}

function remove(server: Server, id: string, target: string) {
  return server.inject({
    method: "DELETE",
    url: `${path}/${id}/relations/${target}`,
  });
}

test("S2-6: recommendations rank pair statistics and exclude hidden and outdated targets", async () => {
  await fixture(async (server) => {
    const result = await recommendations(server, "selected");
    expect(result).toEqual({
      available: true,
      items: [
        { id: "beta", name: "beta", pairCount: 10, score: 0.1 },
        { id: "delta", name: "delta", pairCount: 10, score: 0.1 },
        { id: "gamma", name: "gamma", pairCount: 10, score: 0.1 },
        { id: "alpha", name: "alpha", pairCount: 5, score: 0.1 },
        { id: "unknown", name: "unknown", pairCount: 4, score: null },
        { id: "inconsistent", name: "inconsistent", pairCount: 3, score: null },
        { id: "zero", name: "zero", pairCount: 3, score: null },
      ],
    });
    const reverse = await recommendations(server, "alpha");
    expect(reverse.items).toEqual([
      { id: "selected", name: "selected", pairCount: 5, score: 0.1 },
    ]);
  });
});

test("S2-6: absent statistics remain unavailable or empty and results are bounded", async () => {
  await fixture(async (server, profile) => {
    expect(await recommendations(server, "manual")).toEqual({
      available: false,
      items: [],
    });
    expect(await recommendations(server, "other")).toEqual({
      available: false,
      items: [],
    });
    expect(await recommendations(server, "outdated")).toEqual({
      available: false,
      items: [],
    });
    expect(
      (
        await server.inject({
          method: "GET",
          url: `${path}/missing/recommendations`,
        })
      ).statusCode,
    ).toBe(404);
    database(profile, (db) => {
      db.exec("UPDATE catalog_sources SET pairs_revision='v1' WHERE id=2");
      const tag = db.prepare(
        "INSERT INTO catalog_tags(tag_key,id,source_id,name,category,post_count) VALUES (?,?,1,?,0,100)",
      );
      const pair = db.prepare("INSERT INTO catalog_pairs VALUES (1,1,?,1)");
      for (let i = 0; i < 25; i++) {
        const name = `extra-${String(i).padStart(2, "0")}`;
        tag.run(20 + i, name, name);
        pair.run(20 + i);
      }
    });
    expect(await recommendations(server, "other")).toEqual({
      available: true,
      items: [],
    });
    const items = (await recommendations(server, "selected")).items;
    expect(items).toHaveLength(20);
    expect(items.map((item) => item.id)).toEqual([
      "beta",
      "delta",
      "gamma",
      "alpha",
      ...Array.from(
        { length: 16 },
        (_, i) => `extra-${String(i).padStart(2, "0")}`,
      ),
    ]);
    database(profile, (db) =>
      db.exec("UPDATE catalog_sources SET pairs_revision=NULL WHERE id=1"),
    );
    expect(await recommendations(server, "selected")).toEqual({
      available: false,
      items: [],
    });
  });
});

test("S2-6: invalid selected counts leave scores unknown and sort by pair count", async () => {
  await fixture(async (server, profile) => {
    for (const count of [null, 0, 1]) {
      database(profile, (db) =>
        db
          .prepare("UPDATE catalog_tags SET post_count=? WHERE id='selected'")
          .run(count),
      );
      const result = await recommendations(server, "selected");
      expect(result.available).toBe(true);
      expect(result.items.every((item) => item.score === null)).toBe(true);
      expect(result.items.map((item) => item.id)).toEqual([
        "beta",
        "delta",
        "gamma",
        "alpha",
        "unknown",
        "inconsistent",
        "zero",
      ]);
    }
  });
});

test("S2-6: personal relations are symmetric and independent of statistics and Library", async () => {
  await fixture(async (server, profile) => {
    const before = await recommendations(server, "selected");
    const library = database(profile, (db) => ({
      tags: db.prepare("SELECT * FROM tags ORDER BY id").all(),
      cards: db.prepare("SELECT * FROM cards ORDER BY id").all(),
      parts: db
        .prepare("SELECT * FROM card_parts ORDER BY card_id,position")
        .all(),
    }));
    const created = await add(server, "selected", {
      tagId: "manual",
      type: "related",
    });
    expect(created.statusCode).toBe(201);
    expect(created.json<CatalogTag>().relations).toEqual([
      { id: "manual", name: "manual", type: "related" },
    ]);
    expect((await get(server, "manual")).relations).toEqual([
      { id: "selected", name: "selected", type: "related" },
    ]);
    expect(
      (await add(server, "other", { tagId: "selected", type: "incompatible" }))
        .statusCode,
    ).toBe(201);
    expect((await get(server, "selected")).relations).toEqual([
      { id: "manual", name: "manual", type: "related" },
      { id: "other", name: "other", type: "incompatible" },
    ]);
    expect(await recommendations(server, "selected")).toEqual(before);
    const deleted = await remove(server, "manual", "selected");
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json<CatalogTag>().relations).toEqual([]);
    expect((await get(server, "selected")).relations).toEqual([
      { id: "other", name: "other", type: "incompatible" },
    ]);
    expect(await recommendations(server, "selected")).toEqual(before);
    database(profile, (db) => {
      expect(db.prepare("SELECT * FROM tags ORDER BY id").all()).toEqual(
        library.tags,
      );
      expect(db.prepare("SELECT * FROM cards ORDER BY id").all()).toEqual(
        library.cards,
      );
      expect(
        db.prepare("SELECT * FROM card_parts ORDER BY card_id,position").all(),
      ).toEqual(library.parts);
      expect(
        db.prepare("SELECT count(*) FROM catalog_implications").pluck().get(),
      ).toBe(0);
      expect(
        db.prepare("SELECT count(*) FROM catalog_user_relations").pluck().get(),
      ).toBe(1);
    });
    const reopened = createServer({ PROMPT_STUDIO_PROFILE_DIR: profile });
    try {
      await reopened.ready();
      expect((await get(reopened, "other")).relations).toEqual([
        { id: "selected", name: "selected", type: "incompatible" },
      ]);
      expect((await get(reopened, "selected")).relations).toEqual([
        { id: "other", name: "other", type: "incompatible" },
      ]);
      expect(await recommendations(reopened, "selected")).toEqual(before);
    } finally {
      await reopened.close();
    }
  });
});

test("S2-6: invalid, duplicate, reversed and conflicting relations leave state unchanged", async () => {
  await fixture(async (server) => {
    expect(
      (await add(server, "selected", { tagId: "alpha", type: "related" }))
        .statusCode,
    ).toBe(201);
    const initial = await get(server, "selected");
    for (const [id, payload, status] of [
      ["selected", { tagId: "selected", type: "related" }, 400],
      ["selected", { tagId: "alpha", type: "related" }, 400],
      ["alpha", { tagId: "selected", type: "related" }, 400],
      ["alpha", { tagId: "selected", type: "incompatible" }, 400],
      ["selected", { tagId: "alpha", type: "implies" }, 400],
      ["selected", { tagId: "", type: "related" }, 400],
      ["selected", { type: "related" }, 400],
      ["missing", { tagId: "alpha", type: "related" }, 404],
      ["selected", { tagId: "missing", type: "related" }, 404],
    ] as const) {
      expect((await add(server, id, payload)).statusCode).toBe(status);
    }
    expect((await remove(server, "selected", "manual")).statusCode).toBe(404);
    expect((await remove(server, "missing", "alpha")).statusCode).toBe(404);
    expect((await remove(server, "selected", "missing")).statusCode).toBe(404);
    expect(await get(server, "selected")).toEqual(initial);
    expect((await get(server, "alpha")).relations).toEqual([
      { id: "selected", name: "selected", type: "related" },
    ]);
  });
});
