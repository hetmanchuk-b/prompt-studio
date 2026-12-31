import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { setImmediate } from "node:timers/promises";

const headers = {
  tags: "tag,category,count,alias",
  pairs: "tag_a,tag_b,count",
};
const recordLimit = 1024 * 1024;

type Reason = "header" | "syntax" | "encoding" | "record-limit";

export class CatalogCsvError extends Error {
  readonly row: number;
  readonly reason: Reason;

  constructor(row: number, reason: Reason) {
    super(`Invalid catalog CSV (${reason}, record ${row})`);
    this.row = row;
    this.reason = reason;
  }
}

// Scan bytes so that the bound is independent of encoding and chunk boundaries.
// Decode only complete fields, preserving any BOM outside the first header field.
export async function readCatalogCsv(
  path: string,
  file: "tags" | "pairs",
  signal: AbortSignal,
  onRow: (row: number, fields: string[]) => void,
): Promise<string> {
  signal.throwIfAborted();
  const hash = createHash("sha256");
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const field = Buffer.allocUnsafe(recordLimit);
  let used = 0;
  let size = 0;
  let row = 1;
  let fields: string[] = [];
  let state: "start" | "unquoted" | "quoted" | "afterQuote" | "afterCR" =
    "start";

  function fail(reason: Reason): never {
    throw new CatalogCsvError(row, reason);
  }

  function finishField() {
    let value: string;
    try {
      value = decoder.decode(field.subarray(0, used));
    } catch {
      return fail("encoding");
    }
    if (row === 1 && fields.length === 0) value = value.replace(/^\uFEFF/, "");
    fields.push(value);
    used = 0;
  }

  function finishRecord() {
    signal.throwIfAborted();
    if (row === 1) {
      if (fields.join(",") !== headers[file]) fail("header");
    } else {
      onRow(row, fields);
    }
    row++;
    fields = [];
    size = 0;
    state = "start";
  }

  const stream = createReadStream(path, { signal });
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    hash.update(chunk);
    for (const byte of chunk) {
      if (state === "afterCR") {
        if (byte !== 10) fail("syntax");
        finishRecord();
        continue;
      }

      if (state !== "quoted" && (byte === 10 || byte === 13)) {
        finishField();
        if (byte === 13) state = "afterCR";
        else finishRecord();
        continue;
      }

      if (++size > recordLimit) fail("record-limit");

      if (state === "quoted") {
        if (byte === 34) state = "afterQuote";
        else field[used++] = byte;
      } else if (byte === 44) {
        finishField();
        state = "start";
      } else if (byte === 34) {
        if (state === "afterQuote") {
          field[used++] = byte;
          state = "quoted";
        } else if (state === "start") {
          if (row === 1) fail("header");
          state = "quoted";
        } else {
          fail("syntax");
        }
      } else {
        if (state === "afterQuote") fail("syntax");
        field[used++] = byte;
        state = "unquoted";
      }
    }

    await setImmediate();
    signal.throwIfAborted();
  }

  if (state === "quoted" || state === "afterCR") fail("syntax");
  if (size > 0) {
    finishField();
    finishRecord();
  }
  if (row === 1) fail("header");
  return hash.digest("hex");
}
