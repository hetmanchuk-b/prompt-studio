import { useState, useEffect, useRef } from "react";
import type { Card } from "../../shared/card.js";

export function selectionAfterClick(
  order: string[],
  selected: Set<string>,
  anchor: string,
  id: string,
  toggle: boolean,
  range: boolean,
) {
  const start = order.indexOf(anchor);
  const end = order.indexOf(id);
  if (range && start >= 0) {
    const block = order.slice(Math.min(start, end), Math.max(start, end) + 1);
    return new Set(toggle ? [...selected, ...block] : block);
  }
  if (!toggle) return new Set([id]);
  const next = new Set(selected);
  if (!next.delete(id)) next.add(id);
  return next;
}

export function useSelection(visible: Card[], locked: boolean) {
  const [ids, setIds] = useState(new Set<string>());
  const anchor = useRef("");
  const [menu, setMenu] = useState<{ x: number; y: number }>();
  const selected = visible.filter((c) => ids.has(c.id));
  const order = visible.map((c) => c.id);
  function replace(next: string[] = []) {
    anchor.current = next[0] ?? "";
    setIds(new Set(next));
    setMenu(undefined);
  }
  function click(
    id: string,
    event: { ctrlKey: boolean; shiftKey: boolean; metaKey: boolean },
  ) {
    const next = selectionAfterClick(
      order,
      ids,
      anchor.current,
      id,
      event.ctrlKey || event.metaKey,
      event.shiftKey,
    );
    if (!event.shiftKey || !order.includes(anchor.current)) anchor.current = id;
    setIds(next);
  }
  useEffect(() => {
    if (locked || menu) return;
    function key(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        (event.target instanceof Element &&
          event.target.closest(
            "input,textarea,select,[contenteditable],dialog",
          ))
      )
        return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
        event.preventDefault();
        replace(order);
      }
      if (event.key === "Escape") replace();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return { ids, selected, replace, click, menu, setMenu };
}

export function insertionIndex(
  order: string[],
  ids: string[],
  target: string,
  after: boolean,
) {
  const selected = new Set(ids);
  const remaining = order.filter((id) => !selected.has(id));
  const index = remaining.indexOf(target);
  return index < 0 ? undefined : index + Number(after);
}
