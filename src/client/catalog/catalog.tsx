import { useEffect, useRef, useState } from "react";
import { Download, FileUp } from "lucide-react";
import {
  chunkSize,
  maxFileBytes,
  packageBytes,
  packageRevision,
  packageSource,
  type ImportRequest,
  type ImportStatus,
} from "../../shared/catalog-import.js";
import type { Messages } from "../messages.js";
import { issueReason, PreviewPanel } from "./import-preview.js";
import { useCatalogPreferences } from "./use-catalog-preferences.js";
import { CatalogSearchPanel } from "./catalog-search.js";

const importsPath = "/api/catalog/imports";

async function readStatus(response: Response): Promise<ImportStatus | null> {
  if (!response.ok) throw new Error();
  return response.json();
}

function byteCount(bytes: number) {
  return bytes.toLocaleString("en-US");
}

type Operation =
  "idle" | "starting" | "uploading" | "canceling" | "preview" | "apply";

export function Catalog({
  messages: m,
  shown,
  onOpenCard,
  onCreated,
}: {
  messages: Messages;
  shown: boolean;
  onOpenCard: (id: string) => boolean;
  onCreated: () => void;
}) {
  const preferences = useCatalogPreferences(shown);
  const [tagDirty, setTagDirty] = useState(false);
  const importOptions = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<ImportStatus | null>(null);
  const [checked, setChecked] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [operation, setOperation] = useState<Operation>("idle");
  const [error, setError] = useState<keyof Messages>();
  const [tags, setTags] = useState<File>();
  const [pairs, setPairs] = useState<File>();
  const [source, setSource] = useState("default");
  const [replace, setReplace] = useState(false);
  const pairsInput = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController>(null);

  useEffect(() => {
    if (!shown || operation !== "idle") return;
    setChecked(false);
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const next = await readStatus(
          await fetch(importsPath, { signal: controller.signal }),
        );
        if (controller.signal.aborted) return;
        setStatus(next);
        if (next) {
          setTags(undefined);
          setPairs(undefined);
        }
        setChecked(true);
        setError((old) => (old === "catalogCheckFailed" ? undefined : old));
        if (
          (next?.kind === "download" && next.state === "transferring") ||
          next?.state === "validating" ||
          next?.state === "applying"
        )
          timer = setTimeout(() => void check(), 500);
      } catch {
        if (!controller.signal.aborted) {
          setChecked(false);
          setError("catalogCheckFailed");
        }
      }
    }
    void check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [shown, operation, attempt]);

  async function begin(request: ImportRequest, files?: File[]) {
    setError(undefined);
    setOperation("starting");
    let controller: AbortController | undefined;
    try {
      const response = await fetch(importsPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (response.status === 409) {
        setError("catalogBusy");
        return;
      }
      const started = await readStatus(response);
      if (!started) throw new Error();
      setStatus(started);
      setTags(undefined);
      setPairs(undefined);
      if (files && started.state === "transferring") {
        setOperation("uploading");
        controller = new AbortController();
        upload.current = controller;
        try {
          for (const [index, file] of files.entries()) {
            const kind = index === 0 ? "tags" : "pairs";
            for (let offset = 0; offset < file.size; offset += chunkSize) {
              const next = await readStatus(
                await fetch(`${importsPath}/${started.id}/${kind}/${offset}`, {
                  method: "PUT",
                  headers: { "Content-Type": "application/octet-stream" },
                  body: file.slice(offset, offset + chunkSize),
                  signal: controller.signal,
                }),
              );
              if (controller.signal.aborted) return;
              if (!next) throw new Error();
              setStatus(next);
              if (next.state !== "transferring") return;
            }
          }
        } catch {
          if (!controller.signal.aborted) setError("catalogTransferError");
        } finally {
          if (upload.current === controller) upload.current = null;
        }
      }
    } catch {
      setError("catalogStartFailed");
    } finally {
      // Cancellation owns the operation state until the DELETE completes.
      if (!controller?.signal.aborted) setOperation("idle");
    }
  }

  async function discard() {
    if (!status) return;
    setError(undefined);
    setOperation("canceling");
    upload.current?.abort();
    try {
      const response = await fetch(`${importsPath}/${status.id}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error();
      setStatus(null);
      setTags(undefined);
      setPairs(undefined);
      setSource("default");
      setReplace(false);
    } catch {
      setError("catalogCancelFailed");
    } finally {
      setOperation("idle");
    }
  }

  async function advance(action: "preview" | "apply") {
    if (!status) return;
    setError(undefined);
    setOperation(action);
    try {
      const response = await fetch(`${importsPath}/${status.id}/${action}`, {
        method: "POST",
        ...(action === "preview"
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(
                status.kind === "local"
                  ? { source: source.trim(), replace }
                  : {},
              ),
            }
          : {}),
      });
      const next = await readStatus(response);
      if (!next) throw new Error();
      setStatus(next);
    } catch {
      setError(
        action === "preview" ? "catalogPreviewFailed" : "catalogApplyFailed",
      );
    } finally {
      setOperation("idle");
    }
  }

  const invalidSize = [tags, pairs].some(
    (file) => file && (!file.size || file.size > maxFileBytes),
  );
  const unavailable = tagDirty || !checked || operation !== "idle" || !!status;
  const transferring = status?.state === "transferring";
  const interrupted =
    transferring && status.kind === "local" && operation === "idle";
  const processing =
    status?.state === "validating" || status?.state === "applying";
  const review = status?.state === "preview" ? status.preview : undefined;
  const validTags = review
    ? review.tags.new + review.tags.updated + review.tags.unchanged
    : 0;
  const transferError = {
    transfer: m.catalogTransferError,
    integrity: m.catalogIntegrityError,
    header: m.catalogHeaderError,
    storage: m.catalogStorageError,
    validation: m.catalogValidationError,
    activation: m.catalogActivationError,
  }[status?.error ?? "transfer"];
  const statusTitle = {
    staged: m.catalogStaged,
    failed: m.catalogFailed,
    transferring: interrupted ? m.catalogInterrupted : m.catalogTransferring,
    validating: m.catalogValidating,
    preview: m.catalogPreview,
    applying: m.catalogApplying,
    applied: m.catalogApplied,
  };

  return (
    <main
      className="catalog flex-1 overflow-auto p-5 sm:p-7"
      aria-label={m.catalog}
    >
      <div className="mx-auto grid max-w-7xl gap-5">
        <header className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">
              {m.catalog}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {m.catalogIntro}
            </p>
          </div>
          {!status && (
            <button
              className="btn shrink-0"
              onClick={() => {
                importOptions.current?.focus();
                importOptions.current?.scrollIntoView({ block: "start" });
              }}
            >
              {m.catalogGoToImport}
            </button>
          )}
        </header>
        {status && (
          <section className="catalog-panel" aria-labelledby="import-status">
            <h3 id="import-status" className="font-semibold" role="status">
              {statusTitle[status.state]}
            </h3>
            {transferring && (
              <>
                <div className="flex flex-wrap justify-between gap-2 text-sm text-muted-foreground">
                  <span>
                    {status.file === "tags"
                      ? m.catalogStageTags
                      : m.catalogStagePairs}
                  </span>
                  <span>
                    {m.catalogProgressValue
                      .replace("{received}", byteCount(status.received))
                      .replace("{total}", byteCount(status.total))}
                  </span>
                </div>
                <progress
                  aria-label={m.catalogProgress}
                  className="catalog-progress"
                  value={status.received}
                  max={status.total || 1}
                />
              </>
            )}
            {interrupted && (
              <p className="catalog-help">{m.catalogInterruptedHelp}</p>
            )}
            {status.state === "staged" && (
              <>
                <p className="catalog-help">{m.catalogStagedHelp}</p>
                {status.kind === "local" && (
                  <fieldset
                    className="grid gap-2"
                    disabled={!checked || operation !== "idle"}
                  >
                    <label className="label">
                      {m.catalogSourceLabel}
                      <input
                        className="field"
                        value={source}
                        maxLength={80}
                        required
                        onChange={(e) => setSource(e.currentTarget.value)}
                      />
                    </label>
                    <p className="catalog-help">{m.catalogSourceHelp}</p>
                    <label className="flex gap-2 items-center text-sm">
                      <input
                        type="checkbox"
                        checked={replace}
                        onChange={(e) => setReplace(e.currentTarget.checked)}
                      />
                      {m.catalogReplace}
                    </label>
                    <p className="catalog-help">{m.catalogReplaceHelp}</p>
                  </fieldset>
                )}
              </>
            )}
            {processing && (
              <>
                <progress
                  className="catalog-progress"
                  aria-label={statusTitle[status.state]}
                />
                {status.processed !== undefined && (
                  <p className="catalog-help">
                    {m.catalogRowsProcessed.replace(
                      "{count}",
                      byteCount(status.processed),
                    )}
                  </p>
                )}
              </>
            )}
            {review && (
              <>
                <PreviewPanel
                  key={status.id}
                  preview={review}
                  messages={m}
                  issuesPath={`${importsPath}/${status.id}/issues`}
                />
                {!validTags && (
                  <p className="catalog-help">{m.catalogEmptyPreview}</p>
                )}
              </>
            )}
            {status.state === "applied" && (
              <p className="catalog-help">{m.catalogAppliedHelp}</p>
            )}
            {status.state === "failed" && (
              <p className="text-sm text-destructive" role="alert">
                {transferError}
                {status.csvError && (
                  <span className="block mt-1">
                    {status.csvError.file === "tags"
                      ? m.catalogStageTags
                      : m.catalogStagePairs}{" "}
                    · {m.catalogRow} {status.csvError.row} ·{" "}
                    {issueReason(status.csvError.reason, m)}
                  </span>
                )}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {status.state === "staged" && (
                <button
                  className="btn primary"
                  disabled={
                    !checked ||
                    operation !== "idle" ||
                    (status.kind === "local" && !source.trim())
                  }
                  onClick={() => void advance("preview")}
                >
                  {m.catalogReview}
                </button>
              )}
              {review && (
                <button
                  className="btn primary"
                  disabled={!checked || operation !== "idle" || !validTags}
                  onClick={() => void advance("apply")}
                >
                  {m.catalogApply}
                </button>
              )}
              {status.state !== "applying" && (
                <button
                  className="btn"
                  disabled={operation !== "idle" && operation !== "uploading"}
                  onClick={() => void discard()}
                >
                  {status.state === "applied"
                    ? m.catalogDone
                    : (transferring && !interrupted) ||
                        status.state === "validating" ||
                        status.state === "preview"
                      ? m.catalogCancel
                      : m.catalogDiscard}
                </button>
              )}
            </div>
          </section>
        )}
        {!checked && !error && (
          <p className="catalog-help" role="status">
            {m.catalogLoading}
          </p>
        )}
        {operation === "starting" && (
          <p className="catalog-help" role="status">
            {m.catalogStarting}
          </p>
        )}
        {operation === "canceling" && (
          <p className="catalog-help" role="status">
            {m.catalogCanceling}
          </p>
        )}
        {error && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-destructive" role="alert">
              {m[error]}
            </p>
            {error === "catalogCheckFailed" && (
              <button
                className="btn"
                onClick={() => {
                  setError(undefined);
                  setAttempt((old) => old + 1);
                }}
              >
                {m.retry}
              </button>
            )}
          </div>
        )}
        {preferences.error && (
          <div className="flex items-center gap-2">
            <p role="alert" className="text-sm text-destructive">
              {preferences.settings
                ? m.catalogSettingsSave
                : m.catalogSettingsLoad}
            </p>
            <button className="btn" onClick={preferences.retry}>
              {m.retry}
            </button>
          </div>
        )}
        {!status && operation === "idle" && preferences.settings && (
          <CatalogSearchPanel
            messages={m}
            shown={shown && checked}
            settings={preferences.settings}
            save={preferences.save}
            onOpenCard={onOpenCard}
            onCreated={onCreated}
            onDirty={setTagDirty}
          />
        )}
        {tagDirty && <p className="catalog-help">{m.catalogFinishEdits}</p>}
        <div
          ref={importOptions}
          tabIndex={-1}
          className="grid items-start gap-4 md:grid-cols-2"
        >
          <section
            className="catalog-panel"
            aria-labelledby="catalog-package-heading"
          >
            <h3 className="font-semibold" id="catalog-package-heading">
              {m.catalogPackage}
            </h3>
            <p className="catalog-help">{m.catalogPackageHelp}</p>
            <dl className="catalog-package">
              <dt>{m.catalogSource}</dt>
              <dd>Hugging Face · {packageSource}</dd>
              <dt>{m.catalogRevision}</dt>
              <dd>
                <code>{packageRevision}</code>
              </dd>
              <dt>{m.catalogSize}</dt>
              <dd>
                {m.catalogSizeValue
                  .replace("{mb}", (packageBytes / 1e6).toFixed(1))
                  .replace("{bytes}", byteCount(packageBytes))}
              </dd>
            </dl>
            <button
              className="btn primary justify-self-start"
              disabled={unavailable}
              onClick={() => void begin({ kind: "download" })}
            >
              <Download size={16} aria-hidden="true" />
              {m.catalogDownload}
            </button>
          </section>
          <section
            className="catalog-panel"
            aria-labelledby="catalog-local-heading"
          >
            <h3 className="font-semibold" id="catalog-local-heading">
              {m.catalogLocal}
            </h3>
            <p className="catalog-help">{m.catalogLocalHelp}</p>
            {!status && (
              <>
                <label className="label">
                  {m.catalogTagsFile}
                  <input
                    className="sr-only"
                    type="file"
                    accept=".csv,text/csv"
                    disabled={unavailable}
                    onChange={(e) => setTags(e.currentTarget.files?.[0])}
                  />
                  <span className="catalog-picker" aria-hidden="true">
                    <span className="btn shrink-0">{m.catalogChoose}</span>
                    <span className="truncate">
                      {tags?.name ?? m.catalogEmptyFile}
                    </span>
                  </span>
                </label>
                <label className="label">
                  {m.catalogPairsFile}
                  <input
                    className="sr-only"
                    type="file"
                    ref={pairsInput}
                    accept=".csv,text/csv"
                    disabled={unavailable}
                    onChange={(e) => setPairs(e.currentTarget.files?.[0])}
                  />
                  <span className="catalog-picker" aria-hidden="true">
                    <span className="btn shrink-0">{m.catalogChoose}</span>
                    <span className="truncate">
                      {pairs?.name ?? m.catalogEmptyFile}
                    </span>
                  </span>
                </label>
                {pairs && (
                  <button
                    className="btn justify-self-start"
                    disabled={unavailable}
                    onClick={() => {
                      if (pairsInput.current) pairsInput.current.value = "";
                      setPairs(undefined);
                    }}
                  >
                    {m.catalogRemovePairs}
                  </button>
                )}
                {invalidSize && (
                  <p className="text-sm text-destructive" role="alert">
                    {m.catalogFileSizeError}
                  </p>
                )}
              </>
            )}
            <details>
              <summary className="cursor-pointer text-sm text-muted-foreground">
                {m.catalogExample}
              </summary>
              <pre className="catalog-example">
                {
                  'tag,category,count,alias\nblue_stone,0,120,"azure stone"\nred_stone,0,80,\n\ntag_a,tag_b,count\nblue_stone,red_stone,12'
                }
              </pre>
            </details>
            <button
              className="btn justify-self-start"
              disabled={unavailable || !tags || invalidSize}
              onClick={() => {
                if (tags)
                  void begin(
                    {
                      kind: "local",
                      tags: tags.size,
                      ...(pairs ? { pairs: pairs.size } : {}),
                    },
                    pairs ? [tags, pairs] : [tags],
                  );
              }}
            >
              <FileUp size={16} aria-hidden="true" />
              {m.catalogImport}
            </button>
          </section>
        </div>
      </div>
    </main>
  );
}
