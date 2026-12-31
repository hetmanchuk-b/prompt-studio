import {
  AlertTriangle,
  ArrowUpRight,
  Folder,
  Layers,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { Category } from "../../shared/category.js";
import { previewUrl } from "../../shared/preview.js";
import type { TrashEntry } from "../../shared/trash.js";
import type { Messages } from "../messages.js";
import { CategoryIcon } from "./category-form.js";
import { EditorDialog } from "./dialog.js";

function TrashPreview({ entry }: { entry: TrashEntry }) {
  const [failed, setFailed] = useState<string | null>(null);
  const id = entry.previewId;
  if (entry.kind === "card" && id && id !== failed)
    return (
      <img
        className="trash-preview"
        src={previewUrl(id, true)}
        loading="lazy"
        alt=""
        onError={() => setFailed(id)}
      />
    );

  return (
    <span className={`trash-preview trash-icon ${entry.kind}`}>
      {entry.kind === "category" ? (
        <Folder size={22} aria-hidden="true" />
      ) : (
        <Layers size={22} aria-hidden="true" />
      )}
    </span>
  );
}

function TrashRow({
  entry,
  m,
  busy,
  restore,
  confirm,
}: {
  entry: TrashEntry;
  m: Messages;
  busy: boolean;
  restore: () => void;
  confirm: () => void;
}) {
  const titleId = useId();
  const category = entry.kind === "category";
  const categoryCount =
    entry.categoryCount === 1
      ? m.trashOneCategory
      : m.trashCategoryCount.replace("{count}", String(entry.categoryCount));
  const cardCount =
    entry.cardCount === 1
      ? m.trashOneCard
      : m.trashCardCount.replace("{count}", String(entry.cardCount));
  const deleted = new Date(entry.deletedAt).toLocaleDateString(
    document.documentElement.lang,
    {
      year: "numeric",
      month: "short",
      day: "numeric",
    },
  );

  return (
    <li
      className="trash-row"
      data-entry-id={entry.id}
      data-entry-kind={entry.kind}
      aria-labelledby={titleId}
    >
      <TrashPreview entry={entry} />
      <div className="trash-row-detail">
        <p id={titleId} className="trash-name" title={entry.title}>
          {entry.title}
        </p>
        <p className="trash-meta">
          {!category && <span>{m.trashCard}</span>}
          {category && (
            <>
              <span>{categoryCount}</span>
              <span>{cardCount}</span>
            </>
          )}
          <time dateTime={entry.deletedAt}>
            {m.trashDeleted.replace("{date}", () => deleted)}
          </time>
        </p>
      </div>
      <div className="trash-actions">
        <button
          type="button"
          className="btn"
          aria-describedby={titleId}
          disabled={busy}
          onClick={restore}
        >
          <RotateCcw size={15} aria-hidden="true" />
          {m.restoreTrash}
        </button>
        <button
          type="button"
          className="btn trash-danger"
          aria-describedby={titleId}
          disabled={busy}
          onClick={confirm}
        >
          <Trash2 size={15} aria-hidden="true" />
          {m.purgeTrash}
        </button>
      </div>
    </li>
  );
}

function PurgeDialog({
  entry,
  m,
  busy,
  close,
  confirm,
}: {
  entry: TrashEntry;
  m: Messages;
  busy: boolean;
  close: () => void;
  confirm: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => cancel.current?.focus(), []);

  return (
    <EditorDialog
      title={m.purgeTrash}
      closeLabel={m.closeDialog}
      wide={false}
      busy={busy}
      close={close}
    >
      <div className="form-body trash-warning">
        <span className="trash-warning-icon">
          <AlertTriangle size={24} aria-hidden="true" />
        </span>
        <div>
          <p className="trash-dialog-name">{entry.title}</p>
          <p>
            {entry.kind === "category" ? m.purgeCategoryHelp : m.purgeCardHelp}
          </p>
        </div>
      </div>
      <div className="form-footer">
        <button
          ref={cancel}
          type="button"
          className="btn"
          disabled={busy}
          onClick={close}
        >
          {m.catCancel}
        </button>
        <button
          type="button"
          className="btn trash-danger"
          disabled={busy}
          onClick={confirm}
        >
          <Trash2 size={15} aria-hidden="true" />
          {m.purgeTrash}
        </button>
      </div>
    </EditorDialog>
  );
}

export function TrashView({
  entries,
  m,
  busy,
  restore,
  purge,
}: {
  entries: TrashEntry[];
  m: Messages;
  busy: boolean;
  restore: (entry: TrashEntry) => void;
  purge: (entry: TrashEntry) => void;
}) {
  const [pending, setPending] = useState<TrashEntry>();
  const selected =
    pending &&
    entries.find(
      (entry) => entry.kind === pending.kind && entry.id === pending.id,
    );
  if (!entries.length)
    return (
      <div className="empty-library trash-empty">
        <div className="trash-empty-icon">
          <Trash2 size={48} strokeWidth={1.4} aria-hidden="true" />
        </div>
        <h3>{m.emptyTrash}</h3>
        <p>{m.emptyTrashHelp}</p>
      </div>
    );

  return (
    <>
      <ul className="trash-list" aria-label={m.trash}>
        {entries.map((entry) => (
          <TrashRow
            key={`${entry.kind}:${entry.id}`}
            {...{ entry, m, busy }}
            restore={() => restore(entry)}
            confirm={() => setPending(entry)}
          />
        ))}
      </ul>
      {selected && (
        <PurgeDialog
          entry={selected}
          {...{ m, busy }}
          close={() => setPending(undefined)}
          confirm={() => {
            setPending(undefined);
            purge(selected);
          }}
        />
      )}
    </>
  );
}

export function DeleteCategoryDialog({
  category,
  m,
  busy,
  close,
  remove,
}: {
  category: Category;
  m: Messages;
  busy: boolean;
  close: () => void;
  remove: (mode: "promote" | "branch") => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const id = useId();
  const promote = category.parentId ? m.promoteToParent : m.promoteToRoot;
  useEffect(() => cancel.current?.focus(), []);

  return (
    <EditorDialog
      title={m.deleteCategory}
      closeLabel={m.closeDialog}
      wide={false}
      busy={busy}
      close={close}
    >
      <div className="form-body trash-category-body">
        <p className="trash-dialog-name trash-category-name">
          <CategoryIcon category={category} />
          <span>{category.name}</span>
        </p>
        <p>{m.deleteCategoryHelp}</p>
        <div className="trash-category-options">
          <button
            type="button"
            className="trash-option"
            aria-label={promote}
            aria-describedby={`${id}-promote`}
            disabled={busy}
            onClick={() => remove("promote")}
          >
            <ArrowUpRight size={20} aria-hidden="true" />
            <span>
              <strong>{promote}</strong>
              <small id={`${id}-promote`}>
                {category.parentId
                  ? m.promoteToParentHelp
                  : m.promoteToRootHelp}
              </small>
            </span>
          </button>
          <button
            type="button"
            className="trash-option trash-option-danger"
            aria-label={m.trashBranch}
            aria-describedby={`${id}-branch`}
            disabled={busy}
            onClick={() => remove("branch")}
          >
            <Trash2 size={20} aria-hidden="true" />
            <span>
              <strong>{m.trashBranch}</strong>
              <small id={`${id}-branch`}>{m.trashBranchHelp}</small>
            </span>
          </button>
        </div>
      </div>
      <div className="form-footer">
        <button
          ref={cancel}
          type="button"
          className="btn"
          disabled={busy}
          onClick={close}
        >
          {m.catCancel}
        </button>
      </div>
    </EditorDialog>
  );
}
