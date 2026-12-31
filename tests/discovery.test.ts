import Database from "better-sqlite3";
import { cardStore } from "../src/server/cards.js";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { filterCards } from "../src/client/library/tree.js";
import { createServer } from "../src/server/app.js";
import type { Card } from "../src/shared/card.js";
import type { Tag } from "../src/shared/tag.js";

type Server = ReturnType<typeof createServer>;

test("S1-7: discovery migration preserves 1.4 cards, tag IDs and managed media", () => {
  const db = new Database(":memory:");
  const apply = (name: string) =>
    db.exec(
      readFileSync(
        new URL("../migrations/" + name + ".sql", import.meta.url),
        "utf8",
      ),
    );
  try {
    for (const name of ["0002_categories", "0003_cards", "0004_previews"])
      apply(name);
    db.exec(`
    INSERT INTO cards(id,title,created_at,updated_at) VALUES ('c','Sky','before','before');
    INSERT INTO tags VALUES ('t','fog');
    INSERT INTO card_parts(card_id,position,tag_id) VALUES ('c',0,'t');
    INSERT INTO card_previews VALUES ('p','c',x'1234',x'5678');
   `);
    apply("0005_discovery");
    apply("0006_trash");
    const store = cardStore(db);
    expect(store.get("c")).toMatchObject({
      title: "Sky",
      favorite: false,
      aliases: [],
      updatedAt: "before",
      previewId: "p",
      parts: [{ tagId: "t", name: "fog" }],
    });
    store.update("c", { favorite: true, aliases: ["Mist"] });
    expect(store.preview("p", false)).toEqual(Buffer.from([0x12, 0x34]));
    expect(store.preview("p", true)).toEqual(Buffer.from([0x56, 0x78]));
    expect(db.pragma("foreign_key_check")).toEqual([]);
  } finally {
    db.close();
  }
});

function withProfile(run: (directory: string) => Promise<void>) {
  const directory = mkdtempSync(join(tmpdir(), "prompt-studio-discovery-"));
  return run(directory).finally(() => {
    rmSync(directory, { recursive: true, force: true });
  });
}

async function request<T>(
  server: Server,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  status: number,
  payload?: Record<string, unknown>,
) {
  const response = await server.inject({
    method,
    url,
    ...(payload === undefined ? {} : { payload }),
  });
  expect(response.statusCode, `${method} ${url}: ${response.body}`).toBe(
    status,
  );
  return status >= 400 ? undefined : response.json<T>();
}

async function createCard(server: Server, title: string, name: string) {
  const card = await request<Card>(server, "POST", "/api/cards", 201, {
    title,
    parts: [{ kind: "tag", name }],
  });
  if (!card || card.parts[0]?.kind !== "tag") throw new Error("Expected tag");
  return { card, tagId: card.parts[0].tagId };
}

test("S1-7: card aliases and favorites survive partial edits and restart", () =>
  withProfile(async (directory) => {
    const env = { PROMPT_STUDIO_PROFILE_DIR: directory };
    let server = createServer(env);
    try {
      const { card } = await createCard(server, "Synthetic card", "fog");
      expect(card).toMatchObject({ aliases: [], favorite: false });
      await createCard(server, "Another card", "fog");
      vi.setSystemTime(new Date(Date.now() + 60000));
      const saved = await request<Card>(
        server,
        "PATCH",
        `/api/cards/${card.id}`,
        200,
        {
          aliases: ["  Mist  ", "Туман"],
          favorite: true,
        },
      );
      expect(saved).toMatchObject({
        aliases: ["Mist", "Туман"],
        favorite: true,
      });
      const renamed = await request<Card>(
        server,
        "PATCH",
        `/api/cards/${card.id}`,
        200,
        {
          title: "Renamed",
        },
      );
      expect(renamed).toMatchObject({
        title: "Renamed",
        aliases: ["Mist", "Туман"],
        favorite: true,
      });
      const tags = await request<Tag[]>(server, "GET", "/api/tags", 200);
      for (const aliases of [
        [""],
        ["  "],
        ["a\u0000b"],
        ["\ud800"],
        ["Mist", " mist "],
        [1],
        null,
      ]) {
        await request(server, "PATCH", `/api/cards/${card.id}`, 400, {
          title: "Must roll back",
          parts: [{ kind: "tag", name: "temporary" }],
          aliases,
        });
        expect(
          await request(server, "GET", `/api/cards/${card.id}`, 200),
        ).toEqual(renamed);
        expect(await request(server, "GET", "/api/tags", 200)).toEqual(tags);
      }
      await request(server, "PATCH", `/api/cards/${card.id}`, 400, {
        favorite: "true",
      });
      await server.close();
      server = createServer(env);
      const reopened = (await request<Card[]>(
        server,
        "GET",
        "/api/cards",
        200,
      ))!;
      expect(filterCards(reopened, [], "recent", false)[0]).toEqual(renamed);
      expect(filterCards(reopened, [], "favorites", false)).toEqual([renamed]);
      expect(
        await request(server, "GET", `/api/cards/${card.id}`, 200),
      ).toEqual(renamed);
      const cleared = await request<Card>(
        server,
        "PATCH",
        `/api/cards/${card.id}`,
        200,
        {
          aliases: [],
          favorite: false,
        },
      );
      expect(cleared).toMatchObject({ aliases: [], favorite: false });
    } finally {
      vi.useRealTimers();
      await server.close();
    }
  }));

test("S1-7: tag aliases and symmetric relations validate and persist", () =>
  withProfile(async (directory) => {
    const env = { PROMPT_STUDIO_PROFILE_DIR: directory };
    let server = createServer(env);
    try {
      const a = (await createCard(server, "A", "fog")).tagId;
      const b = (await createCard(server, "B", "mist")).tagId;
      const c = (await createCard(server, "C", "sun")).tagId;
      const path = `/api/tags/${a}`;
      const alias = await request<Tag>(server, "PATCH", path, 200, {
        aliases: [" Haze "],
      });
      expect(alias).toMatchObject({
        id: a,
        name: "fog",
        aliases: ["Haze"],
        relations: [],
      });
      const linked = await request<Tag>(
        server,
        "POST",
        `${path}/relations`,
        201,
        {
          tagId: b,
          type: "related",
        },
      );
      expect(linked?.relations).toEqual([{ tagId: b, type: "related" }]);
      const incompatible = await request<Tag>(
        server,
        "POST",
        `${path}/relations`,
        201,
        {
          tagId: c,
          type: "incompatible",
        },
      );
      expect(incompatible?.relations).toEqual(
        expect.arrayContaining([
          { tagId: b, type: "related" },
          { tagId: c, type: "incompatible" },
        ]),
      );
      const baseline = await request<Tag[]>(server, "GET", "/api/tags", 200);
      expect(baseline?.find((tag) => tag.id === b)?.relations).toEqual([
        { tagId: a, type: "related" },
      ]);
      expect(baseline?.find((tag) => tag.id === c)?.relations).toEqual([
        { tagId: a, type: "incompatible" },
      ]);
      for (const [url, payload] of [
        [`${path}/relations`, { tagId: a, type: "related" }],
        [`${path}/relations`, { tagId: b, type: "related" }],
        [`/api/tags/${b}/relations`, { tagId: a, type: "related" }],
        [`/api/tags/${b}/relations`, { tagId: a, type: "incompatible" }],
        [`${path}/relations`, { tagId: c, type: "unknown" }],
      ] as const) {
        await request(server, "POST", url, 400, payload);
        expect(await request(server, "GET", "/api/tags", 200)).toEqual(
          baseline,
        );
      }
      for (const aliases of [
        [" "],
        ["a\u0000b"],
        ["\udfff"],
        ["Haze", "haze"],
      ]) {
        await request(server, "PATCH", path, 400, { aliases });
        expect(await request(server, "GET", "/api/tags", 200)).toEqual(
          baseline,
        );
      }
      await request(server, "PATCH", "/api/tags/missing", 404, { aliases: [] });
      await request(server, "POST", `${path}/relations`, 404, {
        tagId: "missing",
        type: "related",
      });
      await server.close();
      server = createServer(env);
      expect(await request(server, "GET", "/api/tags", 200)).toEqual(baseline);
      const removed = await request<Tag>(
        server,
        "DELETE",
        `/api/tags/${b}/relations/${a}`,
        200,
      );
      expect(removed?.relations).toEqual([]);
      const after = await request<Tag[]>(server, "GET", "/api/tags", 200);
      expect(after?.find((tag) => tag.id === a)?.relations).toEqual([
        { tagId: c, type: "incompatible" },
      ]);
      expect(after?.find((tag) => tag.id === a)?.aliases).toEqual(["Haze"]);
    } finally {
      await server.close();
    }
  }));
