import { catalogTagRoutes } from "./catalog-tag-routes.js";
import { catalogLibraryRoutes } from "./catalog-library-routes.js";
import { catalogPreferenceRoutes } from "./catalog-preferences.js";
import { workspaceLayoutRoutes } from "./workspace-layout.js";
import { searchRoutes } from "./catalog-search-routes.js";
import { catalogRoutes } from "./catalog-routes.js";
import Fastify from "fastify";
import { appName } from "../shared/app.js";
import { themes, type Theme } from "../shared/theme.js";
import { openProfile } from "./profile.js";
import type { ProfileEnvironment } from "./profile-path.js";
import { categoryRoutes } from "./category-routes.js";
import { tagRoutes } from "./tag-routes.js";
import { trashRoutes } from "./trash-routes.js";
import { bulkRoutes } from "./bulk-routes.js";
import { cardRoutes } from "./card-routes.js";

export function createServer(env: ProfileEnvironment, port?: number) {
  const server = Fastify({
    logger: false,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  const profile = openProfile(env);
  const proveInstance = (challenge: string) =>
    profile.proveInstance(port + ":" + challenge);
  server.addHook("onClose", async () => {
    profile.close();
  });
  if (port !== undefined) {
    const host = "127.0.0.1" + (port === 80 ? "" : ":" + port);
    server.addHook("onRequest", async (request, reply) => {
      const { origin } = request.headers;
      if (
        request.headers.host !== host ||
        (origin !== undefined && origin !== "http://" + host)
      ) {
        return reply.code(403).send();
      }
      reply.header("Cache-Control", "no-store");
      reply.header(
        "Content-Security-Policy",
        "default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      );
    });
    server.get<{ Params: { challenge: string } }>(
      "/api/instance/:challenge",
      (request, reply) => {
        const { challenge } = request.params;
        if (!/^[a-f0-9]{64}$/.test(challenge)) return reply.code(400).send();
        return proveInstance(challenge);
      },
    );
  }
  server.register(async (scope) => {
    categoryRoutes(scope, profile.categories);
  });
  server.register(async (scope) => {
    cardRoutes(scope, profile.cards);
  });
  server.register(async (scope) => {
    tagRoutes(scope, profile.tags);
  });
  server.register(async (scope) => {
    bulkRoutes(scope, profile.bulk);
  });
  server.register(async (scope) => {
    trashRoutes(scope, profile.trash);
  });
  server.register(async (scope) => {
    catalogRoutes(scope, profile.directory);
    searchRoutes(scope, profile.search);
  });
  server.register(async (scope) => {
    catalogTagRoutes(scope, profile.catalogTags);
  });
  server.register(async (scope) => {
    catalogLibraryRoutes(scope, profile.catalogLibrary);
  });
  server.register(async (scope) => {
    catalogPreferenceRoutes(scope, profile.catalogPreferences);
    workspaceLayoutRoutes(scope, profile.workspaceLayout);
  });
  server.get("/api/health", () => ({ name: appName }));
  const path = "/api/preferences/theme";
  server.get(path, () => ({ theme: profile.theme() }));
  server.put<{ Body: { theme: Theme } }>(
    path,
    {
      schema: {
        body: {
          type: "object",
          required: ["theme"],
          additionalProperties: false,
          properties: { theme: { type: "string", enum: themes } },
        },
      },
    },
    (request) => {
      const { theme } = request.body;
      profile.setTheme(theme);
      return { theme };
    },
  );
  return Object.assign(server, { proveInstance });
}
