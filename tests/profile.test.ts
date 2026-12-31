import Database from "better-sqlite3";
import {
  chmodSync,
  existsSync,
  linkSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";

function withTemporaryDirectory(run: (directory: string) => Promise<void>) {
  const directory = mkdtempSync(join(tmpdir(), "prompt-studio-profile-"));
  return run(directory).finally(() => {
    rmSync(directory, { recursive: true, force: true });
  });
}

function migrationCount(profile: string) {
  const database = new Database(join(profile, "studio.sqlite"), {
    readonly: true,
    fileMustExist: true,
  });
  try {
    const row = database
      .prepare("SELECT COUNT(*) AS count FROM __drizzle_migrations")
      .get() as { count: number };
    return row.count;
  } finally {
    database.close();
  }
}

test("S0-3: theme choices survive restarts without duplicate migrations", () =>
  withTemporaryDirectory(async (directory) => {
    const profile = join(directory, "primary");
    const env = { PROMPT_STUDIO_PROFILE_DIR: profile };
    let server = createServer(env);
    try {
      const initial = await server.inject("/api/preferences/theme");
      expect(initial.statusCode).toBe(200);
      expect(initial.json()).toEqual({ theme: "dark" });
      const malformed = await server.inject({
        method: "PUT",
        url: "/api/preferences/theme",
        headers: { "content-type": "application/json" },
        payload: '{"theme":',
      });
      expect(malformed.statusCode).toBe(400);
    } finally {
      await server.close();
    }
    const count = migrationCount(profile);
    expect(count).toBeGreaterThan(0);

    for (const theme of ["light", "dark", "system"] as const) {
      server = createServer(env);
      try {
        const response = await server.inject({
          method: "PUT",
          url: "/api/preferences/theme",
          payload: { theme },
        });
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual({ theme });
        for (const payload of [
          { theme: "unknown" },
          { theme: null },
          { theme: 42 },
          { theme: ["light"] },
          {},
          { theme: "light", extra: true },
        ]) {
          const rejected = await server.inject({
            method: "PUT",
            url: "/api/preferences/theme",
            payload,
          });
          expect(rejected.statusCode).toBe(400);
        }
        expect((await server.inject("/api/preferences/theme")).json()).toEqual({
          theme,
        });
      } finally {
        await server.close();
      }
      server = createServer(env);
      try {
        const restored = await server.inject("/api/preferences/theme");
        expect(restored.statusCode).toBe(200);
        expect(restored.json()).toEqual({ theme });
      } finally {
        await server.close();
      }
      expect(migrationCount(profile)).toBe(count);
    }
  }));

test("S0-4: separate profiles remain isolated and invalid storage fails", () =>
  withTemporaryDirectory(async (directory) => {
    const primary = join(directory, "primary");
    const secondary = join(directory, "secondary");
    const first = createServer({ PROMPT_STUDIO_PROFILE_DIR: primary });
    try {
      const response = await first.inject({
        method: "PUT",
        url: "/api/preferences/theme",
        payload: { theme: "light" },
      });
      expect(response.statusCode).toBe(200);
    } finally {
      await first.close();
    }
    const second = createServer({ PROMPT_STUDIO_PROFILE_DIR: secondary });
    try {
      expect((await second.inject("/api/preferences/theme")).json()).toEqual({
        theme: "dark",
      });
    } finally {
      await second.close();
    }

    const blocked = join(directory, "blocked");
    writeFileSync(blocked, "synthetic fixture");
    expect(() =>
      createServer({ PROMPT_STUDIO_PROFILE_DIR: join(blocked, "profile") }),
    ).toThrow(/profile|storage|directory/i);
    expect(existsSync(join(directory, "studio.sqlite"))).toBe(false);

    const checkoutLink = join(directory, "checkout-link");
    symlinkSync(process.cwd(), checkoutLink, "junction");
    const linkedProfile = join(checkoutLink, basename(directory));
    expect(() =>
      createServer({ PROMPT_STUDIO_PROFILE_DIR: linkedProfile }),
    ).toThrow(/profile|checkout/i);
    expect(existsSync(linkedProfile)).toBe(false);
  }));

test("S0-4: the default profile uses only the supplied local app data", () =>
  withTemporaryDirectory(async (directory) => {
    const server = createServer({ LOCALAPPDATA: directory });
    try {
      expect((await server.inject("/api/preferences/theme")).json()).toEqual({
        theme: "dark",
      });
    } finally {
      await server.close();
    }
    expect(existsSync(join(directory, "PromptStudio", "studio.sqlite"))).toBe(
      true,
    );
    expect(() => createServer({})).toThrow(/profile|directory/i);
    expect(() =>
      createServer({ PROMPT_STUDIO_PROFILE_DIR: process.cwd() }),
    ).toThrow(/outside/);
    expect(() =>
      createServer({ PROMPT_STUDIO_PROFILE_DIR: "relative" }),
    ).toThrow(/absolute/);
    expect(() =>
      createServer({ LOCALAPPDATA: directory, PROMPT_STUDIO_PROFILE_DIR: "" }),
    ).toThrow(/profile|directory/i);
  }));

test.runIf(process.platform === "win32")(
  "S0-4: reject UNC and incomplete Windows roots",
  () => {
    for (const path of [
      "\\\\server",
      "\\\\server\\",
      "\\\\server\\share\\profile",
      "\\profile",
      "C:profile",
    ]) {
      expect(() => createServer({ PROMPT_STUDIO_PROFILE_DIR: path })).toThrow(
        /absolute/,
      );
    }
  },
);

test.each(["", "-wal", "-shm", "-journal"])(
  "S0-4: reject linked studio.sqlite%s before opening SQLite",
  (suffix) =>
    withTemporaryDirectory(async (directory) => {
      const source = join(directory, "fixture");
      writeFileSync(source, "unchanged");
      const file = join(directory, "studio.sqlite");
      linkSync(source, file + suffix);
      expect(() =>
        createServer({ PROMPT_STUDIO_PROFILE_DIR: directory }),
      ).toThrow(/profile/i);
      expect(readFileSync(source, "utf8")).toBe("unchanged");
      if (suffix) expect(existsSync(file)).toBe(false);
    }),
);

test("S0-4: a corrupt database is preserved and no default profile is created", () =>
  withTemporaryDirectory(async (directory) => {
    const file = join(directory, "studio.sqlite");
    writeFileSync(file, "synthetic invalid database");
    const start = () =>
      createServer({
        PROMPT_STUDIO_PROFILE_DIR: directory,
        LOCALAPPDATA: directory,
      });
    expect(start).toThrow(/Cannot open profile/);
    expect(start).not.toThrow(directory);
    expect(readFileSync(file, "utf8")).toBe("synthetic invalid database");
    expect(existsSync(join(directory, "PromptStudio"))).toBe(false);
  }));

test.runIf(process.platform === "win32")(
  "S0-4: a read-only migrated database stops startup",
  () =>
    withTemporaryDirectory(async (directory) => {
      const env = { PROMPT_STUDIO_PROFILE_DIR: directory };
      await createServer(env).close();
      const file = join(directory, "studio.sqlite");
      chmodSync(file, 0o444);
      try {
        expect(() => createServer(env)).toThrow(/writable/);
      } finally {
        chmodSync(file, 0o666);
      }
    }),
);
