import assert from "node:assert/strict";
import { snapshot } from "./checkout-snapshot.ts";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { createServer, request } from "node:http";
import { connect } from "node:net";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, expect, type Browser } from "@playwright/test";
import { checkLayout } from "./workspace-layout.e2e.ts";
import { checkTrash } from "./trash.e2e.ts";
import { checkSelection } from "./selection.e2e.ts";
import { checkDiscovery } from "./discovery.e2e.ts";
import { checkPreviews } from "./preview.e2e.ts";
import { checkCatalogLibrary } from "./catalog-library.e2e.ts";
import { checkCatalogEditing } from "./catalog-edit.e2e.ts";
import { checkCatalog } from "./catalog.e2e.ts";
import { checkLibrary } from "./library.e2e.ts";

const root = process.cwd();
const categoryName = "Lighting";
const literal = "Soft amber backlight, warm highlights, ";
const children = new Set<ChildProcessWithoutNullStreams>();

async function listen(relayPort?: number) {
  const server = createServer(async (req, res) => {
    if (!relayPort) return res.end("unrelated");
    const proof = await fetch(`http://127.0.0.1:${relayPort}${req.url}`);
    return res.end(await proof.text());
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert(address && typeof address !== "string");
  return {
    port: address.port,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}

function launch(directory: string, port: number, profile: string) {
  const bat = join(directory, "Start Prompt Studio.bat");
  const child = spawn("cmd.exe", ["/d", "/s", "/c", `""${bat}""`], {
    cwd: directory,
    windowsHide: true,
    windowsVerbatimArguments: true,
    env: {
      ...process.env,
      PROMPT_STUDIO_PORT: String(port),
      PROMPT_STUDIO_PROFILE_DIR: profile,
      PROMPT_STUDIO_NO_BROWSER: "1",
    },
  });
  children.add(child);
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  child.stderr.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  let finished = false;
  let code: number | null = null;
  child.on("error", (error) => {
    output += error.message;
    finished = true;
  });
  child.on("close", (exitCode) => {
    code = exitCode;
    finished = true;
    children.delete(child);
  });
  async function until(check: (text: string) => boolean) {
    const deadline = Date.now() + 20_000;
    while (!check(output)) {
      assert(!finished, `Launcher exited (${code}): ${output}`);
      assert(Date.now() < deadline, `Launcher timed out: ${output}`);
      await delay(50);
    }
    return output;
  }
  async function waitExit() {
    const deadline = Date.now() + 15_000;
    while (!finished) {
      assert(Date.now() < deadline, `Launcher did not exit: ${output}`);
      await delay(50);
    }
    assert(!output.includes(profile), "Launcher disclosed a profile path");
    assert(!output.includes(categoryName), "Launcher disclosed a category");
    assert(
      !output.includes("Soft amber backlight"),
      "Launcher disclosed prompt content",
    );
    assert.doesNotMatch(output, /"theme"|\b(light|dark|system)\b/i);
    return { code, output };
  }
  return { child, until, waitExit };
}

async function status(port: number, headers: Record<string, string>) {
  return new Promise<number>((resolve, reject) => {
    const req = request(
      { hostname: "127.0.0.1", port, path: "/api/health", headers },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode ?? 0));
      },
    );
    req.on("error", reject);
    req.end();
  });
}

async function main() {
  assert.equal(
    process.platform,
    "win32",
    "This test exercises Windows launchers",
  );
  const before = snapshot();
  const temp = mkdtempSync(join(tmpdir(), "Prompt Studio E2E "));
  let browser: Browser | undefined;
  try {
    const directory = join(temp, "Production app with spaces");
    // Copy only production inputs and use the installed dependencies through a junction.
    const { mkdirSync } = await import("node:fs");
    mkdirSync(directory);
    for (const name of [
      "dist",
      "migrations",
      "package.json",
      "Install Prompt Studio.bat",
      "Start Prompt Studio.bat",
    ]) {
      cpSync(join(root, name), join(directory, name), { recursive: true });
    }
    symlinkSync(
      join(root, "node_modules"),
      join(directory, "node_modules"),
      "junction",
    );
    const productionBefore = snapshot(directory);
    const profile = join(temp, "private profile");
    const spare = await listen();
    const port = spare.port;
    await spare.close();
    const first = launch(directory, port, profile);
    await first.until((out) => out.includes("Prompt Studio ready"));
    await assert.rejects(
      fetch(`http://127.0.0.2:${port}/api/health`, {
        signal: AbortSignal.timeout(2000),
      }),
      "The listener must bind only to 127.0.0.1",
    );
    assert.equal(await status(port, { host: `127.0.0.1:${port}` }), 200);
    assert((await status(port, { host: "unexpected.example" })) >= 400);
    assert(
      (await status(port, { origin: "https://unexpected.example" })) >= 400,
    );
    const repeat = launch(directory, port, profile);
    await repeat.until((out) => out.includes("Prompt Studio already running"));
    assert.equal((await repeat.waitExit()).code, 0);
    const other = await launch(
      directory,
      port,
      join(temp, "other profile"),
    ).waitExit();
    assert.notEqual(other.code, 0);
    assert.match(other.output, /port/i);
    const relay = await listen(port);
    try {
      const redirected = await launch(
        directory,
        relay.port,
        profile,
      ).waitExit();
      assert.notEqual(redirected.code, 0);
      assert.match(redirected.output, /port/i);
    } finally {
      await relay.close();
    }

    try {
      browser = await chromium.launch();
    } catch {
      browser = await chromium.launch({ channel: "msedge" });
    }
    const context = await browser.newContext({ colorScheme: "dark" });
    const externalRequests: string[] = [];
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === "127.0.0.1" && url.port === String(port))
        await route.continue();
      else {
        externalRequests.push(url.href);
        await route.abort();
      }
    });
    const page = await context.newPage();
    await page.route(
      "**/api/preferences/theme",
      (route) => route.fulfill({ status: 503 }),
      { times: 1 },
    );
    await page.goto(`http://127.0.0.1:${port}`);
    await page.getByRole("heading", { name: "Prompt Studio" }).waitFor();
    await page.getByRole("button", { name: "Retry" }).click();
    await page.getByRole("radio", { name: "Dark", disabled: false }).waitFor();
    await page.route(
      "**/api/preferences/theme",
      (route) => route.fulfill({ status: 503 }),
      { times: 1 },
    );
    await page.getByRole("radio", { name: "Light" }).click();
    await page.getByRole("alert").waitFor();
    assert.equal(
      await page
        .getByRole("radio", { name: "Dark" })
        .getAttribute("aria-checked"),
      "true",
    );
    const dark = () =>
      page.locator("html").evaluate((el) => el.classList.contains("dark"));
    async function choose(name: string, theme: string) {
      const response = page.waitForResponse(
        (res) =>
          res.url().endsWith("/api/preferences/theme") &&
          res.request().method() === "PUT",
      );
      await page
        .getByRole("button", { name, exact: true })
        .or(page.getByRole("radio", { name, exact: true }))
        .click();
      const saved = await response;
      assert.equal(saved.status(), 200);
      assert.deepEqual(await saved.json(), { theme });
    }
    async function screenshot(name: string) {
      const directory = process.env.PROMPT_STUDIO_SCREENSHOT_DIR;
      if (directory)
        await page.screenshot({
          path: join(directory, name + ".png"),
          animations: "disabled",
        });
    }
    const nav = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const workspace = page.getByRole("main", { name: "Workspace" });
    const cardsRegion = workspace.getByRole("region", { name: "Cards" });
    const inspector = workspace.getByRole("complementary", {
      name: "Inspector",
    });
    await expect(nav("Workspace")).toHaveAttribute("aria-pressed", "true");
    await expect(
      workspace.getByRole("navigation", { name: "Browse Library" }),
    ).toBeVisible();
    await expect(
      cardsRegion.getByRole("heading", { name: "Create your first card" }),
    ).toBeVisible();
    await expect(
      inspector.getByText("Select a card to inspect its contents."),
    ).toBeVisible();
    await cardsRegion.getByRole("button", { name: "Open Library" }).click();
    await expect(nav("Library")).toHaveAttribute("aria-pressed", "true");
    await nav("Catalog").click();
    await expect(nav("Catalog")).toHaveAttribute("aria-pressed", "true");
    await nav("Workspace").click();
    await expect(nav("Workspace")).toHaveAttribute("aria-pressed", "true");
    await choose("Light", "light");
    await page.waitForFunction(
      () => !document.documentElement.classList.contains("dark"),
    );
    await screenshot("light");
    await page.emulateMedia({ colorScheme: "dark" });
    assert.equal(await dark(), false);
    await choose("Dark", "dark");
    await page.waitForFunction(() =>
      document.documentElement.classList.contains("dark"),
    );
    await screenshot("dark");
    await screenshot("workspace-empty");
    await page.emulateMedia({ colorScheme: "light" });
    assert.equal(await dark(), true);
    await choose("System", "system");
    await page.waitForFunction(
      () => !document.documentElement.classList.contains("dark"),
    );
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForFunction(() =>
      document.documentElement.classList.contains("dark"),
    );
    const categories = `http://127.0.0.1:${port}/api/categories`;
    const createCategory = (origin: string) =>
      fetch(categories, {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({ name: categoryName }),
      });
    assert.equal(
      (await createCategory("https://unexpected.example")).status,
      403,
    );
    const created = await createCategory(new URL(categories).origin);
    assert.equal(created.status, 201);
    const category = (await created.json()) as { id: string };
    const cards = `http://127.0.0.1:${port}/api/cards`;
    const cardResponse = await fetch(cards, {
      method: "POST",
      headers: {
        origin: new URL(cards).origin,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        title: "Golden hour",
        categoryIds: [category.id],
        parts: [
          { kind: "text", text: literal },
          { kind: "tag", name: "fog" },
        ],
      }),
    });
    assert.equal(cardResponse.status, 201);
    const card = await cardResponse.json();
    await page.route(
      "**/api/cards",
      (route) => route.fulfill({ status: 503 }),
      { times: 1 },
    );
    await page.reload();
    await expect(cardsRegion.getByRole("alert")).toHaveText(
      "Could not load the library.",
    );
    await cardsRegion.getByRole("button", { name: "Retry" }).click();
    await expect(nav("Workspace")).toHaveAttribute("aria-pressed", "true");
    const workspaceCard = cardsRegion.getByRole("button", {
      name: "Golden hour",
      exact: true,
    });
    await workspaceCard.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(workspaceCard).toHaveAttribute("aria-pressed", "true");
    await expect(
      inspector.getByText("Golden hour", { exact: true }),
    ).toBeVisible();
    await expect(inspector).toContainText("Soft amber backlight");
    await workspace
      .getByRole("button", { name: "Favorites", exact: true })
      .click();
    await expect(workspaceCard).toHaveCount(0);
    await expect(inspector).not.toContainText("Golden hour");
    await workspace
      .getByRole("button", { name: categoryName, exact: true })
      .click();
    await workspaceCard.click();
    await expect(inspector).toContainText("Golden hour");
    await screenshot("workspace");
    await nav("Library").click();
    await expect(nav("Library")).toHaveAttribute("aria-pressed", "true");
    await expect(nav("Edit Golden hour")).toBeVisible();
    const idle = connect(port, "127.0.0.1");
    await once(idle, "connect");
    const stopped = await (async () => {
      try {
        assert.equal(await status(port, { host: `127.0.0.1:${port}` }), 200);
        first.child.stdin.write("stop\n");
        return await first.waitExit();
      } finally {
        idle.destroy();
      }
    })();
    assert.equal(stopped.code, 0);
    assert.match(stopped.output, /Prompt Studio stopped/);
    let second = launch(directory, port, profile);
    await second.until((out) => out.includes("Prompt Studio ready"));
    assert.deepEqual(await (await fetch(categories)).json(), [category]);
    assert.deepEqual(await (await fetch(cards)).json(), [card]);
    const saved = await fetch(`http://127.0.0.1:${port}/api/preferences/theme`);
    assert.deepEqual(await saved.json(), { theme: "system" });
    await page.reload();
    await expect(nav("Workspace")).toHaveAttribute("aria-pressed", "true");
    await page
      .getByRole("radio", { name: "System" })
      .and(page.locator('[data-state="on"]'))
      .waitFor();
    await page.waitForFunction(() =>
      document.documentElement.classList.contains("dark"),
    );
    const restart = async () => {
      second.child.stdin.write("stop\n");
      assert.equal((await second.waitExit()).code, 0);
      second = launch(directory, port, profile);
      await second.until((out) => out.includes("Prompt Studio ready"));
    };
    await checkLayout(page, restart, screenshot);
    await checkCatalogEditing(page, profile, screenshot, restart);
    assert.deepEqual(await (await fetch(cards)).json(), [card]);
    await checkCatalog(page, screenshot);
    await checkLibrary(page, screenshot);
    await screenshot("library");
    await checkPreviews(page, screenshot);
    await checkDiscovery(page, screenshot);
    await checkSelection(page, screenshot);
    await checkTrash(page, screenshot, restart);
    await checkCatalogLibrary(page, screenshot, restart);
    assert.deepEqual(
      externalRequests,
      [],
      "The production UI must work offline",
    );
    await context.close();
    second.child.stdin.write("stop\n");
    assert.equal((await second.waitExit()).code, 0);
    const foreign = await listen();
    try {
      const conflict = await launch(
        directory,
        foreign.port,
        profile,
      ).waitExit();
      assert.notEqual(conflict.code, 0);
      assert.match(conflict.output, /port/i);
    } finally {
      await foreign.close();
    }
    assert(existsSync(join(profile, "studio.sqlite")));
    assert.deepEqual(
      snapshot(directory),
      productionBefore,
      "Launch changed the production tree",
    );
  } finally {
    await browser?.close();
    for (const child of children) {
      child.stdin.write("stop\n");
      if (child.pid) {
        await new Promise<void>((resolve) => {
          const killer = spawn(
            "taskkill.exe",
            ["/pid", String(child.pid), "/t", "/f"],
            { stdio: "ignore" },
          );
          killer.on("error", () => resolve());
          killer.on("close", () => resolve());
        });
      }
    }
    rmSync(temp, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
    assert.deepEqual(
      snapshot(),
      before,
      "Production session changed the checkout",
    );
  }
}

await main();
process.stdout.write(
  "S3-1/2 workspace, S0-5/6/7/9 launch, S1-5/6/7/8/9/10 library and S2-2/3/4/5/6/7 catalog checks passed\n",
);
