import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function EditorDialog({
  title,
  closeLabel,
  wide,
  busy,
  close,
  children,
}: {
  title: string;
  closeLabel: string;
  wide: boolean;
  busy: boolean;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const input = dialog.querySelector("input");
    input?.focus();
    if (input?.type === "text") input.select();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? "editor wide" : "editor"}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="editor-title">
        <h2 id="dialog-title">{title}</h2>
        <button
          type="button"
          className="icon-btn"
          aria-label={closeLabel}
          disabled={busy}
          onClick={close}
        >
          <X size={17} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
