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
  state:
    | "transferring"
    | "staged"
    | "validating"
    | "preview"
    | "applying"
    | "applied"
    | "failed";
  file: "tags" | "pairs";
  received: number;
  total: number;
  error?:
    | "transfer"
    | "integrity"
    | "header"
    | "storage"
    | "validation"
    | "activation";
  preview?: ImportPreview;
  processed?: number;
  csvError?: {
    file: "tags" | "pairs";
    row: number;
    reason: "header" | "syntax" | "encoding" | "record-limit";
  };
}

export interface ImportIssue {
  file: "tags" | "pairs";
  row: number;
  reason:
    "columns" | "name" | "category" | "count" | "conflict" | "unknown" | "self";
}
export interface ImportPreview {
  source: string;
  replace: boolean;
  retireBlocked: boolean;
  clearsPairs: boolean;
  tags: {
    total: number;
    new: number;
    updated: number;
    unchanged: number;
    duplicate: number;
    rejected: number;
    outdated: number;
  };
  pairs: {
    total: number;
    accepted: number;
    duplicate: number;
    rejected: number;
    covered: number;
  };
  issues: ImportIssue[];
}
