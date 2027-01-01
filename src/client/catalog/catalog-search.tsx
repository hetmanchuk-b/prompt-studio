import { useEffect, useState } from "react";
import type {
  CatalogPage,
  CatalogSearch,
} from "../../shared/catalog-search.js";
import type { Messages } from "../messages.js";

const types = [
  [0, "catalogGeneral"],
  [1, "catalogArtist"],
  [3, "catalogCopyright"],
  [4, "catalogCharacter"],
  [5, "catalogMeta"],
] as const;

const defaultFilters = {
  query: "",
  categories: types.map(([value]) => Number(value)),
  minPosts: "",
  maxPosts: "",
  hidden: false,
  outdated: false,
  inLibrary: false,
};

type Filters = typeof defaultFilters;

function invalidCount(value: string) {
  return (
    value !== "" && (!Number.isSafeInteger(Number(value)) || Number(value) < 0)
  );
}

export function CatalogSearchPanel({
  messages: m,
  shown,
}: {
  messages: Messages;
  shown: boolean;
}) {
  const [filters, setFilters] = useState(defaultFilters);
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
    setFilters((old) => ({ ...old, ...changes }));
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
    <section
      className="catalog-panel catalog-search"
      aria-labelledby="catalog-search-heading"
    >
      <h3 id="catalog-search-heading" className="font-semibold">
        {m.catalogSearch}
      </h3>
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
          <button className="btn" onClick={() => setAttempt((old) => old + 1)}>
            {m.retry}
          </button>
        </div>
      ) : !page.items.length ? (
        <p role="status" className="catalog-help">
          {m.catalogNoResults}
        </p>
      ) : (
        <div
          className="catalog-search-results"
          tabIndex={0}
          role="region"
          aria-label={m.catalogResults}
        >
          <table className="catalog-issues" aria-label={m.catalogResults}>
            <thead>
              <tr>
                <th>{m.catalogTagName}</th>
                <th>{m.catalogSource}</th>
                <th>{m.catalogTagType}</th>
                <th>{m.catalogPostCount}</th>
                <th>{m.catalogTagStatus}</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((hit) => (
                <tr key={hit.id}>
                  <td>{hit.name.replaceAll("_", " ")}</td>
                  <td
                    className="max-w-52 truncate"
                    title={hit.source ?? undefined}
                  >
                    {hit.source?.replace(/^local:/, "") ??
                      m.catalogManualSource}
                  </td>
                  <td>
                    {m[types.find(([value]) => value === hit.category)![1]]}
                  </td>
                  <td>
                    {hit.postCount?.toLocaleString("en-US") ??
                      m.catalogUnknownCount}
                  </td>
                  <td>
                    {[
                      hit.inLibrary && m.catalogInLibrary,
                      hit.hidden && m.catalogHidden,
                      hit.outdated && m.catalogOutdated,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
  );
}
