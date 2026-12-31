import {
  Trash2,
  FolderMinus,
  ArrowDown,
  ArrowUp,
  Copy,
  FolderInput,
  FolderPlus,
  Star,
  StarOff,
  X,
  Pencil,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Messages } from "../messages.js";
import type { Card } from "../../shared/card.js";
import type { Category } from "../../shared/category.js";
import { EditorDialog } from "./dialog.js";
import { categoryChoices } from "./tree.js";

interface Props {
  m: Messages;
  selected: Card[];
  categories: Category[];
  source?: string;
  menu?: { x: number; y: number };
  closeMenu: () => void;
  clear: () => void;
  edit: (card: Card) => void;
  discard: () => void;
  detach?: () => void;
  duplicate: () => void;
  favorite: (value: boolean) => void;
  transfer: (categoryId: string, add: boolean) => void;
  earlier?: () => void;
  later?: () => void;
  busy: boolean;
}
export function SelectionActions({
  m,
  selected,
  categories,
  source,
  menu,
  closeMenu,
  clear,
  edit,
  discard,
  detach,
  duplicate,
  favorite,
  transfer,
  earlier,
  later,
  busy,
}: Props) {
  const [mode, setMode] = useState<"add" | "move">();
  const [target, setTarget] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!menu) return;
    const node = dialog.current!;
    node.showModal();
    node.style.left =
      Math.max(6, Math.min(menu.x, window.innerWidth - node.offsetWidth - 8)) +
      "px";
    node.style.top =
      Math.max(
        6,
        Math.min(menu.y, window.innerHeight - node.offsetHeight - 8),
      ) + "px";
    return () => node.close();
  }, [menu]);
  useEffect(() => {
    if (busy || mode || menu) return;
    function key(event: KeyboardEvent) {
      if (event.key !== "Delete" || event.repeat || event.defaultPrevented)
        return;
      if (
        event.target instanceof Element &&
        event.target.closest(
          "input,textarea,select,[contenteditable],dialog,.sidebar",
        )
      )
        return;
      event.preventDefault();
      discard();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [busy, mode, menu, discard]);
  const all = selected.every((card) => card.favorite);
  const first = selected[0]!;
  const add = mode === "add";
  const mixed =
    source && selected.some((card) => !card.categoryIds.includes(source));
  function open(action: "move" | "add") {
    setTarget("");
    setMode(action);
  }
  const actions = (
    <>
      {menu && selected.length === 1 && (
        <button className="btn" onClick={() => edit(first)}>
          <Pencil size={15} />
          {m.editSelected}
        </button>
      )}
      <button
        className="btn"
        disabled={!categories.length}
        onClick={() => open("move")}
      >
        <FolderInput size={15} />
        {m.moveCards}
      </button>
      <button
        className="btn"
        disabled={!categories.length}
        onClick={() => open("add")}
      >
        <FolderPlus size={15} />
        {m.addCards}
      </button>
      {!all && (
        <button className="btn" onClick={() => favorite(true)}>
          <Star size={15} />
          {m.markFavorite}
        </button>
      )}
      {selected.some((c) => c.favorite) && (
        <button className="btn" onClick={() => favorite(false)}>
          <StarOff size={15} />
          {m.unmarkFavorite}
        </button>
      )}
      <button className="btn" onClick={duplicate}>
        <Copy size={15} />
        {m.duplicateCards}
      </button>
      {detach && (
        <button
          className="btn"
          onClick={detach}
          title={m.removeMembership}
          aria-label={m.removeMembership}
        >
          <FolderMinus size={15} />
          {menu && m.removeMembership}
        </button>
      )}
      <button
        className="btn trash-danger"
        onClick={discard}
        title={m.trashCards}
        aria-label={m.trashCards}
      >
        <Trash2 size={15} />
        {menu && m.trashCards}
      </button>
      {(earlier || later) && (
        <>
          <button
            className="icon-btn"
            disabled={!earlier}
            title={m.earlier}
            aria-label={m.earlier}
            onClick={earlier}
          >
            <ArrowUp size={16} />
          </button>
          <button
            className="icon-btn"
            disabled={!later}
            title={m.later}
            aria-label={m.later}
            onClick={later}
          >
            <ArrowDown size={16} />
          </button>
        </>
      )}
    </>
  );
  const count = m.selectedCount.replace("{count}", String(selected.length));
  return (
    <>
      <fieldset
        className="selection-bar"
        aria-label={m.selectionActions}
        disabled={busy}
        onClick={(event) => {
          if ((event.target as Element).closest("button")) closeMenu();
        }}
      >
        <strong role="status">{count}</strong>
        {actions}
        <button
          className="icon-btn"
          aria-label={m.clearSelection}
          title={m.clearSelection}
          onClick={clear}
        >
          <X size={16} />
        </button>
      </fieldset>
      {menu && (
        <dialog
          className="selection-menu"
          ref={dialog}
          aria-label={m.selectionActions}
          onCancel={closeMenu}
          onClick={(e) => {
            if (
              e.target === e.currentTarget ||
              (e.target as Element).closest("button")
            )
              closeMenu();
          }}
        >
          <strong>{count}</strong>
          {actions}
        </dialog>
      )}
      {mode && (
        <EditorDialog
          title={add ? m.addCards : m.moveCards}
          closeLabel={m.closeDialog}
          wide={false}
          busy={busy}
          close={() => setMode(undefined)}
        >
          <form
            className="editor-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (target) {
                transfer(target, add);
                setMode(undefined);
              }
            }}
          >
            <div className="form-body grid gap-3">
              <p className="text-sm text-muted-foreground">
                {add
                  ? m.keepMemberships
                  : mixed
                    ? m.changeBranch
                    : source
                      ? m.changeCurrent
                      : m.changePrimary}
              </p>
              <label className="label">
                {m.destination}
                <select
                  required
                  className="field"
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                >
                  <option value="">{m.chooseDestination}</option>
                  {categoryChoices(categories).map((c) => (
                    <option
                      key={c.id}
                      value={c.id}
                      disabled={
                        add
                          ? selected.every((card) =>
                              card.categoryIds.includes(c.id),
                            )
                          : !mixed && c.id === source
                      }
                    >
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="form-footer">
              <button
                type="button"
                className="btn"
                onClick={() => setMode(undefined)}
              >
                {m.cardCancel}
              </button>
              <button className="btn primary" disabled={!target || busy}>
                {add ? m.addConfirm : m.moveConfirm}
              </button>
            </div>
          </form>
        </EditorDialog>
      )}
    </>
  );
}
