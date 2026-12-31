import type { FastifyInstance } from "fastify";
import type { BulkAction } from "../shared/bulk.js";
import type { bulkStore } from "./bulk.js";
import { CardError } from "./cards.js";

const id = { type: "string", minLength: 1 };
const ids = { type: "array", minItems: 1, uniqueItems: true, items: id };

function actionSchema(
  action: BulkAction["action"],
  properties: object,
  required: string[],
) {
  return {
    type: "object",
    additionalProperties: false,
    required: ["action", "ids", ...required],
    properties: { ids, action: { const: action }, ...properties },
  };
}

const body = {
  oneOf: [
    actionSchema(
      "move",
      { categoryId: id, sourceId: id, sourceIds: { type: "array", items: id } },
      ["categoryId"],
    ),
    actionSchema("add", { categoryId: id }, ["categoryId"]),
    actionSchema("favorite", { favorite: { type: "boolean" } }, ["favorite"]),
    actionSchema("duplicate", { suffix: { type: "string" } }, ["suffix"]),
    actionSchema(
      "reorder",
      { categoryId: id, position: { type: "integer", minimum: 0 } },
      ["categoryId", "position"],
    ),
  ],
};

export function bulkRoutes(
  server: FastifyInstance,
  store: ReturnType<typeof bulkStore>,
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
        .send({ message: "Invalid bulk request." });
    return reply.code(500).send({ message: "Card storage is unavailable." });
  });
  server.post<{ Body: BulkAction }>(
    "/api/cards/bulk",
    { schema: { body } },
    (request) => store.run(request.body),
  );
}
