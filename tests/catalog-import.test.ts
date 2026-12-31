import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";
import { chunkSize, type ImportStatus } from "../src/shared/catalog-import.js";

const tags = Buffer.from(
  'tag,category,count,alias\r\nsynthetic_fog,0,42,"mist,haze"\r\nsynthetic_snow,0,23,\r\n',
);
const pairs = Buffer.from(
  "tag_a,tag_b,count\r\nsynthetic_fog,synthetic_snow,12\r\n",
);

type Server = ReturnType<typeof createServer>;

async function start(server: Server, withPairs = false, size = tags.length) {
  const response = await server.inject({
    method: "POST",
    url: "/api/catalog/imports",
    payload: {
      kind: "local",
      tags: size,
      ...(withPairs ? { pairs: pairs.length } : {}),
    },
  });
  expect(response.statusCode).toBe(200);
  return response.json<ImportStatus>();
}

async function put(
  server: Server,
  id: string,
  file: "tags" | "pairs",
  offset: number,
  bytes: Buffer,
) {
  return server.inject({
    method: "PUT",
    url: `/api/catalog/imports/${id}/${file}/${offset}`,
    headers: { "content-type": "application/octet-stream" },
    payload: bytes,
  });
}

async function status(server: Server) {
  const response = await server.inject("/api/catalog/imports");
  expect(response.statusCode).toBe(200);
  return response.json<ImportStatus | null>();
}

async function cancel(server: Server, id: string) {
  const response = await server.inject({
    method: "DELETE",
    url: `/api/catalog/imports/${id}`,
  });
  expect(response.statusCode).toBe(204);
  expect(await status(server)).toBeNull();
}

function snapshot(profile: string) {
  const db = new Database(join(profile, "studio.sqlite"), {
    readonly: true,
    fileMustExist: true,
  });
  try {
    const tables = [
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
    ];
    return Object.fromEntries(
      tables.map((table) => [
        table,
        db
          .prepare(`SELECT * FROM ${table}`)
          .all()
          .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      ]),
    );
  } finally {
    db.close();
  }
}

function seedActiveCatalog(profile: string) {
  const db = new Database(join(profile, "studio.sqlite"), {
    fileMustExist: true,
  });
  try {
    db.pragma("foreign_keys = ON");
    db.exec(`
      INSERT INTO catalog_sources VALUES (1,'synthetic','v1','v1');
      INSERT INTO catalog_tags(tag_key,id,source_id,name,category,post_count) VALUES
        (1,'active-a',1,'active_fog',0,42),(2,'active-b',1,'active_snow',0,23);
      INSERT INTO catalog_aliases VALUES (1,'source',0,'active_mist');
      INSERT INTO catalog_pairs VALUES (1,1,2,12);
      INSERT INTO catalog_personal(tag_key,notes) VALUES (1,'Synthetic note');
    `);
  } finally {
    db.close();
  }
}

test.each([false, true])(
  "S2-2: offline staging with companion %s leaves the active catalog and Library untouched",
  async (withPairs) => {
    const directory = mkdtempSync(join(tmpdir(), "studio-import-test-"));
    const primary = join(directory, "primary");
    const other = join(directory, "other");
    const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: primary });
    const isolated = createServer({ PROMPT_STUDIO_PROFILE_DIR: other });
    try {
      seedActiveCatalog(primary);
      const before = snapshot(primary);
      const otherBefore = snapshot(other);
      expect(await status(server)).toBeNull();
      const job = await start(server, withPairs);
      expect(job).toMatchObject({
        kind: "local",
        state: "transferring",
        file: "tags",
        received: 0,
        total: tags.length + (withPairs ? pairs.length : 0),
      });
      expect(await status(isolated)).toBeNull();
      const busy = await server.inject({
        method: "POST",
        url: "/api/catalog/imports",
        payload: { kind: "local", tags: tags.length },
      });
      expect(busy.statusCode).toBe(409);
      const first = await put(server, job.id, "tags", 0, tags.subarray(0, 8));
      expect(first.statusCode).toBe(200);
      expect(first.json()).toMatchObject({ file: "tags", received: 8 });
      const rest = await put(server, job.id, "tags", 8, tags.subarray(8));
      expect(rest.statusCode).toBe(200);
      if (withPairs) {
        expect(rest.json()).toMatchObject({
          state: "transferring",
          file: "pairs",
          received: tags.length,
          total: tags.length + pairs.length,
        });
        const companion = await put(server, job.id, "pairs", 0, pairs);
        expect(companion.statusCode).toBe(200);
        expect(companion.json()).toMatchObject({ state: "staged" });
      } else {
        expect(rest.json()).toMatchObject({ state: "staged" });
      }
      expect(await status(server)).toMatchObject({
        id: job.id,
        state: "staged",
      });
      expect(snapshot(primary)).toEqual(before);
      expect(snapshot(other)).toEqual(otherBefore);
      expect((await server.inject("/api/cards")).json()).toEqual([]);
      expect((await server.inject("/api/tags")).json()).toEqual([]);
      await cancel(server, job.id);
      expect(snapshot(primary)).toEqual(before);
    } finally {
      await server.close();
      await isolated.close();
      rmSync(directory, { recursive: true, force: true });
    }
  },
);

test("S2-2: cancel mid-stream and reject out-of-order or foreign chunks", async () => {
  const directory = mkdtempSync(join(tmpdir(), "studio-import-order-"));
  const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
  try {
    const before = snapshot(directory);
    const job = await start(server, true);
    const early = await put(server, job.id, "pairs", 0, pairs);
    expect(early.statusCode).toBeGreaterThanOrEqual(400);
    const foreign = await put(server, "unknown", "tags", 0, tags);
    expect(foreign.statusCode).toBeGreaterThanOrEqual(400);
    const gap = await put(server, job.id, "tags", 1, tags);
    expect(gap.statusCode).toBeGreaterThanOrEqual(400);
    expect(await status(server)).toMatchObject({ id: job.id, received: 0 });
    const part = await put(server, job.id, "tags", 0, tags.subarray(0, 12));
    expect(part.statusCode).toBe(200);
    expect(await status(server)).toMatchObject({ received: 12 });
    await cancel(server, job.id);
    const stale = await put(server, job.id, "tags", 12, tags.subarray(12));
    expect(stale.statusCode).toBeGreaterThanOrEqual(400);
    expect(snapshot(directory)).toEqual(before);
    const next = await start(server);
    expect(next.id).not.toBe(job.id);
    await cancel(server, next.id);
  } finally {
    await server.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("S2-2: invalid CSV header fails without activating data", async () => {
  const directory = mkdtempSync(join(tmpdir(), "studio-import-header-"));
  const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
  try {
    const before = snapshot(directory);
    const invalid = Buffer.from("name,type,count,alias\r\nsynthetic,0,1,\r\n");
    const job = await start(server, false, invalid.length);
    const response = await put(server, job.id, "tags", 0, invalid);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ state: "failed", error: "header" });
    expect(await status(server)).toMatchObject({
      state: "failed",
      error: "header",
    });
    expect(snapshot(directory)).toEqual(before);
    await cancel(server, job.id);
  } finally {
    await server.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("S2-2: chunk size is bounded", async () => {
  const directory = mkdtempSync(join(tmpdir(), "studio-import-size-"));
  const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
  try {
    const job = await start(server, false, chunkSize + 1);
    const response = await put(
      server,
      job.id,
      "tags",
      0,
      Buffer.alloc(chunkSize + 1, 97),
    );
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    expect(await status(server)).toMatchObject({ id: job.id, received: 0 });
    await cancel(server, job.id);
  } finally {
    await server.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
