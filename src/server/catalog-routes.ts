import type { FastifyInstance } from "fastify";
import {
  chunkSize,
  maxFileBytes,
  type ImportRequest,
} from "../shared/catalog-import.js";
import { catalogTransfers } from "./catalog-transfer.js";

export function catalogRoutes(server: FastifyInstance, directory: string) {
  const jobs = catalogTransfers(directory);
  server.addHook("onClose", async () => jobs.discard());
  const base = "/api/catalog/imports";
  const size = { type: "integer", minimum: 1, maximum: maxFileBytes };
  server.get(base, () => jobs.status());
  server.post<{ Body: ImportRequest }>(
    base,
    {
      schema: {
        body: {
          oneOf: [
            {
              type: "object",
              required: ["kind"],
              additionalProperties: false,
              properties: { kind: { const: "download" } },
            },
            {
              type: "object",
              required: ["kind", "tags"],
              additionalProperties: false,
              properties: { kind: { const: "local" }, tags: size, pairs: size },
            },
          ],
        },
      },
    },
    (request, reply) => jobs.start(request.body) ?? reply.code(409).send(),
  );

  server.addContentTypeParser(
    "application/octet-stream",
    { parseAs: "buffer", bodyLimit: chunkSize },
    (_request, body, done) => done(null, body),
  );
  server.put<{
    Params: { id: string; file: string; offset: string };
    Body: Buffer;
  }>(
    base + "/:id/:file/:offset",
    { bodyLimit: chunkSize },
    (request, reply) => {
      const { id, file, offset } = request.params;
      if (!Buffer.isBuffer(request.body) || !/^(0|[1-9]\d*)$/.test(offset))
        return reply.code(400).send();
      return (
        jobs.upload(id, file, Number(offset), request.body) ??
        reply.code(409).send()
      );
    },
  );
  server.delete<{ Params: { id: string } }>(base + "/:id", (request, reply) => {
    if (jobs.status()?.id !== request.params.id) return reply.code(404).send();
    try {
      jobs.discard();
    } catch {
      return reply.code(500).send();
    }
    return reply.code(204).send();
  });
}
