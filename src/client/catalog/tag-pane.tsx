import { Copy, Eye, EyeOff, Pencil, Tag, X } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";
import type {
  CatalogTag,
  CatalogTagPatch,
  NewCatalogTag,
} from "../../shared/catalog-tag.js";
import type { Messages } from "../messages.js";

import { CatalogLinks } from "./catalog-links.js";
import { types } from "./catalog-list.js";

interface TagPaneProps {
  id: string | null;
  shown: boolean;
  messages: Messages;
  copyUnderscores: boolean;
  underscores: boolean;
  onOpenTag: (id: string) => void;
  onAdd: (id: string) => void;
  onClose: () => void;
  onSaved: (tag: CatalogTag) => void;
  onOpenCard: (id: string) => void;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
}

function draftOf(tag?: CatalogTag) {
  return {
    name: tag?.name ?? "",
    category: tag?.category ?? 0,
    displayName: tag?.displayName ?? "",
    description: tag?.description ?? "",
    notes: tag?.notes ?? "",
    aliases: tag?.aliases.join("\n") ?? "",
  };
}

type Draft = ReturnType<typeof draftOf>;

function patchDraft(draft: Draft, tag?: CatalogTag): CatalogTagPatch {
  const original = draftOf(tag);
  const patch: CatalogTagPatch = {};
  if (!tag || tag.source === null) {
    if (!tag || draft.name !== original.name) patch.name = draft.name;
    if (!tag || draft.category !== original.category)
      patch.category = draft.category;
  }
  for (const field of ["displayName", "description", "notes"] as const) {
    if (draft[field] !== original[field]) patch[field] = draft[field] || null;
  }
  if (draft.aliases !== original.aliases)
    patch.aliases = draft.aliases
      ? draft.aliases.split(/\r?\n/).filter((alias) => alias.trim())
      : [];
  return patch;
}

function typeLabel(m: Messages, category: number) {
  return m[types.find(([value]) => value === category)![1]];
}

export function TagPane({
  id,
  shown,
  messages: m,
  copyUnderscores,
  underscores,
  onOpenTag,
  onAdd,
  onClose,
  onSaved,
  onOpenCard,
  onDirty,
  onBusy,
}: TagPaneProps) {
  const heading = useId();
  const [tag, setTag] = useState<CatalogTag>();
  const [draft, setDraft] = useState(draftOf());
  const [editing, setEditing] = useState(id === null);
  const [loading, setLoading] = useState(id !== null);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (id === null || !shown) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(
          `/api/catalog/tags/${encodeURIComponent(id)}`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        if (response.status === 404) {
          setMissing(true);
          setError(m.catalogTagMissing);
          return;
        }
        if (!response.ok) throw new Error();
        const loaded: CatalogTag = await response.json();
        if (controller.signal.aborted) return;
        // Returning from Library can change card titles and membership.
        // Keep the current edit baseline and draft intact.
        setTag((previous) =>
          previous
            ? {
                ...previous,
                cards: loaded.cards,
                inLibrary: loaded.inLibrary,
                relations: loaded.relations,
              }
            : loaded,
        );
        setError((old) => (old === m.catalogTagLoadFailed ? "" : old));
      } catch {
        if (!controller.signal.aborted) setError(m.catalogTagLoadFailed);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [id, attempt, m, shown]);

  function update(changes: Partial<Draft>) {
    const next = { ...draft, ...changes };
    setDraft(next);
    setError("");
    setNotice("");
    onDirty(
      id === null
        ? JSON.stringify(next) !== JSON.stringify(draftOf())
        : Object.keys(patchDraft(next, tag)).length > 0,
    );
  }

  function cancel() {
    setDraft(draftOf(tag));
    setEditing(false);
    setError("");
    setNotice("");
    onDirty(false);
    if (id === null) onClose();
  }

  async function save(patch: CatalogTagPatch | NewCatalogTag) {
    if (saving) return;
    setSaving(true);
    onBusy(true);
    setError("");
    setNotice("");
    onDirty(true);
    let succeeded = false;
    try {
      const response = await fetch(
        id === null
          ? "/api/catalog/tags"
          : `/api/catalog/tags/${encodeURIComponent(id)}`,
        {
          method: id === null ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
      );
      if (!response.ok) {
        setError(
          response.status === 409
            ? m.catalogTagDuplicate
            : response.status === 400
              ? m.catalogTagInvalid
              : response.status === 404
                ? m.catalogTagMissing
                : m.catalogTagSaveFailed,
        );
        return;
      }
      const saved: CatalogTag = await response.json();
      setTag(saved);
      setDraft(draftOf(saved));
      setEditing(false);
      setNotice(m.catalogTagSaved);
      succeeded = true;
      onDirty(false);
      onSaved(saved);
    } catch {
      setError(m.catalogTagSaveFailed);
    } finally {
      setSaving(false);
      onBusy(false);
      if (!succeeded)
        onDirty(
          editing &&
            (id === null || Object.keys(patchDraft(draft, tag)).length > 0),
        );
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void save(patchDraft(draft, tag));
  }

  async function copy() {
    if (!tag) return;
    setError("");
    setNotice("");
    try {
      await navigator.clipboard.writeText(
        copyUnderscores
          ? tag.name.replaceAll(" ", "_")
          : tag.name.replaceAll("_", " "),
      );
      setNotice(m.catalogTagCopied);
    } catch {
      setError(m.catalogTagCopyFailed);
    }
  }

  const hasChanges = Object.keys(patchDraft(draft, tag)).length > 0;
  const status = tag
    ? [
        tag.inLibrary && m.catalogInLibrary,
        tag.hidden && m.catalogHidden,
        tag.outdated && m.catalogOutdated,
      ]
        .filter(Boolean)
        .join(" · ") || m.catalogActive
    : "";

  return (
    <aside className="catalog-tag-pane" aria-labelledby={heading}>
      <header className="catalog-tag-pane-header">
        <h3 id={heading} className="font-semibold">
          {id === null ? m.catalogNewTag : m.catalogTagDetails}
        </h3>
        <button
          className="icon-btn"
          title={m.catalogCloseDetails}
          aria-label={m.catalogCloseDetails}
          disabled={saving}
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      {loading && (
        <p role="status" className="catalog-help">
          {m.catalogTagLoading}
        </p>
      )}
      {!loading && !tag && id !== null && !missing && (
        <button
          className="btn justify-self-start"
          onClick={() => {
            setLoading(true);
            setError("");
            setAttempt((value) => value + 1);
          }}
        >
          {m.retry}
        </button>
      )}
      {tag && (
        <>
          <div className="catalog-tag-name">
            <Tag size={18} aria-hidden="true" />
            <strong>{tag.name}</strong>
          </div>
          <dl className="catalog-tag-facts">
            <dt>{m.catalogTagType}</dt>
            <dd>{typeLabel(m, tag.category)}</dd>
            <dt>{m.catalogSource}</dt>
            <dd>
              {tag.source?.replace(/^local:/, "") ?? m.catalogManualSource}
            </dd>
            <dt>{m.catalogPostCount}</dt>
            <dd>
              {tag.postCount?.toLocaleString("en-US") ?? m.catalogUnknownCount}
            </dd>
            <dt>{m.catalogTagStatus}</dt>
            <dd>{status}</dd>
          </dl>
          {!editing && (
            <div className="catalog-tag-actions">
              <button
                className="btn primary"
                disabled={saving}
                onClick={() => onAdd(tag.id)}
              >
                {m.catalogAddLibrary}
              </button>
              <button
                className="btn"
                onClick={() => void copy()}
                disabled={saving}
              >
                <Copy size={14} aria-hidden="true" />
                {m.catalogCopyTag}
              </button>
              <button
                className="btn"
                disabled={saving}
                onClick={() => {
                  setDraft(draftOf(tag));
                  setEditing(true);
                  setNotice("");
                  setError("");
                }}
              >
                <Pencil size={14} aria-hidden="true" />
                {m.catalogEditTag}
              </button>
              <button
                className="btn"
                disabled={saving}
                onClick={() => void save({ hidden: !tag.hidden })}
              >
                {tag.hidden ? (
                  <Eye size={14} aria-hidden="true" />
                ) : (
                  <EyeOff size={14} aria-hidden="true" />
                )}
                {tag.hidden ? m.catalogUnhideTag : m.catalogHideTag}
              </button>
            </div>
          )}
        </>
      )}
      {tag && !editing && (
        <CatalogLinks
          tag={tag}
          shown={shown}
          m={m}
          underscores={underscores}
          onOpenTag={onOpenTag}
          busy={saving}
          onChange={setTag}
          onBusy={(value) => {
            setSaving(value);
            onBusy(value);
            onDirty(value);
          }}
        />
      )}
      {editing ? (
        <form onSubmit={submit} className="catalog-tag-section">
          <fieldset disabled={saving} className="catalog-tag-edit">
            {(!tag || tag.source === null) && (
              <>
                <label className="label">
                  {m.catalogCanonicalName}
                  <input
                    className="field"
                    required
                    maxLength={256}
                    value={draft.name}
                    onChange={(event) =>
                      update({ name: event.currentTarget.value })
                    }
                  />
                </label>
                <label className="label">
                  {m.catalogTagType}
                  <select
                    className="field"
                    value={draft.category}
                    onChange={(event) =>
                      update({ category: Number(event.currentTarget.value) })
                    }
                  >
                    {types.map(([value, label]) => (
                      <option key={value} value={value}>
                        {m[label]}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <label className="label">
              {m.catalogDisplayName}
              <input
                className="field"
                maxLength={256}
                value={draft.displayName}
                onChange={(event) =>
                  update({ displayName: event.currentTarget.value })
                }
              />
            </label>
            <label className="label">
              {m.catalogTagDescription}
              <textarea
                className="field"
                rows={3}
                maxLength={10000}
                value={draft.description}
                onChange={(event) =>
                  update({ description: event.currentTarget.value })
                }
              />
            </label>
            <label className="label">
              {m.catalogTagNotes}
              <textarea
                className="field"
                rows={3}
                maxLength={10000}
                value={draft.notes}
                onChange={(event) =>
                  update({ notes: event.currentTarget.value })
                }
              />
            </label>
            <label className="label">
              {m.catalogCustomAliases}
              <textarea
                className="field"
                rows={3}
                value={draft.aliases}
                aria-describedby={`${heading}-aliases-help`}
                onChange={(event) =>
                  update({ aliases: event.currentTarget.value })
                }
              />
            </label>
            <p id={`${heading}-aliases-help`} className="catalog-help">
              {m.catalogCustomAliasesHelp}
            </p>
            <div className="catalog-tag-actions">
              <button
                className="btn primary"
                type="submit"
                disabled={!hasChanges || !draft.name.trim()}
              >
                {m.catalogSaveTag}
              </button>
              <button className="btn" type="button" onClick={cancel}>
                {m.catalogCancelTagEdit}
              </button>
            </div>
          </fieldset>
        </form>
      ) : tag ? (
        <dl className="catalog-tag-section catalog-tag-text">
          <dt>{m.catalogDisplayName}</dt>
          <dd>{tag.displayName ?? <span>{m.catalogNoValue}</span>}</dd>
          <dt>{m.catalogTagDescription}</dt>
          <dd>{tag.description ?? <span>{m.catalogNoValue}</span>}</dd>
          <dt>{m.catalogTagNotes}</dt>
          <dd>{tag.notes ?? <span>{m.catalogNoValue}</span>}</dd>
          <dt>{m.catalogCustomAliases}</dt>
          <dd>
            <AliasList aliases={tag.aliases} empty={m.catalogNoAliases} />
          </dd>
        </dl>
      ) : null}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="catalog-help" role="status">
          {notice}
        </p>
      )}
      {tag && (
        <>
          <section className="catalog-tag-section">
            <h4>{m.catalogSourceAliases}</h4>
            <AliasList aliases={tag.sourceAliases} empty={m.catalogNoAliases} />
          </section>
          <section className="catalog-tag-section">
            <h4>{m.catalogLinkedCards}</h4>
            {tag.cards.length ? (
              <ul className="catalog-tag-links">
                {tag.cards.map((card) => (
                  <li key={card.id}>
                    <button
                      className="btn"
                      disabled={saving}
                      onClick={() => onOpenCard(card.id)}
                    >
                      {card.title}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="catalog-help">{m.catalogNoCards}</p>
            )}
          </section>
        </>
      )}
    </aside>
  );
}

function AliasList({ aliases, empty }: { aliases: string[]; empty: string }) {
  return aliases.length ? (
    <ul className="catalog-tag-aliases">
      {aliases.map((alias) => (
        <li key={alias}>{alias}</li>
      ))}
    </ul>
  ) : (
    <p className="catalog-help">{empty}</p>
  );
}
