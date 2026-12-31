import { useEffect, useMemo, useState } from "react";
import {
  Clock3,
  Star,
  Tags,
  Search,
  X,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  List,
  Inbox,
  CopyPlus,
  Layers3,
  PanelLeft,
  Pencil,
  Plus,
  FolderPlus,
} from "lucide-react";
import type { Card, NewCard } from "../../shared/card.js";
import type { Category, NewCategory } from "../../shared/category.js";
import type { Messages } from "../messages.js";
import { preorder } from "../../domain/categories.js";
import { categoryChoices, filterCards, visibleRows } from "./tree.js";
import { CategoryForm, CategoryIcon } from "./category-form.js";
import { CardForm } from "./card-form.js";
import { CardTile } from "./card-tile.js";
import { EditorDialog } from "./dialog.js";
import { EmptyArt } from "./empty-art.js";
import type { Tag } from "../../shared/tag.js";
import { TagManager } from "./tag-manager.js";
import {
  includeTags,
  updateTag,
  searchIndex,
  searchCards,
} from "./discovery.js";

type Editor =
  | { kind: "tags" }
  | { kind: "card"; card?: Card }
  | { kind: "category"; category?: Category };

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error("Library request failed.");
  return response.json();
}

export function Library({ messages: m }: { messages: Messages }) {
  const [cards, setCards] = useState<Card[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState("");
  const [favoriteFailed, setFavoriteFailed] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const [active, setActive] = useState("all");
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const [showTree, setShowTree] = useState(true);
  const [include, setInclude] = useState(false);
  const [list, setList] = useState(false);
  const [selected, setSelected] = useState("");
  const [editor, setEditor] = useState<Editor>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status !== "loading") return;
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([
      request<Category[]>("/api/categories", { signal }),
      request<Card[]>("/api/cards", { signal }),
      request<Tag[]>("/api/tags", { signal }),
    ])
      .then(([tree, items, shared]) => {
        if (!signal.aborted) {
          setCategories(tree);
          setCards(items);
          setTags(shared);
          setStatus("ready");
        }
      })
      .catch(() => {
        if (!signal.aborted) setStatus("failed");
      });
    return () => controller.abort();
  }, [status]);

  const byId = new Map(categories.map((c) => [c.id, c]));
  const current = byId.get(active);
  const index = useMemo(() => searchIndex(cards, tags), [cards, tags]);
  const visible = searchCards(
    filterCards(cards, categories, active, include),
    index,
    query,
  );
  const searching = Boolean(query.trim());
  const favorites = cards.filter((c) => c.favorite).length;
  const counts = new Map<string, number>();
  for (const card of cards)
    for (const id of card.categoryIds.length
      ? card.categoryIds
      : ["uncategorized"])
      counts.set(id, (counts.get(id) ?? 0) + 1);

  function choose(id: string) {
    setActive(id);
    setInclude(false);
    setSelected("");
  }
  function toggle(id: string) {
    const next = new Set(collapsed);
    if (!next.delete(id)) next.add(id);
    setCollapsed(next);
  }
  function close() {
    if (!busy) setEditor(undefined);
  }
  async function save(value: NewCategory | NewCard) {
    if (!editor || editor.kind === "tags" || busy) return;
    setBusy(true);
    try {
      const id =
        editor.kind === "category" ? editor.category?.id : editor.card?.id;
      const options = {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value),
      };
      const suffix = id ? "/" + id : "";
      if (editor.kind === "category") {
        const saved = await request<Category>(
          "/api/categories" + suffix,
          options,
        );
        const old = byId.get(saved.id);
        const siblings = categories
          .filter((c) => c.id !== id)
          .map((c) =>
            old &&
            old.parentId !== saved.parentId &&
            c.parentId === old.parentId &&
            c.position > old.position
              ? { ...c, position: c.position - 1 }
              : c,
          );
        const updated = [...siblings, saved].sort(
          (a, b) => a.position - b.position,
        );
        setCategories(preorder(updated));
        const expanded = new Set(collapsed);
        let parent = saved.parentId;
        while (parent) {
          expanded.delete(parent);
          parent = byId.get(parent)?.parentId ?? null;
        }
        setCollapsed(expanded);
        choose(saved.id);
      } else {
        const saved = await request<Card>("/api/cards" + suffix, options);
        setCards((old) =>
          id ? old.map((c) => (c.id === id ? saved : c)) : [...old, saved],
        );
        setTags((old) => includeTags(old, saved));
        if (!searchCards([saved], searchIndex([saved], tags), query).length)
          setQuery("");
        if (!filterCards([saved], categories, active, include).length)
          choose(saved.categoryIds[0] ?? "uncategorized");
        setSelected(saved.id);
      }
      setEditor(undefined);
    } finally {
      setBusy(false);
    }
  }

  async function toggleFavorite(card: Card) {
    if (pending) return;
    setPending(card.id);
    setFavoriteFailed(false);
    try {
      const saved = await request<Card>("/api/cards/" + card.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favorite: !card.favorite }),
      });
      setCards((old) =>
        old.map((c) =>
          c.id !== saved.id
            ? c
            : {
                ...c,
                favorite: saved.favorite,
                updatedAt:
                  c.updatedAt > saved.updatedAt ? c.updatedAt : saved.updatedAt,
              },
        ),
      );
      if (active === "favorites" && !saved.favorite && selected === saved.id)
        setSelected("");
    } catch {
      setFavoriteFailed(true);
    } finally {
      setPending("");
    }
  }
  const newCard = () => setEditor({ kind: "card" });
  const newCategory = () => setEditor({ kind: "category" });
  const treeLabel = showTree ? m.hideTree : m.showTree;
  const views = [
    { id: "all", label: m.allCards, Icon: Layers3, count: cards.length },
    { id: "favorites", label: m.favorites, Icon: Star, count: favorites },
    { id: "recent", label: m.recent, Icon: Clock3, count: undefined },
    {
      id: "uncategorized",
      label: m.uncategorized,
      Icon: Inbox,
      count: counts.get("uncategorized") ?? 0,
    },
  ];
  const title =
    current?.name ?? views.find((v) => v.id === active)?.label ?? m.allCards;
  const emptyText = searching
    ? [m.noMatches, m.searchHelp]
    : active === "favorites"
      ? [m.emptyFavorites, m.emptyFavoritesHelp]
      : current || active === "uncategorized"
        ? [m.emptyCategory, m.emptyCategoryHelp]
        : [m.emptyLibrary, m.emptyLibraryHelp];
  const dialogTitle =
    editor?.kind === "tags"
      ? m.manageTags
      : editor?.kind === "card"
        ? editor.card
          ? m.editCard
          : m.newCard
        : editor?.category
          ? m.editCategory
          : m.newCategory;
  if (status !== "ready")
    return (
      <main
        aria-label={m.workspace}
        className="flex flex-1 items-center justify-center gap-3 text-sm text-muted-foreground"
      >
        <span role="status">
          {status === "loading" ? m.libraryLoading : m.libraryFailed}
        </span>
        {status === "failed" && (
          <button className="btn" onClick={() => setStatus("loading")}>
            {m.retry}
          </button>
        )}
      </main>
    );
  return (
    <main className="library" aria-label={m.workspace}>
      {showTree && (
        <aside className="sidebar" aria-label={m.library}>
          <h2 className="section-title">{m.library}</h2>
          {views.map(({ id, label, Icon, count }) => (
            <button
              key={id}
              className="nav-row"
              aria-label={label}
              aria-current={active === id}
              onClick={() => choose(id)}
            >
              <Icon size={17} />
              {label}
              {count !== undefined && <small>{count}</small>}
            </button>
          ))}
          <button
            className="nav-row"
            onClick={() => setEditor({ kind: "tags" })}
          >
            <Tags size={17} />
            {m.manageTags}
          </button>
          <div className="category-heading">
            <h2 className="section-title">{m.categories}</h2>
            {categories.length > 0 && (
              <button
                className="icon-btn"
                aria-label={m.newCategory}
                title={m.newCategory}
                onClick={newCategory}
              >
                <Plus size={17} />
              </button>
            )}
          </div>
          {!categories.length && (
            <button className="add-category" onClick={newCategory}>
              <FolderPlus size={16} />
              {m.newCategory}
            </button>
          )}
          {visibleRows(categories, collapsed).map(
            ({ category: c, depth, hasChildren }) => {
              const action = (
                collapsed.has(c.id) ? m.expandItem : m.collapseItem
              ).replace("{title}", () => c.name);
              return (
                <div
                  className="branch"
                  key={c.id}
                  style={{ paddingLeft: Math.min(depth * 15, 105) }}
                  data-active={active === c.id}
                >
                  {hasChildren ? (
                    <button
                      className="branch-toggle"
                      title={action}
                      aria-label={action}
                      aria-expanded={!collapsed.has(c.id)}
                      onClick={() => toggle(c.id)}
                    >
                      {collapsed.has(c.id) ? (
                        <ChevronRight size={14} />
                      ) : (
                        <ChevronDown size={14} />
                      )}
                    </button>
                  ) : (
                    <span className="branch-toggle" />
                  )}
                  <button
                    className="nav-row"
                    title={c.name}
                    aria-label={c.name}
                    aria-current={active === c.id}
                    onClick={() => choose(c.id)}
                  >
                    <CategoryIcon category={c} />
                    <span className="truncate">{c.name}</span>
                    <small>{counts.get(c.id) ?? 0}</small>
                  </button>
                </div>
              );
            },
          )}
        </aside>
      )}
      <section className="collection" aria-label={title}>
        <div className="toolbar">
          <button
            className="icon-btn"
            aria-label={treeLabel}
            title={treeLabel}
            onClick={() => setShowTree(!showTree)}
          >
            <PanelLeft size={17} />
          </button>
          <h2 title={title}>{title}</h2>
          <span className="count">{visible.length}</span>
          {current && (
            <button
              className="icon-btn"
              title={m.editCategory}
              aria-label={m.editCategory}
              onClick={() => setEditor({ kind: "category", category: current })}
            >
              <Pencil size={15} />
            </button>
          )}
          <div className="relative ml-auto flex w-64 max-w-full items-center">
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 text-muted-foreground"
            />
            <input
              className="field w-full pr-9 pl-9"
              aria-label={m.searchCards}
              placeholder={m.searchCards}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelected("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") setQuery("");
              }}
            />
            {query && (
              <button
                aria-label={m.clearSearch}
                className="icon-btn absolute right-1"
                onClick={() => setQuery("")}
              >
                <X size={15} />
              </button>
            )}
          </div>
          <div className="toolbar-actions">
            <div className="switch" role="group" aria-label={m.displayView}>
              <button
                className="icon-btn"
                aria-pressed={!list}
                title={m.gridView}
                aria-label={m.gridView}
                onClick={() => setList(false)}
              >
                <LayoutGrid size={16} />
              </button>
              <button
                className="icon-btn"
                aria-pressed={list}
                title={m.listView}
                aria-label={m.listView}
                onClick={() => setList(true)}
              >
                <List size={17} />
              </button>
            </div>
            <button className="btn primary" onClick={newCard}>
              <Plus size={16} />
              {m.newCard}
            </button>
          </div>
        </div>
        {current && (
          <div className="category-meta">
            {current.description && <p>{current.description}</p>}
            <label>
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => setInclude(e.target.checked)}
              />
              {m.descendants}
            </label>
          </div>
        )}
        {favoriteFailed && (
          <p className="form-error" role="alert">
            {m.favoriteError}
          </p>
        )}
        {visible.length === 0 ? (
          <div className="empty-library">
            <EmptyArt />
            <h3>{emptyText[0]}</h3>
            <p>{emptyText[1]}</p>
            {searching ? (
              <button className="btn" onClick={() => setQuery("")}>
                {m.clearSearch}
              </button>
            ) : (
              <button className="btn" onClick={newCard}>
                <CopyPlus size={16} />
                {m.createCard}
              </button>
            )}
          </div>
        ) : (
          <div className={list ? "tiles as-list" : "tiles"}>
            {visible.map((card) => (
              <CardTile
                key={card.id}
                m={m}
                card={card}
                category={byId.get(card.categoryIds[0] ?? "")}
                selected={selected === card.id}
                pending={!!pending}
                toggleFavorite={() => void toggleFavorite(card)}
                select={() => setSelected(card.id)}
                edit={() => setEditor({ kind: "card", card })}
              />
            ))}
          </div>
        )}
      </section>
      {editor && (
        <EditorDialog
          title={dialogTitle}
          closeLabel={m.closeDialog}
          wide={editor.kind !== "category"}
          busy={busy}
          close={close}
        >
          {editor.kind === "tags" ? (
            <TagManager
              tags={tags}
              messages={m}
              setBusy={setBusy}
              onChange={(tag) => setTags((old) => updateTag(old, tag))}
            />
          ) : editor.kind === "card" ? (
            <CardForm
              card={editor.card}
              messages={m}
              categories={categoryChoices(categories)}
              initialCategoryId={current?.id}
              onSave={save}
              onCancel={close}
            />
          ) : (
            <CategoryForm
              category={editor.category}
              messages={m}
              categories={categoryChoices(categories)}
              initialParent={current?.id}
              onSave={save}
              onCancel={close}
            />
          )}
        </EditorDialog>
      )}
    </main>
  );
}
