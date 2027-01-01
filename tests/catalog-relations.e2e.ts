import { expect, type Page } from "@playwright/test";

export async function checkCatalogRelations(
  page: Page,
  screenshot: (name: string) => Promise<void>,
) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const search = page.getByRole("searchbox", { name: "Search tags" });
  const stats = page.getByRole("region", { name: "Often used together" });
  const links = page.getByRole("region", { name: "Personal relationships" });
  await search.fill("lake");
  await page.route(
    "**/api/catalog/tags/*/recommendations",
    (route) => route.fulfill({ status: 503 }),
    { times: 1 },
  );
  await page
    .getByRole("table", { name: "Catalog results" })
    .getByText("lake", { exact: true })
    .click();
  await stats.getByRole("button", { name: "Retry" }).click();
  await expect(stats).toContainText("Shared posts 3 · Score 0.548");
  await stats.getByTitle("Link to shore").click();
  await page.route(
    "**/api/catalog/tags/*/relations",
    (route) => route.fulfill({ status: 500 }),
    { times: 1 },
  );
  await button("Add relation").click();
  await expect(links.getByRole("alert")).toContainText("Could not save");
  await button("Add relation").click();
  await expect(links.getByText("Related", { exact: true })).toBeVisible();
  await expect(stats).toContainText("Shared posts 3 · Score 0.548");
  await stats.evaluate((element) => element.scrollIntoView({ block: "start" }));
  await screenshot("catalog-relations");
  await links.getByRole("button", { name: "Open shore" }).click();
  await links.getByTitle("Remove relation with lake").click();
  await expect(links).toContainText("Relation removed.");
  await stats.getByRole("button", { name: "Open lake" }).click();
  await expect(stats.getByTitle("Link to shore")).toBeVisible();
  await button("Add relationship").click();
  await links.getByLabel("Find another tag").fill("fog");
  await links.getByRole("button", { name: /fog.*Manual/i }).click();
  await links.getByLabel("Relation type").selectOption("incompatible");
  await button("Add relation").click();
  await links.getByRole("button", { name: "Open fog" }).click();
  await expect(stats).toContainText("Manual tags have no source statistics.");
  await expect(links.getByText("Incompatible", { exact: true })).toBeVisible();
  await links.getByTitle("Remove relation with lake").click();
  await expect(links).toContainText("Relation removed.");
  await button("Close details").click();
  await search.clear();
}
