import Fastify from "fastify";
import { appName } from "../shared/app.js";

export function createServer() {
  const server = Fastify({ logger: false });
  server.get("/api/health", () => ({ name: appName }));
  return server;
}
