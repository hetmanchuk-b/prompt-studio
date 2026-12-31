import type { FastifyInstance } from "fastify";
import type { CategoryPatch, NewCategory } from "../shared/category.js";
import { CategoryError, type categoryStore } from "./categories.js";

const body = {
  type: "object",
  additionalProperties: false,
  minProperties: 1,
  properties: {
    name: { type: "string" },
    description: { type: "string", nullable: true },
    icon: { type: "string", nullable: true, pattern: "^[a-zA-Z0-9_-]+$" },
    color: { type: "string", nullable: true, pattern: "^#[a-fA-F0-9]{6}$" },
    parentId: { type: "string", nullable: true, minLength: 1 },
    position: { type: "integer", minimum: 0 },
  },
};

export function categoryRoutes(
  server: FastifyInstance,
  store: ReturnType<typeof categoryStore>,
) {
  const path = "/api/categories";
  server.setErrorHandler((error, _request, reply) => {
    if (error instanceof CategoryError) {
      return reply.code(error.statusCode).send({ message: error.message });
    }
    if (
      error instanceof Error &&
      "statusCode" in error &&
      typeof error.statusCode === "number" &&
      error.statusCode < 500
    ) {
      return reply
        .code(error.statusCode)
        .send({ message: "Invalid category request." });
    }
    return reply
      .code(500)
      .send({ message: "Category storage is unavailable." });
  });
  server.get(path, () => store.list());
  server.post<{ Body: NewCategory }>(
    path,
    { schema: { body: { ...body, required: ["name"] } } },
    (request, reply) => reply.code(201).send(store.create(request.body)),
  );
  server.patch<{ Params: { id: string }; Body: CategoryPatch }>(
    path + "/:id",
    { schema: { body } },
    (request) => store.update(request.params.id, request.body),
  );
}
