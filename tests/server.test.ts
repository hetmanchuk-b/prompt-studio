import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";

test("the server identifies the app without a listener or profile", async () => {
  const server = createServer();
  try {
    const response = await server.inject("/api/health");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ name: "Prompt Studio" });
    expect((await server.inject("/api/missing")).statusCode).toBe(404);
  } finally {
    await server.close();
  }
});
