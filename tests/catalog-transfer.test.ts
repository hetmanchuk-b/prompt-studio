import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";
import type { Card } from "../src/shared/card.js";
import type { TransferTag } from "../src/shared/catalog-transfer.js";

type Server = ReturnType<typeof createServer>;
const path = "/api/catalog/library";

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
  const profile = mkdtempSync(join(tmpdir(), "studio-catalog-library-"));
  const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: profile });
  try {
    await server.ready();
    database(profile, (db) =>
      db.exec(`
      INSERT INTO catalog_sources(id,source_key,revision) VALUES(1,'synthetic','v1');
      INSERT INTO catalog_tags(tag_key,id,source_id,name,category) VALUES
        (1,'a',1,'canonical_a',0),
        (2,'b',1,'exact_b',0),
        (3,'c',1,'alias_c',0),
        (4,'d',1,'new_d',0),
        (5,'e',1,'new_e',0),
        (6,'manual',NULL,'new_d',0);
      INSERT INTO tags VALUES('old_a','retained_a'),('old_b','exact_b'),('old_c','other_c');
      INSERT INTO tag_aliases VALUES('old_c',0,'alias_c');
      INSERT INTO catalog_personal(tag_key,library_tag_id,notes) VALUES(1,'old_a','retained note');
      INSERT INTO cards(id,title,created_at,updated_at) VALUES
        ('card_a','A','2026-01-01','2026-01-01'),
        ('card_b','B','2026-01-01','2026-01-01'),
        ('deleted','Deleted','2026-01-01','2026-01-01');
      INSERT INTO card_parts VALUES
        ('card_a',0,'old_a',NULL,NULL),('card_b',0,'old_b',NULL,NULL),
        ('deleted',0,'old_b',NULL,NULL);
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

function post(server: Server, payload: object, suffix = "") {
  return server.inject({ method: "POST", url: path + suffix, payload });
}

async function review(server: Server, ids: string[]) {
  const response = await post(server, { ids }, "/review");
  expect(response.statusCode).toBe(200);
  return response.json<TransferTag[]>();
}

function selections(tags: TransferTag[]) {
  return tags.map(({ id, name, cards }) => ({
    id,
    name,
    cardIds: cards.map((card) => card.id),
  }));
}

function snapshot(profile: string) {
  return database(profile, (db) => [
    ...[
      "cards",
      "tags",
      "card_parts",
      "card_categories",
      "catalog_personal",
    ].map((table) => db.prepare("SELECT * FROM " + table).all()),
  ]);
}

test("S2-7: review is read-only, handles exact identities and saves five ordered cards", async () => {
  await fixture(async (server, profile) => {
    const initial = snapshot(profile);
    const tags = await review(server, ["e", "b", "a", "d", "c"]);
    expect(tags).toEqual([
      {
        id: "e",
        name: "new_e",
        canonicalName: "new_e",
        source: "synthetic",
        cards: [],
      },
      {
        id: "b",
        name: "exact_b",
        canonicalName: "exact_b",
        source: "synthetic",
        cards: [{ id: "card_b", title: "B" }],
      },
      {
        id: "a",
        name: "retained_a",
        canonicalName: "canonical_a",
        source: "synthetic",
        cards: [{ id: "card_a", title: "A" }],
      },
      {
        id: "d",
        name: "new_d",
        canonicalName: "new_d",
        source: "synthetic",
        cards: [],
      },
      {
        id: "c",
        name: "alias_c",
        canonicalName: "alias_c",
        source: "synthetic",
        cards: [],
      },
    ]);
    expect(snapshot(profile)).toEqual(initial);
    expect(
      (
        await post(server, {
          tags: selections(tags),
          categoryIds: [],
          allowDuplicates: false,
        })
      ).statusCode,
    ).toBe(409);
    expect(snapshot(profile)).toEqual(initial);
    const category = await server.inject({
      method: "POST",
      url: "/api/categories",
      payload: { name: "Synthetic category" },
    });
    expect(category.statusCode).toBe(201);
    const categoryId = category.json<{ id: string }>().id;
    const response = await post(server, {
      tags: selections(tags),
      categoryIds: [categoryId],
      allowDuplicates: true,
    });
    expect(response.statusCode).toBe(201);
    const cards = response.json<Card[]>();
    expect(cards.map(({ title }) => title)).toEqual(
      tags.map(({ name }) => name),
    );
    expect(cards.map(({ categoryIds }) => categoryIds)).toEqual(
      tags.map(() => [categoryId]),
    );
    expect(
      cards.map(({ categoryPositions }) => categoryPositions[categoryId]),
    ).toEqual([0, 1, 2, 3, 4]);
    expect(cards[2]!.parts[0]).toMatchObject({
      tagId: "old_a",
      name: "retained_a",
    });
    expect(cards[1]!.parts[0]).toMatchObject({
      tagId: "old_b",
      name: "exact_b",
    });
    expect(cards[4]!.parts[0]).not.toMatchObject({ tagId: "old_c" });
    expect((await review(server, ["c"]))[0]!.cards).toEqual([
      { id: cards[4]!.id, title: "alias_c" },
    ]);
    expect(
      database(profile, (db) =>
        db
          .prepare("SELECT notes FROM catalog_personal WHERE tag_key=1")
          .pluck()
          .get(),
      ),
    ).toBe("retained note");
    expect(
      (
        await post(server, {
          tags: selections(tags),
          categoryIds: [],
          allowDuplicates: false,
        })
      ).statusCode,
    ).toBe(409);
  });
});

test("S2-7: confirming existing cards does not approve concurrent duplicates", async () => {
  await fixture(async (server, profile) => {
    const tags = selections(await review(server, ["a", "e"]));
    expect(
      (
        await post(server, {
          tags: [tags[1]],
          allowDuplicates: false,
          categoryIds: [],
        })
      ).statusCode,
    ).toBe(201);
    const initial = snapshot(profile);
    expect(
      (await post(server, { tags, allowDuplicates: true, categoryIds: [] }))
        .statusCode,
    ).toBe(409);
    expect(snapshot(profile)).toEqual(initial);
  });
});

test("S2-7: edited preset keeps only retained origins and normal card behavior", async () => {
  await fixture(async (server, profile) => {
    const tags = selections(await review(server, ["a", "b", "c", "d", "e"]));
    const input = {
      tags,
      allowDuplicates: true,
      preset: {
        title: "Ordered preset",
        defaultWeight: 1.2,
        aliases: ["synonym"],
        parts: [
          { kind: "tag", name: "new_e", weight: 0.9 },
          { kind: "text", text: ", literal\n" },
          { kind: "tag", name: "retained_a" },
          { kind: "tag", name: "new_e" },
          { kind: "tag", name: "modified_c" },
        ],
      },
      origins: ["e", null, "a", "e", null],
    };
    const initial = snapshot(profile);
    expect(
      (await post(server, { ...input, allowDuplicates: false })).statusCode,
    ).toBe(409);
    expect(
      (await post(server, { ...input, origins: ["b", null, "a", "e", null] }))
        .statusCode,
    ).toBe(400);
    expect((await post(server, { ...input, origins: ["e"] })).statusCode).toBe(
      400,
    );
    expect(
      (
        await post(server, {
          ...input,
          preset: { ...input.preset, preview: "invalid" },
        })
      ).statusCode,
    ).toBe(400);
    expect(snapshot(profile)).toEqual(initial);
    const response = await post(server, input);
    expect(response.statusCode).toBe(201);
    const [card] = response.json<Card[]>();
    expect(card).toMatchObject({
      title: "Ordered preset",
      aliases: ["synonym"],
      parts: [
        { kind: "tag", name: "new_e", effectiveWeight: 0.9 },
        { kind: "text", text: ", literal\n" },
        {
          kind: "tag",
          tagId: "old_a",
          name: "retained_a",
          effectiveWeight: 1.2,
        },
        { kind: "tag", name: "new_e", effectiveWeight: 1.2 },
        { kind: "tag", name: "modified_c" },
      ],
    });
    const links = database(profile, (db) =>
      db
        .prepare(
          "SELECT tag_key FROM catalog_personal WHERE library_tag_id IS NOT NULL ORDER BY tag_key",
        )
        .pluck()
        .all(),
    );
    expect(links).toEqual([1, 5]);
    expect(card!.parts[0]).toMatchObject({
      tagId: (card!.parts[3] as { tagId: string }).tagId,
    });
  });
});

test("S2-7: reject stale selections and duplicate identities, roll back a partial batch and retry", async () => {
  await fixture(async (server, profile) => {
    const tags = selections(await review(server, ["d", "e"]));
    const input = { tags, categoryIds: [], allowDuplicates: false };
    expect(
      (await post(server, { ids: ["d", "d"] }, "/review")).statusCode,
    ).toBe(400);
    expect(
      (await post(server, { ids: ["missing"] }, "/review")).statusCode,
    ).toBe(404);
    expect(
      (await post(server, { ...input, tags: [tags[0], tags[0]] })).statusCode,
    ).toBe(400);
    expect(
      (
        await post(server, {
          ...input,
          tags: [tags[0], { id: "e", name: "stale", cardIds: [] }],
        })
      ).statusCode,
    ).toBe(409);
    const sameName = selections(await review(server, ["d", "manual"]));
    expect((await post(server, { ...input, tags: sameName })).statusCode).toBe(
      409,
    );
    const initial = snapshot(profile);
    database(profile, (db) =>
      db.exec(`
      CREATE TRIGGER reject_second BEFORE INSERT ON catalog_personal
      WHEN NEW.tag_key=5 BEGIN SELECT RAISE(ABORT,'synthetic failure'); END;
    `),
    );
    expect((await post(server, input)).statusCode).toBe(500);
    expect(snapshot(profile)).toEqual(initial);
    database(profile, (db) => db.exec("DROP TRIGGER reject_second"));
    expect(
      (await post(server, { ...input, categoryIds: ["missing"] })).statusCode,
    ).toBe(404);
    expect(snapshot(profile)).toEqual(initial);
    expect((await post(server, input)).statusCode).toBe(201);
    expect((await post(server, input)).statusCode).toBe(409);
  });
});
