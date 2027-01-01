import { expect, type Page } from "@playwright/test";
import Database from "better-sqlite3";
import { join } from "node:path";

export async function checkCatalogEditing(
  page: Page,
  profile: string,
  screenshot: (name: string) => Promise<void>,
  restart: () => Promise<void>,
) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const check = (name: string) =>
    page.getByRole("checkbox", { name, exact: true });
  const pane = page.locator(".catalog-tag-pane");
  const search = page.getByRole("searchbox", { name: "Search tags" });
  const table = page.getByRole("table", { name: "Catalog results" });
  await button("Catalog").click();
  await button("Create tag").click();
  await expect(pane).toHaveCSS("padding-left", "14px");
  await pane.getByLabel("Canonical name").fill("river_stone");
  await button("Save tag").click();
  await expect(button("Edit tag")).toBeVisible();
  await expect(table.getByText("river stone")).toBeVisible();
  await button("Edit tag").click();
  await pane.getByLabel("Description").fill("Synthetic river pebble");
  await pane.getByLabel("Notes").fill("Only a fixture");
  await pane.getByLabel("Custom aliases").fill("smooth rock\npolished pebble");
  await page.route(
    "**/api/catalog/tags/*",
    (route) => route.fulfill({ status: 503 }),
    { times: 1 },
  );
  await button("Save tag").click();
  await expect(pane.getByRole("alert")).toBeVisible();
  await expect(pane.getByLabel("Description")).toHaveValue(
    "Synthetic river pebble",
  );
  await button("Save tag").click();
  await expect(pane.getByText("Synthetic river pebble")).toBeVisible();
  await search.fill("smooth rock");
  await expect(table.getByText("river stone")).toBeVisible();
  await button("Hide tag").click();
  await expect(page.getByText("No matching tags.")).toBeVisible();
  await button("Close details").click();
  await check("Hidden").check();
  await table.getByText("river stone").click();
  await button("Unhide tag").click();
  await expect(page.getByText("No matching tags.")).toBeVisible();
  await check("Hidden").uncheck();
  await check("Meta").uncheck();
  await check("Show underscores").check();
  await expect(table.getByText("river_stone")).toBeVisible();
  // Use a synthetic clipboard so tests never change the OS clipboard.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          document.body.dataset.copied = value;
        },
      },
    });
  });
  await button("Copy tag").click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-copied",
    "river stone",
  );
  const persisted = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/preferences/catalog") &&
      response.request().method() === "PUT" &&
      response.request().postDataJSON().copyUnderscores,
  );
  await check("Copy with underscores").check();
  expect((await persisted).ok()).toBe(true);
  await button("Copy tag").click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-copied",
    "river_stone",
  );
  await screenshot("catalog-edit");
  // Supply a pre-existing link. Creating links in the UI belongs to 2.7.
  const db = new Database(join(profile, "studio.sqlite"), {
    fileMustExist: true,
  });
  try {
    db.exec(`INSERT INTO catalog_tags(id,name,category) VALUES('linked-fog','fog',0);
     INSERT INTO catalog_personal(tag_key,library_tag_id)
     SELECT t.tag_key,p.id FROM catalog_tags t JOIN tags p ON t.name=p.name WHERE t.id='linked-fog';`);
  } finally {
    db.close();
  }
  await restart();
  await page.reload();
  await button("Catalog").click();
  await expect(check("Meta")).not.toBeChecked();
  await expect(check("Show underscores")).toBeChecked();
  await expect(check("Copy with underscores")).toBeChecked();
  await expect(search).toHaveValue("");
  await table.getByText("river_stone").click();
  await expect(pane.getByText("Synthetic river pebble")).toBeVisible();
  await expect(pane.getByText("smooth rock")).toBeVisible();
  await button("Clear search and filters").click();
  await expect(check("Show underscores")).toBeChecked();
  await check("Show underscores").uncheck();
  await check("Copy with underscores").uncheck();
  await table.getByText("fog", { exact: true }).click();
  await button("Edit tag").click();
  await pane.getByLabel("Description").fill("Unsaved fixture");
  await button("Golden hour").click();
  await expect(
    page.getByRole("dialog").getByLabel("Title", { exact: true }),
  ).toHaveValue("Golden hour");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  const refreshed = page.waitForResponse("**/api/catalog/tags/linked-fog");
  await button("Catalog").click();
  expect((await refreshed).ok()).toBe(true);
  await expect(pane.getByLabel("Description")).toHaveValue("Unsaved fixture");
  await pane.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(pane.getByText("Unsaved fixture")).toHaveCount(0);
  await button("Close details").click();
  await button("Library").click();
}
