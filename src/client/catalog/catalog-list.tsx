import { useLayoutEffect, useRef, useState } from "react";
import type { CatalogHit } from "../../shared/catalog-search.js";
import type { Messages } from "../messages.js";

export const types = [
  [0, "catalogGeneral"],
  [1, "catalogArtist"],
  [3, "catalogCopyright"],
  [4, "catalogCharacter"],
  [5, "catalogMeta"],
] as const;

const rowHeight = 36;
const overscan = 4;

export function CatalogList({
  messages: m,
  items,
  selected,
  underscores,
  onSelect,
  selection,
  onToggle,
}: {
  messages: Messages;
  items: CatalogHit[];
  selected?: string | null;
  underscores: boolean;
  onSelect: (id: string) => void;
  selection: string[];
  onToggle: (id: string) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const focus = useRef<number | null>(null);
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(300);
  const start = Math.max(0, Math.floor(top / rowHeight) - overscan);
  const end = Math.min(
    items.length,
    Math.ceil((top + height) / rowHeight) + overscan,
  );
  useLayoutEffect(() => {
    const node = viewport.current!;
    const observer = new ResizeObserver(() => setHeight(node.clientHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (focus.current !== null) {
      viewport.current
        ?.querySelector<HTMLButtonElement>(
          `button[data-index="${focus.current}"]`,
        )
        ?.focus({ preventScroll: true });
      focus.current = null;
    }
  });
  function move(index: number, key: string) {
    const node = viewport.current!;
    const visible = Math.max(1, Math.floor(node.clientHeight / rowHeight) - 1);
    const next =
      key === "ArrowDown"
        ? index + 1
        : key === "ArrowUp"
          ? index - 1
          : key === "Home"
            ? 0
            : key === "End"
              ? items.length - 1
              : key === "PageDown"
                ? index + visible
                : key === "PageUp"
                  ? index - visible
                  : null;
    if (next === null) return false;
    const target = Math.min(items.length - 1, Math.max(0, next));
    const offset = target * rowHeight;
    if (offset < node.scrollTop) node.scrollTop = offset;
    else if (offset + 2 * rowHeight > node.scrollTop + node.clientHeight)
      node.scrollTop = offset + 2 * rowHeight - node.clientHeight;
    const button = node.querySelector<HTMLButtonElement>(
      `button[data-index="${target}"]`,
    );
    if (button) button.focus({ preventScroll: true });
    else focus.current = target;
    setTop(node.scrollTop);
    return true;
  }
  const spacer = (count: number) =>
    count > 0 ? (
      <tr aria-hidden="true">
        <td
          colSpan={6}
          style={{ height: count * rowHeight, padding: 0, border: 0 }}
        />
      </tr>
    ) : null;
  return (
    <div
      className="catalog-search-results"
      ref={viewport}
      onScroll={(e) => setTop(e.currentTarget.scrollTop)}
    >
      <table
        className="catalog-issues"
        aria-label={m.catalogResults}
        aria-rowcount={items.length + 1}
      >
        <thead>
          <tr>
            <th>
              <span className="sr-only">{m.catalogSelection}</span>
            </th>
            <th>{m.catalogTagName}</th>
            <th>{m.catalogSource}</th>
            <th>{m.catalogTagType}</th>
            <th>{m.catalogPostCount}</th>
            <th>{m.catalogTagStatus}</th>
          </tr>
        </thead>
        <tbody>
          {spacer(start)}
          {items.slice(start, end).map((hit, offset) => {
            const index = start + offset;
            const name = underscores
              ? hit.name.replaceAll(" ", "_")
              : hit.name.replaceAll("_", " ");
            const source =
              hit.source?.replace(/^local:/, "") ?? m.catalogManualSource;
            const status = [
              hit.inLibrary && m.catalogInLibrary,
              hit.hidden && m.catalogHidden,
              hit.outdated && m.catalogOutdated,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <tr
                key={hit.id}
                data-tag={hit.id}
                aria-rowindex={index + 2}
                aria-current={hit.id === selected}
                onClick={() => onSelect(hit.id)}
              >
                <td onClick={(event) => event.stopPropagation()}>
                  <input
                    type="checkbox"
                    className="size-4 align-middle accent-[var(--accent)]"
                    aria-label={m.catalogSelectTag.replace("{tag}", name)}
                    checked={selection.includes(hit.id)}
                    onChange={() => onToggle(hit.id)}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    title={hit.name}
                    data-index={index}
                    onKeyDown={(e) => {
                      if (move(index, e.key)) e.preventDefault();
                    }}
                  >
                    {hit.displayName || name}
                  </button>
                </td>
                <td title={source}>{source}</td>
                <td>
                  {m[types.find(([value]) => value === hit.category)![1]]}
                </td>
                <td>
                  {hit.postCount?.toLocaleString("en-US") ??
                    m.catalogUnknownCount}
                </td>
                <td title={status}>{status}</td>
              </tr>
            );
          })}
          {spacer(items.length - end)}
        </tbody>
      </table>
    </div>
  );
}
