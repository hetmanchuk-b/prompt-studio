import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";
import type {
  CatalogPage,
  CatalogSearch,
} from "../src/shared/catalog-search.js";
import type { CatalogTag } from "../src/shared/catalog-tag.js";

type Server = ReturnType<typeof createServer>;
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
  const profile = mkdtempSync(join(tmpdir(), "studio-catalog-tags-"));
  const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: profile });
  try {
    await server.ready();
    database(profile, (db) =>
      db.exec(`
      INSERT INTO catalog_sources(id, source_key, revision) VALUES (1,'synthetic','v1');
      INSERT INTO catalog_tags(tag_key,id,source_id,name,category,post_count,outdated) VALUES
        (1,'imported',1,'blue_eyes',0,12,1),
        (2,'custom',NULL,'dawn',5,NULL,0),
        (3,'neighbor',1,'neighbor',1,20,0);
      INSERT INTO catalog_aliases VALUES
        (1,'source',0,'azure eyes'),(1,'source',1,'blue gaze'),(1,'user',0,'personal');
      INSERT INTO catalog_user_relations VALUES(1,2,'related'),(2,3,'incompatible');
      INSERT INTO catalog_pairs VALUES(1,1,3,5);
      INSERT INTO tags VALUES('library-tag','blue_eyes');
      INSERT INTO catalog_personal(tag_key,library_tag_id,notes) VALUES(1,'library-tag','my note');
      INSERT INTO cards(id,title,created_at,updated_at) VALUES
        ('card1','First','2026-01-01','2026-01-01'),
        ('card2','Second','2026-01-01','2026-01-01'),
        ('deleted','Deleted','2026-01-01','2026-01-01');
      INSERT INTO card_parts VALUES
        ('card1',0,'library-tag',NULL,1.2),('card1',1,'library-tag',NULL,0.8),
        ('card2',0,'library-tag',NULL,NULL),('deleted',0,'library-tag',NULL,NULL);
      INSERT INTO trash_entries VALUES('trash','Deleted','2026-01-01','[]');
      INSERT INTO trash_cards VALUES('deleted','trash');
    `),
    );
    await run(server, profile);
  } finally {
    await server.close();
    rmSync(profile, { recursive: true, force: true });
  }
}

async function get(server: Server, id: string) {
  const response = await server.inject({ method: "GET", url: path + "/" + id });
  expect(response.statusCode).toBe(200);
  return response.json<CatalogTag>();
}

async function search(server: Server, payload: CatalogSearch) {
  const response = await server.inject({
    method: "POST",
    url: "/api/catalog/search",
    payload,
  });
  expect(response.statusCode).toBe(200);
  return response.json<CatalogPage>().items.map(({ id }) => id);
}

test("S2-5: imported details and personal edits preserve source data, relations and linked cards", async () => {
  await fixture(async (server, profile) => {
    const initial = await get(server, "imported");
    expect(initial).toEqual({
      id: "imported",
      name: "blue_eyes",
      category: 0,
      postCount: 12,
      outdated: true,
      source: "synthetic",
      hidden: false,
      inLibrary: true,
      displayName: null,
      description: null,
      notes: "my note",
      sourceAliases: ["azure eyes", "blue gaze"],
      aliases: ["personal"],
      cards: [
        { id: "card1", title: "First" },
        { id: "card2", title: "Second" },
      ],
      relations: [{ id: "custom", name: "dawn", type: "related" }],
    });
    expect((await get(server, "custom")).relations).toEqual([
      { id: "imported", name: "blue_eyes", type: "related" },
      { id: "neighbor", name: "neighbor", type: "incompatible" },
    ]);
    const before = database(profile, (db) =>
      db.prepare("SELECT * FROM card_parts ORDER BY card_id,position").all(),
    );
    const response = await server.inject({
      method: "PATCH",
      url: path + "/imported",
      payload: {
        displayName: "Sky 🌀",
        notes: null,
        description: "line\nline",
        hidden: true,
        aliases: ["  Тихий погляд ", "azure eyes"],
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ...initial,
      displayName: "Sky 🌀",
      notes: null,
      description: "line\nline",
      hidden: true,
      aliases: ["Тихий погляд", "azure eyes"],
    });
    expect(
      await search(server, { query: "personal", outdated: true, hidden: true }),
    ).toEqual([]);
    expect(
      await search(server, {
        query: "тихий погляд",
        outdated: true,
        hidden: true,
      }),
    ).toEqual(["imported"]);
    expect(
      await search(server, { query: "azure eyes", outdated: true }),
    ).toEqual([]);
    const unhide = await server.inject({
      method: "PATCH",
      url: path + "/imported",
      payload: { hidden: false },
    });
    expect(unhide.json()).toMatchObject({
      hidden: false,
      notes: null,
      description: "line\nline",
      displayName: "Sky 🌀",
      aliases: ["Тихий погляд", "azure eyes"],
    });
    expect(
      await search(server, { query: "blue gaze", outdated: true }),
    ).toEqual(["imported"]);
    database(profile, (db) => {
      expect(
        db.prepare("SELECT * FROM card_parts ORDER BY card_id,position").all(),
      ).toEqual(before);
      expect(db.prepare("SELECT * FROM tags").all()).toEqual([
        { id: "library-tag", name: "blue_eyes" },
      ]);
      expect(db.prepare("SELECT * FROM catalog_pairs").all()).toEqual([
        { source_id: 1, tag_a: 1, tag_b: 3, pair_count: 5 },
      ]);
    });
  });
});

test("S2-5: manual identities use exact spelling and searchable edits", async () => {
  await fixture(async (server, profile) => {
    const create = (payload: object) =>
      server.inject({ method: "POST", url: path, payload });
    const response = await create({
      name: "  blue_eyes  ",
      category: 1,
      aliases: ["new name"],
    });
    expect(response.statusCode).toBe(201);
    const tag = response.json<CatalogTag>();
    expect(tag).toMatchObject({
      name: "blue_eyes",
      category: 1,
      source: null,
      postCount: null,
      outdated: false,
      hidden: false,
      inLibrary: false,
      notes: null,
      description: null,
      displayName: null,
      aliases: ["new name"],
      sourceAliases: [],
      cards: [],
      relations: [],
    });
    expect((await create({ name: "blue_eyes", category: 5 })).statusCode).toBe(
      409,
    );
    expect((await create({ name: "Blue Eyes", category: 3 })).statusCode).toBe(
      201,
    );
    expect(await search(server, { query: "new name" })).toEqual([tag.id]);
    const duplicate = await server.inject({
      method: "PATCH",
      url: path + "/" + tag.id,
      payload: { name: "dawn", aliases: [] },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(await get(server, tag.id)).toEqual(tag);
    const update = await server.inject({
      method: "PATCH",
      url: path + "/" + tag.id,
      payload: { name: "  mist+🌀  ", category: 4, aliases: ["fresh name"] },
    });
    expect(update.statusCode).toBe(200);
    expect(update.json()).toEqual({
      ...tag,
      name: "mist+🌀",
      category: 4,
      aliases: ["fresh name"],
    });
    expect(await search(server, { query: "mist+🌀", categories: [4] })).toEqual(
      [tag.id],
    );
    expect(await search(server, { query: "new name" })).toEqual([]);
    expect(await search(server, { query: "fresh name" })).toEqual([tag.id]);
    expect(
      database(profile, (db) =>
        db.prepare("SELECT count(*) FROM tags").pluck().get(),
      ),
    ).toBe(1);
    expect(
      database(profile, (db) =>
        db.prepare("SELECT count(*) FROM catalog_search_pending").pluck().get(),
      ),
    ).toBe(0);
  });
});

test("S2-5: rejects invalid input and edits to imported source-owned fields", async () => {
  await fixture(async (server) => {
    const initial = await get(server, "imported");
    for (const payload of [
      { name: "renamed" },
      { name: "blue_eyes" },
      { category: 0 },
      { category: 3 },
      { postCount: 12 },
      { source: null },
      { sourceAliases: [] },
      { outdated: false },
      { inLibrary: false },
      { aliases: ["same", "SAME"] },
      { aliases: [" "] },
      { aliases: ["\0"] },
      { notes: "\0" },
      { description: "\ud800" },
      { hidden: "false" },
      { displayName: 1 },
      { displayName: "x".repeat(257) },
      { description: "x".repeat(10001) },
      { aliases: Array.from({ length: 101 }, (_, index) => String(index)) },
    ]) {
      expect(
        (
          await server.inject({
            method: "PATCH",
            url: path + "/imported",
            payload,
          })
        ).statusCode,
        JSON.stringify(payload).slice(0, 150),
      ).toBe(400);
      expect(await get(server, "imported")).toEqual(initial);
    }
    for (const payload of [
      { name: "dawn" },
      { category: 1 },
      { name: "", category: 0 },
      { name: "  ", category: 0 },
      { name: "\0", category: 5 },
      { name: "test", category: 2 },
      { name: "test", category: "1" },
    ]) {
      expect(
        (await server.inject({ method: "POST", url: path, payload }))
          .statusCode,
      ).toBe(400);
    }
    expect(
      (await server.inject({ method: "GET", url: path + "/missing" }))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await server.inject({
          method: "PATCH",
          url: path + "/missing",
          payload: { hidden: true },
        })
      ).statusCode,
    ).toBe(404);
  });
});

test("S2-5: index failure rolls back source-independent edits and creations", async () => {
  await fixture(async (server, profile) => {
    const initial = await get(server, "custom");
    expect(await search(server, { query: "dawn" })).toEqual(["custom"]);
    database(profile, (db) =>
      db.exec(`CREATE TRIGGER fail_manual_index BEFORE INSERT ON catalog_documents
      WHEN NEW.canonical='failed' BEGIN SELECT RAISE(ABORT,'synthetic failure'); END;`),
    );
    const epoch = database(profile, (db) =>
      db.prepare("SELECT version FROM catalog_search_version").pluck().get(),
    );
    for (const response of [
      await server.inject({
        method: "PATCH",
        url: path + "/custom",
        payload: {
          name: "failed",
          aliases: ["uncommitted"],
          hidden: true,
          notes: "rollback",
        },
      }),
      await server.inject({
        method: "POST",
        url: path,
        payload: { name: "failed", category: 0, aliases: ["uncommitted"] },
      }),
    ]) {
      expect(response.statusCode).toBe(500);
      expect(response.body).not.toContain("synthetic failure");
    }
    expect(await get(server, "custom")).toEqual(initial);
    expect(await search(server, { query: "dawn" })).toEqual(["custom"]);
    expect(
      await search(server, { query: "uncommitted", hidden: true }),
    ).toEqual([]);
    expect(await search(server, { query: "failed" })).toEqual([]);
    expect(
      database(profile, (db) =>
        db.prepare("SELECT version FROM catalog_search_version").pluck().get(),
      ),
    ).toBe(epoch);
    database(profile, (db) => db.exec("DROP TRIGGER fail_manual_index"));
    expect(
      (
        await server.inject({
          method: "PATCH",
          url: path + "/custom",
          payload: { name: "failed" },
        })
      ).statusCode,
    ).toBe(200);
    expect(await search(server, { query: "failed" })).toEqual(["custom"]);
  });
});
