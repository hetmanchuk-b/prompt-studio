export const packageSource = "newtextdoc1111/danbooru-tag-csv";
export const packageRevision = "fdf2772213f13d46bff60fc5ebd876e1a811a053";
export const packageSizes = { tags: 1565830, pairs: 103263669 };
export const packageBytes = packageSizes.tags + packageSizes.pairs;
export const chunkSize = 1024 * 1024;
export const maxFileBytes = 2 * 1024 ** 3;

export type ImportRequest =
  { kind: "download" } | { kind: "local"; tags: number; pairs?: number };
export interface ImportStatus {
  id: string;
  kind: ImportRequest["kind"];
  state: "transferring" | "staged" | "failed";
  file: "tags" | "pairs";
  received: number;
  total: number;
  error?: "transfer" | "integrity" | "header" | "storage";
}
