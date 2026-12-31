import Database from "better-sqlite3";
import { closeSync, openSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import type { ImportIssue, ImportStatus } from "../shared/catalog-import.js";
import type { ReviewInput } from "./catalog-worker.js";

export function startReview(
  status: ImportStatus,
  input: Omit<ReviewInput, "stage">,
  clearFiles: () => void,
) {
  const stage = join(
    input.directory,
    `catalog-${process.pid}-${status.id}-review.part`,
  );
  closeSync(openSync(stage, "wx", 0o600));
  let worker: Worker;
  try {
    const entry = import.meta.url.endsWith(".ts")
      ? "./catalog-worker.ts"
      : "./catalog-worker.js";
    worker = new Worker(new URL(entry, import.meta.url), {
      workerData: { ...input, stage },
    });
  } catch (error) {
    rmSync(stage, { force: true });
    throw error;
  }
  status.state = "validating";
  let closing = false;
  let result: Partial<ImportStatus> | undefined;
  function cleanup() {
    rmSync(stage, { force: true });
    clearFiles();
  }
  const finished = new Promise<void>((resolve) => {
    worker.on("message", (patch: Partial<ImportStatus>) => {
      if (patch.state === "failed" || patch.state === "applied") result = patch;
      else if (!closing) Object.assign(status, patch);
    });
    // Unexpected worker failures are reported on exit without exposing paths.
    worker.once("error", () => {
      result = undefined;
    });
    worker.once("exit", () => {
      try {
        cleanup();
      } catch {
        // Retry on dismissal. Never describe a committed import as rolled back.
        if (result?.state !== "applied")
          result = { state: "failed", error: "storage" };
      }
      if (!closing)
        Object.assign(
          status,
          result ?? {
            state: "failed",
            error: status.state === "applying" ? "activation" : "validation",
          },
        );
      resolve();
    });
  });
  return {
    apply() {
      const counts = status.preview?.tags;
      if (
        closing ||
        status.state !== "preview" ||
        !counts ||
        !(counts.new + counts.updated + counts.unchanged)
      )
        return null;
      status.state = "applying";
      worker.postMessage("apply");
      return status;
    },
    issues(offset: number) {
      if (closing || status.state !== "preview") return null;
      const db = new Database(stage, { readonly: true, fileMustExist: true });
      try {
        return db
          .prepare<[number], ImportIssue>(
            "SELECT * FROM issues ORDER BY file DESC,row LIMIT 50 OFFSET ?",
          )
          .all(offset);
      } finally {
        db.close();
      }
    },
    async close() {
      closing = true;
      if (status.state !== "applying") worker.postMessage("cancel");
      await finished;
      cleanup();
    },
  };
}
