export interface WorkspaceLayout {
  leftWidth: number;
  rightWidth: number;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
}

export const minLeftWidth = 180;
export const minRightWidth = 280;

export const defaultWorkspaceLayout: WorkspaceLayout = {
  leftWidth: 240,
  rightWidth: 380,
  leftCollapsed: false,
  rightCollapsed: false,
};

export function isWorkspaceLayout(value: unknown): value is WorkspaceLayout {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const layout = value as Record<string, unknown>;
  const keys = Object.keys(layout);
  return (
    keys.length === Object.keys(defaultWorkspaceLayout).length &&
    keys.every((key) => Object.hasOwn(defaultWorkspaceLayout, key)) &&
    typeof layout.leftWidth === "number" &&
    Number.isSafeInteger(layout.leftWidth) &&
    layout.leftWidth >= minLeftWidth &&
    typeof layout.rightWidth === "number" &&
    Number.isSafeInteger(layout.rightWidth) &&
    layout.rightWidth >= minRightWidth &&
    typeof layout.leftCollapsed === "boolean" &&
    typeof layout.rightCollapsed === "boolean"
  );
}
