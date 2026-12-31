import fastifyStatic from "@fastify/static";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import type { Socket } from "node:net";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { createServer } from "./app.js";

export function parsePort(value = "3210") {
  if (!/^[1-9]\d{0,4}$/.test(value) || Number(value) > 65535) {
    throw new Error("Set PROMPT_STUDIO_PORT to a port from 1 to 65535.");
  }
  return Number(value);
}

async function matchesInstance(
  url: string,
  prove: (challenge: string) => string,
) {
  const challenge = randomBytes(32).toString("hex");
  try {
    const result = await fetch(url + "/api/instance/" + challenge, {
      signal: AbortSignal.timeout(2000),
      redirect: "error",
    });
    if (!result.ok || result.headers.get("content-length") !== "64") {
      await result.body?.cancel();
      return false;
    }
    return (await result.text()) === prove(challenge);
  } catch {
    return false;
  }
}

function openBrowser(url: string) {
  if (process.env.PROMPT_STUDIO_NO_BROWSER === "1") return;
  const child = spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], {
    windowsHide: true,
    stdio: "ignore",
    detached: true,
  });
  child.on("error", () =>
    console.error("Open the address above in your browser."),
  );
  child.unref();
}

export async function launch() {
  const port = parsePort(process.env.PROMPT_STUDIO_PORT);
  const url = "http://127.0.0.1:" + port;
  const server = createServer(process.env, port);
  // Browser preconnects have no HTTP request yet. Node may leave them open
  // during graceful shutdown, blocking the next launch on this port.
  let stopping = false;
  const waiting = new Set<Socket>();
  server.server.on("connection", (socket) => {
    if (stopping) {
      socket.destroy();
      return;
    }
    waiting.add(socket);
    socket.once("close", () => waiting.delete(socket));
  });
  server.server.on("request", (request) => waiting.delete(request.socket));
  try {
    server.register(fastifyStatic, {
      root: fileURLToPath(new URL("../client/", import.meta.url)),
    });
    await server.listen({ host: "127.0.0.1", port });
  } catch (error) {
    await server.close();
    if ((error as NodeJS.ErrnoException).code === "EADDRINUSE") {
      if (await matchesInstance(url, server.proveInstance)) {
        console.log("Prompt Studio already running at " + url);
        openBrowser(url);
        return;
      }
      throw new Error(
        "The port is in use by another application or profile. Change PROMPT_STUDIO_PORT.",
        { cause: error },
      );
    }
    throw new Error(
      "Cannot start the local server. Check the port and run Install Prompt Studio.bat.",
      { cause: error },
    );
  }
  const input = createInterface({ input: process.stdin, terminal: false });
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    for (const socket of waiting) socket.destroy();
    input.close();
    process.stdin.destroy();
    await server.close();
    console.log("Prompt Studio stopped.");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  input.on("line", (line) => {
    if (line.trim() === "stop") void stop();
  });
  console.log("Prompt Studio ready at " + url + " (Ctrl+C to stop)");
  openBrowser(url);
}
