import { ArrowDown, ArrowUp, Plus, Tag, Text, Trash2 } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { normalizeAliases } from "../../domain/aliases.js";
import { effectiveWeight } from "../../domain/weights.js";
import type { Card, NewCard, PartInput } from "../../shared/card.js";
import type { Category } from "../../shared/category.js";
import type { Messages } from "../messages.js";
import { parseWeight, WeightField } from "./weight-field.js";
import { PreviewField, usePreview } from "./preview-field.js";
import { editLiteral } from "./text.js";

type DraftPart = {
  key: number;
  kind: "tag" | "text";
  value: string;
  weight: string;
};

function makeDraft(part: Card["parts"][number], key: number): DraftPart {
  return {
    key,
    kind: part.kind,
    value: part.kind === "tag" ? part.name : part.text,
    weight: part.kind === "tag" ? (part.weight?.toString() ?? "") : "",
  };
}

function validText(value: string) {
  // With the Unicode flag the surrogate range matches only unpaired surrogates.
  return !value.includes("\0") && !/[\uD800-\uDFFF]/u.test(value);
}

interface CardFormProps {
  card?: Card;
  categories: Category[];
  initialCategoryId?: string;
  initialTags?: { id: string; name: string }[];
  onSave: (data: NewCard, origins: (string | null)[]) => Promise<void>;
  onCancel: () => void;
  messages: Messages;
}

export function CardForm({
  card,
  categories,
  initialCategoryId,
  initialTags,
  onSave,
  onCancel,
  messages: m,
}: CardFormProps) {
  const formId = useId();
  const preview = usePreview(card?.previewId);
  const [title, setTitle] = useState(card?.title ?? "");
  const [aliases, setAliases] = useState(card?.aliases.join("\n") ?? "");
  const [description, setDescription] = useState(card?.description ?? "");
  const [notes, setNotes] = useState(card?.notes ?? "");
  const [defaultWeight, setDefaultWeight] = useState(
    card?.defaultWeight?.toString() ?? "",
  );
  const [categoryIds, setCategoryIds] = useState(
    () =>
      card?.categoryIds ??
      (initialCategoryId &&
      categories.some(({ id }) => id === initialCategoryId)
        ? [initialCategoryId]
        : []),
  );
  const [parts, setParts] = useState<DraftPart[]>(
    () =>
      card?.parts.map(makeDraft) ??
      initialTags?.map((tag, key): DraftPart => ({
        key,
        kind: "tag",
        value: tag.name,
        weight: "",
      })) ?? [{ key: 0, kind: "tag", value: "", weight: "" }],
  );
  const nextKey = useRef(parts.length);
  const pendingFocus = useRef<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const parsedDefault = parseWeight(defaultWeight);
  const inheritedWeight =
    parsedDefault === undefined
      ? undefined
      : effectiveWeight(null, parsedDefault);

  function addPart(kind: DraftPart["kind"]) {
    const key = nextKey.current++;
    pendingFocus.current = key;
    setParts((current) => {
      const first = current[0];
      const replace =
        !card &&
        kind === "text" &&
        current.length === 1 &&
        first?.key === 0 &&
        first.kind === "tag" &&
        !first.value &&
        !first.weight;
      return [
        ...(replace ? [] : current),
        { key, kind, value: "", weight: "" },
      ];
    });
  }

  function focusNewPart(
    key: number,
    input: HTMLInputElement | HTMLTextAreaElement | null,
  ) {
    if (input && pendingFocus.current === key) {
      input.focus();
      pendingFocus.current = null;
    }
  }

  function updatePart(
    key: number,
    patch: Partial<Pick<DraftPart, "value" | "weight">>,
  ) {
    setParts((current) =>
      current.map((part) => (part.key === key ? { ...part, ...patch } : part)),
    );
  }

  function movePart(index: number, direction: -1 | 1) {
    const target = index + direction;
    setParts((current) => {
      if (target < 0 || target >= current.length) return current;
      const copy = [...current];
      [copy[index], copy[target]] = [copy[target]!, copy[index]!];
      return copy;
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || preview.busy) return;
    setError("");
    if (!title.trim()) return setError(m.cardTitleRequired);
    if (parts.some((part) => part.kind === "tag" && !part.value.trim()))
      return setError(m.cardTagRequired);
    if (!parts.some((part) => part.value.trim()))
      return setError(m.cardPromptRequired);
    if (
      ![title, description, notes, ...parts.map((part) => part.value)].every(
        validText,
      )
    )
      return setError(m.cardInvalidText);
    const inputs: PartInput[] = [];
    if (parsedDefault === undefined) return setError(m.cardInvalidWeight);
    for (const part of parts) {
      if (part.kind === "text") {
        inputs.push({ kind: "text", text: part.value });
      } else {
        const weight = parseWeight(part.weight);
        if (weight === undefined) return setError(m.cardInvalidWeight);
        inputs.push({ kind: "tag", name: part.value.trim(), weight });
      }
    }

    let names: string[];
    try {
      names = aliases ? normalizeAliases(aliases.split("\n")) : [];
    } catch {
      return setError(m.invalidCardAliases);
    }
    setSaving(true);
    try {
      await onSave(
        {
          title: title.trim(),
          aliases: names,
          description: description || (card?.description === "" ? "" : null),
          notes: notes || (card?.notes === "" ? "" : null),
          defaultWeight: parsedDefault,
          categoryIds,
          parts: inputs,
          preview: preview.value,
        },
        parts.map((part) => {
          const original = initialTags?.[part.key];
          return original &&
            part.kind === "tag" &&
            original.name === part.value.trim()
            ? original.id
            : null;
        }),
      );
    } catch {
      setError(m.cardSaveError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="editor-form"
      onPaste={(event) => {
        const file = event.clipboardData.files[0];
        if (file) {
          event.preventDefault();
          if (!saving) void preview.select(file);
        }
      }}
      noValidate
      onSubmit={(event) => void submit(event)}
    >
      <div className="form-body">
        <fieldset className="flex min-w-0 flex-col gap-5" disabled={saving}>
          <label className="grid gap-1.5">
            <span className="label">{m.cardTitle}</span>
            <input
              className="field"
              value={title}
              required
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>

          <PreviewField preview={preview} m={m} saving={saving} />
          <section className="grid gap-3" aria-labelledby={`${formId}-parts`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold" id={`${formId}-parts`}>
                {m.cardParts}
              </h3>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  className="btn"
                  onClick={() => addPart("tag")}
                >
                  <Plus size={14} aria-hidden="true" /> {m.cardAddTag}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => addPart("text")}
                >
                  <Plus size={14} aria-hidden="true" /> {m.cardAddText}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-muted/55 p-3">
              <WeightField
                label={m.cardDefaultWeight}
                value={defaultWeight}
                inherited={effectiveWeight(null, null)}
                onChange={setDefaultWeight}
                messages={m}
              />
            </div>

            <ol className="grid gap-2.5">
              {parts.map((part, index) => {
                const label = `${part.kind === "tag" ? m.cardTag : m.cardText} ${index + 1}`;
                const inputId = `${formId}-part-${part.key}`;
                const Icon = part.kind === "tag" ? Tag : Text;
                return (
                  <li
                    key={part.key}
                    className="grid min-w-0 gap-2 rounded-lg border border-border p-3"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <label
                        htmlFor={inputId}
                        className="label flex items-center gap-2 font-medium"
                      >
                        <Icon
                          className="text-muted-foreground"
                          size={14}
                          aria-hidden="true"
                        />
                        {label}
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`${m.cardMove} ${label} ${m.cardUp}`}
                          disabled={index === 0}
                          onClick={() => movePart(index, -1)}
                        >
                          <ArrowUp size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`${m.cardMove} ${label} ${m.cardDown}`}
                          disabled={index === parts.length - 1}
                          onClick={() => movePart(index, 1)}
                        >
                          <ArrowDown size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn hover:text-destructive"
                          aria-label={`${m.cardRemove} ${label}`}
                          onClick={() =>
                            setParts((current) =>
                              current.filter((item) => item.key !== part.key),
                            )
                          }
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    {part.kind === "tag" ? (
                      <>
                        <input
                          id={inputId}
                          ref={(input) => focusNewPart(part.key, input)}
                          className="field"
                          value={part.value}
                          required
                          onChange={(event) =>
                            updatePart(part.key, { value: event.target.value })
                          }
                        />
                        <WeightField
                          label={`${label} ${m.cardWeight}`}
                          value={part.weight}
                          inherited={inheritedWeight}
                          onChange={(weight) =>
                            updatePart(part.key, { weight })
                          }
                          messages={m}
                        />
                      </>
                    ) : (
                      <textarea
                        id={inputId}
                        ref={(input) => focusNewPart(part.key, input)}
                        className="field min-h-20 resize-y whitespace-pre-wrap"
                        rows={3}
                        value={part.value.replace(/\r\n?/g, "\n")}
                        onChange={(event) =>
                          updatePart(part.key, {
                            value: editLiteral(part.value, event.target.value),
                          })
                        }
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          </section>

          <section className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
            <label className="grid gap-1.5">
              <span className="label">{m.cardDescription}</span>
              <textarea
                className="field min-h-20 resize-y"
                rows={3}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <label className="grid gap-1.5">
              <span className="label">{m.cardNotes}</span>
              <textarea
                className="field min-h-20 resize-y"
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </label>
            <label className="grid gap-1.5 sm:col-span-2">
              <span className="label">{m.cardAliases}</span>
              <textarea
                className="field resize-y"
                rows={2}
                value={aliases}
                placeholder={m.aliasHint}
                onChange={(e) => setAliases(e.target.value)}
              />
            </label>
            <label className="grid gap-1.5 sm:col-span-2">
              <span className="label">{m.cardPrimaryCategory}</span>
              <select
                className="field"
                value={categoryIds[0] ?? ""}
                onChange={(event) => {
                  const id = event.target.value;
                  setCategoryIds((current) =>
                    id ? [id, ...current.filter((item) => item !== id)] : [],
                  );
                }}
              >
                <option value="">{m.cardUncategorized}</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="min-w-0 sm:col-span-2">
              <legend className="label mb-1.5">
                {m.cardAdditionalCategories}
              </legend>
              {categories.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {m.cardNoCategories}
                </p>
              ) : (
                <div className="grid max-h-32 gap-1 overflow-y-auto rounded-md border border-border p-2 sm:grid-cols-2">
                  {categories
                    .filter(({ id }) => id !== categoryIds[0])
                    .map((category) => (
                      <label
                        key={category.id}
                        className="flex min-w-0 items-center gap-2 rounded-sm px-1 py-1 text-sm hover:bg-muted"
                      >
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-[var(--accent)]"
                          checked={categoryIds.includes(category.id)}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setCategoryIds((current) =>
                              checked
                                ? [...current, category.id]
                                : current.filter((id) => id !== category.id),
                            );
                          }}
                        />
                        <span className="truncate" title={category.name}>
                          {category.name}
                        </span>
                      </label>
                    ))}
                </div>
              )}
            </fieldset>
          </section>
        </fieldset>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-footer">
        <button
          type="button"
          className="btn"
          disabled={saving}
          onClick={onCancel}
        >
          {m.cardCancel}
        </button>
        <button
          type="submit"
          className="btn primary"
          disabled={saving || preview.busy}
        >
          {saving ? m.cardSaving : m.cardSave}
        </button>
      </div>
    </form>
  );
}
