import type { FastifyInstance } from "fastify";
import {
  chunkSize,
  maxFileBytes,
  type ImportRequest,
} from "../shared/catalog-import.js";
import { catalogTransfers } from "./catalog-transfer.js";

export function catalogRoutes(server: FastifyInstance, directory: string) {
  const jobs = catalogTransfers(directory);
  async function discard(id: string) {
    await jobs.review(id)?.close();
    if (jobs.status()?.id === id) jobs.discard();
  }
  server.addHook("onClose", async () => {
    const job = jobs.status();
    if (job) await discard(job.id);
  });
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
  type Params = { id: string };
  server.post<{ Params: Params; Body: { source?: string; replace?: boolean } }>(
    base + "/:id/preview",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          properties: {
            source: {
              type: "string",
              maxLength: 80,
              pattern: "^[^\\u0000-\\u001f\\u007f\\ud800-\\udfff]+$",
            },
            replace: { type: "boolean" },
          },
        },
      },
    },
    (request, reply) =>
      jobs.preview(request.params.id, request.body) ?? reply.code(409).send(),
  );
  server.post<{ Params: Params }>(
    base + "/:id/apply",
    (request, reply) =>
      jobs.review(request.params.id)?.apply() ?? reply.code(409).send(),
  );
  server.get<{ Params: Params & { offset: string } }>(
    base + "/:id/issues/:offset",
    (request, reply) => {
      const { id, offset } = request.params;
      if (!/^[0-9]{1,10}$/.test(offset)) return reply.code(400).send();
      try {
        return (
          jobs.review(id)?.issues(Number(offset)) ?? reply.code(409).send()
        );
      } catch {
        return reply.code(500).send();
      }
    },
  );
  server.delete<{ Params: { id: string } }>(
    base + "/:id",
    async (request, reply) => {
      if (jobs.status()?.id !== request.params.id)
        return reply.code(404).send();
      if (jobs.status()?.state === "applying") return reply.code(409).send();
      try {
        await discard(request.params.id);
      } catch {
        return reply.code(500).send();
      }
      return reply.code(204).send();
    },
  );
}
