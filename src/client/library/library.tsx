import {
  useEffect,
  useImperativeHandle,
  type Ref,
  useMemo,
  useState,
} from "react";
import {
  Trash2,
  Clock3,
  Star,
  Tags,
  Search,
  X,
  LayoutGrid,
  List,
  Inbox,
  CopyPlus,
  Layers3,
  PanelLeft,
  Pencil,
  Plus,
} from "lucide-react";
import type { Card, NewCard } from "../../shared/card.js";
import type { Category, NewCategory } from "../../shared/category.js";
import type { Messages } from "../messages.js";
import { CategoryTree } from "./category-tree.js";
import { SelectionActions } from "./selection-actions.js";
import { placeCategory, useActions } from "./use-actions.js";
import { categoryChoices, filterCards } from "./tree.js";
import { CategoryForm } from "./category-form.js";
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

import { TrashView, DeleteCategoryDialog } from "./trash.js";
import type { TrashEntry, LibrarySnapshot } from "../../shared/trash.js";
type Editor =
  | { kind: "tags" }
  | { kind: "card"; card?: Card }
  | { kind: "category"; category?: Category };

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error("Library request failed.");
  return response.json();
}

export interface LibraryHandle {
  openCard: (id: string) => boolean;
  refresh: () => void;
}
export function Library({
  messages: m,
  ref,
  shown = true,
}: {
  messages: Messages;
  shown?: boolean;
  ref?: Ref<LibraryHandle>;
}) {
  const [revision, setRevision] = useState(0);
  const [trash, setTrash] = useState<TrashEntry[]>([]);
  const [deleting, setDeleting] = useState<Category>();
  const [savingTrash, setSavingTrash] = useState(false);
  const [trashFailed, setTrashFailed] = useState(false);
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
      request<TrashEntry[]>("/api/trash", { signal }),
    ])
      .then(([tree, items, shared, entries]) => {
        if (!signal.aborted) {
          setCategories(tree);
          setCards(items);
          setTags(shared);
          setTrash(entries);
          setStatus("ready");
        }
      })
      .catch(() => {
        if (!signal.aborted) setStatus("failed");
      });
    return () => controller.abort();
  }, [status, revision]);

  const byId = new Map(categories.map((c) => [c.id, c]));
  const inTrash = active === "trash";
  const current = byId.get(active);
  const index = useMemo(() => searchIndex(cards, tags), [cards, tags]);
  const visible = searchCards(
    filterCards(cards, categories, active, include),
    index,
    query,
  );
  const searching = Boolean(query.trim());
  const actions = useActions(
    visible,
    categories,
    current,
    !searching && !include && !!current,
    list,
    !shown || !!editor || !!pending || !!deleting || savingTrash,
    setCards,
    setCategories,
    (id) => {
      setCollapsed((old) => {
        const next = new Set(old);
        next.delete(id);
        return next;
      });
    },
  );
  const locked = !shown || !!pending || actions.running || savingTrash;
  useImperativeHandle(ref, () => ({
    refresh() {
      setStatus("loading");
      setRevision((value) => value + 1);
    },
    openCard(id: string) {
      const card = cards.find((item) => item.id === id);
      if (
        !card ||
        editor ||
        busy ||
        pending ||
        actions.running ||
        savingTrash ||
        status !== "ready"
      )
        return false;
      setEditor({ kind: "card", card });
      return true;
    },
  }));
  const { selection, chosen } = actions;
  const favorites = cards.filter((c) => c.favorite).length;
  const counts = new Map<string, number>();
  for (const card of cards)
    for (const id of card.categoryIds.length
      ? card.categoryIds
      : ["uncategorized"])
      counts.set(id, (counts.get(id) ?? 0) + 1);

  function changeQuery(next: string) {
    setQuery(next);
    selection.replace();
  }
  function choose(id: string) {
    setActive(id);
    setInclude(false);
    selection.replace();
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
        setCategories((old) => placeCategory(old, saved));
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
        if (
          searching &&
          !searchCards([saved], searchIndex([saved], tags), query).length
        )
          setQuery("");
        if (!filterCards([saved], categories, active, include).length)
          choose(saved.categoryIds[0] ?? "uncategorized");
        selection.replace([saved.id]);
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
      if (
        active === "favorites" &&
        !saved.favorite &&
        selection.ids.has(saved.id)
      )
        selection.replace();
    } catch {
      setFavoriteFailed(true);
    } finally {
      setPending("");
    }
  }
  async function recover(url: string, body: object, method = "POST") {
    if (locked) return;
    setSavingTrash(true);
    setTrashFailed(false);
    setDeleting(undefined);
    try {
      const snapshot = await request<LibrarySnapshot>(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setCards(snapshot.cards);
      setCategories(snapshot.categories);
      setTrash(snapshot.trash);
      selection.replace();
      if (current && !snapshot.categories.some((c) => c.id === current.id))
        choose(current.parentId ?? "all");
    } catch {
      setTrashFailed(true);
    } finally {
      setSavingTrash(false);
    }
  }
  function editCard(card: Card) {
    if (!locked) setEditor({ kind: "card", card });
  }
  const newCard = () => setEditor({ kind: "card" });
  const newCategory = () => setEditor({ kind: "category" });
  const treeLabel = showTree ? m.hideTree : m.showTree;
  const views = [
    { id: "all", label: m.allCards, Icon: Layers3, count: cards.length },
    { id: "favorites", label: m.favorites, Icon: Star, count: favorites },
    { id: "recent", label: m.recent, Icon: Clock3, count: undefined },
    { id: "trash", label: m.trash, Icon: Trash2, count: trash.length },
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
    <main
      className="library"
      aria-label={m.workspace}
      aria-busy={actions.running || savingTrash}
      onClickCapture={(event) => {
        if (actions.running || savingTrash) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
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
          <CategoryTree
            {...{
              categories,
              active,
              collapsed,
              counts,
              m,
              newCategory,
              choose,
              toggle,
            }}
            move={actions.move}
            dropCards={actions.dropCards}
            busy={locked}
            edit={(category) => {
              if (!locked) setEditor({ kind: "category", category });
            }}
          />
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
          <span className="count">
            {inTrash ? trash.length : visible.length}
          </span>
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
          {current && (
            <button
              className="icon-btn"
              title={m.deleteCategory}
              aria-label={m.deleteCategory}
              disabled={locked}
              onClick={() => setDeleting(current)}
            >
              <Trash2 size={15} />
            </button>
          )}
          {!inTrash && (
            <>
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
                    changeQuery(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") changeQuery("");
                  }}
                />
                {query && (
                  <button
                    aria-label={m.clearSearch}
                    className="icon-btn absolute right-1"
                    onClick={() => changeQuery("")}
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
            </>
          )}
        </div>
        {current && (
          <div className="category-meta">
            {current.description && <p>{current.description}</p>}
            <label>
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => {
                  setInclude(e.target.checked);
                  selection.replace();
                }}
              />
              {m.descendants}
            </label>
          </div>
        )}
        {actions.failed && (
          <div role="alert" className="form-error flex items-center gap-3">
            {m.actionError}
            <button className="btn" onClick={actions.dismiss}>
              {m.dismissAction}
            </button>
          </div>
        )}
        {favoriteFailed && (
          <p className="form-error" role="alert">
            {m.favoriteError}
          </p>
        )}
        {trashFailed && (
          <div className="form-error flex items-center gap-3" role="alert">
            {m.trashError}
            <button className="btn" onClick={() => setTrashFailed(false)}>
              {m.dismissAction}
            </button>
          </div>
        )}
        {inTrash ? (
          <TrashView
            entries={trash}
            m={m}
            busy={locked}
            restore={(entry) =>
              void recover("/api/trash/" + entry.id + "/restore", {})
            }
            purge={(entry) =>
              void recover(
                "/api/trash/" + entry.id,
                { confirm: true },
                "DELETE",
              )
            }
          />
        ) : visible.length === 0 ? (
          <div className="empty-library">
            <EmptyArt />
            <h3>{emptyText[0]}</h3>
            <p>{emptyText[1]}</p>
            {searching ? (
              <button className="btn" onClick={() => changeQuery("")}>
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
                selected={selection.ids.has(card.id)}
                interaction={actions.tile(card.id)}
                pending={locked}
                toggleFavorite={() => void toggleFavorite(card)}
                select={(event) => selection.click(card.id, event)}
                edit={() => editCard(card)}
              />
            ))}
          </div>
        )}
        {!!chosen.length && (
          <SelectionActions
            m={m}
            selected={selection.selected}
            categories={categories}
            source={current?.id}
            menu={selection.menu}
            closeMenu={() => selection.setMenu(undefined)}
            clear={() => selection.replace()}
            busy={locked}
            edit={editCard}
            discard={() => void recover("/api/trash/cards", { ids: chosen })}
            detach={
              current &&
              selection.selected.every((card) =>
                card.categoryIds.includes(current.id),
              )
                ? () =>
                    void recover("/api/cards/detach", {
                      ids: chosen,
                      categoryId: current.id,
                    })
                : undefined
            }
            duplicate={() =>
              actions.run({
                ids: chosen,
                action: "duplicate",
                suffix: m.duplicateSuffix,
              })
            }
            favorite={(favorite) =>
              actions.run({ ids: chosen, action: "favorite", favorite })
            }
            transfer={actions.transfer}
            earlier={actions.earlier}
            later={actions.later}
          />
        )}
      </section>
      {deleting && (
        <DeleteCategoryDialog
          category={deleting}
          m={m}
          busy={locked}
          close={() => setDeleting(undefined)}
          remove={(mode) =>
            void recover("/api/trash/category", { id: deleting.id, mode })
          }
        />
      )}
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
