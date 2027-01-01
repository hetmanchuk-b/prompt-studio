import { test, expect } from "vitest";
import { defaultWorkspaceLayout as defaults } from "../src/shared/workspace-layout.js";
import { panelSizes } from "../src/client/workspace/panel-sizes.js";

test("S3-2: fit sides around the cards without changing the saved layout", () => {
  const preferred = Object.freeze({
    ...defaults,
    leftWidth: 305,
    rightWidth: 425,
  });
  expect(panelSizes(preferred, 1050)).toEqual({ left: 305, right: 425 });
  expect(panelSizes(preferred, 780)).toEqual({ left: 180, right: 280 });
  expect(panelSizes(preferred, 779)).toEqual({ left: 0, right: 425 });
  expect(panelSizes(preferred, 600)).toEqual({ left: 0, right: 280 });
  expect(panelSizes(preferred, 599)).toEqual({ left: 0, right: 0 });
  expect(panelSizes({ ...preferred, rightCollapsed: true }, 500)).toEqual({
    left: 180,
    right: 0,
  });
  expect(panelSizes(preferred, 1800)).toEqual({ left: 305, right: 425 });
});
test("S3-2: side constraints hold across monitor changes and explicit collapses", () => {
  for (const leftCollapsed of [true, false])
    for (const rightCollapsed of [true, false]) {
      const layout = {
        ...defaults,
        leftCollapsed,
        rightCollapsed,
        rightWidth: 3500,
        leftWidth: 1900,
      };
      for (const width of [
        240, 320, 499, 500, 599, 600, 700, 780, 800, 1100, 1800, 3800, 6000,
      ]) {
        const { left, right } = panelSizes(layout, width);
        expect(left + right).toBeLessThanOrEqual(Math.max(0, width - 320));
        expect(
          !left || (!leftCollapsed && left >= 180 && left <= layout.leftWidth),
        ).toBe(true);
        expect(
          !right ||
            (!rightCollapsed && right >= 280 && right <= layout.rightWidth),
        ).toBe(true);
      }
    }
});
