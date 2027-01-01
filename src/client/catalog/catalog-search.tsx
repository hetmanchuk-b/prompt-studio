import { useEffect, useRef, useState } from "react";
import type {
  CatalogPage,
  CatalogSearch,
} from "../../shared/catalog-search.js";
import { Plus } from "lucide-react";
import type { Messages } from "../messages.js";

import { CatalogList, types } from "./catalog-list.js";
import { TagPane } from "./tag-pane.js";
import {
  defaultCatalogPreferences,
  type CatalogPreferences,
} from "../../shared/catalog-preferences.js";

function filtersFrom(value: CatalogPreferences) {
  return {
    query: "",
    categories: value.categories,
    minPosts: value.minPosts?.toString() ?? "",
    maxPosts: value.maxPosts?.toString() ?? "",
    hidden: value.hidden,
    outdated: value.outdated,
    inLibrary: value.inLibrary,
  };
}

const defaultFilters = filtersFrom(defaultCatalogPreferences);
type Filters = typeof defaultFilters;

function invalidCount(value: string) {
  return (
    value !== "" && (!Number.isSafeInteger(Number(value)) || Number(value) < 0)
  );
}

export function CatalogSearchPanel({
  messages: m,
  shown,
  settings,
  save,
  onOpenCard,
  onDirty,
}: {
  messages: Messages;
  shown: boolean;
  settings: CatalogPreferences;
  save: (value: CatalogPreferences) => void;
  onOpenCard: (id: string) => boolean;
  onDirty: (dirty: boolean) => void;
}) {
  const [filters, setFilters] = useState(() => filtersFrom(settings));
  const [selected, setSelected] = useState<string | null>();
  const [missingCard, setMissingCard] = useState(false);
  const dirty = useRef(false);
  const saving = useRef(false);
  function setDirty(value: boolean) {
    dirty.current = value;
    onDirty(value);
  }
  function select(id?: string | null) {
    if (saving.current || id === selected) return;
    if (dirty.current && !window.confirm(m.catalogDiscardEdits)) return;
    setDirty(false);
    setMissingCard(false);
    setSelected(id);
  }
  const [cursors, setCursors] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; page?: CatalogPage }>();
  const { query, categories, minPosts, maxPosts, hidden, outdated, inLibrary } =
    filters;
  const cursor = cursors.at(-1);
  const invalidQuery =
    query
      .trim()
      .split(/[\s_]+/)
      .filter(Boolean).length > 16;
  const invalidPosts =
    invalidCount(minPosts) ||
    invalidCount(maxPosts) ||
    (minPosts !== "" && maxPosts !== "" && Number(minPosts) > Number(maxPosts));
  const input: CatalogSearch = {
    query,
    ...(categories.length !== types.length ? { categories } : {}),
    ...(minPosts !== "" ? { minPosts: Number(minPosts) } : {}),
    ...(maxPosts !== "" ? { maxPosts: Number(maxPosts) } : {}),
    hidden,
    outdated,
    ...(inLibrary ? { inLibrary } : {}),
    ...(cursor ? { cursor } : {}),
  };
  const body = JSON.stringify(input);
  const key = `${attempt}:${body}`;
  const current = result?.key === key ? result : undefined;
  const page = current?.page;

  function update(changes: Partial<Filters>) {
    const next = { ...filters, ...changes };
    setFilters(next);
    const { minPosts: min, maxPosts: max } = next;
    if (
      Object.keys(changes).some((key) => key !== "query") &&
      !invalidCount(min) &&
      !invalidCount(max) &&
      !(min && max && Number(min) > Number(max))
    ) {
      save({
        ...settings,
        categories: next.categories,
        minPosts: min === "" ? null : Number(min),
        maxPosts: max === "" ? null : Number(max),
        hidden: next.hidden,
        outdated: next.outdated,
        inLibrary: next.inLibrary,
      });
    }
    setCursors([]);
    setResult(undefined);
    setAttempt((old) => old + 1);
  }

  useEffect(() => {
    if (!shown || invalidQuery || invalidPosts) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/catalog/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 409 && cursor) {
          setCursors([]);
          setResult(undefined);
          return;
        }
        if (!response.ok) throw new Error();
        const page: CatalogPage = await response.json();
        if (!controller.signal.aborted) setResult({ key, page });
      } catch {
        if (!controller.signal.aborted) setResult({ key });
      }
    }, 125);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [body, cursor, invalidPosts, invalidQuery, key, shown]);

  return (
    <div
      className={
        selected === undefined
          ? "catalog-browse"
          : "catalog-browse with-details"
      }
    >
      <section
        className="catalog-panel catalog-search"
        aria-labelledby="catalog-search-heading"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 id="catalog-search-heading" className="font-semibold">
            {m.catalogSearch}
          </h3>
          <button
            className="btn primary"
            onClick={() => select(null)}
            disabled={selected === null}
          >
            <Plus size={16} />
            {m.catalogCreate}
          </button>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <input
            aria-label={m.catalogSearch}
            className="field flex-1"
            type="search"
            placeholder={m.catalogSearchPlaceholder}
            maxLength={256}
            value={query}
            aria-invalid={invalidQuery}
            onChange={(event) => update({ query: event.currentTarget.value })}
          />
          <button className="btn" onClick={() => update(defaultFilters)}>
            {m.catalogClearSearch}
          </button>
        </div>
        <fieldset className="catalog-search-options">
          <legend className="label">{m.catalogTypes}</legend>
          {types.map(([value, label]) => (
            <label key={value}>
              <input
                type="checkbox"
                checked={categories.includes(value)}
                onChange={(event) =>
                  update({
                    categories: event.currentTarget.checked
                      ? [...categories, value]
                      : categories.filter((type) => type !== value),
                  })
                }
              />
              {m[label]}
            </label>
          ))}
        </fieldset>
        <div className="catalog-search-options">
          <label className="label">
            {m.catalogMinimumPosts}
            <input
              className="field"
              type="number"
              min={0}
              max={Number.MAX_SAFE_INTEGER}
              value={minPosts}
              aria-invalid={invalidPosts}
              onChange={(event) =>
                update({ minPosts: event.currentTarget.value })
              }
            />
          </label>
          <label className="label">
            {m.catalogMaximumPosts}
            <input
              className="field"
              type="number"
              min={0}
              max={Number.MAX_SAFE_INTEGER}
              value={maxPosts}
              aria-invalid={invalidPosts}
              onChange={(event) =>
                update({ maxPosts: event.currentTarget.value })
              }
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={inLibrary}
              onChange={(event) =>
                update({ inLibrary: event.currentTarget.checked })
              }
            />
            {m.catalogInLibrary}
          </label>
          <label>
            <input
              type="checkbox"
              checked={hidden}
              onChange={(event) =>
                update({ hidden: event.currentTarget.checked })
              }
            />
            {m.catalogHidden}
          </label>
          <label>
            <input
              type="checkbox"
              checked={outdated}
              onChange={(event) =>
                update({ outdated: event.currentTarget.checked })
              }
            />
            {m.catalogOutdated}
          </label>
        </div>
        <div className="catalog-search-options border-t border-border pt-2">
          <label>
            <input
              type="checkbox"
              checked={settings.underscores}
              onChange={(e) =>
                save({ ...settings, underscores: e.target.checked })
              }
            />
            {m.catalogUnderscores}
          </label>
          <label>
            <input
              type="checkbox"
              checked={settings.copyUnderscores}
              onChange={(e) =>
                save({ ...settings, copyUnderscores: e.target.checked })
              }
            />
            {m.catalogCopyUnderscores}
          </label>
        </div>
        {invalidQuery || invalidPosts ? (
          <p role="alert" className="text-sm text-destructive">
            {invalidQuery ? m.catalogInvalidQuery : m.catalogInvalidPosts}
          </p>
        ) : !current ? (
          <p role="status" className="catalog-help">
            {m.catalogSearching}
          </p>
        ) : !page ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-destructive">
              {m.catalogSearchFailed}
            </p>
            <button
              className="btn"
              onClick={() => setAttempt((old) => old + 1)}
            >
              {m.retry}
            </button>
          </div>
        ) : !page.items.length ? (
          <p role="status" className="catalog-help">
            {m.catalogNoResults}
          </p>
        ) : (
          <CatalogList
            key={key}
            messages={m}
            items={page.items}
            selected={selected}
            underscores={settings.underscores}
            onSelect={select}
          />
        )}
        {(cursor || page?.next) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              className="btn"
              disabled={!cursor}
              onClick={() => {
                setCursors((old) => old.slice(0, -1));
                setResult(undefined);
              }}
            >
              {m.catalogPreviousPage}
            </button>
            <span className="catalog-help" role="status">
              {m.catalogPage.replace("{number}", String(cursors.length + 1))}
            </span>
            <button
              className="btn"
              disabled={!page?.next}
              onClick={() => {
                if (page?.next) {
                  setCursors((old) => [...old, page.next!]);
                  setResult(undefined);
                }
              }}
            >
              {m.catalogNextPage}
            </button>
          </div>
        )}
      </section>
      {selected !== undefined && (
        <div className="catalog-detail-column" key={selected ?? "new"}>
          {missingCard && (
            <p role="alert" className="text-destructive text-sm">
              {m.catalogMissingCard}
            </p>
          )}
          <TagPane
            shown={shown}
            id={selected}
            messages={m}
            copyUnderscores={settings.copyUnderscores}
            onClose={() => select(undefined)}
            onSaved={(tag) => {
              setDirty(false);
              setSelected(tag.id);
              update({});
            }}
            onOpenCard={(id) => setMissingCard(!onOpenCard(id))}
            onBusy={(value) => {
              saving.current = value;
            }}
            onDirty={setDirty}
          />
        </div>
      )}
    </div>
  );
}
