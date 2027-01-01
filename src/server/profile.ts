import { catalogTags } from "./catalog-tags.js";
import { catalogLibrary } from "./catalog-library.js";
import { catalogPreferences } from "./catalog-preferences.js";
import { workspaceLayout } from "./workspace-layout.js";
import { catalogSearch } from "./catalog-search.js";
import { refreshCatalogIndex } from "./catalog-index.js";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { createHmac } from "node:crypto";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { fileURLToPath } from "node:url";
import type { Theme } from "../shared/theme.js";
import { databasePath, type ProfileEnvironment } from "./profile-path.js";
import { categoryStore } from "./categories.js";
import { tagStore } from "./tags.js";
import { trashStore } from "./trash.js";
import { bulkStore } from "./bulk.js";
import { cardStore } from "./cards.js";

const migrationsFolder = fileURLToPath(
  new URL("../../migrations/", import.meta.url),
);

export function openProfile(env: ProfileEnvironment) {
  let connection: Database.Database | undefined;
  try {
    const db = new Database(databasePath(env));
    connection = db;
    migrate(drizzle(db), { migrationsFolder });
    const read = db.prepare<[], { theme: Theme }>(
      "SELECT theme FROM preferences WHERE id = 1",
    );
    const write = db.prepare<[Theme]>(
      "UPDATE preferences SET theme = ? WHERE id = 1",
    );
    // Verify existing profiles are writable even when migrations are current.
    db.exec("BEGIN IMMEDIATE");
    db.exec("UPDATE preferences SET theme = 'dark' WHERE id = 1");
    db.exec("ROLLBACK");
    if (!read.get()) throw new Error("Missing preferences.");
    const identity = db
      .prepare<[], { secret: Buffer }>(
        "SELECT secret FROM local_instance WHERE id = 1",
      )
      .get();
    if (!identity || identity.secret.length !== 32)
      throw new Error("Missing local key.");
    db.transaction(() => refreshCatalogIndex(db))();
    const cards = cardStore(db);
    const categories = categoryStore(db);
    return {
      directory: dirname(db.name),
      search: catalogSearch(db),
      catalogTags: catalogTags(db),
      catalogLibrary: catalogLibrary(db, cards),
      catalogPreferences: catalogPreferences(db),
      workspaceLayout: workspaceLayout(db),
      categories,
      trash: trashStore(db, cards, categories),
      tags: tagStore(db),
      cards,
      bulk: bulkStore(db, cards),
      // Bind the proof to the directory as well, so a copied profile is distinct.
      proveInstance: (challenge: string) =>
        createHmac("sha256", identity.secret)
          .update(db.name)
          .update("\0")
          .update(challenge)
          .digest("hex"),
      theme: () => read.get()!.theme,
      setTheme: (theme: Theme) => {
        write.run(theme);
      },
      close: () => db.close(),
    };
  } catch {
    connection?.close();
    throw new Error(
      "Cannot open profile. Check the database and set PROMPT_STUDIO_PROFILE_DIR to an absolute, writable directory outside the checkout. On Windows use a drive letter.",
    );
  }
}
