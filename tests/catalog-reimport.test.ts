import Database from "better-sqlite3";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";
import type { ImportStatus } from "../src/shared/catalog-import.js";

type Server = ReturnType<typeof createServer>;
const base = "/api/catalog/imports";
const csv = (...rows: string[]) =>
  Buffer.from(["tag,category,count,alias", ...rows, ""].join("\n"));
const pairCsv = (...rows: string[]) =>
  Buffer.from(["tag_a,tag_b,count", ...rows, ""].join("\n"));

async function stage(server: Server, tags: Buffer, pairs?: Buffer) {
  const started = await server.inject({
    method: "POST",
    url: base,
    payload: {
      kind: "local",
      tags: tags.length,
      ...(pairs ? { pairs: pairs.length } : {}),
    },
  });
  expect(started.statusCode).toBe(200);
  const { id } = started.json<ImportStatus>();
  for (const [file, bytes] of [
    ["tags", tags],
    ["pairs", pairs],
  ] as const) {
    if (!bytes) continue;
    const response = await server.inject({
      method: "PUT",
      url: `${base}/${id}/${file}/0`,
      headers: { "content-type": "application/octet-stream" },
      payload: bytes,
    });
    expect(response.statusCode).toBe(200);
  }
  return id;
}

async function until(server: Server, state: "preview" | "applied" | "failed") {
  for (let attempt = 0; attempt < 1000; attempt++) {
    const response = await server.inject(base);
    expect(response.statusCode).toBe(200);
    const status = response.json<ImportStatus>();
    if (status.state === state) return status;
    if (status.state === "failed")
      throw new Error(`Unexpected import failure: ${status.error}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`Timed out waiting for ${state}`);
}

async function preview(server: Server, id: string, replace = true) {
  const response = await server.inject({
    method: "POST",
    url: `${base}/${id}/preview`,
    payload: { source: "test", replace },
  });
  expect(response.statusCode).toBe(200);
  const status = await until(server, "preview");
  expect(status.preview).toBeDefined();
  return status.preview!;
}

async function apply(
  server: Server,
  id: string,
  state: "applied" | "failed" = "applied",
) {
  const response = await server.inject({
    method: "POST",
    url: `${base}/${id}/apply`,
  });
  expect(response.statusCode).toBe(200);
  return until(server, state);
}

async function discard(server: Server, id: string) {
  const response = await server.inject({
    method: "DELETE",
    url: `${base}/${id}`,
  });
  expect(response.statusCode).toBe(204);
  expect((await server.inject(base)).json()).toBeNull();
}

async function importFile(
  server: Server,
  tags: Buffer,
  pairs?: Buffer,
  replace = true,
) {
  const id = await stage(server, tags, pairs);
  const report = await preview(server, id, replace);
  await apply(server, id);
  await discard(server, id);
  return report;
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

function snapshot(profile: string) {
  return database(profile, (db) =>
    Object.fromEntries(
      [
        "catalog_sources",
        "catalog_tags",
        "catalog_aliases",
        "catalog_pairs",
        "catalog_implications",
        "catalog_personal",
        "catalog_user_relations",
        "tags",
        "cards",
        "card_parts",
        "categories",
      ].map((table) => [
        table,
        db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all(),
      ]),
    ),
  );
}

function records(profile: string) {
  return database(profile, (db) => ({
    tags: db
      .prepare(
        "SELECT tag_key,id,name,category,post_count,outdated FROM catalog_tags ORDER BY name",
      )
      .all(),
    aliases: db
      .prepare("SELECT * FROM catalog_aliases ORDER BY tag_key,origin,position")
      .all(),
    pairs: db.prepare("SELECT * FROM catalog_pairs ORDER BY tag_a,tag_b").all(),
    personal: db
      .prepare("SELECT * FROM catalog_personal ORDER BY tag_key")
      .all(),
    relations: db
      .prepare("SELECT * FROM catalog_user_relations ORDER BY tag_a,tag_b")
      .all(),
  }));
}

test("S2-3: mixed preview, cancel, apply and repeated imports preserve personal links", async () => {
  const directory = mkdtempSync(join(tmpdir(), "studio-reimport-"));
  const primary = join(directory, "primary");
  const other = join(directory, "other");
  let server = createServer({ PROMPT_STUDIO_PROFILE_DIR: primary });
  const isolated = createServer({ PROMPT_STUDIO_PROFILE_DIR: other });
  try {
    const isolatedBefore = snapshot(other);
    await importFile(server, csv("fog,0,10,mist", "snow,0,20,", "old,0,5,"));
    const cardResponse = await server.inject({
      method: "POST",
      url: "/api/cards",
      payload: {
        title: "Synthetic card",
        parts: [{ kind: "tag", name: "personal_fog", weight: 0.7 }],
      },
    });
    expect(cardResponse.statusCode).toBe(201);
    database(primary, (db) => {
      const fog = db
        .prepare<[], { tag_key: number }>(
          "SELECT tag_key FROM catalog_tags WHERE name='fog'",
        )
        .get()!;
      const snow = db
        .prepare<[], { tag_key: number }>(
          "SELECT tag_key FROM catalog_tags WHERE name='snow'",
        )
        .get()!;
      const tag = db
        .prepare<[], { id: string }>(
          "SELECT id FROM tags WHERE name='personal_fog'",
        )
        .get()!;
      db.prepare(
        "INSERT INTO catalog_personal(tag_key,display_name,description,notes,hidden,library_tag_id) VALUES (?,?,?,?,?,?)",
      ).run(
        fog.tag_key,
        "Personal display",
        "Synthetic description",
        "Synthetic note",
        1,
        tag.id,
      );
      db.prepare(
        "INSERT INTO catalog_aliases VALUES (?,'user',0,'custom_mist')",
      ).run(fog.tag_key);
      db.prepare(
        "INSERT INTO catalog_user_relations VALUES (?,?, 'related')",
      ).run(
        Math.min(fog.tag_key, snow.tag_key),
        Math.max(fog.tag_key, snow.tag_key),
      );
    });
    const original = snapshot(primary);
    expect(original.catalog_sources).toMatchObject([
      { source_key: "local:test" },
    ]);
    const initial = records(primary);
    const tags = csv(
      "fog,0,11,cloud",
      "snow,0,20,",
      "rain,0,30,wet",
      "rain,0,30,wet",
      "clash,0,1,",
      "clash,0,2,",
      "bad,9,1,",
    );
    const pairs = pairCsv(
      "fog,snow,3",
      "snow,fog,3",
      "fog,ghost,2",
      "fog,fog,2",
    );
    const id = await stage(server, tags, pairs);
    const report = await preview(server, id);
    expect(report).toMatchObject({
      source: "test",
      replace: true,
      retireBlocked: true,
      tags: {
        total: 7,
        new: 1,
        updated: 1,
        unchanged: 1,
        duplicate: 1,
        rejected: 3,
        outdated: 0,
      },
      pairs: { total: 4, accepted: 1, duplicate: 1, rejected: 2, covered: 2 },
    });
    expect(report.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ file: "tags", row: 6, reason: "conflict" }),
        expect.objectContaining({ file: "tags", row: 7, reason: "conflict" }),
        expect.objectContaining({ file: "tags", row: 8, reason: "category" }),
        expect.objectContaining({ file: "pairs", row: 4, reason: "unknown" }),
        expect.objectContaining({ file: "pairs", row: 5, reason: "self" }),
      ]),
    );
    expect(snapshot(primary)).toEqual(original);
    await discard(server, id);
    expect(snapshot(primary)).toEqual(original);

    await importFile(server, tags, pairs);
    const first = records(primary);
    expect(first.personal).toEqual(initial.personal);
    expect(first.relations).toEqual(initial.relations);
    expect(first.tags).toHaveLength(4);
    expect(first.pairs).toHaveLength(1);
    expect(first.aliases).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ origin: "source", alias: "cloud" }),
        expect.objectContaining({ origin: "user", alias: "custom_mist" }),
      ]),
    );
    const after = snapshot(primary);
    expect(after.tags).toEqual(original.tags);
    expect(after.cards).toEqual(original.cards);
    expect(after.card_parts).toEqual(original.card_parts);
    for (let repeat = 0; repeat < 2; repeat++) {
      await importFile(server, tags, pairs);
      expect(records(primary)).toEqual(first);
    }
    await server.close();
    server = createServer({ PROMPT_STUDIO_PROFILE_DIR: primary });
    expect(records(primary)).toEqual(first);
    expect((await server.inject("/api/cards")).json()).toEqual([
      cardResponse.json(),
    ]);
    expect(snapshot(other)).toEqual(isolatedBefore);
  } finally {
    await server.close();
    await isolated.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("S2-3: only a complete clean replacement retires tags and replaces pairs", async () => {
  const directory = mkdtempSync(join(tmpdir(), "studio-retirement-"));
  const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
  try {
    await importFile(
      server,
      csv("fog,0,10,mist", "snow,0,20,", "old,0,5,"),
      pairCsv("fog,snow,7"),
    );
    const initial = records(directory);
    const partial = await importFile(
      server,
      csv("fog,0,10,mist"),
      undefined,
      false,
    );
    expect(partial.clearsPairs).toBe(true);
    expect(partial.tags.outdated).toBe(0);
    expect(records(directory).pairs).toHaveLength(0);
    const blocked = await importFile(
      server,
      csv("fog,0,10,mist", "snow,9,20,"),
    );
    expect(blocked.retireBlocked).toBe(true);
    expect(blocked.tags.outdated).toBe(0);
    const full = await importFile(server, csv("fog,0,10,mist"));
    expect(full.retireBlocked).toBe(false);
    expect(full.tags.outdated).toBe(2);
    const retired = records(directory);
    expect(retired.tags).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "old", outdated: 1 }),
        expect.objectContaining({ name: "snow", outdated: 1 }),
      ]),
    );
    const restored = await importFile(
      server,
      csv("fog,0,10,mist", "snow,0,20,"),
    );
    expect(restored.tags).toMatchObject({
      updated: 1,
      unchanged: 1,
      outdated: 0,
    });
    expect(records(directory).tags).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "snow", outdated: 0 }),
      ]),
    );
    expect(
      records(directory)
        .tags.map((row) => (row as { id: string }).id)
        .sort(),
    ).toEqual(initial.tags.map((row) => (row as { id: string }).id).sort());
  } finally {
    await server.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test.each(["catalog_tags", "catalog_documents"])(
  "S2-3/4: activation failure in %s rolls back the source and index across restart",
  async (table) => {
    const directory = mkdtempSync(join(tmpdir(), "studio-activation-"));
    let server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
    try {
      await importFile(
        server,
        csv("fog,0,10,mist", "snow,0,20,"),
        pairCsv("fog,snow,7"),
      );
      const before = snapshot(directory);
      database(directory, (db) =>
        db.exec(`
      CREATE TRIGGER synthetic_abort BEFORE INSERT ON ${table}
      WHEN NEW.${table === "catalog_tags" ? "name" : "canonical"} = 'rain' BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END;
    `),
      );
      const id = await stage(
        server,
        csv("fog,0,99,cloud", "rain,0,30,wet"),
        pairCsv("fog,rain,5"),
      );
      await preview(server, id);
      const failure = await apply(server, id, "failed");
      expect(failure.error).toBe("activation");
      expect(snapshot(directory)).toEqual(before);
      await discard(server, id);
      await server.close();
      server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
      expect(snapshot(directory)).toEqual(before);
      const find = async (query: string) =>
        (
          await server.inject({
            method: "POST",
            url: "/api/catalog/search",
            payload: { query },
          })
        )
          .json()
          .items.map((item: { name: string }) => item.name);
      expect(await find("mist")).toEqual(["fog"]);
      expect(await find("cloud")).toEqual([]);
      database(directory, (db) => db.exec("DROP TRIGGER synthetic_abort"));
      const retry = await importFile(
        server,
        csv("fog,0,99,cloud", "rain,0,30,wet"),
        pairCsv("fog,rain,5"),
      );
      expect(retry.tags).toMatchObject({ new: 1, updated: 1, outdated: 1 });
      expect(await find("mist")).toEqual([]);
      expect(await find("cloud")).toEqual(["fog"]);
      expect(await find("rain")).toEqual(["rain"]);
    } finally {
      await server.close();
      rmSync(directory, { recursive: true, force: true });
    }
  },
);

test("S2-3: conflicting unordered pairs reject both definitions", async () => {
  const directory = mkdtempSync(join(tmpdir(), "studio-pair-conflicts-"));
  const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
  try {
    const tags = csv("fog,0,10,", "snow,0,20,", "rain,0,30,");
    const pairs = pairCsv(
      "fog,snow,3",
      "snow,fog,3",
      "fog,snow,4",
      "snow,rain,2.0",
      "fog,rain,0",
    );
    const id = await stage(server, tags, pairs);
    const report = await preview(server, id);
    expect(report.tags).toMatchObject({ new: 3, rejected: 0 });
    expect(report.pairs).toEqual({
      total: 5,
      accepted: 1,
      duplicate: 1,
      rejected: 3,
      covered: 2,
    });
    expect(report.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ file: "pairs", row: 2, reason: "conflict" }),
        expect.objectContaining({ file: "pairs", row: 4, reason: "conflict" }),
        expect.objectContaining({ file: "pairs", row: 6, reason: "count" }),
      ]),
    );
    await apply(server, id);
    expect(records(directory).pairs).toHaveLength(1);
    await discard(server, id);
  } finally {
    await server.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("S2-3: fatal CSV errors and cancellation promptly remove temporary files", async () => {
  const directory = mkdtempSync(join(tmpdir(), "studio-import-cleanup-"));
  const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
  const temporary = () =>
    readdirSync(directory).filter((name) => name.endsWith(".part"));
  try {
    const before = snapshot(directory);
    const malformed = await stage(
      server,
      csv("river,0,1,"),
      pairCsv('"broken'),
    );
    const begin = (id: string) =>
      server.inject({
        method: "POST",
        url: base + "/" + id + "/preview",
        payload: { source: "test", replace: true },
      });
    await begin(malformed);
    const failed = await until(server, "failed");
    expect(failed).toMatchObject({
      error: "validation",
      csvError: { file: "pairs", row: 2, reason: "syntax" },
    });
    expect(JSON.stringify(failed)).not.toContain("broken");
    expect(temporary()).toEqual([]);
    await discard(server, malformed);
    const interrupted = await stage(server, csv("river,0,1,\n".repeat(40000)));
    expect((await begin(interrupted)).json().state).toBe("validating");
    await discard(server, interrupted);
    expect(temporary()).toEqual([]);
    expect(snapshot(directory)).toEqual(before);
  } finally {
    await server.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("S2-3: empty and stale previews cannot overwrite an active source", async () => {
  const directory = mkdtempSync(join(tmpdir(), "studio-import-stale-"));
  const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
  try {
    await importFile(server, csv("fog,0,1,"));
    const invalid = await stage(
      server,
      csv(...Array<string>(51).fill("fog,0,-1,")),
    );
    expect((await preview(server, invalid)).issues).toHaveLength(50);
    expect(
      (await server.inject(base + "/" + invalid + "/issues/50")).json(),
    ).toEqual([{ file: "tags", row: 52, reason: "count" }]);
    expect(
      (
        await server.inject({
          method: "POST",
          url: base + "/" + invalid + "/apply",
        })
      ).statusCode,
    ).toBe(409);
    await discard(server, invalid);
    const stale = await stage(server, csv("rain,0,1,"));
    await preview(server, stale);
    database(directory, (db) =>
      db.exec("UPDATE catalog_sources SET revision='concurrent'"),
    );
    const before = snapshot(directory);
    expect((await apply(server, stale, "failed")).error).toBe("activation");
    expect(snapshot(directory)).toEqual(before);
  } finally {
    await server.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
