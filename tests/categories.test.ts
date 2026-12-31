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
import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";
import type { Category } from "../src/shared/category.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));

function withProfileDirectory(run: (directory: string) => Promise<void>) {
  const directory = mkdtempSync(join(tmpdir(), "prompt-studio-categories-"));
  return run(directory).finally(() => {
    rmSync(directory, { recursive: true, force: true });
  });
}

function migrationHistory(profile: string) {
  const db = new Database(join(profile, "studio.sqlite"), {
    readonly: true,
    fileMustExist: true,
  });
  try {
    return db.prepare("SELECT * FROM __drizzle_migrations ORDER BY id").all();
  } finally {
    db.close();
  }
}

test("S1-1: upgrade an actual Stage 0 profile once and isolate profiles", () =>
  withProfileDirectory(async (directory) => {
    const oldMigrations = join(directory, "stage-0-migrations");
    mkdirSync(join(oldMigrations, "meta"), { recursive: true });
    const journal = JSON.parse(
      readFileSync(join(migrations, "meta", "_journal.json"), "utf8"),
    ) as { entries: { tag: string }[] };
    const tags = ["0000_preferences", "0001_instance"];
    const entries = journal.entries.filter((entry) => tags.includes(entry.tag));
    expect(entries.map((entry) => entry.tag)).toEqual(tags);
    writeFileSync(
      join(oldMigrations, "meta", "_journal.json"),
      JSON.stringify({ ...journal, entries }),
    );
    for (const tag of tags) {
      copyFileSync(
        join(migrations, `${tag}.sql`),
        join(oldMigrations, `${tag}.sql`),
      );
    }
    const primary = join(directory, "primary");
    mkdirSync(primary);
    const db = new Database(join(primary, "studio.sqlite"));
    try {
      migrate(drizzle(db), { migrationsFolder: oldMigrations });
      db.prepare("UPDATE preferences SET theme = ? WHERE id = 1").run("system");
    } finally {
      db.close();
    }
    const original = migrationHistory(primary);
    expect(original).toHaveLength(2);
    const env = { PROMPT_STUDIO_PROFILE_DIR: primary };
    let upgraded: unknown[] = [];
    for (let pass = 0; pass < 2; pass++) {
      const server = createServer(env);
      try {
        expect((await server.inject("/api/preferences/theme")).json()).toEqual({
          theme: "system",
        });
        const categories = await server.inject("/api/categories");
        expect(categories.statusCode).toBe(200);
        expect(categories.json()).toEqual([]);
      } finally {
        await server.close();
      }
      const history = migrationHistory(primary);
      if (pass === 0) {
        expect(history.length).toBeGreaterThan(original.length);
        expect(history.slice(0, original.length)).toEqual(original);
        upgraded = history;
      } else {
        expect(history).toEqual(upgraded);
      }
    }
    const first = createServer(env);
    try {
      expect(
        (
          await first.inject({
            method: "POST",
            url: "/api/categories",
            payload: { name: "Synthetic" },
          })
        ).statusCode,
      ).toBe(201);
    } finally {
      await first.close();
    }
    const second = createServer({
      PROMPT_STUDIO_PROFILE_DIR: join(directory, "secondary"),
    });
    try {
      expect((await second.inject("/api/preferences/theme")).json()).toEqual({
        theme: "dark",
      });
      expect((await second.inject("/api/categories")).json()).toEqual([]);
    } finally {
      await second.close();
    }
    const reopened = createServer(env);
    try {
      expect(
        (await reopened.inject("/api/categories")).json<Category[]>(),
      ).toHaveLength(1);
    } finally {
      await reopened.close();
    }
  }));

test("S1-2: category hierarchy, ordering and rejected moves survive restart", () =>
  withProfileDirectory(async (directory) => {
    const env = { PROMPT_STUDIO_PROFILE_DIR: directory };
    let server = createServer(env);
    try {
      const create = async (payload: Record<string, unknown>) => {
        const response = await server.inject({
          method: "POST",
          url: "/api/categories",
          payload,
        });
        expect(response.statusCode).toBe(201);
        return response.json<Category>();
      };
      const patch = async (id: string, payload: Record<string, unknown>) => {
        const response = await server.inject({
          method: "PATCH",
          url: `/api/categories/${id}`,
          payload,
        });
        expect(response.statusCode).toBe(200);
        return response.json<Category>();
      };
      const list = async () => {
        const response = await server.inject("/api/categories");
        expect(response.statusCode).toBe(200);
        return response.json<Category[]>();
      };
      const a = await create({
        name: "A",
        description: "Synthetic description",
        icon: "moon",
        color: "#123abc",
      });
      const b = await create({ name: "B" });
      const c = await create({ name: "C" });
      const a1 = await create({ name: "A1", parentId: a.id });
      const a2 = await create({ name: "A2", parentId: a.id });
      const leaf = await create({ name: "Leaf", parentId: a1.id });
      expect((await list()).map((item) => item.id)).toEqual([
        a.id,
        a1.id,
        leaf.id,
        a2.id,
        b.id,
        c.id,
      ]);
      await patch(a.id, { name: "Renamed" });
      await patch(a2.id, { position: 0 });
      await patch(a1.id, { parentId: b.id });
      await patch(c.id, { position: 0 });
      const expected = await list();
      expect(expected.map((item) => item.id)).toEqual([
        c.id,
        a.id,
        a2.id,
        b.id,
        a1.id,
        leaf.id,
      ]);
      expect(expected.map((item) => item.position)).toEqual([0, 1, 0, 2, 0, 0]);
      expect(expected.find((item) => item.id === a.id)).toMatchObject({
        name: "Renamed",
        description: "Synthetic description",
        icon: "moon",
        color: "#123abc",
        parentId: null,
      });
      expect(expected.find((item) => item.id === a1.id)).toMatchObject({
        parentId: b.id,
      });
      for (const [method, url, payload, status] of [
        ["POST", "/api/categories", { name: "  " }, 400],
        ["POST", "/api/categories", { name: "\u0000bad" }, 400],
        ["POST", "/api/categories", { name: "\ud800" }, 400],
        ["PATCH", `/api/categories/${a.id}`, { description: "\udfff" }, 400],
        ["POST", "/api/categories", { name: "Duplicate", id: a.id }, 400],
        ["PATCH", `/api/categories/${a.id}`, {}, 400],
        ["PATCH", `/api/categories/${a.id}`, { id: b.id }, 400],
        [
          "PATCH",
          `/api/categories/${a.id}`,
          { icon: "https://example.invalid" },
          400,
        ],
        ["PATCH", `/api/categories/${a.id}`, { color: "blue" }, 400],
        [
          "POST",
          "/api/categories",
          { name: "Missing", parentId: "missing" },
          404,
        ],
        ["PATCH", `/api/categories/${a.id}`, { name: "" }, 400],
        ["PATCH", `/api/categories/${a.id}`, { parentId: a.id }, 409],
        ["PATCH", `/api/categories/${b.id}`, { parentId: leaf.id }, 409],
        ["PATCH", `/api/categories/${a.id}`, { parentId: "missing" }, 404],
        ["PATCH", "/api/categories/missing", { name: "Missing" }, 404],
        ["PATCH", `/api/categories/${a.id}`, { position: -1 }, 400],
        ["PATCH", `/api/categories/${a.id}`, { position: 100 }, 400],
        ["PATCH", `/api/categories/${a.id}`, { position: 0.5 }, 400],
      ] as const) {
        const response = await server.inject({ method, url, payload });
        expect(
          response.statusCode,
          `${method} ${url} ${JSON.stringify(payload)}`,
        ).toBe(status);
        expect(await list()).toEqual(expected);
      }
      await server.close();
      server = createServer(env);
      expect(await list()).toEqual(expected);
    } finally {
      await server.close();
    }
  }));

test("S1-2: insertion and reparenting use final sibling positions", () =>
  withProfileDirectory(async (directory) => {
    const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
    try {
      const create = async (payload: Record<string, unknown>) => {
        const response = await server.inject({
          method: "POST",
          url: "/api/categories",
          payload,
        });
        expect(response.statusCode).toBe(201);
        return response.json<Category>();
      };
      const root = await create({ name: "Root" });
      const first = await create({
        name: "First",
        parentId: root.id,
        icon: "moon",
      });
      const last = await create({ name: "Last", parentId: root.id });
      const middle = await create({
        name: "Middle",
        parentId: root.id,
        position: 1,
      });
      const other = await create({ name: "Other" });
      const moved = await server.inject({
        method: "PATCH",
        url: `/api/categories/${other.id}`,
        payload: { parentId: root.id, position: 1 },
      });
      expect(moved.statusCode).toBe(200);
      const cleared = await server.inject({
        method: "PATCH",
        url: `/api/categories/${first.id}`,
        payload: { icon: null },
      });
      expect(cleared.statusCode).toBe(200);
      const response = await server.inject("/api/categories");
      expect(response.statusCode).toBe(200);
      const categories = response.json<Category[]>();
      expect(categories.map(({ id, position }) => [id, position])).toEqual([
        [root.id, 0],
        [first.id, 0],
        [other.id, 1],
        [middle.id, 2],
        [last.id, 3],
      ]);
      expect(categories[1]?.icon).toBeNull();
      const invalid = await server.inject({
        method: "POST",
        url: "/api/categories",
        payload: { name: "Invalid", parentId: root.id, position: 5 },
      });
      expect(invalid.statusCode).toBe(400);
      expect((await server.inject("/api/categories")).json()).toEqual(
        categories,
      );
    } finally {
      await server.close();
    }
  }));
