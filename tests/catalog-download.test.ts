import Database from "better-sqlite3";
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { catalogTransfers } from "../src/server/catalog-transfer.js";
import { createServer } from "../src/server/app.js";
import {
  packageBytes,
  packageRevision,
  packageSource,
} from "../src/shared/catalog-import.js";

const tags = "tag,category,count,alias\nriver,0,8,\nbank,0,10,\n";
const pairs = "tag_a,tag_b,count\nriver,bank,5.0\n";
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const sample = {
  sizes: { tags: tags.length, pairs: pairs.length },
  hashes: { tags: hash(tags), pairs: hash(pairs) },
};

function directory() {
  const dir = mkdtempSync(join(tmpdir(), "catalog-download-"));
  onTestFinished(() => rmSync(dir, { force: true, recursive: true }));
  return dir;
}
afterEach(() => {
  vi.unstubAllGlobals();
});

test("S2-3: the recommended source owns its revision, accepted pairs and credits", async () => {
  const dir = directory();
  const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: dir });
  await server.close();
  const remote = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(tags))
    .mockResolvedValueOnce(new Response(pairs));
  vi.stubGlobal("fetch", remote);
  const jobs = catalogTransfers(dir, sample);
  const job = jobs.start({ kind: "download" })!;
  try {
    await vi.waitFor(() => expect(job.state).toBe("staged"));
    expect(
      jobs.preview(job.id, { source: "manual", replace: false }),
    ).toBeNull();
    jobs.preview(job.id, {});
    await vi.waitFor(() => expect(job.state).toBe("preview"), {
      timeout: 3000,
    });
    expect(job.preview).toMatchObject({
      source: packageSource,
      replace: true,
      pairs: { accepted: 1, covered: 2 },
    });
    jobs.review(job.id)!.apply();
    await vi.waitFor(() => expect(job.state).toBe("applied"), {
      timeout: 3000,
    });
    const db = new Database(join(dir, "studio.sqlite"), { readonly: true });
    try {
      expect(
        db
          .prepare(
            "SELECT source_key,revision,pairs_revision FROM catalog_sources",
          )
          .get(),
      ).toEqual({
        source_key: packageSource,
        revision: packageRevision,
        pairs_revision: packageRevision,
      });
      expect(
        db.prepare("SELECT notice FROM catalog_source_notices").pluck().get(),
      ).toContain("MIT License");
      expect(
        db.prepare("SELECT pair_count FROM catalog_pairs").pluck().get(),
      ).toBe(5);
      expect(db.prepare("SELECT * FROM tags").all()).toEqual([]);
    } finally {
      db.close();
    }
  } finally {
    await jobs.review(job.id)?.close();
    jobs.discard();
  }
});

test("S2-2: an explicit POST starts the pinned package and cancelling aborts live I/O", async () => {
  const dir = directory();
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      stream = controller;
    },
  });
  const remote = vi.fn<typeof fetch>().mockResolvedValue(new Response(body));
  vi.stubGlobal("fetch", remote);
  const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: dir });
  const url = "/api/catalog/imports";
  try {
    await server.ready();
    expect(remote).not.toHaveBeenCalled();
    const invalid = await server.inject({
      method: "POST",
      url,
      payload: { kind: "download", url: "https://example.invalid" },
    });
    expect(invalid.statusCode).toBe(400);
    expect(remote).not.toHaveBeenCalled();
    const job = (
      await server.inject({
        method: "POST",
        url,
        payload: { kind: "download" },
      })
    ).json();
    expect(job).toMatchObject({ total: packageBytes, state: "transferring" });
    expect(remote).toHaveBeenCalledExactlyOnceWith(
      `https://huggingface.co/datasets/${packageSource}/resolve/${packageRevision}/danbooru_tags.csv`,
      expect.objectContaining({ credentials: "omit" }),
    );
    stream.enqueue(Buffer.from(tags));
    await vi.waitFor(async () =>
      expect((await server.inject(url)).json().received).toBe(tags.length),
    );
    expect(
      (await server.inject({ method: "DELETE", url: url + "/" + job.id }))
        .statusCode,
    ).toBe(204);
    expect(remote.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    stream.close();
    expect((await server.inject(url)).json()).toBeNull();
    expect(readdirSync(dir).filter((name) => name.endsWith(".part"))).toEqual(
      [],
    );
    expect((await server.inject("/api/cards")).json()).toEqual([]);
  } finally {
    await server.close();
  }
});

test.each(["ok", "http", "short", "corrupt"])(
  "S2-2: paired download checks the second response (%s)",
  async (mode) => {
    const dir = directory();
    const remote = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(tags))
      .mockResolvedValueOnce(
        mode === "http"
          ? new Response(null, { status: 503 })
          : new Response(
              mode === "short"
                ? pairs.slice(1)
                : mode === "corrupt"
                  ? pairs.replace("5", "4")
                  : pairs,
            ),
      );
    vi.stubGlobal("fetch", remote);
    const jobs = catalogTransfers(dir, sample);
    try {
      jobs.start({ kind: "download" });
      await vi.waitFor(() =>
        expect(jobs.status()?.state).toBe(mode === "ok" ? "staged" : "failed"),
      );
      expect(remote.mock.calls[1]?.[0]).toBe(
        `https://huggingface.co/datasets/${packageSource}/resolve/${packageRevision}/danbooru_tags_cooccurrence.csv`,
      );
      if (mode === "ok") {
        expect(
          readdirSync(dir)
            .map((name) => readFileSync(join(dir, name), "utf8"))
            .sort(),
        ).toEqual([tags, pairs].sort());
      } else {
        expect(jobs.status()?.error).toBe(
          mode === "http" ? "transfer" : "integrity",
        );
        expect(readdirSync(dir)).toEqual([]);
      }
    } finally {
      jobs.discard();
    }
    expect(readdirSync(dir)).toEqual([]);
  },
);

test("S2-2: recovery leaves a running launcher's staging files alone", () => {
  const dir = directory();
  const child = spawnSync(process.execPath, ["-e", "process.exit(0)"]);
  expect(child.status).toBe(0);
  const name = `catalog-${child.pid}-${randomUUID()}-tags.part`;
  const jobs = catalogTransfers(dir);
  const job = jobs.start({ kind: "local", tags: tags.length })!;
  jobs.upload(job.id, "tags", 0, Buffer.from(tags));
  writeFileSync(join(dir, name), "interrupted");
  writeFileSync(join(dir, "unrelated.part"), "keep");
  catalogTransfers(dir);
  expect(readdirSync(dir)).not.toContain(name);
  expect(readdirSync(dir)).toHaveLength(2);
  jobs.discard();
  expect(readdirSync(dir)).toEqual(["unrelated.part"]);
});
