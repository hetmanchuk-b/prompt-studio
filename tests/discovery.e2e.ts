import { expect, type Page } from "@playwright/test";

export async function checkDiscovery(
  page: Page,
  screenshot: (name: string) => Promise<void>,
) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Library").click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const dialog = page.getByRole("dialog");
  const search = field("Search cards");
  const titles = page.locator("article .tile-name");
  await button("All Cards").click();
  await button("New card").click();
  await field("Title").fill("Cloud cover");
  await field("Tag 1").fill("overcast");
  await field("Description").fill("Diffuse illumination");
  await field("Private notes").fill("Unsearchable");
  await field("Card aliases").fill("Cloudscape\nХмарність");
  await button("Save").click();
  await expect(dialog).toBeHidden();
  await button("Manage tags").click();
  await button("fog").click();
  await field("Tag aliases").fill("Haze\nТуман");
  await button("Save aliases").click();
  await expect(dialog.getByText("Aliases saved.")).toBeVisible();
  await dialog
    .getByRole("combobox", { name: "Relation target" })
    .selectOption({ label: "overcast" });
  await button("Add relation").click();
  await expect(button("Remove relation with overcast")).toBeVisible();
  await screenshot("tags");
  await button("overcast").click();
  await expect(button("Remove relation with fog")).toBeVisible();
  await button("Close").click();
  for (const [query, results] of [
    ["fog", ["Golden hour", "Evening mist"]],
    ["COVER", ["Cloud cover"]],
    ["birch", ["Forest path"]],
    ["overcast", ["Cloud cover"]],
    ["ХМАРНІСТЬ", ["Cloud cover"]],
    ["illumination", ["Cloud cover"]],
    ["туман", ["Golden hour", "Evening mist"]],
    ["haze golden", ["Golden hour"]],
  ] as const) {
    await search.fill(query);
    await expect(titles).toHaveText([...results]);
  }
  await search.fill("Unsearchable");
  await expect(page.getByText("No matching cards")).toBeVisible();
  await search.press("Escape");
  await page.route(
    "**/api/cards/*",
    (route) => route.fulfill({ status: 503 }),
    { times: 1 },
  );
  await button("Add Golden hour to favorites").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await button("Add Golden hour to favorites").click();
  await expect(button("Remove Golden hour from favorites")).toBeVisible();
  await page.reload();
  await button("Library").click();
  await button("Favorites").click();
  await expect(titles).toHaveText(["Golden hour"]);
  await button("Recent").click();
  await expect(titles.first()).toHaveText("Golden hour");
  await button("All Cards").click();
  await search.fill("haze");
  await expect(titles).toHaveText(["Golden hour", "Evening mist"]);
  await screenshot("discovery");
  await button("Lighting").click();
  await expect(titles).toHaveText(["Golden hour"]);
  await button("Favorites").click();
  await button("Remove Golden hour from favorites").click();
  await expect(titles).toHaveCount(0);
  await search.press("Escape");
  await expect(page.getByText("No favorites yet")).toBeVisible();
  await button("Manage tags").click();
  await button("overcast").click();
  await button("Remove relation with fog").click();
  await expect(dialog.getByText("Relation removed.")).toBeVisible();
  await button("fog").click();
  await expect(dialog.getByText("No relations yet.")).toBeVisible();
  await button("Close").click();
}
