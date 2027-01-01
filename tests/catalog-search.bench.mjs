// Run with Node after building the server. Use a fresh disposable profile.
import console from "node:console";
import process from "node:process";
import { performance } from "node:perf_hooks";
import Database from "better-sqlite3";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir, cpus, totalmem, release, platform } from "node:os";
import { join } from "node:path";
import { createServer } from "../dist/server/app.js";

const profile = mkdtempSync(join(tmpdir(), "search-million-"));
const file = join(profile, "studio.sqlite");
const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: profile });
const samples = [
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
const percentile = (values, p) =>
  [...values]
    .sort((a, b) => a - b)
    .at(Math.ceil(values.length * p) - 1)
    .toFixed(1);
try {
  await server.ready();
  console.log(
    platform(),
    release(),
    cpus()[0].model,
    cpus().length,
    Math.round(totalmem() / 2 ** 30),
    "GiB",
    process.version,
  );
  const db = new Database(file, { fileMustExist: true });
  try {
    db.exec(`
      INSERT INTO catalog_sources VALUES(1,'synthetic','1',NULL);
      WITH RECURSIVE seq(n) AS (VALUES(0) UNION ALL SELECT n+1 FROM seq WHERE n<999999)
      INSERT INTO catalog_tags(id,source_id,name,category,post_count)
      SELECT printf('id-%06d',n),1,
        CASE WHEN n=0 THEN 'blue_eyes' ELSE
          CASE WHEN n%100=0 THEN 'blue' ELSE printf('tone%02d',n%100) END || '_' ||
          CASE WHEN (n/100)%100=0 THEN 'eyes' ELSE printf('shape%02d',(n/100)%100) END || '_' ||
          printf('%06d',n) END,0,(n*7919)%1000000 FROM seq;
      INSERT INTO catalog_aliases
      SELECT tag_key,'source',0,printf('quiet_moon%06d',tag_key) FROM catalog_tags WHERE tag_key%5=0;
    `);
  } finally {
    db.close();
  }
  async function request(query) {
    const start = performance.now();
    const response = await server.inject({
      method: "POST",
      url: "/api/catalog/search",
      payload: { query },
    });
    if (response.statusCode !== 200) throw new Error("Search failed");
    const page = response.json();
    if (
      page.items.length > 100 ||
      (query === "blue_eyes" && page.items[0]?.name !== "blue_eyes")
    )
      throw new Error("Incorrect search results");
    return performance.now() - start;
  }
  console.log(
    "Index ms",
    Math.round(await request("")),
    "database MiB",
    Math.round(statSync(file).size / 2 ** 20),
  );
  const results = new Map(samples.map((q) => [q, []]));
  for (let round = 0; round < 6; round++) {
    for (const q of samples) {
      const elapsed = await request(q);
      if (round) results.get(q).push(elapsed);
      if (!round) console.log("warmup", q, Math.round(elapsed));
    }
  }
  for (const [q, t] of results)
    console.log(q || "browse", percentile(t, 0.5), percentile(t, 0.95));
  const all = [...results.values()].flat();
  console.log(
    "Overall median / p95 (ms)",
    percentile(all, 0.5),
    percentile(all, 0.95),
  );
  for (const q of ["quiet", "tone"])
    console.log("Broad match", q, Math.round(await request(q)), "ms");
} finally {
  await server.close();
  rmSync(profile, { recursive: true, force: true });
}
