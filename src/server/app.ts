import Fastify from "fastify";
import { appName } from "../shared/app.js";
import { themes, type Theme } from "../shared/theme.js";
import { openProfile } from "./profile.js";
import type { ProfileEnvironment } from "./profile-path.js";

export function createServer(env: ProfileEnvironment) {
  const server = Fastify({
    logger: false,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  const profile = openProfile(env);
  server.addHook("onClose", async () => {
    profile.close();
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
  return server;
}
