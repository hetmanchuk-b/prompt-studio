import { useState, useRef } from "react";
import { useLibraryData } from "../library/use-library-data.js";
import { Workspace } from "../workspace/workspace.js";
import { Library, type LibraryHandle } from "../library/library.js";
import { Catalog } from "../catalog/catalog.js";
import type { Theme } from "../../shared/theme.js";
import { ThemeControl } from "./theme-control.js";
import type { Messages } from "../messages.js";

export type ThemeStatus =
  "loading" | "ready" | "saving" | "loadError" | "saveError";

function BrandMark({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M13 5.5 3 11.25v9.5l10 5.75V21l-5.25-3v-4L13 11V5.5Z"
        fill="currentColor"
      />
      <path
        d="m19 5.5 10 5.75v9.5l-10 5.75V21l5.25-3v-4L19 11V5.5Z"
        fill="currentColor"
      />
      <path d="m16 12.5 3.5 3.5-3.5 3.5-3.5-3.5 3.5-3.5Z" fill="currentColor" />
    </svg>
  );
}

interface WorkspaceShellProps {
  messages: Messages;
  theme: Theme;
  status: ThemeStatus;
  onThemeChange: (theme: Theme) => void;
  onRetry: () => void;
}

export function WorkspaceShell({
  messages,
  theme,
  status,
  onThemeChange,
  onRetry,
}: WorkspaceShellProps) {
  const library = useRef<LibraryHandle>(null);
  const data = useLibraryData();
  const [view, setView] = useState<"workspace" | "library" | "catalog">(
    "workspace",
  );
  const statusMessage = {
    loading: messages.themeLoading,
    saving: messages.themeSaving,
    ready: "",
    loadError: messages.themeLoadError,
    saveError: messages.themeSaveError,
  }[status];
  const error = status === "loadError" || status === "saveError";

  return (
    <div className="flex h-dvh flex-col">
      <header className="relative z-10 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-5 py-3 sm:px-7">
        <div className="flex items-center gap-2.5 text-foreground">
          <span className="grid size-9 place-items-center rounded-lg brand-mark">
            <BrandMark size={23} />
          </span>
          <h1 className="text-base font-semibold tracking-tight">
            {messages.appName}
          </h1>
        </div>
        <nav className="switch" aria-label={messages.workspaceViews}>
          <button
            className="btn"
            aria-pressed={view === "workspace"}
            onClick={() => setView("workspace")}
          >
            {messages.workspace}
          </button>
          <button
            className="btn"
            aria-pressed={view === "library"}
            onClick={() => setView("library")}
          >
            {messages.library}
          </button>
          <button
            className="btn"
            aria-pressed={view === "catalog"}
            onClick={() => setView("catalog")}
          >
            {messages.catalog}
          </button>
        </nav>
        <ThemeControl
          messages={messages}
          theme={theme}
          disabled={
            status === "loading" ||
            status === "saving" ||
            status === "loadError"
          }
          onThemeChange={onThemeChange}
        />
      </header>
      {statusMessage && (
        <div className="relative z-10 flex flex-wrap items-center justify-end gap-2 border-b border-border bg-card px-5 py-2 text-sm sm:px-7">
          <span
            role={error ? "alert" : "status"}
            className={error ? "text-destructive" : "text-muted-foreground"}
          >
            {statusMessage}
          </span>
          {status === "loadError" && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-md border border-border px-3 py-1 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {messages.retry}
            </button>
          )}
        </div>
      )}
      <Workspace
        shown={view === "workspace"}
        data={data}
        m={messages}
        openLibrary={() => setView("library")}
      />
      <Library
        ref={library}
        data={data}
        messages={messages}
        shown={view === "library"}
      />
      <div className={view === "catalog" ? "flex flex-1 min-h-0" : "hidden"}>
        <Catalog
          messages={messages}
          shown={view === "catalog"}
          onCreated={data.refresh}
          onOpenCard={(id) => {
            if (!library.current?.openCard(id)) return false;
            setView("library");
            return true;
          }}
        />
      </div>
    </div>
  );
}
