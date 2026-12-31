import {
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { Category } from "../../shared/category.js";
import type { Card } from "../../shared/card.js";
import type { BulkAction } from "../../shared/bulk.js";
import { preorder } from "../../domain/categories.js";
import { branchIds } from "./tree.js";
import { useSelection, insertionIndex } from "./selection.js";

export function placeCategory(categories: Category[], saved: Category) {
  const previous = categories.find((c) => c.id === saved.id);
  const rest = categories
    .filter((c) => c.id !== saved.id)
    .map((c) => {
      let position = c.position;
      if (
        previous &&
        previous.parentId === c.parentId &&
        position > previous.position
      )
        position--;
      if (saved.parentId === c.parentId && position >= saved.position)
        position++;
      return { ...c, position };
    });
  return preorder([...rest, saved].sort((a, b) => a.position - b.position));
}

const dataType = "application/x-prompt-studio-cards";

export function useActions(
  visible: Card[],
  categories: Category[],
  current: Category | undefined,
  manual: boolean,
  list: boolean,
  locked: boolean,
  setCards: Dispatch<SetStateAction<Card[]>>,
  setCategories: Dispatch<SetStateAction<Category[]>>,
  expand: (id: string) => void,
) {
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = locked || running;
  const selection = useSelection(visible, busy);
  const { ids, selected, replace, setMenu } = selection;
  const chosen = selected.map((c) => c.id);
  const order = visible.map((c) => c.id);
  const drag = useRef<string[]>([]);
  const [hover, setHover] = useState<{ id: string; after: boolean }>();
  async function send<T>(
    url: string,
    value: unknown,
    apply: (saved: T) => void,
  ) {
    if (busy) return;
    setRunning(true);
    setFailed(false);
    try {
      const response = await fetch(url, {
        method: url === "/api/cards/bulk" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value),
      });
      if (!response.ok) throw new Error();
      apply(await response.json());
    } catch {
      setFailed(true);
    } finally {
      setRunning(false);
    }
  }
  function move(
    category: Category,
    parentId: string | null,
    position?: number,
  ) {
    void send<Category>(
      "/api/categories/" + category.id,
      { parentId, position },
      (saved) => {
        setCategories((old) => placeCategory(old, saved));
        if (parentId) expand(parentId);
      },
    );
  }
  function run(action: BulkAction) {
    if (!action.ids.length) return;
    void send<Card[]>("/api/cards/bulk", action, (saved) => {
      if (action.action === "duplicate") {
        setCards((old) => [...old, ...saved]);
        replace(saved.map((c) => c.id));
      } else {
        const changes = new Map(saved.map((c) => [c.id, c]));
        setCards((old) => old.map((c) => changes.get(c.id) ?? c));
        if (
          action.action === "move" ||
          action.action === "add" ||
          action.action === "favorite"
        )
          replace();
      }
    });
  }
  function transfer(categoryId: string, add: boolean, targets = chosen) {
    if (add || !current) {
      run({ action: add ? "add" : "move", ids: targets, categoryId });
      return;
    }
    const branch = branchIds(categories, current.id);
    const byId = new Map(visible.map((c) => [c.id, c]));
    const sourceIds = targets.map((id) => {
      const links = byId.get(id)!.categoryIds;
      return links.includes(current.id)
        ? current.id
        : links.find((link) => branch.has(link))!;
    });
    const source = sourceIds.every((id) => id === current.id)
      ? { sourceId: current.id }
      : { sourceIds };
    run({ action: "move", ids: targets, categoryId, ...source });
  }
  function reorder(targets: string[], position: number) {
    if (manual && current)
      run({
        action: "reorder",
        ids: targets,
        categoryId: current.id,
        position,
      });
  }
  function step(direction: number) {
    if (!manual || !chosen.length) return;
    const scan = direction < 0 ? order : order.toReversed();
    const neighbor = scan
      .slice(
        0,
        scan.findIndex((id) => ids.has(id)),
      )
      .reverse()
      .find((id) => !ids.has(id));
    if (!neighbor) {
      // A disjoint selection can touch both ends. Let the keyboard gather it at either edge.
      if (scan.slice(0, chosen.length).every((id) => ids.has(id))) return;
      return () =>
        reorder(chosen, direction < 0 ? 0 : order.length - chosen.length);
    }
    const position = insertionIndex(order, chosen, neighbor, direction > 0);
    if (position !== undefined) return () => reorder(chosen, position);
  }
  function end() {
    drag.current = [];
    setHover(undefined);
  }
  function after(event: DragEvent) {
    const box = event.currentTarget.getBoundingClientRect();
    return list
      ? event.clientY > box.top + box.height / 2
      : event.clientX > box.left + box.width / 2;
  }
  function tile(id: string) {
    return {
      draggable: !busy,
      "data-insert":
        hover?.id === id ? (hover.after ? "after" : "before") : undefined,
      onContextMenu: (e: MouseEvent) => {
        e.preventDefault();
        if (busy) return;
        if (!ids.has(id)) replace([id]);
        setMenu({ x: e.clientX, y: e.clientY });
      },
      onDragStart: (e: DragEvent) => {
        if (busy) {
          e.preventDefault();
          return;
        }
        drag.current = ids.has(id) ? chosen : [id];
        e.dataTransfer.setData(dataType, "1");
        e.dataTransfer.effectAllowed = "copyMove";
      },
      onDragEnd: end,
      onDragOver: (e: DragEvent) => {
        if (!manual || !drag.current.length || drag.current.includes(id))
          return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setHover({ id, after: after(e) });
      },
      onDragLeave: () => setHover(undefined),
      onDrop: (e: DragEvent) => {
        if (!manual || !drag.current.length) return;
        e.preventDefault();
        const position = insertionIndex(order, drag.current, id, after(e));
        if (position !== undefined) {
          replace(drag.current);
          reorder(drag.current, position);
        }
        end();
      },
    };
  }
  function dropCards(id: string, add: boolean) {
    if (drag.current.length) transfer(id, add, drag.current);
    end();
  }
  return {
    selection,
    chosen,
    move,
    run,
    transfer,
    dropCards,
    tile,
    earlier: step(-1),
    later: step(1),
    running,
    failed,
    dismiss: () => setFailed(false),
  };
}
