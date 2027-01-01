import { expect, type Page } from "@playwright/test";

export async function checkTrash(
  page: Page,
  screenshot: (name: string) => Promise<void>,
  restart: () => Promise<void>,
) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Library").click();
  const dialog = page.getByRole("dialog");
  const row = (title: string) =>
    page
      .locator(".trash-row")
      .filter({ has: page.getByText(title, { exact: true }) });
  const restore = (title: string) =>
    row(title).getByRole("button", { name: "Restore" }).click();
  const purge = (title: string) =>
    row(title).getByRole("button", { name: "Delete permanently" }).click();
  const golden = "Golden hour",
    copy = "Golden hour (copy)",
    forest = "Forest path";
  await button("Lighting").click();
  await button(copy).click();
  await button("Remove from category").click();
  await expect(button(copy)).toHaveCount(0);
  await button("All Cards").click();
  await button(copy).click();
  await button("Evening mist").click({ modifiers: ["Control"] });
  await page.keyboard.press("Delete");
  await expect(button(copy)).toHaveCount(0);
  await expect(button("Evening mist")).toHaveCount(0);
  await button("Environments").click();
  await button("Delete category").click();
  await expect(button("Cancel")).toBeFocused();
  await screenshot("delete-category");
  await button("Cancel").click();
  await expect(button(forest)).toBeVisible();
  await button("Delete category").click();
  await button("Move branch to Trash").click();
  await expect(button("Woodlands")).toHaveCount(0);
  await button("All Cards").click();
  await expect(button(golden)).toBeVisible();
  await expect(button(forest)).toHaveCount(0);
  await restart();
  await page.reload();
  await button("Library").click();
  await button("Trash").click();
  await expect(row("Environments")).toBeVisible();
  await expect(row(copy).locator("img")).toBeVisible();
  await screenshot("trash");
  await purge("Environments");
  await expect(button("Cancel")).toBeFocused();
  await button("Cancel").click();
  await restore("Environments");
  await expect(button("Woodlands")).toBeVisible();
  await restore(copy);
  await expect(row(copy)).toHaveCount(0);
  await button("Environments").click();
  await expect(button(copy)).toBeVisible();
  await expect(button(forest)).toBeVisible();
  await button("Woodlands").click();
  await button("Delete category").click();
  await button("Move contents to parent").click();
  await expect(button("Woodlands")).toHaveCount(0);
  await expect(button(golden)).toBeVisible();
  await button("Trash").click();
  await purge("Evening mist");
  await button("Cancel").click();
  await expect(row("Evening mist")).toBeVisible();
  await purge("Evening mist");
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(row("Evening mist")).toHaveCount(0);
  await restore("Woodlands");
  await expect(page.getByText("Trash is empty")).toBeVisible();
  await button("Manage tags").click();
  await expect(button("fog")).toBeVisible();
  await button("Close").click();
  await button("All Cards").click();
  await expect(button("Evening mist")).toHaveCount(0);
  await expect(button(golden)).toBeVisible();
}
