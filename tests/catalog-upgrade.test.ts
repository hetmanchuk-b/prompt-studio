import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";
import type { Card } from "../src/shared/card.js";
import type { Tag } from "../src/shared/tag.js";
import type { TrashEntry } from "../src/shared/trash.js";
import { defaultWorkspaceLayout } from "../src/shared/workspace-layout.js";
import { defaultCatalogPreferences } from "../src/shared/catalog-preferences.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));

function olderMigrations(directory: string, end: 6 | 8 | 10 = 6) {
  const folder = join(directory, "older-migrations");
  mkdirSync(join(folder, "meta"), { recursive: true });
  const journal = JSON.parse(
    readFileSync(join(migrations, "meta", "_journal.json"), "utf8"),
  ) as { entries: { idx: number; tag: string }[] };
  const entries = journal.entries.filter(({ idx }) => idx <= end);
  expect(entries.map(({ tag }) => tag)).toEqual([
    "0000_preferences",
    "0001_instance",
    "0002_categories",
    "0003_cards",
    "0004_previews",
    "0005_discovery",
    "0006_trash",
    ...(end >= 8 ? ["0007_catalog", "0008_catalog_notices"] : []),
    ...(end === 10 ? ["0009_catalog_search", "0010_catalog_preferences"] : []),
  ]);
  writeFileSync(
    join(folder, "meta", "_journal.json"),
    JSON.stringify({ ...journal, entries }),
  );
  for (const { tag } of entries) {
    copyFileSync(join(migrations, `${tag}.sql`), join(folder, `${tag}.sql`));
  }
  return folder;
}

test("S3-2: adding layout preferences preserves existing preferences and migration history", async () => {
  const profile = mkdtempSync(join(tmpdir(), "studio-layout-upgrade-"));
  const env = { PROMPT_STUDIO_PROFILE_DIR: profile };
  const savedCatalog = { ...defaultCatalogPreferences, hidden: true };
  try {
    const db = new Database(join(profile, "studio.sqlite"));
    let original: unknown[];
    try {
      migrate(drizzle(db), { migrationsFolder: olderMigrations(profile, 10) });
      db.exec("UPDATE preferences SET theme='light' WHERE id=1");
      db.prepare("INSERT INTO catalog_preferences VALUES(1,?)").run(
        JSON.stringify(savedCatalog),
      );
      original = db
        .prepare("SELECT * FROM __drizzle_migrations ORDER BY id")
        .all();
      expect(original).toHaveLength(11);
    } finally {
      db.close();
    }
    let upgraded: unknown[] | undefined;
    for (let pass = 0; pass < 2; pass++) {
      const server = createServer(env);
      try {
        expect(
          (await server.inject("/api/preferences/workspace-layout")).json(),
        ).toEqual(defaultWorkspaceLayout);
        expect((await server.inject("/api/preferences/theme")).json()).toEqual({
          theme: "light",
        });
        expect(
          (await server.inject("/api/preferences/catalog")).json(),
        ).toEqual(savedCatalog);
      } finally {
        await server.close();
      }
      const check = new Database(join(profile, "studio.sqlite"), {
        readonly: true,
      });
      try {
        const history = check
          .prepare("SELECT * FROM __drizzle_migrations ORDER BY id")
          .all();
        expect(history.slice(0, 11)).toEqual(original);
        expect(history).toHaveLength(12);
        if (upgraded) expect(history).toEqual(upgraded);
        upgraded = history;
      } finally {
        check.close();
      }
    }
  } finally {
    rmSync(profile, { recursive: true, force: true });
  }
});

test("S2-4: upgrading 2.3 indexes existing imported and user aliases exactly once", async () => {
  const profile = mkdtempSync(join(tmpdir(), "catalog-23-upgrade-"));
  try {
    const db = new Database(join(profile, "studio.sqlite"));
    try {
      migrate(drizzle(db), { migrationsFolder: olderMigrations(profile, 8) });
      db.exec(`
        INSERT INTO catalog_sources VALUES(1,'fixture','v1',NULL);
        INSERT INTO catalog_tags(id,source_id,name,category) VALUES('stable',1,'frost_lake',0);
        INSERT INTO catalog_aliases VALUES(1,'source',0,'winter'),(1,'user',0,'озеро');
      `);
    } finally {
      db.close();
    }
    for (let i = 0; i < 2; i++) {
      const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: profile });
      try {
        const response = await server.inject({
          method: "POST",
          url: "/api/catalog/search",
          payload: { query: "ОЗЕРО win" },
        });
        expect(response.json().items).toMatchObject([
          { id: "stable", name: "frost_lake" },
        ]);
      } finally {
        await server.close();
      }
      const check = new Database(join(profile, "studio.sqlite"), {
        readonly: true,
      });
      try {
        expect(
          check
            .prepare("SELECT version FROM catalog_search_version")
            .pluck()
            .get(),
        ).toBe(1);
        expect(
          check.prepare("SELECT * FROM catalog_search_pending").all(),
        ).toEqual([]);
      } finally {
        check.close();
      }
    }
  } finally {
    rmSync(profile, { recursive: true, force: true });
  }
});

// Select the Stage 1 columns explicitly so added catalog columns do not affect
// the comparison of existing personal data.
function snapshot(profile: string) {
  const db = new Database(join(profile, "studio.sqlite"), {
    readonly: true,
    fileMustExist: true,
  });
  try {
    const queries = {
      preferences: "SELECT id, theme FROM preferences ORDER BY id",
      categories:
        "SELECT id, name, description, icon, color, parent_id, position FROM categories ORDER BY id",
      cards:
        "SELECT id, title, description, notes, default_weight, created_at, updated_at, favorite FROM cards ORDER BY id",
      tags: "SELECT id, name FROM tags ORDER BY id",
      parts:
        "SELECT card_id, position, tag_id, literal, weight FROM card_parts ORDER BY card_id, position",
      memberships:
        "SELECT card_id, category_id, membership_order, position FROM card_categories ORDER BY card_id, category_id",
      previews:
        "SELECT id, card_id, image, thumbnail FROM card_previews ORDER BY id",
      cardAliases:
        "SELECT card_id, position, alias FROM card_aliases ORDER BY card_id, position",
      tagAliases:
        "SELECT tag_id, position, alias FROM tag_aliases ORDER BY tag_id, position",
      relations:
        "SELECT source_id, target_id, type FROM tag_relations ORDER BY source_id, target_id",
      trash:
        "SELECT id, title, deleted_at, categories FROM trash_entries ORDER BY id",
      trashCards: "SELECT card_id, entry_id FROM trash_cards ORDER BY card_id",
      suspended:
        "SELECT card_id, category_id, membership_order, position FROM suspended_memberships ORDER BY card_id, category_id",
      history: "SELECT * FROM __drizzle_migrations ORDER BY id",
    };
    return Object.fromEntries(
      Object.entries(queries).map(([key, sql]) => [key, db.prepare(sql).all()]),
    );
  } finally {
    db.close();
  }
}

function checkCatalog(profile: string) {
  const db = new Database(join(profile, "studio.sqlite"), {
    readonly: true,
    fileMustExist: true,
  });
  try {
    expect(
      db.prepare("SELECT count(*) AS count FROM catalog_tags").get(),
    ).toEqual({
      count: 0,
    });
    expect(db.pragma("foreign_key_check")).toEqual([]);
  } finally {
    db.close();
  }
}

test("S2-1: Stage 1 personal data survives repeated upgrade and profiles remain isolated", async () => {
  const directory = mkdtempSync(
    join(tmpdir(), "prompt-studio-catalog-upgrade-"),
  );
  try {
    const primary = join(directory, "primary");
    mkdirSync(primary);
    const oldMigrations = olderMigrations(directory);
    const image = await sharp({
      create: { width: 2, height: 2, channels: 3, background: "#123456" },
    })
      .png()
      .toBuffer();
    const thumbnail = await sharp(image).webp().toBuffer();
    const db = new Database(join(primary, "studio.sqlite"));
    try {
      migrate(drizzle(db), { migrationsFolder: oldMigrations });
      db.pragma("foreign_keys = ON");
      db.exec(`
        UPDATE preferences SET theme = 'system' WHERE id = 1;
        INSERT INTO categories (id, name, parent_id, position) VALUES
          ('category-a', 'Synthetic A', NULL, 0),
          ('category-b', 'Synthetic B', 'category-a', 0);
        INSERT INTO cards (id, title, description, notes, default_weight, created_at, updated_at, favorite) VALUES
          ('card-a', 'Synthetic card', 'Description', 'Notes', 1.2, '2025-01-01T00:00:00Z', '2025-01-02T00:00:00Z', 1),
          ('card-trash', 'Synthetic deleted', NULL, NULL, NULL, '2025-01-01T00:00:00Z', '2025-01-02T00:00:00Z', 0);
        INSERT INTO tags (id, name) VALUES ('tag-a', 'fog'), ('tag-b', 'mist');
        INSERT INTO card_parts (card_id, position, tag_id, literal, weight) VALUES
          ('card-a', 0, 'tag-a', NULL, NULL),
          ('card-a', 1, NULL, ', then ', NULL),
          ('card-a', 2, 'tag-b', NULL, 0.8),
          ('card-a', 3, 'tag-a', NULL, 1.1),
          ('card-trash', 0, 'tag-a', NULL, NULL);
        INSERT INTO card_categories VALUES
          ('card-a', 'category-a', 0, 0), ('card-a', 'category-b', 1, 0);
        INSERT INTO card_aliases VALUES ('card-a', 0, 'Card alias');
        INSERT INTO tag_aliases VALUES ('tag-a', 0, 'Fog alias');
        INSERT INTO tag_relations VALUES ('tag-a', 'tag-b', 'related');
        INSERT INTO trash_entries VALUES ('trash-a', 'Synthetic deleted', '2025-01-03T00:00:00Z', '[]');
        INSERT INTO trash_cards VALUES ('card-trash', 'trash-a');
        INSERT INTO suspended_memberships VALUES ('card-trash', 'category-b', 0, 1);
      `);
      db.prepare("INSERT INTO card_previews VALUES (?, ?, ?, ?)").run(
        "preview-a",
        "card-a",
        image,
        thumbnail,
      );
    } finally {
      db.close();
    }
    const original = snapshot(primary);
    expect(original.history).toHaveLength(7);
    let upgraded: ReturnType<typeof snapshot> | undefined;
    for (let pass = 0; pass < 2; pass++) {
      const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: primary });
      try {
        const cards = await server.inject("/api/cards");
        expect(cards.statusCode).toBe(200);
        const active = cards.json<Card[]>();
        expect(active).toHaveLength(1);
        expect(active[0]).toMatchObject({
          id: "card-a",
          title: "Synthetic card",
          favorite: true,
          aliases: ["Card alias"],
          previewId: "preview-a",
          categoryIds: ["category-a", "category-b"],
          parts: [
            { kind: "tag", tagId: "tag-a", name: "fog", weight: null },
            { kind: "text", text: ", then " },
            { kind: "tag", tagId: "tag-b", name: "mist", weight: 0.8 },
            { kind: "tag", tagId: "tag-a", name: "fog", weight: 1.1 },
          ],
        });
        const tags = await server.inject("/api/tags");
        expect(tags.statusCode).toBe(200);
        expect(tags.json<Tag[]>()).toContainEqual(
          expect.objectContaining({
            id: "tag-a",
            aliases: ["Fog alias"],
            relations: [{ tagId: "tag-b", type: "related" }],
          }),
        );
        const trash = await server.inject("/api/trash");
        expect(trash.statusCode).toBe(200);
        expect(trash.json<TrashEntry[]>()).toContainEqual(
          expect.objectContaining({
            id: "trash-a",
            title: "Synthetic deleted",
            kind: "card",
          }),
        );
        for (const [suffix, expected] of [
          ["", image],
          ["/thumbnail", thumbnail],
        ] as const) {
          const preview = await server.inject(
            `/api/previews/preview-a${suffix}`,
          );
          expect(preview.statusCode).toBe(200);
          expect(preview.rawPayload).toEqual(expected);
        }
      } finally {
        await server.close();
      }
      const current = snapshot(primary);
      expect({ ...current, history: original.history }).toEqual(original);
      expect(current.history?.slice(0, 7)).toEqual(original.history);
      expect(current.history?.length).toBeGreaterThan(7);
      if (upgraded) expect(current).toEqual(upgraded);
      upgraded = current;
      checkCatalog(primary);
    }
    const secondary = join(directory, "secondary");
    const empty = createServer({ PROMPT_STUDIO_PROFILE_DIR: secondary });
    try {
      for (const path of [
        "/api/cards",
        "/api/tags",
        "/api/categories",
        "/api/trash",
      ]) {
        const response = await empty.inject(path);
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual([]);
      }
      expect((await empty.inject("/api/preferences/theme")).json()).toEqual({
        theme: "dark",
      });
    } finally {
      await empty.close();
    }
    checkCatalog(secondary);
    expect(snapshot(primary)).toEqual(upgraded);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
