import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import {
  catalogCategories,
  defaultCatalogPreferences,
  type CatalogPreferences,
} from "../shared/catalog-preferences.js";

export function catalogPreferences(db: Database.Database) {
  const read = db
    .prepare<[], string>("SELECT settings FROM catalog_preferences WHERE id=1")
    .pluck();
  const save = db.prepare(
    "INSERT INTO catalog_preferences(id,settings) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET settings=excluded.settings",
  );
  return {
    read(): CatalogPreferences {
      const value = read.get();
      return value ? JSON.parse(value) : defaultCatalogPreferences;
    },
    save(value: CatalogPreferences) {
      save.run(JSON.stringify(value));
    },
  };
}

export function catalogPreferenceRoutes(
  server: FastifyInstance,
  store: ReturnType<typeof catalogPreferences>,
) {
  const path = "/api/preferences/catalog";
  const count = {
    type: "integer",
    nullable: true,
    minimum: 0,
    maximum: Number.MAX_SAFE_INTEGER,
  };
  const flag = { type: "boolean" };
  server.get(path, () => store.read());
  server.put<{ Body: CatalogPreferences }>(
    path,
    {
      schema: {
        body: {
          type: "object",
          required: Object.keys(defaultCatalogPreferences),
          additionalProperties: false,
          properties: {
            categories: {
              type: "array",
              uniqueItems: true,
              maxItems: catalogCategories.length,
              items: { type: "integer", enum: catalogCategories },
            },
            minPosts: count,
            maxPosts: count,
            hidden: flag,
            outdated: flag,
            inLibrary: flag,
            underscores: flag,
            copyUnderscores: flag,
          },
        },
      },
    },
    (request, reply) => {
      const value = request.body;
      if (
        value.minPosts !== null &&
        value.maxPosts !== null &&
        value.minPosts > value.maxPosts
      )
        return reply.code(400).send();
      try {
        store.save(value);
        return value;
      } catch {
        return reply.code(500).send();
      }
    },
  );
}
