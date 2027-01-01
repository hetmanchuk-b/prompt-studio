// Run after a production build. Only generated CSVs and disposable profiles.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import console from "node:console";
import { once } from "node:events";
import {
  appendFileSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { cpus, release, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import process from "node:process";
import { setInterval, clearInterval } from "node:timers";
import { URL } from "node:url";

import Database from "better-sqlite3";
import { snapshot } from "./checkout-snapshot.ts";

const count = 1_000_000;
const mib = (n) => +(n / 2 ** 20).toFixed(1);
const seconds = (start) => +((performance.now() - start) / 1000).toFixed(2);
const pad = (n) => String(n).padStart(6, "0");
function name(n) {
  if (!n) return "blue_eyes";
  const tone = n % 100,
    shape = Math.floor(n / 100) % 100;
  return [
    tone ? "tone" + String(tone).padStart(2, "0") : "blue",
    shape ? "shape" + String(shape).padStart(2, "0") : "eyes",
    pad(n),
  ].join("_");
}
function generate(directory) {
  const tags = join(directory, "tags.csv"),
    pairs = join(directory, "pairs.csv");
  writeFileSync(tags, "tag,category,count,alias\n");
  writeFileSync(pairs, "tag_a,tag_b,count\n");
  let rows = "",
    edges = "";
  for (let n = 0; n < count; n++) {
    const tag = name(n);
    rows +=
      [
        tag,
        0,
        n ? 1 + ((n * 7919) % count) : 10000,
        n % 5 ? "" : "quiet_moon" + pad(n),
      ].join(",") + "\n";
    edges += [tag, name((n + 1) % count), n ? 1 : 100].join(",") + "\n";
    if ((n + 1) % 10000 === 0) {
      appendFileSync(tags, rows);
      appendFileSync(pairs, edges);
      rows = edges = "";
    }
  }
  console.log("CSV bytes", statSync(tags).size, statSync(pairs).size);
  return { tags, pairs };
}

function disk(profile) {
  return readdirSync(profile, { recursive: true, withFileTypes: true }).reduce(
    (sum, entry) => {
      if (!entry.isFile()) return sum;
      return (
        sum +
        (statSync(join(entry.parentPath, entry.name), { throwIfNoEntry: false })
          ?.size ?? 0)
      );
    },
    0,
  );
}

async function service(profile, run) {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const child = fork(new URL(import.meta.url), ["serve"], {
    silent: true,
    windowsHide: true,
    env: {
      ...process.env,
      PROMPT_STUDIO_PROFILE_DIR: profile,
      PROMPT_STUDIO_PORT: String(port),
      PROMPT_STUDIO_NO_BROWSER: "1",
    },
  });
  const exited = once(child, "exit");
  let rss = 0,
    peak = 0;
  child.on("message", (value) => {
    rss = value;
    peak = Math.max(peak, rss);
  });
  try {
    await Promise.race([
      once(child, "message"),
      exited.then(() => {
        throw new Error("Service exited before startup");
      }),
    ]);
    await run("http://127.0.0.1:" + port, () => {
      const previous = peak;
      peak = rss;
      return mib(previous);
    });
  } finally {
    if (child.exitCode === null) child.stdin.end("stop\n");
    assert.equal((await exited)[0], 0);
  }
}

async function importTwice(page, files, profile, peak) {
  const { expect } = await import("@playwright/test");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Catalog").click();
  for (let pass = 1; pass <= 2; pass++) {
    await page.getByLabel("Tag CSV (required)").setInputFiles(files.tags);
    await page
      .getByLabel("Statistics CSV (optional)")
      .setInputFiles(files.pairs);
    let high = disk(profile);
    const sample = setInterval(() => {
      high = Math.max(high, disk(profile));
    }, 200);
    try {
      peak();
      const start = performance.now();
      await button("Import from file").click();
      await page.getByText("Files staged", { exact: true }).waitFor();
      const upload = seconds(start);
      await page.getByLabel("Source label").fill("synthetic");
      await page
        .getByLabel("Complete replacement of this source", { exact: true })
        .check();
      const validation = performance.now();
      await button("Validate and preview").click();
      await page
        .getByText("Import preview", { exact: true })
        .waitFor({ timeout: 600000 });
      const validate = seconds(validation);
      const status = await (
        await page.request.get(new URL("/api/catalog/imports", page.url()).href)
      ).json();
      const { tags, pairs } = status.preview;
      assert.equal(tags[pass === 1 ? "new" : "unchanged"], count);
      assert.equal(tags.total, count);
      assert.equal(pairs.total, count);
      assert.equal(pairs.accepted, count);
      assert.equal(pairs.covered, count);
      console.log("Preview", pass, upload, validate);
      const activation = performance.now();
      await button("Apply import").click();
      await page
        .getByText("Import applied", { exact: true })
        .waitFor({ timeout: 600000 });
      console.log("Applied", pass, {
        activationSeconds: seconds(activation),
        totalSeconds: seconds(start),
        peakRssMiB: peak(),
        peakDiskMiB: mib(high),
        profileMiB: mib(disk(profile)),
      });
      await button("Done").click();
      await expect(button("Download catalog")).toBeEnabled();
    } finally {
      clearInterval(sample);
    }
    assert(!readdirSync(profile).some((file) => file.endsWith(".part")));
  }
}

async function measure(origin) {
  const queries = [
    "",
    "blue_eyes",
    "eyes blue",
    "blu ey",
    "lue",
    "ey",
    "blue",
    "b",
    "quiet 731",
    "7319",
    "moon417",
    "missing",
  ];
  const values = [];
  const slow = new Map();
  for (let pass = 0; pass <= 5; pass++) {
    for (const query of queries) {
      const start = performance.now();
      const response = await globalThis.fetch(origin + "/api/catalog/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      assert.equal(response.status, 200);
      const { items } = await response.json();
      const elapsed = performance.now() - start;
      assert(items.length <= 100);
      assert.equal(items.length === 0, query === "missing");
      if (query === "blue_eyes") assert.equal(items[0].name, query);
      if (pass) {
        values.push(elapsed);
        if (elapsed > 100) slow.set(query, (slow.get(query) ?? 0) + 1);
      }
    }
  }
  console.log("Synthetic requests over 100 ms", Object.fromEntries(slow));
  values.sort((a, b) => a - b);
  const percentile = (p) => values[Math.ceil(values.length * p) - 1].toFixed(1);
  console.log(
    "Loopback ms",
    values.length,
    percentile(0.5),
    percentile(0.95),
    percentile(1),
  );
}

async function main() {
  // Keep Playwright and the offline test out of the measured service process.
  const { chromium } = await import("@playwright/test");
  const { checkOfflineCatalog } = await import("./catalog-offline.e2e.ts");
  const before = snapshot();
  const temp = mkdtempSync(join(tmpdir(), "catalog-workflow-"));
  const profile = join(temp, "primary");
  let browser;
  const blocked = [];
  try {
    console.log(
      process.platform,
      release(),
      cpus()[0].model,
      cpus().length,
      mib(totalmem()),
      process.version,
    );
    const files = generate(temp);
    browser = await chromium
      .launch()
      .catch(() => chromium.launch({ channel: "msedge" }));
    async function visit(origin, run) {
      const context = await browser.newContext({ serviceWorkers: "block" });
      await context.route("**/*", (route) => {
        if (new URL(route.request().url()).origin === origin)
          return route.continue();
        blocked.push(true);
        return route.abort();
      });
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(30000);
        await page.goto(origin);
        await run(page);
      } finally {
        await context.close();
      }
    }
    await service(profile, (origin, peak) =>
      visit(origin, (page) => importTwice(page, files, profile, peak)),
    );
    const db = new Database(join(profile, "studio.sqlite"), {
      readonly: true,
      fileMustExist: true,
    });
    try {
      for (const [table, total] of Object.entries({
        catalog_tags: count,
        catalog_aliases: count / 5,
        catalog_pairs: count,
        cards: 0,
      })) {
        assert.equal(
          db
            .prepare("SELECT count(*) FROM " + table)
            .pluck()
            .get(),
          total,
        );
      }
      console.log(
        "SQLite",
        db.prepare("SELECT sqlite_version()").pluck().get(),
        "Closed MiB",
        mib(disk(profile)),
      );
    } finally {
      db.close();
    }
    await service(profile, async (origin) => {
      await measure(origin);
      await visit(origin, checkOfflineCatalog);
    });
    await service(join(temp, "isolated"), async (origin) => {
      const search = await globalThis.fetch(origin + "/api/catalog/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      assert.deepEqual((await search.json()).items, []);
      assert.deepEqual(
        await (await globalThis.fetch(origin + "/api/cards")).json(),
        [],
      );
    });
    assert.equal(blocked.length, 0);
  } finally {
    await browser?.close();
    rmSync(temp, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
    assert.deepEqual(snapshot(), before, "Checkout changed during benchmark");
  }
  console.log("S2-8 offline workflow, isolation and checkout checks passed");
}

if (process.argv[2] === "serve") {
  assert(process.env.PROMPT_STUDIO_PROFILE_DIR && process.send);
  const { launch } = await import("../dist/server/launch.js");
  await launch();
  const sample = () => process.send(process.memoryUsage.rss());
  sample();
  setInterval(sample, 200).unref();
} else await main();
