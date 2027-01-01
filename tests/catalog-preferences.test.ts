import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { defaultCatalogPreferences } from "../src/shared/catalog-preferences.js";
import { createServer } from "../src/server/app.js";

test("S2-5: offline catalog starts empty and remembers only valid profile preferences", async () => {
  const root = mkdtempSync(join(tmpdir(), "studio-prefs-"));
  const env = { PROMPT_STUDIO_PROFILE_DIR: join(root, "primary") };
  const other = createServer({
    PROMPT_STUDIO_PROFILE_DIR: join(root, "other"),
  });
  let server = createServer(env);
  const url = "/api/preferences/catalog";
  const saved = {
    categories: [0, 1, 5],
    minPosts: 0,
    maxPosts: 100,
    hidden: true,
    outdated: false,
    inLibrary: true,
    underscores: true,
    copyUnderscores: false,
  };
  try {
    expect((await server.inject(url)).json()).toEqual(
      defaultCatalogPreferences,
    );
    const created = await server.inject({
      method: "POST",
      url: "/api/catalog/tags",
      payload: { name: "pine_tree", category: 0 },
    });
    expect(created.statusCode).toBe(201);
    expect((await server.inject("/api/cards")).json()).toEqual([]);
    expect((await server.inject("/api/tags")).json()).toEqual([]);
    expect(
      (await server.inject({ method: "PUT", url, payload: saved })).statusCode,
    ).toBe(200);
    for (const patch of [
      { categories: [2] },
      { categories: [0, 0] },
      { maxPosts: -1 },
      { minPosts: 101 },
      { minPosts: 1.2 },
      { hidden: 1 },
      { query: "private" },
    ]) {
      expect(
        (
          await server.inject({
            method: "PUT",
            url,
            payload: { ...saved, ...patch },
          })
        ).statusCode,
      ).toBe(400);
    }
    await server.close();
    server = createServer(env);
    expect((await server.inject(url)).json()).toEqual(saved);
    expect((await other.inject(url)).json()).toEqual(defaultCatalogPreferences);
    expect(
      (await server.inject("/api/catalog/tags/" + created.json().id)).json()
        .name,
    ).toBe("pine_tree");
  } finally {
    await server.close();
    await other.close();
    rmSync(root, { recursive: true, force: true });
  }
});
