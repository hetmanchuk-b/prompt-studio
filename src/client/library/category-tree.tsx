import { useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { ChevronDown, ChevronRight, FolderPlus, Plus } from "lucide-react";
import type { Category } from "../../shared/category.js";
import type { Messages } from "../messages.js";
import { CategoryIcon } from "./category-form.js";
import { branchIds, visibleRows } from "./tree.js";

const categoryType = "application/x-prompt-studio-category";
const cardsType = "application/x-prompt-studio-cards";

type Placement = "before" | "after" | "inside";
type DropIntent = Placement | "cards";

function placement(event: DragEvent<HTMLElement>): Placement {
  const bounds = event.currentTarget.getBoundingClientRect();
  const relativeY = (event.clientY - bounds.top) / bounds.height;
  if (relativeY < 0.25) return "before";
  if (relativeY > 0.75) return "after";
  return "inside";
}

interface CategoryTreeProps {
  categories: Category[];
  active: string;
  collapsed: Set<string>;
  counts: Map<string, number>;
  m: Messages;
  newCategory: () => void;
  choose: (id: string) => void;
  toggle: (id: string) => void;
  move: (
    category: Category,
    parentId: string | null,
    position?: number,
  ) => void;
  dropCards: (targetId: string, add: boolean) => void;
  edit: (category: Category) => void;
  busy: boolean;
}

export function CategoryTree({
  categories,
  active,
  collapsed,
  counts,
  m,
  newCategory,
  choose,
  toggle,
  move,
  dropCards,
  edit,
  busy,
}: CategoryTreeProps) {
  const source = useRef<string | undefined>(undefined);
  const [dragging, setDragging] = useState(false);
  const [hover, setHover] = useState<{
    id: string | null;
    intent: DropIntent;
  }>();

  function start(event: DragEvent, category: Category) {
    if (busy) {
      event.preventDefault();
      return;
    }
    source.current = category.id;
    event.dataTransfer.setData(categoryType, "1");
    event.dataTransfer.effectAllowed = "move";
    setDragging(true);
  }

  function end() {
    source.current = undefined;
    setDragging(false);
    setHover(undefined);
  }

  function destination(event: DragEvent<HTMLElement>, target?: Category) {
    if (busy || !event.dataTransfer.types.includes(categoryType)) return;
    const category = categories.find((c) => c.id === source.current);
    if (!category) return;
    const intent = target ? placement(event) : "inside";
    const blocked = branchIds(categories, category.id);
    // Dropping on a descendant cannot produce a valid destination.
    if (target && blocked.has(target.id)) return;
    const parentId =
      intent === "inside" ? (target?.id ?? null) : target!.parentId;
    const siblings = categories.filter(
      (c) => c.parentId === parentId && c.id !== category.id,
    );
    const position =
      intent === "inside"
        ? siblings.length
        : siblings.findIndex((c) => c.id === target!.id) +
          (intent === "after" ? 1 : 0);
    return { category, parentId, position, intent };
  }

  function hasCards(event: DragEvent, target?: Category) {
    return !busy && target && event.dataTransfer.types.includes(cardsType);
  }

  function over(event: DragEvent<HTMLElement>, target?: Category) {
    const next = destination(event, target);
    if (next || hasCards(event, target)) {
      event.preventDefault();
      const intent = next?.intent ?? "cards";
      event.dataTransfer.dropEffect =
        intent === "cards" && event.ctrlKey ? "copy" : "move";
      setHover({ id: target?.id ?? null, intent });
    } else {
      event.dataTransfer.dropEffect = "none";
      setHover(undefined);
    }
  }

  function leave(event: DragEvent<HTMLElement>) {
    if (
      !(event.relatedTarget instanceof Node) ||
      !event.currentTarget.contains(event.relatedTarget)
    ) {
      setHover(undefined);
    }
  }

  function drop(event: DragEvent<HTMLElement>, target?: Category) {
    const next = destination(event, target);
    if (next) {
      event.preventDefault();
      if (
        next.category.parentId !== next.parentId ||
        next.category.position !== next.position
      ) {
        move(next.category, next.parentId, next.position);
      }
    } else if (target && hasCards(event, target)) {
      event.preventDefault();
      dropCards(target.id, event.ctrlKey);
    }
    end();
  }

  function keyDown(event: KeyboardEvent, category: Category) {
    if (busy) return;
    if (event.key === "F2") {
      event.preventDefault();
      edit(category);
    } else if (
      event.altKey &&
      (event.key === "ArrowUp" || event.key === "ArrowDown")
    ) {
      event.preventDefault();
      const position = category.position + (event.key === "ArrowUp" ? -1 : 1);
      const count = categories.filter(
        (c) => c.parentId === category.parentId,
      ).length;
      if (position >= 0 && position < count)
        move(category, category.parentId, position);
    }
  }

  return (
    <>
      <div
        className="category-heading"
        data-category-root
        data-drop-intent={hover?.id === null ? hover.intent : undefined}
        title={dragging ? m.categoryDropRoot : m.categoryTreeShortcuts}
        onDragOver={(event) => over(event)}
        onDragLeave={leave}
        onDrop={(event) => drop(event)}
      >
        <h2 className="section-title">
          {dragging ? m.categoryDropRoot : m.categories}
        </h2>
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
              data-drop-intent={hover?.id === c.id ? hover.intent : undefined}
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
                aria-keyshortcuts="F2 Alt+ArrowUp Alt+ArrowDown"
                data-category-id={c.id}
                draggable={!busy}
                onDragStart={(event) => start(event, c)}
                onDragEnd={end}
                onDragOver={(event) => over(event, c)}
                onDragLeave={leave}
                onDrop={(event) => drop(event, c)}
                onClick={() => choose(c.id)}
                onKeyDown={(event) => keyDown(event, c)}
              >
                <CategoryIcon category={c} />
                <span className="truncate">{c.name}</span>
                <small>{counts.get(c.id) ?? 0}</small>
              </button>
            </div>
          );
        },
      )}
    </>
  );
}
