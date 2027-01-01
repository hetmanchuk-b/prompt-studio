import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";
import type {
  CatalogPage as Page,
  CatalogSearch as Search,
} from "../src/shared/catalog-search.js";

type Server = ReturnType<typeof createServer>;

async function search(server: Server, payload: Search): Promise<Page> {
  const response = await server.inject({
    method: "POST",
    url: "/api/catalog/search",
    payload,
  });
  expect(response.statusCode).toBe(200);
  return response.json<Page>();
}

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
  const profile = mkdtempSync(join(tmpdir(), "studio-catalog-search-"));
  const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: profile });
  try {
    await server.ready();
    database(profile, (db) => {
      db.exec(`
        INSERT INTO catalog_sources VALUES (1,'synthetic','v1',NULL),(2,'other','v1',NULL);
        INSERT INTO catalog_tags(tag_key,id,source_id,name,category,post_count,outdated) VALUES
          (1,'exact',1,'blue_eyes',0,2,0),
          (2,'alias',1,'azure_gaze',1,90,0),
          (3,'prefix',1,'blue_eyes_detail',3,80,0),
          (4,'word',1,'bright_blue_eyes',4,70,0),
          (5,'partial',1,'blues_eyeshadow',5,1000,0),
          (6,'custom',NULL,'synthetic_mist',0,NULL,0),
          (7,'punct',NULL,'c++_guide',0,NULL,0),
          (8,'hidden',1,'hidden_blue',0,12,0),
          (9,'old',1,'old_blue',0,11,1),
          (10,'both',1,'hidden_old_blue',0,10,1),
          (11,'tie-a',1,'tie_alpha',0,15,0),
          (12,'tie-b',1,'tie_beta',0,15,0),
          (13,'tie-c',1,'tie_gamma',0,NULL,0),
          (14,'tie-a2',2,'tie_alpha',0,15,0);
        INSERT INTO catalog_aliases VALUES
          (2,'source',0,'blue eyes'),
          (2,'source',1,'Блакитний погляд'),
          (6,'user',0,'Тихий туман');
        INSERT INTO tags(id,name) VALUES ('personal','blue_eyes');
        INSERT INTO catalog_personal(tag_key,display_name,hidden,library_tag_id) VALUES
          (1,'Blue display',0,'personal'),(8,NULL,1,NULL),(10,NULL,1,NULL);
      `);
    });
    await run(server, profile);
  } finally {
    await server.close();
    rmSync(profile, { recursive: true, force: true });
  }
}

test("S2-4: ranks canonical, alias, prefix, word and partial matches", async () => {
  await fixture(async (server) => {
    const page = await search(server, { query: "BLUE_EYES" });
    expect(page.items.map(({ id, match }) => [id, match])).toEqual([
      ["exact", "exact"],
      ["alias", "alias"],
      ["prefix", "prefix"],
      ["word", "word"],
      ["partial", "partial"],
    ]);
    expect(page.items[0]).toMatchObject({
      name: "blue_eyes",
      category: 0,
      postCount: 2,
      displayName: "Blue display",
      hidden: false,
      outdated: false,
      inLibrary: true,
      source: "synthetic",
    });
    expect(page.next).toBeNull();
    expect((await search(server, { query: "blue eyes" })).items).toEqual(
      page.items,
    );
    for (const query of ["eyes blue", "blu ey"]) {
      const ids = (await search(server, { query })).items.map(({ id }) => id);
      expect(new Set(ids)).toEqual(
        new Set(["exact", "alias", "prefix", "word", "partial"]),
      );
    }
    expect(
      (await search(server, { query: "БЛАКИТНИЙ ПОГЛЯД" })).items[0],
    ).toMatchObject({
      id: "alias",
      match: "alias",
    });
    expect(
      (await search(server, { query: "тихий_туман" })).items[0],
    ).toMatchObject({
      id: "custom",
      match: "alias",
    });
    expect(
      (await search(server, { query: "synthetic туман" })).items[0],
    ).toMatchObject({ id: "custom", match: "word" });
    expect(
      (await search(server, { query: "++" })).items.map(({ id }) => id),
    ).toEqual(["punct"]);
    expect(
      (await search(server, { query: "c++" })).items.map(({ id }) => id),
    ).toEqual(["punct"]);
    expect((await search(server, { query: "missing blue" })).items).toEqual([]);
    expect((await search(server, { query: '" OR *' })).items).toEqual([]);
  });
});

test("S2-4: alias changes and deletion update search without reopening", async () => {
  await fixture(async (server, profile) => {
    expect((await search(server, { query: "тихий туман" })).items[0]?.id).toBe(
      "custom",
    );
    database(profile, (db) => {
      db.exec(
        "UPDATE catalog_aliases SET alias='Нове ім’я' WHERE tag_key=6 AND origin='user'",
      );
    });
    expect((await search(server, { query: "тихий туман" })).items).toEqual([]);
    expect(
      (await search(server, { query: "нове ім’я" })).items[0],
    ).toMatchObject({
      id: "custom",
      match: "alias",
    });
    database(profile, (db) => {
      db.exec("DELETE FROM catalog_aliases WHERE tag_key=6 AND origin='user'");
    });
    expect((await search(server, { query: "нове ім’я" })).items).toEqual([]);
    expect(
      (await search(server, { query: "synthetic mist" })).items[0]?.id,
    ).toBe("custom");
  });
});

test("S2-4: independent filters and bounded deterministic pagination", async () => {
  await fixture(async (server, profile) => {
    const ids = async (options: Search) =>
      (await search(server, options)).items.map(({ id }) => id);
    expect(await ids({ categories: [] })).toEqual([]);
    expect(await ids({ categories: [1, 3] })).toEqual(["alias", "prefix"]);
    expect(await ids({ minPosts: 70, maxPosts: 90 })).toEqual([
      "alias",
      "prefix",
      "word",
    ]);
    expect(await ids({ inLibrary: true })).toEqual(["exact"]);
    expect(await ids({ hidden: true })).toEqual(["hidden"]);
    expect(await ids({ outdated: true })).toEqual(["old"]);
    expect(await ids({ hidden: true, outdated: true })).toEqual(["both"]);
    expect(await ids({ inLibrary: false })).not.toContain("exact");
    const all = await ids({});
    expect(all).toEqual([
      "partial",
      "alias",
      "prefix",
      "word",
      "tie-a",
      "tie-a2",
      "tie-b",
      "exact",
      "punct",
      "custom",
      "tie-c",
    ]);
    const paged: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await search(server, {
        limit: 2,
        ...(cursor ? { cursor } : {}),
      });
      expect(page.items.length).toBeLessThanOrEqual(2);
      paged.push(...page.items.map(({ id }) => id));
      cursor = page.next ?? undefined;
      expect(paged.length).toBeLessThanOrEqual(all.length);
    } while (cursor);
    expect(paged).toEqual(all);
    const tied = await search(server, { query: "tie", limit: 1 });
    expect(tied.items[0]?.id).toBe("tie-a");
    expect(
      (await search(server, { query: "tie", limit: 1, cursor: tied.next! }))
        .items[0]?.id,
    ).toBe("tie-a2");
    const first = await search(server, { limit: 2 });
    expect(first.next).not.toBeNull();
    database(profile, (db) => {
      db.exec("UPDATE catalog_tags SET post_count=99 WHERE tag_key=11");
    });
    const stale = await server.inject({
      method: "POST",
      url: "/api/catalog/search",
      payload: { limit: 2, cursor: first.next },
    });
    expect(stale.statusCode).toBe(409);
  });
});

test("S2-4: a rare exact alias or prefix outranks popular matches outside the initial window", async () => {
  await fixture(async (server, profile) => {
    database(profile, (db) =>
      db.exec(`
      WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<1100)
      INSERT INTO catalog_tags(id,name,category,post_count)
        SELECT 'popular'||i,'wave_'||i||'_shore',0,10000+i FROM n;
    `),
    );
    const first = await search(server, { query: "wave" });
    expect(first.items).toHaveLength(100);
    expect(first.items[0]).toMatchObject({
      id: "popular1100",
      match: "prefix",
    });
    const second = await search(server, { query: "wave", cursor: first.next! });
    expect(second.items[0]?.id).toBe("popular1000");
    expect((await search(server, { query: "shore" })).items[0]?.match).toBe(
      "word",
    );
    database(profile, (db) =>
      db.exec(`
      INSERT INTO catalog_aliases VALUES(6,'user',1,'wave');
      INSERT INTO catalog_tags(id,name,category,post_count) VALUES('rare','shore_view',0,1);
    `),
    );
    expect((await search(server, { query: "wave" })).items[0]).toMatchObject({
      id: "custom",
      match: "alias",
    });
    expect((await search(server, { query: "shore" })).items[0]?.id).toBe(
      "rare",
    );
  });
});

test("S2-4: rejects invalid search parameters", async () => {
  await fixture(async (server) => {
    for (const payload of [
      { query: "x".repeat(257) },
      { query: Array.from({ length: 17 }, (_, i) => String(i)).join(" ") },
      { limit: 0 },
      { limit: 101 },
      { categories: [2] },
      { minPosts: -1 },
      { minPosts: 5, maxPosts: 2 },
      { hidden: "true" },
      { cursor: "invalid" },
    ]) {
      const response = await server.inject({
        method: "POST",
        url: "/api/catalog/search",
        payload,
      });
      expect(response.statusCode, JSON.stringify(payload)).toBe(400);
    }
  });
});
