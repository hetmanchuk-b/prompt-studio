import { startReview } from "./catalog-review.js";
import { createHash, randomUUID } from "node:crypto";
import {
  closeSync,
  openSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  packageRevision,
  packageSizes,
  packageSource,
  type ImportRequest,
  type ImportStatus,
} from "../shared/catalog-import.js";

const headers = {
  tags: "tag,category,count,alias",
  pairs: "tag_a,tag_b,count",
};
const filenames = {
  tags: "danbooru_tags.csv",
  pairs: "danbooru_tags_cooccurrence.csv",
};
const recommended = {
  sizes: packageSizes,
  hashes: {
    tags: "a48e1e63b81e8e4fc3091c660fd763e9d05e19beea3b98d1ee78d00ed10ac9d3",
    pairs: "29bf95d3dd2f4b1038ac26b3fee371ebbe67d9b622b32d274c9486dbde56077a",
  },
};

// A second launcher opens the profile before it discovers the running service.
function recover(directory: string) {
  for (const name of readdirSync(directory)) {
    const match =
      /^catalog-(\d{1,10})-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}-(tags|pairs|review)\.part$/.exec(
        name,
      );
    if (!match) continue;
    try {
      process.kill(Number(match[1]), 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ESRCH")
        rmSync(join(directory, name), { force: true });
    }
  }
}

class Transfer {
  readonly status: ImportStatus;
  readonly controller = new AbortController();
  review?: ReturnType<typeof startReview>;
  readonly files: { path: string; hash: string }[] = [];
  private readonly paths = new Set<string>();
  private readonly sizes: { tags: number; pairs?: number };
  private fd?: number;
  private hash = createHash("sha256");
  private prefix = Buffer.alloc(0);
  offset = 0;

  constructor(
    private directory: string,
    input: ImportRequest,
    private source: typeof recommended,
  ) {
    this.sizes = input.kind === "download" ? source.sizes : input;
    this.status = {
      id: randomUUID(),
      kind: input.kind,
      file: "tags",
      state: "transferring",
      received: 0,
      total: this.sizes.tags + (this.sizes.pairs ?? 0),
    };
  }

  private closeFile() {
    if (this.fd !== undefined) {
      const fd = this.fd;
      this.fd = undefined;
      closeSync(fd);
    }
  }

  discard() {
    this.controller.abort();
    this.closeFile();
    for (const path of this.paths) {
      rmSync(path, { force: true });
      this.paths.delete(path);
    }
  }

  fail(error: NonNullable<ImportStatus["error"]>) {
    this.status.state = "failed";
    this.status.error = error;
    try {
      this.discard();
    } catch {
      this.status.error = "storage";
    }
  }

  append(bytes: Uint8Array) {
    const { file, id } = this.status;
    if (this.offset + bytes.length > this.sizes[file]!)
      return this.fail("integrity");
    try {
      if (this.fd === undefined) {
        const path = join(
          this.directory,
          `catalog-${process.pid}-${id}-${file}.part`,
        );
        this.fd = openSync(path, "wx", 0o600);
        this.paths.add(path);
      }
      writeFileSync(this.fd, bytes);
    } catch {
      return this.fail("storage");
    }
    if (this.prefix.length < 64)
      this.prefix = Buffer.concat([
        this.prefix,
        bytes.subarray(0, 64 - this.prefix.length),
      ]);
    this.hash.update(bytes);
    this.offset += bytes.length;
    this.status.received += bytes.length;
  }

  finishFile() {
    const { file, kind } = this.status;
    try {
      this.closeFile();
    } catch {
      return this.fail("storage");
    }
    const hash = this.hash.digest("hex");
    if (
      this.offset !== this.sizes[file] ||
      (kind === "download" && hash !== this.source.hashes[file])
    )
      return this.fail("integrity");
    const header = this.prefix
      .toString("utf8")
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/, 1)[0];
    if (header !== headers[file]) return this.fail("header");
    this.files.push({ path: [...this.paths].at(-1)!, hash });
    if (file === "tags" && this.sizes.pairs) {
      this.offset = 0;
      this.hash = createHash("sha256");
      this.prefix = Buffer.alloc(0);
      this.status.file = "pairs";
    } else this.status.state = "staged";
  }

  upload(bytes: Buffer) {
    this.append(bytes);
    if (
      this.status.state === "transferring" &&
      this.offset === this.sizes[this.status.file]
    )
      this.finishFile();
  }

  async download() {
    const signal = AbortSignal.any([
      this.controller.signal,
      AbortSignal.timeout(30 * 60 * 1000),
    ]);
    try {
      for (const file of ["tags", "pairs"] as const) {
        const url = `https://huggingface.co/datasets/${packageSource}/resolve/${packageRevision}/${filenames[file]}`;
        const response = await fetch(url, { signal, credentials: "omit" });
        if (!response.ok || !response.body) return this.fail("transfer");
        for await (const chunk of response.body) {
          signal.throwIfAborted();
          this.append(chunk);
          if (this.status.state === "failed") return;
        }
        signal.throwIfAborted();
        this.finishFile();
        if (this.status.state === "failed") return;
      }
    } catch {
      if (!this.controller.signal.aborted) this.fail("transfer");
    }
  }
}

export function catalogTransfers(directory: string, source = recommended) {
  recover(directory);
  let current: Transfer | undefined;
  return {
    status: () => current?.status ?? null,
    start(input: ImportRequest) {
      if (current) return null;
      current = new Transfer(directory, input, source);
      if (input.kind === "download") void current.download();
      return current.status;
    },
    upload(id: string, file: string, offset: number, bytes: Buffer) {
      if (
        !current ||
        current.status.id !== id ||
        current.status.kind !== "local" ||
        current.status.state !== "transferring" ||
        current.status.file !== file ||
        current.offset !== offset ||
        !bytes.length
      )
        return null;
      current.upload(bytes);
      return current.status;
    },
    preview(id: string, options: { source?: string; replace?: boolean }) {
      if (
        !current ||
        current.status.id !== id ||
        current.status.state !== "staged"
      )
        return null;
      const download = current.status.kind === "download";
      if (
        download
          ? Object.keys(options).length !== 0
          : !options.source?.trim() || options.replace === undefined
      )
        return null;
      try {
        const transfer = current;
        current.review = startReview(
          current.status,
          {
            directory,
            files: current.files,
            source: download ? packageSource : options.source!.trim(),
            replace: download || options.replace!,
            revision: download ? packageRevision : undefined,
          },
          () => transfer.discard(),
        );
      } catch {
        current.fail("storage");
      }
      return current.status;
    },
    review(id: string) {
      return current?.status.id === id ? current.review : undefined;
    },
    discard() {
      current?.discard();
      current = undefined;
    },
  };
}
