import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";
import type { Card } from "../src/shared/card.js";

type Server = ReturnType<typeof createServer>;

function withProfiles(run: (directory: string) => Promise<void>) {
  const directory = mkdtempSync(join(tmpdir(), "prompt-studio-cards-"));
  return run(directory).finally(() => {
    rmSync(directory, { recursive: true, force: true });
  });
}

async function create(server: Server, payload: Record<string, unknown>) {
  const response = await server.inject({
    method: "POST",
    url: "/api/cards",
    payload,
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<Card>();
}

async function read(server: Server, id: string) {
  const response = await server.inject(`/api/cards/${id}`);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<Card>();
}

async function list(server: Server) {
  const response = await server.inject("/api/cards");
  expect(response.statusCode, response.body).toBe(200);
  return response.json<Card[]>();
}

async function patch(
  server: Server,
  id: string,
  payload: Record<string, unknown>,
) {
  const response = await server.inject({
    method: "PATCH",
    url: `/api/cards/${id}`,
    payload,
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<Card>();
}

test("S1-3: ordered cards retain literal text and shared references after restart", () =>
  withProfiles(async (directory) => {
    const env = { PROMPT_STUDIO_PROFILE_DIR: join(directory, "primary") };
    let server = createServer(env);
    try {
      const single = await create(server, {
        title: "Synthetic tag",
        parts: [{ kind: "tag", name: "fog" }],
      });
      const literal = "  unfamiliar::syntax, [x:y],\r\n  світло\n";
      const textOnly = await create(server, {
        title: "Текст",
        description: "Synthetic description",
        notes: "Synthetic notes",
        parts: [{ kind: "text", text: literal }],
      });
      const input = Array.from(
        { length: 36 },
        (_, index) =>
          [
            {
              kind: "tag",
              name: index % 2 === 0 ? "fog" : `tag-${index}`,
              weight: index % 3 === 0 ? 1 : null,
            },
            { kind: "text", text: `, fragment ${index},\n  ` },
          ] as const,
      ).flat();
      const preset = await create(server, {
        title: "Synthetic preset",
        defaultWeight: 1.25,
        parts: input,
      });
      expect(single.id).toBeTruthy();
      expect(single.createdAt).toBeTruthy();
      expect(single.updatedAt).toBeTruthy();
      expect(textOnly).toMatchObject({
        title: "Текст",
        description: "Synthetic description",
        notes: "Synthetic notes",
        parts: [{ kind: "text", text: literal }],
      });
      const first = single.parts[0];
      expect(first?.kind).toBe("tag");
      if (first?.kind !== "tag") throw new Error("Expected tag");
      expect(preset.parts).toHaveLength(72);
      for (const [index, part] of preset.parts.entries()) {
        const expected = input[index];
        if (expected?.kind === "text") {
          expect(part).toEqual(expected);
        } else {
          if (expected?.kind !== "tag" || part.kind !== "tag")
            throw new Error("Expected tag");
          expect(part).toMatchObject({
            name: expected.name,
            weight: expected.weight,
            effectiveWeight: expected.weight ?? 1.25,
          });
          if (expected.name === "fog") expect(part.tagId).toBe(first.tagId);
        }
      }
      await server.close();
      server = createServer(env);
      expect(await read(server, single.id)).toEqual(single);
      expect(await read(server, textOnly.id)).toEqual(textOnly);
      expect(await read(server, preset.id)).toEqual(preset);
      expect((await list(server)).map((card) => card.id).sort()).toEqual(
        [single.id, textOnly.id, preset.id].sort(),
      );
      const isolated = createServer({
        PROMPT_STUDIO_PROFILE_DIR: join(directory, "secondary"),
      });
      try {
        expect(await list(isolated)).toEqual([]);
      } finally {
        await isolated.close();
      }
    } finally {
      await server.close();
    }
  }));

test("S1-4: weights inherit per occurrence and edits leave other cards unchanged", () =>
  withProfiles(async (directory) => {
    const env = { PROMPT_STUDIO_PROFILE_DIR: directory };
    let server = createServer(env);
    try {
      const first = await create(server, {
        title: "First",
        defaultWeight: 1.25,
        parts: [
          { kind: "tag", name: " fog " },
          { kind: "text", text: ",  unchanged\n" },
          { kind: "tag", name: "fog", weight: 1 },
        ],
      });
      const inherited = first.parts[0];
      if (inherited?.kind !== "tag") throw new Error("Expected tag");
      const second = await create(server, {
        title: "Second",
        parts: [{ kind: "tag", tagId: inherited.tagId }],
      });
      expect(second.parts[0]).toMatchObject({
        tagId: inherited.tagId,
        name: "fog",
        weight: null,
        effectiveWeight: 1,
      });
      const changed = await patch(server, first.id, {
        parts: [
          { kind: "tag", tagId: inherited.tagId, weight: 1.1 },
          { kind: "text", text: ",  unchanged\n" },
          { kind: "tag", tagId: inherited.tagId, weight: 1 },
        ],
      });
      expect(changed.parts[0]).toMatchObject({
        weight: 1.1,
        effectiveWeight: 1.1,
      });
      const defaultChanged = await patch(server, first.id, {
        defaultWeight: 1.5,
      });
      expect(defaultChanged.parts[2]).toMatchObject({
        weight: 1,
        effectiveWeight: 1,
      });
      const reset = await patch(server, first.id, {
        parts: [
          { kind: "tag", tagId: inherited.tagId, weight: null },
          { kind: "text", text: ",  unchanged\n" },
          { kind: "tag", tagId: inherited.tagId, weight: 1 },
        ],
      });
      expect(reset.parts[0]).toMatchObject({
        weight: null,
        effectiveWeight: 1.5,
      });
      const noDefault = await patch(server, first.id, { defaultWeight: null });
      expect(noDefault.parts[0]).toMatchObject({
        weight: null,
        effectiveWeight: 1,
      });
      expect(noDefault.parts[1]).toEqual({
        kind: "text",
        text: ",  unchanged\n",
      });
      expect(noDefault.parts[2]).toMatchObject({
        weight: 1,
        effectiveWeight: 1,
      });
      expect(await read(server, second.id)).toEqual(second);
      await server.close();
      server = createServer(env);
      expect(await read(server, first.id)).toEqual(noDefault);
      expect(await read(server, second.id)).toEqual(second);
    } finally {
      await server.close();
    }
  }));

test("S1-3: reorder returned parts and replace a reference without renaming the tag", () =>
  withProfiles(async (directory) => {
    const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
    try {
      const card = await create(server, {
        title: "  Fog  ",
        parts: [
          { kind: "tag", name: "fog", weight: 0 },
          { kind: "text", text: "\r\n, " },
          { kind: "tag", name: "Fog" },
        ],
      });
      const [first, literal, last] = card.parts;
      if (first?.kind !== "tag" || last?.kind !== "tag")
        throw new Error("Expected tags");
      expect(first.tagId).not.toBe(last.tagId);
      const moved = await patch(server, card.id, {
        defaultWeight: 1.2,
        parts: [last, literal, first],
      });
      expect(moved.title).toBe("Fog");
      expect(moved.createdAt).toBe(card.createdAt);
      expect(moved.parts).toEqual([
        { ...last, effectiveWeight: 1.2 },
        literal,
        first,
      ]);
      const changed = await patch(server, card.id, {
        parts: [{ kind: "tag", name: "sun" }],
      });
      expect(changed.parts[0]).toMatchObject({ name: "sun" });
      const reused = await create(server, {
        title: "Original",
        parts: [{ kind: "tag", tagId: first.tagId }],
      });
      expect(reused.parts[0]).toMatchObject({ name: "fog", weight: null });
    } finally {
      await server.close();
    }
  }));

test("S1-3/4: invalid card input preserves saved cards", () =>
  withProfiles(async (directory) => {
    const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
    try {
      const card = await create(server, {
        title: "Valid",
        parts: [{ kind: "tag", name: "fog" }],
      });
      const baseline = await list(server);
      const reference = card.parts[0];
      if (reference?.kind !== "tag") throw new Error("Expected tag");
      for (const payload of [
        { title: "  ", parts: [{ kind: "text", text: "valid" }] },
        { title: "Empty", parts: [] },
        { title: "Missing", parts: [{ kind: "tag" }] },
        { title: "Invalid", parts: [{ kind: "text", text: "\ud800" }] },
        {
          title: "Invalid",
          parts: [{ kind: "text", text: "Literal", weight: 1 }],
        },
        { title: "Duplicate", categoryIds: ["id", "id"], parts: card.parts },
        { title: "Blank", parts: [{ kind: "text", text: " \n " }] },
        { title: "Blank tag", parts: [{ kind: "tag", name: "  " }] },
        {
          title: "Weight",
          defaultWeight: "1.2",
          parts: [{ kind: "text", text: "valid" }],
        },
        {
          title: "Weight",
          parts: [{ kind: "tag", name: "fog", weight: "bad" }],
        },
        { title: "Invalid", parts: [{ kind: "unknown", text: "valid" }] },
      ]) {
        const response = await server.inject({
          method: "POST",
          url: "/api/cards",
          payload,
        });
        expect(response.statusCode, JSON.stringify(payload)).toBe(400);
        expect(await list(server)).toEqual(baseline);
      }
      for (const [payload, status] of [
        [{ title: " " }, 400],
        [{ parts: [] }, 400],
        [{ categoryIds: ["bad\u0000id"] }, 400],
        [{ parts: [{ kind: "tag", tagId: "\udfff" }] }, 400],
        [{ parts: [{ ...reference, name: "different" }] }, 400],
        [
          {
            parts: [
              { kind: "tag", name: "transient" },
              { kind: "tag", tagId: "missing" },
            ],
          },
          404,
        ],
        [{ defaultWeight: "bad" }, 400],
        [{ parts: [{ kind: "tag", tagId: "missing" }] }, 404],
      ] as const) {
        const response = await server.inject({
          method: "PATCH",
          url: `/api/cards/${card.id}`,
          payload,
        });
        expect(response.statusCode, JSON.stringify(payload)).toBe(status);
        expect(await read(server, card.id)).toEqual(card);
        expect(await list(server)).toEqual(baseline);
      }
      expect((await server.inject("/api/cards/missing")).statusCode).toBe(404);
      expect(
        (
          await server.inject({
            method: "PATCH",
            url: "/api/cards/missing",
            payload: { title: "Missing" },
          })
        ).statusCode,
      ).toBe(404);
    } finally {
      await server.close();
    }
  }));
