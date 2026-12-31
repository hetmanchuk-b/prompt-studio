import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { expect, test } from "vitest";

test.skipIf(!existsSync(".git"))(
  "S0-2: Git excludes private files and keeps portable inputs",
  () => {
    const privateFiles = [
      "sample.sqlite",
      "sample.sqlite-wal",
      "sample.sqlite-shm",
      "sample.sqlite-journal",
      "nested/test.db",
      ".env",
      ".env.local",
      "backups/example.json",
      "example.bak",
      "example.zip",
      "playwright-report/index.html",
      "test-results/trace.json",
      ".idea/workspace.xml",
    ];
    const portable = [
      ".env.example",
      "migrations/0000_init.sql",
      "pnpm-lock.yaml",
    ];
    const result = spawnSync("git", ["check-ignore", "--no-index", "--stdin"], {
      input: [...privateFiles, ...portable].join("\n") + "\n",
      encoding: "utf8",
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim().split(/\r?\n/)).toEqual(privateFiles);
  },
);
