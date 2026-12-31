import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";
import { parsePort } from "../src/server/launch.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("S0-6: the launcher accepts only decimal TCP ports", () => {
  expect(parsePort()).toBe(3210);
  expect(parsePort("65535")).toBe(65535);
  for (const invalid of [
    "",
    "0",
    "-1",
    "65536",
    " 3210",
    "12.3",
    "1e2",
    "3210/path",
  ]) {
    expect(() => parsePort(invalid)).toThrow(/PROMPT_STUDIO_PORT/);
  }
});

test("the server identifies the app without a listener", async ({
  onTestFinished,
}) => {
  const directory = mkdtempSync(join(tmpdir(), "prompt-studio-health-"));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
  try {
    const response = await server.inject("/api/health");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ name: "Prompt Studio" });
    expect((await server.inject("/api/missing")).statusCode).toBe(404);
  } finally {
    await server.close();
  }
});
