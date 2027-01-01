import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import {
  defaultWorkspaceLayout,
  isWorkspaceLayout,
  type WorkspaceLayout,
} from "../shared/workspace-layout.js";

export function workspaceLayout(db: Database.Database) {
  const read = db
    .prepare<[], string>("SELECT settings FROM workspace_layout WHERE id=1")
    .pluck();
  const save = db.prepare(
    "INSERT INTO workspace_layout(id,settings) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET settings=excluded.settings",
  );
  return {
    read(): WorkspaceLayout {
      const stored = read.get();
      if (stored !== undefined) {
        try {
          const value: unknown = JSON.parse(stored);
          if (isWorkspaceLayout(value)) return value;
        } catch {
          // Recover from malformed settings using the default layout.
        }
      }
      return defaultWorkspaceLayout;
    },
    save(value: WorkspaceLayout) {
      save.run(JSON.stringify(value));
    },
  };
}

export function workspaceLayoutRoutes(
  server: FastifyInstance,
  store: ReturnType<typeof workspaceLayout>,
) {
  const path = "/api/preferences/workspace-layout";
  server.get(path, () => store.read());
  server.put(path, (request, reply) => {
    const value = request.body;
    if (!isWorkspaceLayout(value)) return reply.code(400).send();
    try {
      store.save(value);
      return value;
    } catch {
      return reply.code(500).send();
    }
  });
}
