import type { FastifyInstance } from "fastify";
import type { CardPatch, NewCard } from "../shared/card.js";
import { CardError, type cardStore } from "./cards.js";
import { encodedLimit, preparePreview } from "./previews.js";

const cardLimit = 1024 * 1024;
export const cardBodyLimit = encodedLimit + cardLimit;

export async function prepareCard<T extends CardPatch>(input: T) {
  const { preview, ...fields } = input;
  if (Buffer.byteLength(JSON.stringify(fields)) > cardLimit)
    throw new CardError(413, "Card content is too large.");
  return { ...fields, preview: await preparePreview(preview) };
}
const string = { type: "string" };
const nullableString = { type: "string", nullable: true };
const weight = { type: "number", nullable: true };
const body = {
  type: "object",
  additionalProperties: false,
  minProperties: 1,
  properties: {
    title: string,
    favorite: { type: "boolean" },
    aliases: { type: "array", items: string },
    preview: { ...nullableString, maxLength: encodedLimit },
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
export const newCardBody = { ...body, required: ["title", "parts"] };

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
  for (const thumbnail of [false, true]) {
    server.get<{ Params: { id: string } }>(
      "/api/previews/:id" + (thumbnail ? "/thumbnail" : ""),
      (request, reply) => {
        const image = store.preview(request.params.id, thumbnail);
        if (!image) throw new CardError(404, "Preview not found.");
        return reply
          .header("Cache-Control", "no-store")
          .header("X-Content-Type-Options", "nosniff")
          .type(thumbnail ? "image/webp" : "image/png")
          .send(image);
      },
    );
  }
  server.get(path, () => store.list());
  server.get<{ Params: { id: string } }>(path + "/:id", (request) =>
    store.get(request.params.id),
  );
  server.post<{ Body: NewCard }>(
    path,
    { bodyLimit: cardBodyLimit, schema: { body: newCardBody } },
    async (request, reply) => {
      const result = store.create(await prepareCard(request.body));
      return reply.code(201).send(result);
    },
  );
  server.patch<{ Params: { id: string }; Body: CardPatch }>(
    path + "/:id",
    { bodyLimit: cardBodyLimit, schema: { body } },
    async (request) =>
      store.update(request.params.id, await prepareCard(request.body)),
  );
}
