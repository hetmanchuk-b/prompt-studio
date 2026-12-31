import type { FastifyInstance } from "fastify";
import { CardError } from "./cards.js";
import type { trashStore } from "./trash.js";

const id = { type: "string", minLength: 1 };
const ids = { type: "array", minItems: 1, uniqueItems: true, items: id };
function schema(properties: Record<string, unknown>) {
  return {
    schema: {
      body: {
        type: "object",
        additionalProperties: false,
        properties,
        required: Object.keys(properties),
      },
    },
  };
}
type Params = { id: string };
export function trashRoutes(
  server: FastifyInstance,
  store: ReturnType<typeof trashStore>,
) {
  server.setErrorHandler((error, _request, reply) => {
    if (error instanceof CardError)
      return reply.code(error.statusCode).send({ message: error.message });
    if (
      error instanceof Error &&
      "statusCode" in error &&
      typeof error.statusCode === "number" &&
      error.statusCode < 500
    )
      return reply
        .code(error.statusCode)
        .send({ message: "Invalid trash request." });
    return reply.code(500).send({ message: "Trash storage is unavailable." });
  });
  server.get("/api/trash", () => store.list());
  server.post<{ Body: { ids: string[] } }>(
    "/api/trash/cards",
    schema({ ids }),
    (r) => store.discard(r.body.ids),
  );
  server.post<{ Body: { ids: string[]; categoryId: string } }>(
    "/api/cards/detach",
    schema({ ids, categoryId: id }),
    (r) => store.detach(r.body.ids, r.body.categoryId),
  );
  server.post<{ Body: { id: string; mode: "branch" | "promote" } }>(
    "/api/trash/category",
    schema({ id, mode: { type: "string", enum: ["branch", "promote"] } }),
    (r) => store.deleteCategory(r.body.id, r.body.mode),
  );
  server.post<{ Params: Params }>("/api/trash/:id/restore", schema({}), (r) =>
    store.restore(r.params.id),
  );
  server.delete<{ Params: Params; Body: { confirm: true } }>(
    "/api/trash/:id",
    schema({ confirm: { const: true } }),
    (r) => {
      if (r.body?.confirm !== true)
        throw new CardError(400, "Confirmation required.");
      return store.purge(r.params.id);
    },
  );
}
