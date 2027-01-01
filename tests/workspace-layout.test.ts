import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";
import {
  defaultWorkspaceLayout,
  minLeftWidth,
  minRightWidth,
} from "../src/shared/workspace-layout.js";

const url = "/api/preferences/workspace-layout";
const saved = {
  leftWidth: 315,
  rightWidth: 430,
  leftCollapsed: false,
  rightCollapsed: true,
};

test("S3-2: layout preferences validate complete values, survive restart and stay profile-specific", async () => {
  const root = mkdtempSync(join(tmpdir(), "studio-layout-"));
  const env = { PROMPT_STUDIO_PROFILE_DIR: join(root, "primary") };
  const other = createServer({
    PROMPT_STUDIO_PROFILE_DIR: join(root, "other"),
  });
  let server = createServer(env);
  try {
    expect((await server.inject(url)).json()).toEqual(defaultWorkspaceLayout);
    for (const layout of [
      {
        leftWidth: minLeftWidth,
        rightWidth: minRightWidth,
        leftCollapsed: true,
        rightCollapsed: true,
      },
      { ...saved, leftWidth: Number.MAX_SAFE_INTEGER },
      saved,
    ]) {
      const response = await server.inject({
        method: "PUT",
        url,
        payload: layout,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(layout);
    }
    for (const patch of [
      { leftWidth: minLeftWidth - 1 },
      { rightWidth: minRightWidth - 1 },
      { rightWidth: Number.MAX_SAFE_INTEGER + 1 },
      { leftWidth: 240.5 },
      { leftWidth: "240" },
      { rightWidth: null },
      { leftCollapsed: 0 },
      { rightCollapsed: "false" },
      { rightCollapsed: undefined },
      { query: "synthetic" },
    ]) {
      const response = await server.inject({
        method: "PUT",
        url,
        payload: { ...saved, ...patch },
      });
      expect(response.statusCode).toBe(400);
      expect((await server.inject(url)).json()).toEqual(saved);
    }
    for (const payload of ["null", "[]", "{}", '"layout"', '{"leftWidth":']) {
      expect(
        (
          await server.inject({
            method: "PUT",
            url,
            headers: { "content-type": "application/json" },
            payload,
          })
        ).statusCode,
      ).toBe(400);
    }
    await server.close();
    server = createServer(env);
    expect((await server.inject(url)).json()).toEqual(saved);
    expect((await other.inject(url)).json()).toEqual(defaultWorkspaceLayout);
    const reset = await server.inject({
      method: "PUT",
      url,
      payload: defaultWorkspaceLayout,
    });
    expect(reset.statusCode).toBe(200);
    await server.close();
    server = createServer(env);
    expect((await server.inject(url)).json()).toEqual(defaultWorkspaceLayout);
  } finally {
    await server.close();
    await other.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("S3-2: invalid stored layout recovers to defaults and failed writes preserve the last valid layout", async () => {
  const profile = mkdtempSync(join(tmpdir(), "studio-layout-recovery-"));
  const env = { PROMPT_STUDIO_PROFILE_DIR: profile };
  let server = createServer(env);
  const db = new Database(join(profile, "studio.sqlite"));
  try {
    db.pragma("ignore_check_constraints = ON");
    const write = db.prepare(
      "INSERT INTO workspace_layout VALUES(1,?) ON CONFLICT(id) DO UPDATE SET settings=excluded.settings",
    );
    for (const invalid of [
      JSON.stringify({ ...saved, leftWidth: 0 }),
      JSON.stringify({ ...saved, rightWidth: "430" }),
      JSON.stringify({ ...saved, leftCollapsed: null }),
      JSON.stringify({ ...saved, other: true }),
      "{}",
      "[]",
      "null",
      "{",
    ]) {
      write.run(invalid);
      await server.close();
      server = createServer(env);
      const response = await server.inject(url);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(defaultWorkspaceLayout);
    }
    expect(
      (await server.inject({ method: "PUT", url, payload: saved })).statusCode,
    ).toBe(200);
    db.exec(`
      CREATE TRIGGER reject_layout BEFORE UPDATE ON workspace_layout
      BEGIN SELECT RAISE(ABORT, 'synthetic write failure'); END;
    `);
    const rejected = await server.inject({
      method: "PUT",
      url,
      payload: defaultWorkspaceLayout,
    });
    expect(rejected.statusCode).toBe(500);
    expect((await server.inject(url)).json()).toEqual(saved);
    await server.close();
    server = createServer(env);
    expect((await server.inject(url)).json()).toEqual(saved);
    db.exec("DROP TRIGGER reject_layout");
    expect(
      (
        await server.inject({
          method: "PUT",
          url,
          payload: defaultWorkspaceLayout,
        })
      ).statusCode,
    ).toBe(200);
    expect((await server.inject(url)).json()).toEqual(defaultWorkspaceLayout);
  } finally {
    db.close();
    await server.close();
    rmSync(profile, { recursive: true, force: true });
  }
});
