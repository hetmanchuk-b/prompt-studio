import type { FastifyInstance } from "fastify";
import type { CatalogTagPatch, NewCatalogTag } from "../shared/catalog-tag.js";
import { CatalogTagError, type catalogTags } from "./catalog-tags.js";

const properties = {
  name: { type: "string", minLength: 1, maxLength: 256 },
  category: { type: "integer", enum: [0, 1, 3, 4, 5] },
  displayName: { type: "string", maxLength: 256, nullable: true },
  description: { type: "string", maxLength: 10000, nullable: true },
  notes: { type: "string", maxLength: 10000, nullable: true },
  aliases: {
    type: "array",
    maxItems: 100,
    items: { type: "string", maxLength: 256 },
  },
  hidden: { type: "boolean" },
};

export function catalogTagRoutes(
  server: FastifyInstance,
  store: ReturnType<typeof catalogTags>,
) {
  const path = "/api/catalog/tags";
  server.setErrorHandler((error, _request, reply) => {
    if (error instanceof CatalogTagError)
      return reply.code(error.statusCode).send();
    if (
      error instanceof Error &&
      "statusCode" in error &&
      typeof error.statusCode === "number" &&
      error.statusCode < 500
    )
      return reply.code(error.statusCode).send();
    return reply.code(500).send();
  });
  server.get<{ Params: { id: string } }>(path + "/:id", (request) =>
    store.get(request.params.id),
  );
  server.post<{ Body: NewCatalogTag }>(
    path,
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["name", "category"],
          properties,
        },
      },
    },
    (request, reply) => reply.code(201).send(store.create(request.body)),
  );
  server.patch<{ Params: { id: string }; Body: CatalogTagPatch }>(
    path + "/:id",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          properties,
        },
      },
    },
    (request) => store.update(request.params.id, request.body),
  );
}
