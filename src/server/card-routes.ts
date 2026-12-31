import type { FastifyInstance } from "fastify";
import type { CardPatch, NewCard } from "../shared/card.js";
import { CardError, type cardStore } from "./cards.js";

const string = { type: "string" };
const nullableString = { type: "string", nullable: true };
const weight = { type: "number", nullable: true };
const body = {
  type: "object",
  additionalProperties: false,
  minProperties: 1,
  properties: {
    title: string,
    description: nullableString,
    notes: nullableString,
    defaultWeight: weight,
    categoryIds: {
      type: "array",
      items: { type: "string", minLength: 1 },
      uniqueItems: true,
    },
    parts: {
      type: "array",
      minItems: 1,
      items: {
        oneOf: [
          {
            type: "object",
            additionalProperties: false,
            required: ["kind", "text"],
            properties: { kind: { const: "text" }, text: string },
          },
          {
            type: "object",
            additionalProperties: false,
            required: ["kind"],
            anyOf: [{ required: ["tagId"] }, { required: ["name"] }],
            properties: {
              kind: { const: "tag" },
              tagId: { type: "string", minLength: 1 },
              name: string,
              weight,
              // Returned parts can be submitted again. Always recompute this field.
              effectiveWeight: { type: "number" },
            },
          },
        ],
      },
    },
  },
};

export function cardRoutes(
  server: FastifyInstance,
  store: ReturnType<typeof cardStore>,
) {
  const path = "/api/cards";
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
        .send({ message: "Invalid card request." });
    return reply.code(500).send({ message: "Card storage is unavailable." });
  });
  server.get(path, () => store.list());
  server.get<{ Params: { id: string } }>(path + "/:id", (request) =>
    store.get(request.params.id),
  );
  server.post<{ Body: NewCard }>(
    path,
    { schema: { body: { ...body, required: ["title", "parts"] } } },
    (request, reply) => reply.code(201).send(store.create(request.body)),
  );
  server.patch<{ Params: { id: string }; Body: CardPatch }>(
    path + "/:id",
    { schema: { body } },
    (request) => store.update(request.params.id, request.body),
  );
}
