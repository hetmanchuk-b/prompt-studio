import { WorkspacePanels, useWorkspaceLayout } from "./workspace-panels.js";
import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Inbox,
  Layers3,
  PanelRight,
  ScanEye,
  Star,
} from "lucide-react";
import type { Messages } from "../messages.js";
import type { LibraryData } from "../library/use-library-data.js";
import { CategoryIcon } from "../library/category-form.js";
import { CardFace } from "../library/card-tile.js";
import { EmptyArt } from "../library/empty-art.js";
import { filterCards, visibleRows } from "../library/tree.js";
import type { Card } from "../../shared/card.js";

type WorkspaceProps = {
  shown: boolean;
  m: Messages;
  data: Pick<LibraryData, "cards" | "categories" | "status" | "refresh">;
  openLibrary: () => void;
};

export function Workspace({ shown, m, data, openLibrary }: WorkspaceProps) {
  const [location, setLocation] = useState("all");
  const [selected, setSelected] = useState<string>();
  const preferences = useWorkspaceLayout(shown);
  if (!shown) return null;
  const { cards, categories, status, refresh } = data;
  const ready = status === "ready";
  const byId = new Map(categories.map((category) => [category.id, category]));
  const views = [
    { id: "all", label: m.allCards, Icon: Layers3, count: cards.length },
    {
      id: "favorites",
      label: m.favorites,
      Icon: Star,
      count: cards.filter((card) => card.favorite).length,
    },
    { id: "recent", label: m.recent, Icon: Clock3 },
    {
      id: "uncategorized",
      label: m.uncategorized,
      Icon: Inbox,
      count: cards.filter((card) => !card.categoryIds.length).length,
    },
  ];
  const current =
    byId.get(location) ??
    views.find((view) => view.id === location) ??
    views[0]!;
  const title = "label" in current ? current.label : current.name;
  const visible = ready
    ? filterCards(cards, categories, current.id, false)
    : [];
  const inspected = visible.find((card) => card.id === selected);
  function choose(id: string) {
    if (id !== current.id) {
      setSelected(undefined);
      setLocation(id);
    }
  }
  const empty: [string, string] =
    cards.length === 0
      ? [m.emptyLibrary, m.emptyLibraryHelp]
      : current.id === "favorites"
        ? [m.emptyFavorites, m.workspaceFavoritesHelp]
        : current.id === "uncategorized"
          ? [m.emptyCategory, m.workspaceNoCards]
          : [m.emptyCategory, m.workspaceCategoryHelp];

  return (
    <WorkspacePanels
      m={m}
      preferences={preferences}
      loading={status === "loading"}
      navigation={
        <nav className="workspace-nav" aria-label={m.browseLibrary}>
          <h2 className="section-title">{m.library}</h2>
          {views.map(({ id, label, Icon, count }) => (
            <button
              key={id}
              className="nav-row"
              aria-current={current.id === id}
              aria-label={label}
              onClick={() => choose(id)}
            >
              <Icon size={16} aria-hidden />
              {label}
              {ready && count !== undefined && <small>{count}</small>}
            </button>
          ))}
          <div className="category-heading">
            <h2 className="section-title">{m.categories}</h2>
          </div>
          {ready && !categories.length && (
            <p className="workspace-hint">{m.workspaceCategoriesHelp}</p>
          )}
          {ready &&
            visibleRows(categories, new Set()).map(({ category, depth }) => (
              <button
                className="nav-row"
                key={category.id}
                style={{ paddingInlineStart: 12 + Math.min(depth, 6) * 14 }}
                aria-current={current.id === category.id}
                onClick={() => choose(category.id)}
              >
                <CategoryIcon category={category} />
                <span className="truncate" title={category.name}>
                  {category.name}
                </span>
              </button>
            ))}
        </nav>
      }
      inspector={
        <aside className="workspace-inspector" aria-label={m.inspector}>
          <div className="workspace-heading">
            <PanelRight size={16} aria-hidden />
            <h2>{m.inspector}</h2>
          </div>
          {inspected ? (
            <InspectorSummary key={inspected.id} card={inspected} m={m} />
          ) : (
            <div className="workspace-placeholder">
              <ScanEye size={30} strokeWidth={1.4} aria-hidden />
              <p>{m.selectToInspect}</p>
            </div>
          )}
        </aside>
      }
      heading={
        <>
          {" "}
          <h2 className="truncate" title={title}>
            {title}
          </h2>
          {ready && <span className="count">{visible.length}</span>}
        </>
      }
    >
      {!ready ? (
        <div className="empty-library">
          <p role={status === "failed" ? "alert" : "status"}>
            {status === "failed" ? m.libraryFailed : m.libraryLoading}
          </p>
          {status === "failed" && (
            <button className="btn" onClick={refresh}>
              {m.retry}
            </button>
          )}
        </div>
      ) : !visible.length ? (
        <div className="empty-library">
          <EmptyArt />
          <h3>{empty[0]}</h3>
          <p>{empty[1]}</p>
          <button className="btn primary" onClick={openLibrary}>
            {m.openLibrary}
            <ArrowRight size={15} aria-hidden />
          </button>
        </div>
      ) : (
        <div className="tiles" key={current.id}>
          {visible.map((card) => (
            <article
              key={card.id}
              className="tile"
              data-selected={inspected === card}
            >
              <button
                className="tile-select"
                aria-pressed={inspected === card}
                aria-label={card.title}
                onClick={() => setSelected(card.id)}
              >
                <CardFace
                  card={card}
                  category={byId.get(card.categoryIds[0] ?? "")}
                  m={m}
                />
              </button>
              {inspected === card && (
                <CheckCircle2
                  className="selection-check"
                  size={16}
                  aria-hidden
                />
              )}
            </article>
          ))}
        </div>
      )}
    </WorkspacePanels>
  );
}

function InspectorSummary({ card, m }: { card: Card; m: Messages }) {
  return (
    <div className="workspace-summary">
      <h3>{card.title}</h3>
      {card.description && <p>{card.description}</p>}
      <h4 className="section-title">{m.cardParts}</h4>
      <div className="workspace-parts">
        {card.parts.map((part, index) =>
          part.kind === "text" ? (
            part.text
          ) : (
            <span key={index}>
              {part.name}
              {part.effectiveWeight !== 1 && (
                <small> × {part.effectiveWeight}</small>
              )}
            </span>
          ),
        )}
      </div>
    </div>
  );
}
