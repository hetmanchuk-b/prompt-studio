import {
  minLeftWidth,
  minRightWidth,
  type WorkspaceLayout,
} from "../../shared/workspace-layout.js";

export const centerMinimum = 320;
export type Side = "left" | "right";

// Compute temporary widths only. Never persist a window-size adjustment.
export function panelSizes(layout: WorkspaceLayout, width: number) {
  const available = Math.max(0, Math.floor(width) - centerMinimum);
  const leftMin = layout.leftCollapsed ? 0 : minLeftWidth;
  const rightMin = layout.rightCollapsed ? 0 : minRightWidth;
  if (available < leftMin + rightMin) {
    return {
      left: 0,
      right:
        rightMin && available >= rightMin
          ? Math.min(layout.rightWidth, available)
          : 0,
    };
  }
  const left = leftMin ? layout.leftWidth : 0;
  const right = rightMin ? layout.rightWidth : 0;
  if (left + right <= available) return { left, right };
  // Share spare space between open sides, without growing either beyond its preference.
  const extra = available - leftMin - rightMin;
  const fitted = Math.min(
    left,
    Math.max(available - right, leftMin + Math.floor(extra / 2)),
  );
  return { left: fitted, right: available - fitted };
}
