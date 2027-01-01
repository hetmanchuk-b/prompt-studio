import { Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
  CatalogTag,
  CatalogRecommendations,
} from "../../shared/catalog-tag.js";
import type { Messages } from "../messages.js";
import { useCatalogSearch } from "./use-catalog-search.js";

type Target = { id: string; name: string };
type Relation = CatalogTag["relations"][number]["type"];
interface Props {
  tag: CatalogTag;
  shown: boolean;
  m: Messages;
  underscores: boolean;
  busy: boolean;
  onChange: (tag: CatalogTag) => void;
  onBusy: (value: boolean) => void;
  onOpenTag: (id: string) => void;
}

function TargetSearch({
  m,
  tag,
  shown,
  choose,
  label,
}: {
  m: Messages;
  tag: CatalogTag;
  shown: boolean;
  choose: (target: Target) => void;
  label: (name: string) => string;
}) {
  const [query, setQuery] = useState("");
  const { page, current, invalidQuery, reset, cursor, previous, next, retry } =
    useCatalogSearch({ query, limit: 8 }, shown && !!query.trim());
  const items = page?.items.filter(
    (item) =>
      item.id !== tag.id && !tag.relations.some((link) => link.id === item.id),
  );
  return (
    <>
      <label className="label">
        {m.catalogRelationSearch}
        <input
          className="field"
          type="search"
          maxLength={256}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            reset();
          }}
        />
      </label>
      {!query.trim() ? (
        <p className="catalog-help">{m.catalogTargetHelp}</p>
      ) : invalidQuery ? (
        <p role="alert">{m.catalogInvalidQuery}</p>
      ) : !current ? (
        <p role="status">{m.catalogSearching}</p>
      ) : !page ? (
        <p role="alert">
          {m.catalogSearchFailed}{" "}
          <button className="btn" onClick={retry}>
            {m.retry}
          </button>
        </p>
      ) : (
        <>
          {items?.length ? (
            <ul className="catalog-tag-links">
              {items.map((item) => (
                <li key={item.id}>
                  <button className="btn" onClick={() => choose(item)}>
                    {label(item.name)}{" "}
                    <small>
                      {item.source?.replace(/^local:/, "") ??
                        m.catalogManualSource}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="catalog-help">{m.catalogNoTargets}</p>
          )}
          {(cursor || page.next) && (
            <div className="catalog-tag-actions">
              <button className="btn" disabled={!cursor} onClick={previous}>
                {m.catalogPreviousPage}
              </button>
              <button className="btn" disabled={!page.next} onClick={next}>
                {m.catalogNextPage}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function Recommendations({
  m,
  tag,
  shown,
  busy,
  choose,
  open,
}: {
  m: Messages;
  tag: CatalogTag;
  shown: boolean;
  busy: boolean;
  choose: (target: Target) => void;
  open: (target: Target) => React.ReactNode;
}) {
  const [data, setData] = useState<CatalogRecommendations | null>();
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const reason =
    tag.source === null
      ? m.catalogUnavailableManual
      : tag.outdated
        ? m.catalogUnavailableOutdated
        : "";
  const id = tag.id;
  useEffect(() => {
    if (!shown || reason) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(
          "/api/catalog/tags/" + encodeURIComponent(id) + "/recommendations",
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error();
        const result: CatalogRecommendations = await response.json();
        if (!controller.signal.aborted) setData(result);
      } catch {
        if (!controller.signal.aborted) setData(null);
      }
    })();
    return () => controller.abort();
  }, [id, shown, reason, attempt]);
  if (reason) return <p className="catalog-help">{reason}</p>;
  if (data === undefined)
    return <p role="status">{m.catalogLoadingNeighbors}</p>;
  if (!data)
    return (
      <p role="alert">
        {m.catalogNeighborsFailed}{" "}
        <button
          className="btn"
          onClick={() => {
            setData(undefined);
            setAttempt(attempt + 1);
          }}
        >
          {m.retry}
        </button>
      </p>
    );
  if (!data.items.length)
    return (
      <p className="catalog-help">
        {data.available ? m.catalogNoNeighbors : m.catalogNoStatistics}
      </p>
    );
  return (
    <>
      <p className="catalog-help">{m.catalogRecommendationHelp}</p>
      <ul className="catalog-tag-relations">
        {data.items.slice(0, expanded ? 20 : 5).map((item) => (
          <li key={item.id}>
            <div>
              {open(item)}
              <div className="catalog-help">
                {m.catalogJointCount} {item.pairCount.toLocaleString("en-US")} ·{" "}
                {m.catalogScore}{" "}
                {item.score?.toFixed(3) ?? m.catalogUnknownCount}
              </div>
            </div>
            {!tag.relations.some((link) => link.id === item.id) && (
              <button
                className="btn"
                title={m.catalogRelationFor.replace("{tag}", item.name)}
                disabled={busy}
                onClick={() => choose(item)}
              >
                <Plus size={14} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {data.items.some((item) => item.score === null) && (
        <p className="catalog-help">{m.catalogScoreUnknown}</p>
      )}
      {data.items.length > 5 && (
        <button className="btn" onClick={() => setExpanded(!expanded)}>
          {expanded
            ? m.catalogShowFewerNeighbors
            : m.catalogShowAllNeighbors.replace(
                "{count}",
                String(data.items.length),
              )}
        </button>
      )}
    </>
  );
}

export function CatalogLinks({
  tag,
  shown,
  m,
  underscores,
  busy,
  onBusy,
  onChange,
  onOpenTag,
}: Props) {
  const [target, setTarget] = useState<Target | null>();
  const [type, setType] = useState<Relation>("related");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const editor = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    if (target === undefined) return;
    editor.current?.scrollIntoView({ block: "nearest" });
    editor.current
      ?.querySelector<HTMLElement>("input,select")
      ?.focus({ preventScroll: true });
  }, [target]);
  function choose(item?: Target | null) {
    setTarget(item);
    setError("");
    setNotice("");
    setType("related");
  }
  function label(name: string) {
    return underscores ? name : name.replaceAll("_", " ");
  }
  function open(item: Target) {
    return (
      <button
        className="catalog-neighbor"
        disabled={busy}
        aria-label={m.catalogOpenNeighbor.replace("{tag}", label(item.name))}
        onClick={() => onOpenTag(item.id)}
      >
        {label(item.name)}
      </button>
    );
  }
  async function save(tagId: string, add: boolean) {
    onBusy(true);
    setError("");
    setNotice("");
    try {
      const path =
        "/api/catalog/tags/" + encodeURIComponent(tag.id) + "/relations";
      const response = add
        ? await fetch(path, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tagId, type }),
          })
        : await fetch(path + "/" + encodeURIComponent(tagId), {
            method: "DELETE",
          });
      if (!response.ok) {
        setError(
          response.status === 400
            ? m.catalogRelationConflict
            : response.status === 404
              ? m.catalogRelationMissing
              : m.catalogRelationFailed,
        );
        return;
      }
      onChange(await response.json());
      choose();
      setNotice(add ? m.tagRelationAdded : m.tagRelationRemoved);
    } catch {
      setError(m.catalogRelationFailed);
    } finally {
      onBusy(false);
    }
  }
  return (
    <>
      <section
        className="catalog-tag-section"
        aria-label={m.catalogRecommendations}
      >
        <h4>{m.catalogRecommendations}</h4>
        <Recommendations {...{ tag, shown, m, busy, choose, open }} />
      </section>
      <section
        className="catalog-tag-section"
        aria-label={m.catalogRelationships}
      >
        <h4>{m.catalogRelationships}</h4>
        {tag.relations.length ? (
          <ul className="catalog-tag-relations">
            {tag.relations.map((link) => (
              <li key={link.id}>
                {open(link)}
                <small>
                  {link.type === "related" ? m.tagRelated : m.tagIncompatible}
                </small>
                <button
                  className="btn"
                  title={m.tagRemoveRelation.replace("{tag}", link.name)}
                  disabled={busy}
                  onClick={() => void save(link.id, false)}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="catalog-help">{m.catalogNoRelationships}</p>
        )}
        {target === undefined ? (
          <button className="btn" disabled={busy} onClick={() => choose(null)}>
            {m.catalogNewRelation}
          </button>
        ) : (
          <fieldset ref={editor} disabled={busy} className="catalog-tag-edit">
            <p className="catalog-help">{m.tagRelationsHelp}</p>
            {target ? (
              <>
                <div className="catalog-tag-actions">
                  <strong>{label(target.name)}</strong>
                  <button className="btn" onClick={() => choose(null)}>
                    {m.catalogChangeTarget}
                  </button>
                </div>
                <label className="label">
                  {m.tagRelationType}
                  <select
                    className="field"
                    value={type}
                    onChange={(event) =>
                      setType(event.target.value as Relation)
                    }
                  >
                    <option value="related">{m.tagRelated}</option>
                    <option value="incompatible">{m.tagIncompatible}</option>
                  </select>
                </label>
              </>
            ) : (
              <TargetSearch {...{ m, tag, shown, choose, label }} />
            )}
            <div className="catalog-tag-actions">
              {target && (
                <button
                  className="btn"
                  onClick={() => void save(target.id, true)}
                >
                  {m.tagAddRelation}
                </button>
              )}
              <button className="btn" onClick={() => choose()}>
                {m.catalogCancelRelation}
              </button>
            </div>
          </fieldset>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="catalog-help">
            {notice}
          </p>
        )}
      </section>
    </>
  );
}
