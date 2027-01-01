import type { FastifyInstance } from "fastify";
import type { CatalogSearch } from "../shared/catalog-search.js";
import { SearchError, type catalogSearch } from "./catalog-search.js";

export function searchRoutes(
  server: FastifyInstance,
  search: ReturnType<typeof catalogSearch>,
) {
  const flag = { type: "boolean" };
  const count = {
    type: "integer",
    minimum: 0,
    maximum: Number.MAX_SAFE_INTEGER,
  };
  server.post<{ Body: CatalogSearch }>(
    "/api/catalog/search",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          properties: {
            query: { type: "string", maxLength: 256 },
            categories: {
              type: "array",
              maxItems: 5,
              uniqueItems: true,
              items: { type: "integer", enum: [0, 1, 3, 4, 5] },
            },
            minPosts: count,
            maxPosts: count,
            hidden: flag,
            outdated: flag,
            inLibrary: flag,
            limit: { type: "integer", minimum: 1, maximum: 100 },
            cursor: { type: "string", minLength: 1, maxLength: 128 },
          },
        },
      },
    },
    (request, reply) => {
      try {
        return search(request.body);
      } catch (error) {
        return reply
          .code(error instanceof SearchError ? error.code : 500)
          .send();
      }
    },
  );
}
