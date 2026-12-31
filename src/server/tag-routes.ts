import type { FastifyInstance } from "fastify";
import type { TagRelation } from "../shared/tag.js";
import { TagError, type tagStore } from "./tags.js";

const aliasesBody = {
  type: "object",
  additionalProperties: false,
  required: ["aliases"],
  properties: {
    aliases: { type: "array", items: { type: "string" } },
  },
};

const relationBody = {
  type: "object",
  additionalProperties: false,
  required: ["tagId", "type"],
  properties: {
    tagId: { type: "string", minLength: 1 },
    type: { type: "string", enum: ["related", "incompatible"] },
  },
};

export function tagRoutes(
  server: FastifyInstance,
  store: ReturnType<typeof tagStore>,
) {
  const path = "/api/tags";
  server.setErrorHandler((error, _request, reply) => {
    if (error instanceof TagError)
      return reply.code(error.statusCode).send({ message: error.message });
    if (
      error instanceof Error &&
      "statusCode" in error &&
      typeof error.statusCode === "number" &&
      error.statusCode < 500
    )
      return reply
        .code(error.statusCode)
        .send({ message: "Invalid tag request." });
    return reply.code(500).send({ message: "Tag storage is unavailable." });
  });
  server.get(path, () => store.list());
  server.patch<{ Params: { id: string }; Body: { aliases: string[] } }>(
    path + "/:id",
    { schema: { body: aliasesBody } },
    (request) => store.update(request.params.id, request.body.aliases),
  );
  server.post<{ Params: { id: string }; Body: TagRelation }>(
    path + "/:id/relations",
    { schema: { body: relationBody } },
    (request, reply) =>
      reply.code(201).send(store.addRelation(request.params.id, request.body)),
  );
  server.delete<{ Params: { id: string; targetId: string } }>(
    path + "/:id/relations/:targetId",
    (request) =>
      store.removeRelation(request.params.id, request.params.targetId),
  );
}
