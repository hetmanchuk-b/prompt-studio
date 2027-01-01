import { expect, type Page } from "@playwright/test";

export async function checkSelection(
  page: Page,
  screenshot: (name: string) => Promise<void>,
) {
  page.setDefaultTimeout(6000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Library").click();
  const cards = page.locator("article .tile-name");
  const selected = page.locator('article[data-selected="true"] .tile-name');
  const golden = "Golden hour",
    forest = "Forest path",
    pine = "Pine canopy";
  const lighting = button("Lighting"),
    woods = button("Woodlands");
  const dialog = page.getByRole("dialog");
  await button("All Cards").click();
  await button(golden).click();
  await expect(selected).toHaveText([golden]);
  await button(pine).click({ modifiers: ["Shift"] });
  await expect(selected).toHaveText([golden, forest, pine]);
  await button(forest).click({ modifiers: ["Control"] });
  await expect(selected).toHaveText([golden, pine]);
  await expect(page.locator(".sidebar")).toHaveCSS("padding-left", "14px");
  await expect(page.locator(".selection-bar")).toHaveCSS("padding-left", "9px");
  await screenshot("selection");
  await page.keyboard.press("Control+a");
  await expect(selected).toHaveCount(5);
  await page.keyboard.press("Escape");
  await expect(selected).toHaveCount(0);
  const search = page.getByLabel("Search cards", { exact: true });
  await search.fill("haze");
  await search.press("Control+a");
  await expect(selected).toHaveCount(0);
  await button(golden).click();
  await page.keyboard.press("Control+a");
  await expect(selected).toHaveCount(2);
  let release!: () => void;
  const waitForRelease = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/cards/bulk",
    async (route) => {
      await waitForRelease;
      await route.fulfill({ status: 400 });
    },
    { times: 1 },
  );
  await button("Favorite").click();
  try {
    await expect(page.locator("main.library")).toHaveAttribute(
      "aria-busy",
      "true",
    );
    await button(golden).press("F2");
    await expect(dialog).toBeHidden();
  } finally {
    release();
  }
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(selected).toHaveCount(2);
  await expect(button("Add Golden hour to favorites")).toBeVisible();
  await button("Favorite").click();
  await expect(button("Remove Golden hour from favorites")).toBeVisible();
  await button("Favorites").click();
  await expect(cards).toHaveCount(2);
  await search.press("Escape");
  await button("All Cards").click();
  await button(golden).press("F2");
  await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue(golden);
  await button("Cancel").click();
  await button(golden).click();
  await button(pine).click({ modifiers: ["Control"] });
  await button(golden).click({ button: "right" });
  await expect(dialog).toBeVisible();
  await screenshot("card-actions");
  await dialog.getByRole("button", { name: "Duplicate" }).click();
  await expect(selected).toHaveText([golden + " (copy)", pine + " (copy)"]);
  await button("Add to category…").click();
  await dialog.getByRole("combobox").selectOption({ label: "Environments" });
  await button("Add").click();
  await expect(selected).toHaveCount(0);
  await button("Environments").click();
  await expect(cards).toHaveCount(3);
  await button("List").click();
  await button(pine + " (copy)").dragTo(button(forest), {
    targetPosition: { x: 45, y: 5 },
  });
  await expect(cards.first()).toHaveText(pine + " (copy)");
  await button("Move later").click();
  await expect(cards.first()).toHaveText(forest);
  await button("Grid").click();
  await lighting.click();
  await page.keyboard.down("Control");
  try {
    await button(golden).dragTo(woods);
  } finally {
    await page.keyboard.up("Control");
  }
  await expect(woods.locator("small")).toHaveText("4");
  await expect(button(golden)).toBeVisible();
  await woods.click();
  await button(golden).dragTo(button("Environments"));
  await expect(button(golden)).toHaveCount(0);
  await lighting.click();
  await expect(button(golden)).toBeVisible();
  const branches = page.locator("[data-category-id]");
  await lighting.press("Alt+ArrowDown");
  await expect(branches.last()).toHaveAccessibleName("Lighting");
  await lighting.dragTo(woods);
  await expect(button("Collapse Woodlands")).toBeVisible();
  await lighting.dragTo(page.locator("[data-category-root]"));
  await expect(button("Collapse Woodlands")).toHaveCount(0);
  await page.reload();
  await button("Library").click();
  await expect(branches.last()).toHaveAccessibleName("Lighting");
  await button("Environments").click();
  await expect(cards).toHaveText([
    forest,
    pine + " (copy)",
    golden + " (copy)",
    golden,
  ]);
  await button(golden).click();
  await button("Move to…").click();
  await dialog.getByRole("combobox").selectOption({ label: "Woodlands" });
  await button("Move").click();
  await expect(button(golden)).toHaveCount(0);
  await lighting.click();
  await expect(button(golden)).toBeVisible();
}
