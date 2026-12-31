import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { readCatalogCsv } from "../src/server/catalog-csv.js";

const header = "tag,category,count,alias";
const pairHeader = "tag_a,tag_b,count";

async function withCsv<T>(
  bytes: string | Buffer,
  fn: (path: string) => Promise<T>,
): Promise<T> {
  const directory = mkdtempSync(join(tmpdir(), "catalog-csv-"));
  const path = join(directory, "synthetic.csv");
  try {
    writeFileSync(path, bytes);
    return await fn(path);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

async function collect(
  bytes: string | Buffer,
  file: "tags" | "pairs" = "tags",
) {
  const rows: [number, string[]][] = [];
  const hash = await withCsv(bytes, (path) =>
    readCatalogCsv(path, file, new AbortController().signal, (row, fields) =>
      rows.push([row, fields]),
    ),
  );
  return { hash, rows };
}

test("validates headers and preserves field text and raw byte digest", async () => {
  const csv =
    `\uFEFF${header}\r\n` +
    'synthetic,0,42,"mist,haze\r\n雪, ""quoted"", a\\b"\n' +
    " padded ,0,12,\uFEFF\n" +
    "last,5,1,";
  expect(await collect(csv)).toEqual({
    hash: createHash("sha256").update(csv).digest("hex"),
    rows: [
      [2, ["synthetic", "0", "42", 'mist,haze\r\n雪, "quoted", a\\b']],
      [3, [" padded ", "0", "12", "\uFEFF"]],
      [4, ["last", "5", "1", ""]],
    ],
  });
  expect((await collect(`${pairHeader}\na,b,1.0\n`, "pairs")).rows).toEqual([
    [2, ["a", "b", "1.0"]],
  ]);
  expect((await collect(header)).rows).toEqual([]);
});

test("handles quote, UTF-8 sequence and record terminator across read boundaries", async () => {
  const chunkSize = 64 * 1024;
  const prefix = `${header}\r\nsynthetic,0,1,"`;
  let csv =
    prefix + "a".repeat(chunkSize - 1 - Buffer.byteLength(prefix)) + '""';
  csv += "b".repeat(2 * chunkSize - 1 - Buffer.byteLength(csv)) + "雪";
  csv += "c".repeat(3 * chunkSize - 2 - Buffer.byteLength(csv)) + '"\r\n';
  const value = csv.slice(prefix.length, -3).replace('""', '"');
  expect((await collect(csv + "other,0,1,")).rows).toEqual([
    [2, ["synthetic", "0", "1", value]],
    [3, ["other", "0", "1", ""]],
  ]);
});

const invalidCases: [string | Buffer, string, number][] = [
  ["", "header", 1],
  ["tag_a,tag_b,count\na,b,1", "header", 1],
  ['"tag",category,count,alias\n', "header", 1],
  [`${header}\r`, "syntax", 1],
  [`${header}\na,b,c,"unfinished`, "syntax", 2],
  [`${header}\na,b,c,mis"quoted`, "syntax", 2],
  [`${header}\na,b,c,"closed" `, "syntax", 2],
  [`${header}\na,b,c,d\rother`, "syntax", 2],
  [
    Buffer.concat([Buffer.from(`${header}\na,b,c,`), Buffer.from([0xff])]),
    "encoding",
    2,
  ],
  [`${header}\n${"x".repeat(1024 * 1024 + 1)}`, "record-limit", 2],
  [`${header}\n"${"雪".repeat(350_000)}"`, "record-limit", 2],
];

test.each(invalidCases)(
  "rejects invalid structure or unsafe record size %#",
  async (csv, reason, row) => {
    await expect(collect(csv)).rejects.toMatchObject({ reason, row });
  },
);

test("enforces the record byte limit without counting its terminator", async () => {
  const value = "x".repeat(1024 * 1024);
  expect((await collect(`${header}\n${value}\r\n`)).rows).toEqual([
    [2, [value]],
  ]);
});

test("yields between chunks so validation can be canceled", async () => {
  const csv = `${header}\n${"synthetic,0,42,\n".repeat(50_000)}`;
  const controller = new AbortController();
  let rows = 0;
  await withCsv(csv, async (path) => {
    await expect(
      readCatalogCsv(path, "tags", controller.signal, () => {
        if (++rows === 1) setImmediate(() => controller.abort());
      }),
    ).rejects.toHaveProperty("name", "AbortError");
  });
  expect(rows).toBeGreaterThan(0);
  expect(rows).toBeLessThan(50_000);
});
