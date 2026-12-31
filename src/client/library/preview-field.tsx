import { ImagePlus } from "lucide-react";
import { useRef, useState } from "react";
import {
  maxPreviewBytes,
  maxPreviewPixels,
  previewFormat,
  previewUrl,
} from "../../shared/preview.js";
import type { Messages } from "../messages.js";

async function readImage(file: File) {
  if (file.size > maxPreviewBytes) throw new Error();
  const format = previewFormat(
    new Uint8Array(await file.slice(0, 12).arrayBuffer()),
  );
  if (!format) throw new Error();
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reader.onabort = () => reject(new Error());
    reader.readAsDataURL(file.slice(0, file.size, "image/" + format));
  });
  const image = new Image();
  image.src = url;
  await image.decode();
  if (image.naturalWidth * image.naturalHeight > maxPreviewPixels)
    throw new Error();
  return url;
}

export function usePreview(id?: string | null) {
  const [draft, setDraft] = useState<string | null>();
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  async function select(file: File) {
    const current = ++revision.current;
    setBusy(true);
    setInvalid(false);
    try {
      const url = await readImage(file);
      if (current === revision.current) setDraft(url);
    } catch {
      if (current === revision.current) setInvalid(true);
    } finally {
      if (current === revision.current) setBusy(false);
    }
  }
  function remove() {
    revision.current++;
    setBusy(false);
    setInvalid(false);
    setDraft(null);
  }
  return {
    src: draft === undefined && id ? previewUrl(id) : draft,
    value: draft ? draft.slice(draft.indexOf(",") + 1) : draft,
    select,
    remove,
    busy,
    invalid,
  };
}

export function PreviewField({
  preview,
  m,
  saving,
}: {
  preview: ReturnType<typeof usePreview>;
  m: Messages;
  saving: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [failed, setFailed] = useState<string | null>();
  const { src, select, remove, invalid, busy } = preview;
  return (
    <div
      data-preview-drop
      className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-border bg-muted/30 p-3"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        const file = event.dataTransfer.files[0];
        if (file && !saving) void select(file);
      }}
    >
      <input
        hidden
        type="file"
        ref={input}
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void select(file);
        }}
      />
      {src && failed !== src ? (
        <img
          src={src}
          alt={m.cardPreview}
          onError={() => setFailed(src)}
          className="h-20 w-28 rounded-md bg-muted object-contain"
        />
      ) : (
        <ImagePlus
          size={24}
          className="mx-2 text-muted-foreground"
          aria-hidden="true"
        />
      )}
      <div className="grid flex-1 gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            className="btn"
            type="button"
            onClick={() => input.current?.click()}
          >
            {src ? m.replacePreview : m.choosePreview}
          </button>
          {src && (
            <button className="btn" type="button" onClick={remove}>
              {m.removePreview}
            </button>
          )}
        </div>
        <p className="text-xs text-muted-foreground" role="status">
          {busy ? m.readingPreview : m.previewHelp}
        </p>
        {invalid && (
          <p role="alert" className="text-xs text-destructive">
            {m.invalidPreview}
          </p>
        )}
      </div>
    </div>
  );
}
