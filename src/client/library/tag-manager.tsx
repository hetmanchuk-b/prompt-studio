import { Ban, Link2, Plus, Search, Tag as TagIcon, Trash2 } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { normalizeAliases, searchKey } from "../../domain/aliases.js";
import type { Tag, TagRelation } from "../../shared/tag.js";
import type { Messages } from "../messages.js";

interface TagManagerProps {
  tags: Tag[];
  messages: Messages;
  onChange: (tag: Tag) => void;
  setBusy: (busy: boolean) => void;
}

function parseAliases(value: string): string[] | undefined {
  if (value === "") return [];
  try {
    return normalizeAliases(value.split(/\r\n?|\n/));
  } catch {
    return undefined;
  }
}

export function TagManager({
  tags,
  messages: m,
  onChange,
  setBusy,
}: TagManagerProps) {
  const id = useId();
  const sorted = [...tags].sort((a, b) => a.name.localeCompare(b.name));
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(sorted[0]?.id ?? "");
  const [aliasDrafts, setAliasDrafts] = useState<Record<string, string>>({});
  const [targetId, setTargetId] = useState("");
  const [relationType, setRelationType] =
    useState<TagRelation["type"]>("related");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selected = sorted.find((tag) => tag.id === selectedId) ?? sorted[0];
  const aliasText = selected?.aliases.join("\n") ?? "";
  const aliasDraft = selected ? (aliasDrafts[selected.id] ?? aliasText) : "";
  const term = searchKey(query.trim());
  const visible = sorted.filter((tag) =>
    [tag.name, ...tag.aliases].some((name) => searchKey(name).includes(term)),
  );
  const byId = new Map(sorted.map((tag) => [tag.id, tag]));
  const linkedIds = new Set(
    selected?.relations.map((relation) => relation.tagId),
  );
  const available = sorted.filter(
    (tag) => tag.id !== selected?.id && !linkedIds.has(tag.id),
  );

  function choose(tagId: string) {
    setSelectedId(tagId);
    setTargetId("");
    setError("");
    setNotice("");
  }

  async function save(
    suffix: string,
    options: RequestInit,
    success: (tag: Tag) => void,
  ) {
    if (!selected || saving) return;
    setSaving(true);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/tags/${encodeURIComponent(selected.id)}${suffix}`,
        options,
      );
      if (!response.ok) throw new Error("Tag request failed.");
      const saved: Tag = await response.json();
      onChange(saved);
      success(saved);
    } catch {
      setError(m.tagSaveError);
    } finally {
      setSaving(false);
      setBusy(false);
    }
  }

  function saveAliases(event: FormEvent) {
    event.preventDefault();
    const aliases = parseAliases(aliasDraft);
    if (!aliases) {
      setNotice("");
      setError(m.tagInvalidAliases);
      return;
    }
    void save(
      "",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aliases }),
      },
      (saved) => {
        setAliasDrafts((current) => ({
          ...current,
          [saved.id]: saved.aliases.join("\n"),
        }));
        setNotice(m.tagAliasesSaved);
      },
    );
  }

  function addRelation(event: FormEvent) {
    event.preventDefault();
    if (!available.some((tag) => tag.id === targetId)) return;
    void save(
      "/relations",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tagId: targetId, type: relationType }),
      },
      () => {
        setTargetId("");
        setNotice(m.tagRelationAdded);
      },
    );
  }

  function removeRelation(tagId: string) {
    void save(
      `/relations/${encodeURIComponent(tagId)}`,
      { method: "DELETE" },
      () => {
        setNotice(m.tagRelationRemoved);
      },
    );
  }

  if (!selected)
    return <p className="form-body text-muted-foreground">{m.tagNoTags}</p>;

  return (
    <div className="form-body">
      <fieldset
        className="grid min-w-0 gap-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
        disabled={saving}
      >
        <section
          className="grid min-w-0 content-start gap-2"
          aria-label={m.manageTags}
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-3 text-muted-foreground"
              size={15}
              aria-hidden="true"
            />
            <input
              className="field pl-9"
              type="search"
              aria-label={m.tagSearch}
              placeholder={m.tagSearch}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <ul
            className="max-h-48 overflow-auto rounded-lg border border-border bg-background p-1.5 sm:max-h-[55dvh]"
            aria-label={m.manageTags}
          >
            {visible.map((tag) => (
              <li key={tag.id}>
                <button
                  type="button"
                  className="flex w-full min-w-0 items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-muted aria-pressed:bg-[var(--selected)] aria-pressed:font-semibold aria-pressed:text-[var(--accent)]"
                  aria-label={tag.name}
                  aria-pressed={tag.id === selected.id}
                  onClick={() => choose(tag.id)}
                >
                  <TagIcon size={15} className="shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-words">{tag.name}</span>
                </button>
              </li>
            ))}
            {!visible.length && (
              <li className="p-3 text-muted-foreground">{m.tagNoMatches}</li>
            )}
          </ul>
        </section>

        <section
          className="grid min-w-0 content-start gap-5 sm:border-l sm:border-border sm:pl-5"
          aria-labelledby={`${id}-selected`}
        >
          <h3
            id={`${id}-selected`}
            className="flex min-w-0 items-start gap-2 break-words text-base font-semibold"
          >
            <TagIcon
              size={18}
              className="mt-0.5 shrink-0 text-[var(--accent)]"
              aria-hidden="true"
            />
            <span className="min-w-0">{selected.name}</span>
          </h3>
          <form className="grid gap-2" onSubmit={saveAliases}>
            <label className="label" htmlFor={`${id}-aliases`}>
              {m.tagAliases}
            </label>
            <p
              className="text-xs leading-relaxed text-muted-foreground"
              id={`${id}-aliases-help`}
            >
              {m.tagAliasesHelp}
            </p>
            <textarea
              id={`${id}-aliases`}
              className="field min-h-24 resize-y"
              rows={3}
              aria-describedby={`${id}-aliases-help`}
              aria-invalid={error === m.tagInvalidAliases}
              value={aliasDraft}
              onChange={(event) => {
                setAliasDrafts((current) => ({
                  ...current,
                  [selected.id]: event.target.value,
                }));
                setError("");
                setNotice("");
              }}
            />
            {error === m.tagInvalidAliases && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <button
              className="btn primary justify-self-end"
              type="submit"
              disabled={aliasDraft === aliasText}
            >
              {m.tagSaveAliases}
            </button>
          </form>

          <section
            className="grid min-w-0 gap-3 border-t border-border pt-4"
            aria-labelledby={`${id}-relations`}
          >
            <div>
              <h4 id={`${id}-relations`} className="font-semibold">
                {m.tagRelations}
              </h4>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {m.tagRelationsHelp}
              </p>
            </div>
            {selected.relations.length ? (
              <ul className="grid gap-1.5">
                {selected.relations.map((relation) => {
                  const target = byId.get(relation.tagId);
                  if (!target) return null;
                  const related = relation.type === "related";
                  const Icon = related ? Link2 : Ban;
                  return (
                    <li
                      key={relation.tagId}
                      className="flex min-w-0 items-center gap-2 rounded-lg border border-border px-2.5 py-1.5"
                    >
                      <Icon
                        size={16}
                        className={
                          related
                            ? "shrink-0 text-[var(--accent)]"
                            : "shrink-0 text-destructive"
                        }
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-medium">{target.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {related ? m.tagRelated : m.tagIncompatible}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="icon-btn hover:text-destructive"
                        title={m.tagRemoveRelation.replace(
                          "{tag}",
                          () => target.name,
                        )}
                        aria-label={m.tagRemoveRelation.replace(
                          "{tag}",
                          () => target.name,
                        )}
                        onClick={() => removeRelation(target.id)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                {m.tagNoRelations}
              </p>
            )}
            {!available.length ? (
              <p className="text-xs text-muted-foreground">{m.tagNoTargets}</p>
            ) : (
              <form
                onSubmit={addRelation}
                className="grid gap-2 rounded-lg border border-border bg-muted/55 p-3"
              >
                <label className="label">
                  {m.tagRelationTarget}
                  <select
                    className="field"
                    value={targetId}
                    onChange={(event) => setTargetId(event.target.value)}
                  >
                    <option value="">{m.tagChooseTarget}</option>
                    {available.map((tag) => (
                      <option key={tag.id} value={tag.id}>
                        {tag.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="label">
                  {m.tagRelationType}
                  <select
                    className="field"
                    value={relationType}
                    onChange={(event) =>
                      setRelationType(event.target.value as TagRelation["type"])
                    }
                  >
                    <option value="related">{m.tagRelated}</option>
                    <option value="incompatible">{m.tagIncompatible}</option>
                  </select>
                </label>
                <button
                  type="submit"
                  className="btn justify-self-end"
                  disabled={!targetId}
                >
                  <Plus size={14} aria-hidden="true" />
                  {m.tagAddRelation}
                </button>
              </form>
            )}
          </section>
          {error && error !== m.tagInvalidAliases && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="text-sm text-muted-foreground">
              {notice}
            </p>
          )}
        </section>
      </fieldset>
    </div>
  );
}
