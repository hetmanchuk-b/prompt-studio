import Database from "better-sqlite3";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const migrationsFolder = fileURLToPath(
  new URL("./fixtures/sqlite-migrations", import.meta.url),
);

test("S0-8: the SQLite driver supports Drizzle migrations and FTS5", () => {
  const directory = mkdtempSync(join(tmpdir(), "prompt-studio-sqlite-"));

  try {
    const sqlite = new Database(join(directory, "test.sqlite"));

    try {
      const db = drizzle(sqlite);
      migrate(db, { migrationsFolder });

      db.run(sql`
        INSERT INTO search_entries (content)
        VALUES (${"blue nebula"}), (${"green forest"})
      `);

      expect(
        db.all<{ content: string }>(sql`
          SELECT content FROM search_entries WHERE search_entries MATCH ${"nebula"}
        `),
      ).toEqual([{ content: "blue nebula" }]);
    } finally {
      sqlite.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
