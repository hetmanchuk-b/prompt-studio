import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";
import type { Card } from "../src/shared/card.js";
import type { Category } from "../src/shared/category.js";

type Server = ReturnType<typeof createServer>;

function withProfile(run: (directory: string) => Promise<void>) {
  const directory = mkdtempSync(join(tmpdir(), "prompt-studio-bulk-"));
  return run(directory).finally(() => {
    rmSync(directory, { recursive: true, force: true });
  });
}

async function post<T>(
  server: Server,
  url: string,
  payload: Record<string, unknown>,
  status = 200,
) {
  const response = await server.inject({ method: "POST", url, payload });
  expect(response.statusCode, response.body).toBe(status);
  return status < 400 ? response.json<T>() : undefined;
}

async function read(server: Server, id: string) {
  const response = await server.inject(`/api/cards/${id}`);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<Card>();
}

async function category(server: Server, name: string) {
  return (await post<Category>(server, "/api/categories", { name }, 201))!;
}

async function card(server: Server, payload: Record<string, unknown>) {
  return (await post<Card>(server, "/api/cards", payload, 201))!;
}

async function bulk(server: Server, payload: Record<string, unknown>) {
  return (await post<Card[]>(server, "/api/cards/bulk", payload))!;
}

async function order(server: Server, categoryId: string) {
  const response = await server.inject("/api/cards");
  expect(response.statusCode).toBe(200);
  return response
    .json<Card[]>()
    .filter((item) => item.categoryIds.includes(categoryId))
    .sort(
      (a, b) =>
        a.categoryPositions[categoryId]! - b.categoryPositions[categoryId]!,
    )
    .map((item) => item.id);
}

test("S1-8: bulk membership and reorder keep independent category orders after restart", () =>
  withProfile(async (directory) => {
    const env = { PROMPT_STUDIO_PROFILE_DIR: directory };
    let server = createServer(env);
    try {
      const a = (await category(server, "A")).id;
      const b = (await category(server, "B")).id;
      const c = (await category(server, "C")).id;
      const first = await card(server, {
        title: "First",
        categoryIds: [a, b],
        parts: [{ kind: "text", text: "fixture" }],
      });
      const second = await card(server, {
        title: "Second",
        categoryIds: [a, b],
        parts: [{ kind: "text", text: "fixture" }],
      });
      const third = await card(server, {
        title: "Third",
        categoryIds: [a, b],
        parts: [{ kind: "text", text: "fixture" }],
      });
      const loose = await card(server, {
        title: "Loose",
        parts: [{ kind: "text", text: "fixture" }],
      });
      expect(await order(server, a)).toEqual([first.id, second.id, third.id]);
      expect(await order(server, b)).toEqual([first.id, second.id, third.id]);
      const reordered = await bulk(server, {
        ids: [third.id, first.id],
        action: "reorder",
        categoryId: a,
        position: 0,
      });
      expect(reordered.map((item) => item.id)).toEqual([
        third.id,
        first.id,
        second.id,
      ]);
      expect(await order(server, b)).toEqual([first.id, second.id, third.id]);
      const added = await bulk(server, {
        ids: [second.id, loose.id],
        action: "add",
        categoryId: b,
      });
      expect(added.map((item) => item.id)).toEqual([second.id, loose.id]);
      expect(added[0]?.categoryIds).toEqual([a, b]);
      expect(added[1]?.categoryIds).toEqual([b]);
      const moved = await bulk(server, {
        ids: [first.id, loose.id],
        action: "move",
        categoryId: c,
        sourceId: b,
      });
      expect(moved.map((item) => item.id)).toEqual([first.id, loose.id]);
      expect(moved[0]?.categoryIds).toEqual([a, c]);
      expect(moved[1]?.categoryIds).toEqual([c]);
      const primaryMove = await bulk(server, {
        ids: [second.id],
        action: "move",
        categoryId: c,
      });
      expect(primaryMove[0]?.categoryIds).toEqual([c, b]);
      expect(await order(server, a)).toEqual([third.id, first.id]);
      expect(await order(server, b)).toEqual([second.id, third.id]);
      const cOrder = await order(server, c);
      expect(cOrder).toHaveLength(3);
      const snapshot = await Promise.all(
        [first.id, second.id, third.id, loose.id].map((id) => read(server, id)),
      );
      await server.close();
      server = createServer(env);
      expect(await order(server, a)).toEqual([third.id, first.id]);
      expect(await order(server, b)).toEqual([second.id, third.id]);
      expect(await order(server, c)).toEqual(cOrder);
      expect(
        await Promise.all(snapshot.map((item) => read(server, item.id))),
      ).toEqual(snapshot);
      const merged = await bulk(server, {
        action: "move",
        ids: [first.id, second.id],
        sourceIds: [c, b],
        categoryId: a,
      });
      expect(merged.map((item) => item.categoryIds)).toEqual([[a], [c, a]]);
      const existing = await bulk(server, {
        action: "move",
        ids: [second.id],
        sourceId: a,
        categoryId: c,
      });
      expect(existing[0]?.categoryIds).toEqual([c]);
    } finally {
      await server.close();
    }
  }));

test("S1-8: bulk favorites and independent duplicates retain content and managed previews", () =>
  withProfile(async (directory) => {
    const env = { PROMPT_STUDIO_PROFILE_DIR: directory };
    let server = createServer(env);
    try {
      const a = (await category(server, "A")).id;
      const b = (await category(server, "B")).id;
      const image = await sharp({
        create: { width: 24, height: 16, channels: 3, background: "#a65e39" },
      })
        .png()
        .toBuffer();
      const source = await card(server, {
        title: "Synthetic",
        description: "Description",
        notes: "Private fixture",
        aliases: ["Alias"],
        defaultWeight: 1.25,
        categoryIds: [a, b],
        preview: image.toString("base64"),
        parts: [
          { kind: "tag", name: "fog" },
          { kind: "text", text: ", light" },
        ],
      });
      const other = await card(server, {
        title: "Other",
        parts: [{ kind: "text", text: "fixture" }],
      });
      const favorites = await bulk(server, {
        ids: [other.id, source.id],
        action: "favorite",
        favorite: true,
      });
      expect(favorites.map((item) => item.id)).toEqual([other.id, source.id]);
      expect(favorites.every((item) => item.favorite)).toBe(true);
      const copies = await bulk(server, {
        ids: [source.id, other.id],
        action: "duplicate",
        suffix: " copy",
      });
      const copy = copies[0]!;
      expect(copies.map((item) => item.title)).toEqual([
        "Synthetic copy",
        "Other copy",
      ]);
      expect(copy.id).not.toBe(source.id);
      expect(copy).toMatchObject({
        description: source.description,
        notes: source.notes,
        aliases: source.aliases,
        defaultWeight: source.defaultWeight,
        categoryIds: [a, b],
        parts: source.parts,
        favorite: true,
      });
      expect(copy.previewId).toBeTruthy();
      expect(copy.previewId).not.toBe(source.previewId);
      for (const suffix of ["", "/thumbnail"]) {
        const original = await server.inject(
          `/api/previews/${source.previewId}${suffix}`,
        );
        const duplicate = await server.inject(
          `/api/previews/${copy.previewId}${suffix}`,
        );
        expect(original.statusCode).toBe(200);
        expect(duplicate.statusCode).toBe(200);
        expect(duplicate.rawPayload).toEqual(original.rawPayload);
      }
      await bulk(server, {
        ids: [source.id, other.id],
        action: "favorite",
        favorite: false,
      });
      expect((await read(server, copy.id)).favorite).toBe(true);
      await server.close();
      server = createServer(env);
      expect(await read(server, copy.id)).toEqual(copy);
      expect((await read(server, source.id)).favorite).toBe(false);
    } finally {
      await server.close();
    }
  }));

test("S1-8: invalid bulk requests leave all cards and orders unchanged", () =>
  withProfile(async (directory) => {
    const env = { PROMPT_STUDIO_PROFILE_DIR: directory };
    let server = createServer(env);
    try {
      const a = (await category(server, "A")).id;
      const b = (await category(server, "B")).id;
      const first = await card(server, {
        title: "First",
        categoryIds: [a],
        parts: [{ kind: "text", text: "fixture" }],
      });
      const second = await card(server, {
        title: "Second",
        categoryIds: [b],
        parts: [{ kind: "text", text: "fixture" }],
      });
      const baseline = await Promise.all(
        [first.id, second.id].map((id) => read(server, id)),
      );
      for (const [payload, status] of [
        [{ ids: [], action: "favorite", favorite: true }, 400],
        [
          { ids: [first.id, first.id], action: "favorite", favorite: true },
          400,
        ],
        [{ ids: [""], action: "favorite", favorite: true }, 400],
        [{ ids: [first.id], action: "favorite", favorite: "true" }, 400],
        [
          { ids: [first.id], action: "favorite", favorite: true, extra: 1 },
          400,
        ],
        [
          { ids: [first.id, "missing"], action: "favorite", favorite: true },
          404,
        ],
        [{ ids: [first.id], action: "add", categoryId: "missing" }, 404],
        [
          {
            ids: [first.id, second.id],
            action: "move",
            categoryId: b,
            sourceId: a,
          },
          400,
        ],
        [
          { ids: [second.id], action: "reorder", categoryId: a, position: 0 },
          400,
        ],
        [
          { ids: [first.id], action: "reorder", categoryId: a, position: 1 },
          400,
        ],
        [
          { ids: [first.id], action: "reorder", categoryId: a, position: -1 },
          400,
        ],
        [
          { ids: [first.id, "missing"], action: "duplicate", suffix: " copy" },
          404,
        ],
      ] as const) {
        await post(server, "/api/cards/bulk", payload, status);
        expect(
          await Promise.all(
            [first.id, second.id].map((id) => read(server, id)),
          ),
        ).toEqual(baseline);
        const response = await server.inject("/api/cards");
        expect(response.json<Card[]>()).toHaveLength(2);
        expect(await order(server, a)).toEqual([first.id]);
        expect(await order(server, b)).toEqual([second.id]);
      }
      await server.close();
      server = createServer(env);
      expect(
        await Promise.all([first.id, second.id].map((id) => read(server, id))),
      ).toEqual(baseline);
    } finally {
      await server.close();
    }
  }));
