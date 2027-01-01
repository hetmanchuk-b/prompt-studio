import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent,
} from "react";
import { PanelLeft, PanelRight, RotateCcw, X } from "lucide-react";
import {
  defaultWorkspaceLayout,
  minLeftWidth,
  minRightWidth,
  isWorkspaceLayout,
} from "../../shared/workspace-layout.js";
import type { Messages } from "../messages.js";
import { useProfilePreferences } from "../use-profile-preferences.js";
import { panelSizes, centerMinimum, type Side } from "./panel-sizes.js";

export function useWorkspaceLayout(shown: boolean) {
  return useProfilePreferences(
    "/api/preferences/workspace-layout",
    shown,
    isWorkspaceLayout,
  );
}

type Props = {
  m: Messages;
  preferences: ReturnType<typeof useWorkspaceLayout>;
  navigation: ReactNode;
  inspector: ReactNode;
  heading: ReactNode;
  children: ReactNode;
  loading: boolean;
};

export function WorkspacePanels({
  m,
  preferences,
  navigation,
  inspector,
  heading,
  children,
  loading,
}: Props) {
  const root = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(940);
  const [preview, setPreview] = useState<{ side: Side; value: number }>();
  const [drawer, setDrawer] = useState<Side>();
  const { settings, save, error, retry } = preferences;
  const layout = settings ?? defaultWorkspaceLayout;
  useLayoutEffect(() => {
    const panel = root.current!;
    const measure = () => {
      setWidth(panel.clientWidth);
      setPreview(undefined);
      setDrawer(undefined);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);
  const base = panelSizes(layout, width);
  // During a drag the opposite panel can take up newly available space.
  // Keep the original limits so the pointer can return to its starting position.
  const sizes = preview
    ? panelSizes({ ...layout, [preview.side + "Width"]: preview.value }, width)
    : base;
  function toggle(side: Side) {
    const key = `${side}Collapsed` as const;
    if (sizes[side]) {
      save({ ...layout, [key]: true });
      return;
    }
    const reopened = { ...layout, [key]: false };
    if (settings && panelSizes(reopened, width)[side]) save(reopened);
    else setDrawer(side);
  }
  function toggleButton(side: Side) {
    const left = side === "left",
      open = !!sizes[side];
    const label = left
      ? open
        ? m.collapseNavigation
        : m.showNavigation
      : open
        ? m.collapseInspector
        : m.showInspector;
    const Icon = left ? PanelLeft : PanelRight;
    return (
      <button
        className="icon-btn"
        title={label}
        aria-label={label}
        aria-expanded={open || drawer === side}
        disabled={!settings && open}
        onClick={() => toggle(side)}
      >
        <Icon size={17} aria-hidden />
      </button>
    );
  }
  function separator(side: Side) {
    const key = `${side}Width` as const;
    const opposite = side === "left" ? "right" : "left";
    return sizes[side] > 0 && settings ? (
      <Separator
        key={side + width}
        side={side}
        m={m}
        value={sizes[side]}
        max={width - centerMinimum - base[opposite]}
        preview={(value) =>
          setPreview(value === undefined ? undefined : { side, value })
        }
        commit={(value) => {
          setPreview(undefined);
          if (layout[key] !== value) save({ ...layout, [key]: value });
        }}
      />
    ) : null;
  }
  return (
    <main
      className="workspace"
      aria-label={m.workspace}
      ref={root}
      style={{
        gridTemplateColumns: `${sizes.left}px minmax(0,1fr) ${sizes.right}px`,
      }}
    >
      {sizes.left > 0 && navigation}
      {separator("left")}
      <section
        className="workspace-cards"
        aria-label={m.workspaceCards}
        aria-busy={loading}
      >
        <div className="workspace-heading">
          {toggleButton("left")}
          {heading}
          <button
            className="icon-btn ml-auto"
            disabled={!settings}
            title={m.resetLayout}
            aria-label={m.resetLayout}
            onClick={() => save(defaultWorkspaceLayout)}
          >
            <RotateCcw size={15} aria-hidden />
          </button>
          {toggleButton("right")}
        </div>
        {error && (
          <div className="workspace-warning" role="alert">
            {settings ? m.layoutSaveFailed : m.layoutLoadFailed}
            <button className="btn" onClick={retry}>
              {m.retry}
            </button>
          </div>
        )}
        {children}
      </section>
      {separator("right")}
      {sizes.right > 0 && inspector}
      {drawer && !sizes[drawer] && (
        <PanelDialog side={drawer} close={() => setDrawer(undefined)} m={m}>
          {drawer === "left" ? navigation : inspector}
        </PanelDialog>
      )}
    </main>
  );
}

function PanelDialog({
  side,
  m,
  close,
  children,
}: {
  side: Side;
  m: Messages;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="workspace-drawer"
      data-side={side}
      aria-label={side === "left" ? m.browseLibrary : m.inspector}
      onCancel={close}
      onClick={(event) => {
        if (
          event.target === event.currentTarget ||
          (side === "left" &&
            event.target instanceof Element &&
            event.target.closest(".nav-row"))
        )
          close();
      }}
    >
      <button className="icon-btn" aria-label={m.closeDialog} onClick={close}>
        <X size={16} />
      </button>
      {children}
    </dialog>
  );
}

interface SeparatorProps {
  side: Side;
  m: Messages;
  value: number;
  max: number;
  preview: (value?: number) => void;
  commit: (value: number) => void;
}

function Separator({ side, m, value, max, preview, commit }: SeparatorProps) {
  const drag = useRef<{ id: number; x: number; start: number } | null>(null);
  const left = side === "left";
  const direction = left ? 1 : -1;
  const min = left ? minLeftWidth : minRightWidth;
  const reset = () =>
    commit(
      left
        ? defaultWorkspaceLayout.leftWidth
        : defaultWorkspaceLayout.rightWidth,
    );
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n)));
  function move(event: PointerEvent<HTMLDivElement>, finished: boolean) {
    const from = drag.current;
    if (!from || event.pointerId !== from.id) return;
    const next = clamp(from.start + direction * (event.clientX - from.x));
    if (finished) {
      drag.current = null;
      if (next !== from.start) commit(next);
      else preview();
    } else preview(next);
  }
  return (
    <div
      role="separator"
      className="workspace-separator"
      data-side={side}
      tabIndex={0}
      aria-label={left ? m.resizeNavigation : m.resizeInspector}
      title={m.resizeHelp}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={m.layoutPixels.replace("{width}", String(value))}
      style={{ [side]: value }}
      onDoubleClick={reset}
      onKeyDown={(event) => {
        if (event.key === "Home") {
          event.preventDefault();
          reset();
        } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          const next = clamp(
            value + direction * (event.key === "ArrowRight" ? 10 : -10),
          );
          if (next !== value) commit(next);
        }
      }}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, x: event.clientX, start: value };
      }}
      onPointerMove={(event) => move(event, false)}
      onPointerUp={(event) => move(event, true)}
      onPointerCancel={() => {
        drag.current = null;
        preview();
      }}
      onLostPointerCapture={() => {
        if (drag.current) {
          drag.current = null;
          preview();
        }
      }}
    />
  );
}
