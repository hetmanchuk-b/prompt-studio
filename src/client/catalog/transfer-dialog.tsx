import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import type { Card } from "../../shared/card.js";
import type { Category } from "../../shared/category.js";
import type {
  TransferTag,
  TransferInput,
} from "../../shared/catalog-transfer.js";
import type { Messages } from "../messages.js";
import { CardForm } from "../library/card-form.js";
import { EditorDialog } from "../library/dialog.js";
import { categoryChoices } from "../library/tree.js";

export function TransferDialog({
  ids,
  m,
  close,
  open,
  created,
}: {
  ids: string[];
  m: Messages;
  close: () => void;
  open: (id: string) => boolean;
  created: (count: number) => void;
}) {
  const [review, setReview] = useState<{
    tags: TransferTag[];
    categories: Category[];
  }>();
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preset, setPreset] = useState(false);
  const [category, setCategory] = useState("");
  const [allowDuplicates, setAllowDuplicates] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      try {
        const [response, tree] = await Promise.all([
          fetch("/api/catalog/library/review", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids }),
            signal,
          }),
          fetch("/api/categories", { signal }),
        ]);
        if (!response.ok || !tree.ok) throw new Error();
        const tags: TransferTag[] = await response.json();
        const categories = categoryChoices(await tree.json());
        if (!signal.aborted) setReview({ tags, categories });
      } catch {
        if (!signal.aborted) setFailed(true);
      }
    })();
    return () => controller.abort();
  }, [ids, attempt]);

  const tags = review?.tags ?? [];
  const existing = tags.some((tag) => tag.cards.length);
  const repeated = new Set(tags.map((tag) => tag.name)).size < tags.length;
  const blocked = existing && !allowDuplicates;
  const common = {
    tags: tags.map(({ id, name, cards }) => ({
      id,
      name,
      cardIds: cards.map((card) => card.id),
    })),
    allowDuplicates,
  };

  function move(index: number, delta: number) {
    if (!review) return;
    const next = tags.slice();
    const [item] = next.splice(index, 1);
    if (delta) next.splice(index + delta, 0, item!);
    setReview({ ...review, tags: next });
    if (!delta) setAllowDuplicates(false);
  }

  async function save(input: TransferInput) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/catalog/library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!response.ok) {
        setError(
          response.status === 409 ? m.catalogConflict : m.catalogSaveFailed,
        );
        return;
      }
      const cards: Card[] = await response.json();
      created(cards.length);
    } catch {
      setError(m.catalogSaveFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditorDialog
      key={preset ? "preset" : "review"}
      title={preset ? m.catalogNewPreset : m.catalogAddLibrary}
      closeLabel={m.closeDialog}
      wide
      busy={busy}
      close={close}
    >
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!review ? (
        <div className="form-body">
          {failed ? (
            <p role="alert">
              {m.catalogReviewFailed}{" "}
              <button
                className="btn"
                onClick={() => {
                  setFailed(false);
                  setAttempt(attempt + 1);
                }}
              >
                {m.retry}
              </button>
            </p>
          ) : (
            <p role="status">{m.catalogReviewLoading}</p>
          )}
        </div>
      ) : preset ? (
        <CardForm
          messages={m}
          categories={review.categories}
          initialTags={tags}
          onCancel={close}
          onSave={(card, origins) => save({ ...common, preset: card, origins })}
        />
      ) : (
        <div className="editor-form">
          <div className="form-body">
            <fieldset className="grid min-w-0 gap-4" disabled={busy}>
              <p className="text-sm text-muted-foreground">
                {m.catalogReviewHelp}
              </p>
              <ol className="grid gap-2" aria-label={m.catalogSelection}>
                {tags.map((tag, index) => (
                  <li
                    key={tag.id}
                    className="min-w-0 rounded-lg border border-border px-3 py-2"
                  >
                    <div className="flex items-center gap-3">
                      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-muted text-xs font-semibold">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1 break-words">
                        <strong>{tag.name}</strong>
                        <p className="text-xs text-muted-foreground">
                          {tag.source?.replace(/^local:/, "") ??
                            m.catalogManualSource}
                          {tag.canonicalName !== tag.name &&
                            " · " +
                              m.catalogReviewName +
                              " " +
                              tag.canonicalName}
                        </p>
                      </div>
                      {tags.length > 1 && (
                        <div className="flex gap-1">
                          <button
                            className="icon-btn"
                            disabled={index === 0}
                            aria-label={[m.cardMove, tag.name, m.cardUp].join(
                              " ",
                            )}
                            onClick={() => move(index, -1)}
                          >
                            <ArrowUp size={15} />
                          </button>
                          <button
                            className="icon-btn"
                            disabled={index === tags.length - 1}
                            aria-label={[m.cardMove, tag.name, m.cardDown].join(
                              " ",
                            )}
                            onClick={() => move(index, 1)}
                          >
                            <ArrowDown size={15} />
                          </button>
                          <button
                            className="icon-btn"
                            aria-label={[m.cardRemove, tag.name].join(" ")}
                            onClick={() => move(index, 0)}
                          >
                            <X size={15} />
                          </button>
                        </div>
                      )}
                    </div>
                    {tag.cards.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-muted-foreground">
                          {m.catalogOpenLibrary}
                        </span>
                        {tag.cards.map((card) => (
                          <button
                            className="btn max-w-full truncate"
                            key={card.id}
                            onClick={() => {
                              if (open(card.id)) close();
                              else setError(m.catalogMissingCard);
                            }}
                          >
                            {card.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              <label className="grid gap-1.5">
                <span className="label">{m.catalogBatchCategory}</span>
                <select
                  className="field"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="">{m.cardUncategorized}</option>
                  {review.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </fieldset>
          </div>
          <div className="form-footer flex-wrap">
            {(existing || repeated) && (
              <label className="flex w-full items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--accent)]"
                  disabled={busy}
                  checked={allowDuplicates}
                  onChange={(e) => setAllowDuplicates(e.target.checked)}
                />
                {m.catalogDuplicates}
              </label>
            )}

            <button className="btn" disabled={busy} onClick={close}>
              {m.cardCancel}
            </button>
            <button
              className="btn"
              disabled={busy || blocked}
              onClick={() => {
                setError("");
                setPreset(true);
              }}
            >
              {m.catalogNewPreset}
            </button>
            <button
              className="btn primary"
              disabled={busy || blocked || (repeated && !allowDuplicates)}
              onClick={() =>
                void save({
                  ...common,
                  categoryIds: category ? [category] : [],
                })
              }
            >
              {busy
                ? m.cardSaving
                : tags.length === 1
                  ? m.catalogOneCard
                  : m.catalogNewCards}
            </button>
          </div>
        </div>
      )}
    </EditorDialog>
  );
}
