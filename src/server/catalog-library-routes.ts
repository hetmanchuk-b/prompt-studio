import type { FastifyInstance } from "fastify";
import type { TransferInput } from "../shared/catalog-transfer.js";
import { cardBodyLimit, newCardBody, prepareCard } from "./card-routes.js";
import { CardError } from "./cards.js";
import { CatalogTagError } from "./catalog-tags.js";
import type { catalogLibrary } from "./catalog-library.js";

const id = { type: "string", minLength: 1 };
const ids = { type: "array", uniqueItems: true, items: id };
const common = {
  tags: {
    type: "array",
    minItems: 1,
    items: {
      type: "object",
      additionalProperties: false,
      required: ["id", "name", "cardIds"],
      properties: { id, cardIds: ids, name: { type: "string", minLength: 1 } },
    },
  },
  allowDuplicates: { type: "boolean" },
};

export function catalogLibraryRoutes(
  server: FastifyInstance,
  store: ReturnType<typeof catalogLibrary>,
) {
  server.setErrorHandler((error, _request, reply) => {
    if (error instanceof CardError)
      return reply.code(error.statusCode).send({ message: error.message });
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
  const path = "/api/catalog/library";
  server.post<{ Body: { ids: string[] } }>(
    path + "/review",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["ids"],
          properties: { ids: { ...ids, minItems: 1 } },
        },
      },
    },
    (request) => store.review(request.body.ids),
  );
  server.post<{ Body: TransferInput }>(
    path,
    {
      bodyLimit: cardBodyLimit,
      schema: {
        body: {
          oneOf: [
            {
              type: "object",
              additionalProperties: false,
              required: ["tags", "allowDuplicates", "categoryIds"],
              properties: { ...common, categoryIds: ids },
            },
            {
              type: "object",
              additionalProperties: false,
              required: ["tags", "allowDuplicates", "preset", "origins"],
              properties: {
                ...common,
                preset: newCardBody,
                origins: { type: "array", items: { ...id, nullable: true } },
              },
            },
          ],
        },
      },
    },
    async (request, reply) =>
      reply
        .code(201)
        .send(
          store.create(
            request.body,
            "preset" in request.body
              ? await prepareCard(request.body.preset)
              : undefined,
          ),
        ),
  );
}
