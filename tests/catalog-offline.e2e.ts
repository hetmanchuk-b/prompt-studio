import { expect, type Page } from "@playwright/test";

export async function checkOfflineCatalog(page: Page) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const search = page.getByRole("searchbox", { name: "Search tags" });
  const table = page.getByRole("table", { name: "Catalog results" });
  const pane = page.locator(".catalog-tag-pane");
  const stats = page.getByRole("region", { name: "Often used together" });
  const links = page.getByRole("region", { name: "Personal relationships" });
  const dialog = page.getByRole("dialog");
  const action = (name: string) =>
    dialog.getByRole("button", { name, exact: true });
  const field = (name: string) => dialog.getByLabel(name, { exact: true });
  const first = "blue_eyes";
  const second = "tone01_eyes_000001";
  const firstLabel = "blue eyes";
  const secondLabel = "tone01 eyes 000001";
  const alias = "quiet_moon000000";
  const personalAlias = "synthetic offline alias";
  const description = "Synthetic offline description";
  const title = "Synthetic ordered preset";
  const text = " at sunrise";

  await expect(
    page
      .getByRole("main", { name: "Workspace" })
      .getByRole("heading", { name: "Create your first card" }),
  ).toBeVisible();
  await button("Catalog").click();
  await search.fill(alias);
  await table.getByText(firstLabel, { exact: true }).click();
  await expect(pane.getByText(alias, { exact: true })).toBeVisible();
  await expect(
    stats.getByRole("button", { name: "Open " + secondLabel }),
  ).toBeVisible();
  await expect(stats).toContainText("Shared posts 100 · Score 0.011");

  await button("Edit tag").click();
  await pane.getByLabel("Description").fill(description);
  await pane.getByLabel("Custom aliases").fill(personalAlias);
  await button("Save tag").click();
  await expect(pane.getByText(description, { exact: true })).toBeVisible();
  await expect(pane.getByText(alias, { exact: true })).toBeVisible();
  await stats.getByTitle("Link to " + second).click();
  await button("Add relation").click();
  await expect(links.getByText("Related", { exact: true })).toBeVisible();
  await expect(stats).toContainText("Shared posts 100 · Score 0.011");
  await links.getByRole("button", { name: "Open " + secondLabel }).click();
  await expect(
    links.getByRole("button", { name: "Open " + firstLabel }),
  ).toBeVisible();

  // Select across distinct searches, then reorder the reviewed preset.
  await search.fill(second);
  await table.getByRole("checkbox", { name: "Select " + secondLabel }).check();
  await search.fill(personalAlias);
  await table.getByRole("checkbox", { name: "Select " + firstLabel }).check();
  await button("Add to Library (2)").click();
  await expect(dialog.locator("ol strong")).toHaveText([second, first]);
  await action("Move " + first + " up").click();
  await expect(dialog.locator("ol strong")).toHaveText([first, second]);
  await action("Create preset").click();
  await field("Title").fill(title);
  await expect(field("Tag 1")).toHaveValue(first);
  await expect(field("Tag 2")).toHaveValue(second);
  await field("Tag 1 weight").fill("1.4");
  await action("Add text").click();
  await field("Text 3").fill(text);
  await action("Save").click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await button("Library").click();
  await button("Edit " + title).click();
  await expect(field("Title")).toHaveValue(title);
  await expect(field("Tag 1")).toHaveValue(first);
  await expect(field("Tag 1 weight")).toHaveValue("1.4");
  await expect(field("Tag 2")).toHaveValue(second);
  await expect(field("Text 3")).toHaveValue(text);
  await action("Cancel").click();

  await button("Catalog").click();
  await search.fill(personalAlias);
  await table.getByText(firstLabel, { exact: true }).click();
  await expect(pane.getByText(description, { exact: true })).toBeVisible();
  await expect(pane.getByText(alias, { exact: true })).toBeVisible();
  await expect(
    links.getByRole("button", { name: "Open " + secondLabel }),
  ).toBeVisible();
  await expect(stats).toContainText("Shared posts 100 · Score 0.011");
  await pane.getByRole("button", { name: title, exact: true }).click();
  await expect(field("Title")).toHaveValue(title);
  await action("Cancel").click();
}
