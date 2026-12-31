import Database from "better-sqlite3";
import { parentPort, workerData } from "node:worker_threads";
import { join } from "node:path";
import type {
  ImportPreview,
  ImportStatus,
  ImportIssue,
} from "../shared/catalog-import.js";
import { CatalogCsvError, readCatalogCsv } from "./catalog-csv.ts";
import { validation } from "./catalog-validation.ts";
import { activate, compare } from "./catalog-activation.ts";

export interface ReviewInput {
  directory: string;
  stage: string;
  files: { path: string; hash: string }[];
  source: string;
  replace: boolean;
  revision?: string;
}

const port = parentPort!;
const input: ReviewInput = workerData;
const controller = new AbortController();
const decision = new Promise<boolean>((resolve) => {
  port.on("message", (command) => {
    if (command === "cancel") controller.abort();
    resolve(command === "apply");
  });
});
function notify(status: Partial<ImportStatus>) {
  port.postMessage(status);
}

async function review(db: Database.Database) {
  db.pragma("foreign_keys=ON");
  db.pragma("temp_store=MEMORY");
  db.prepare("ATTACH DATABASE ? AS stage").run(input.stage);
  // Only disposable staging pages are written before confirmation.
  db.pragma("stage.journal_mode=OFF");
  const report: ImportPreview = {
    source: input.source,
    replace: input.replace,
    retireBlocked: false,
    clearsPairs: false,
    tags: {
      total: 0,
      new: 0,
      updated: 0,
      unchanged: 0,
      duplicate: 0,
      rejected: 0,
      outdated: 0,
    },
    pairs: { total: 0, accepted: 0, duplicate: 0, rejected: 0, covered: 0 },
    issues: [],
  };
  const rows = validation(db, report);
  let processed = 0;
  db.exec("BEGIN");
  for (const [index, part] of input.files.entries()) {
    const file = index === 0 ? "tags" : "pairs";
    const accept = file === "tags" ? rows.tag : rows.pair;
    currentFile = file;
    notify({ file, processed });
    const digest = await readCatalogCsv(
      part.path,
      file,
      controller.signal,
      (row, fields) => {
        accept(row, fields);
        if (++processed % 10000 === 0) notify({ processed });
      },
    );
    if (digest !== part.hash) {
      notify({ state: "failed", error: "integrity" });
      return;
    }
  }
  db.exec("COMMIT");
  controller.signal.throwIfAborted();
  const key = input.revision ? input.source : "local:" + input.source;
  const revision =
    input.revision ?? input.files.map((part) => part.hash).join(":");
  const before = compare(db, key, report);
  report.issues = db
    .prepare<[], ImportIssue>(
      "SELECT * FROM stage.issues ORDER BY file DESC,row LIMIT 50",
    )
    .all();
  notify({ state: "preview", processed, preview: report });
  if (!(await decision)) return;
  try {
    activate(db, key, revision, before, report);
    notify({ state: "applied" });
  } catch {
    notify({ state: "failed", error: "activation" });
  }
}

async function run() {
  let db: Database.Database | undefined;
  try {
    db = new Database(join(input.directory, "studio.sqlite"), {
      fileMustExist: true,
    });
    await review(db);
  } catch (error) {
    if (error instanceof CatalogCsvError)
      notify({
        state: "failed",
        error: "validation",
        csvError: {
          file: currentFile,
          row: error.row,
          reason: error.reason,
        },
      });
    else if (!controller.signal.aborted)
      notify({ state: "failed", error: "storage" });
  } finally {
    db?.close();
    port.close();
  }
}
let currentFile: ImportIssue["file"] = "tags";
void run();
