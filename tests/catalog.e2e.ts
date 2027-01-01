import { expect, type Page } from "@playwright/test";

import { checkCatalogRelations } from "./catalog-relations.e2e.ts";

export async function checkCatalog(
  page: Page,
  screenshot: (name: string) => Promise<void>,
) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const file = (text: string) => ({
    name: "sample.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(text),
  });
  const tags = page.getByLabel("Tag CSV (required)");
  const pairs = page.getByLabel("Statistics CSV (optional)");
  const start = button("Import from file");
  const discard = button("Discard import");
  const sample = "tag,category,count,alias\nlake,0,5,\nshore,0,6,\n";
  await button("Catalog").click();
  await expect(button("Download catalog")).toBeEnabled();
  await expect(page.getByText(/104,829,499/)).toBeVisible();
  await expect(start).toBeDisabled();
  await screenshot("catalog");
  const endpoint = "**/api/catalog/imports";
  const requests: unknown[] = [];
  await page.route(endpoint, async (route) => {
    const request = route.request();
    if (request.method() === "POST") requests.push(request.postDataJSON());
    await route.fulfill({
      json: {
        kind: "download",
        id: "synthetic",
        file: "pairs",
        received: 8,
        total: 20,
        state: request.method() === "POST" ? "transferring" : "failed",
        error: "transfer",
      },
    });
  });
  await button("Download catalog").click();
  await expect(page.getByText("Import failed", { exact: true })).toBeVisible();
  expect(requests).toEqual([{ kind: "download" }]);
  await page.unroute(endpoint);
  await page.reload();
  await button("Catalog").click();
  await expect(button("Download catalog")).toBeEnabled();
  const picker = page.waitForEvent("filechooser");
  await page.getByText("Choose file", { exact: true }).first().click();
  await (await picker).setFiles(file(sample));
  await start.click();
  await expect(page.getByText("Files staged", { exact: true })).toBeVisible();
  await page.reload();
  await button("Catalog").click();
  await discard.click();
  await tags.setInputFiles(file(sample));
  await pairs.setInputFiles(file("tag_a,tag_b,count\nlake,shore,3.0\n"));
  await start.click();
  await expect(page.getByText("Files staged", { exact: true })).toBeVisible();
  await discard.click();

  // Hold the second slice until the user cancels, even on fast loopback.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/catalog/imports/*/tags/1048576",
    async (route) => {
      await gate;
      await route.abort();
    },
    { times: 1 },
  );
  try {
    await tags.setInputFiles(file(sample + "fog,0,4,\n".repeat(120000)));
    await start.click();
    await expect(
      page.getByRole("progressbar", { name: "Catalog transfer progress" }),
    ).toHaveAttribute("value", "1048576");
    await button("Cancel import").click();
    await expect(button("Download catalog")).toBeEnabled();
  } finally {
    release();
  }

  const review = button("Validate and preview");
  const apply = button("Apply import");
  async function preview(
    tagContents: string,
    pairContents?: string,
    replace = false,
  ) {
    await tags.setInputFiles(file(tagContents));
    if (pairContents) await pairs.setInputFiles(file(pairContents));
    await start.click();
    await expect(page.getByText("Files staged", { exact: true })).toBeVisible();
    const source = page.getByLabel("Source label");
    await source.fill(" ");
    await expect(review).toBeDisabled();
    await source.fill(" synthetic ");
    await page
      .getByLabel("Complete replacement of this source", { exact: true })
      .setChecked(replace);
    await review.click();
    await expect(
      page.getByText("Import preview", { exact: true }),
    ).toBeVisible();
  }
  async function count(section: string, label: string, expected: number) {
    await expect(
      page
        .locator(`dl[aria-label="${section}"] div`)
        .filter({ has: page.getByText(label, { exact: true }) })
        .locator("dd"),
    ).toHaveText(String(expected));
  }
  async function activate() {
    await apply.click();
    await expect(
      page.getByText("Import applied", { exact: true }),
    ).toBeVisible();
    await button("Done").click();
    await expect(start).toBeDisabled();
    await expect(button("Download catalog")).toBeEnabled();
  }
  const mixedTags = sample + "lake,0,5,\nbad,0,-1,\n";
  const mixedPairs =
    "tag_a,tag_b,count\nlake,shore,3.0\nshore,lake,3\nlake,missing,1\n";
  await preview(mixedTags, mixedPairs);
  await count("Tags", "Total", 4);
  await count("Tags", "New", 2);
  await count("Tags", "Duplicate", 1);
  await count("Tags", "Rejected", 1);
  await count("Recommendation statistics", "Accepted", 1);
  await count("Recommendation statistics", "Duplicate", 1);
  await count("Recommendation statistics", "Rejected", 1);
  await count("Recommendation statistics", "Tags covered", 2);
  await page.getByText("Rejected records", { exact: true }).click();
  await expect(
    page
      .getByRole("row")
      .filter({ hasText: "Invalid count" })
      .getByRole("cell", { name: "5", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "Unknown tag endpoint", exact: true }),
  ).toBeVisible();
  await screenshot("catalog-preview");
  await page.reload();
  await button("Catalog").click();
  await count("Tags", "New", 2);
  await button("Cancel import").click();
  await expect(button("Download catalog")).toBeEnabled();
  await preview(mixedTags, mixedPairs);
  await count("Tags", "New", 2);
  await activate();
  await checkCatalogRelations(page, screenshot);
  for (let index = 0; index < 2; index++) {
    await preview(mixedTags, mixedPairs);
    await count("Tags", "New", 0);
    await count("Tags", "Updated", 0);
    await count("Tags", "Unchanged", 2);
    await count("Tags", "Outdated", 0);
    await activate();
  }
  await preview("tag,category,count,alias\nlake,0,7,\n", undefined, true);
  await count("Tags", "Updated", 1);
  await count("Tags", "Outdated", 1);
  await activate();
  await preview(
    "tag,category,count,alias\n" + "bad,0,-1,\n".repeat(51),
    undefined,
    true,
  );
  await expect(apply).toBeDisabled();
  await count("Tags", "Rejected", 51);
  await count("Tags", "Outdated", 0);
  await expect(page.getByText(/Rejected tag records prevent/)).toBeVisible();
  await page.getByText("Rejected records", { exact: true }).click();
  await expect(page.locator(".catalog-issues tbody tr")).toHaveCount(50);
  await button("Load more records").click();
  await expect(page.locator(".catalog-issues tbody tr")).toHaveCount(51);
  await expect(button("Load more records")).toHaveCount(0);
  await button("Cancel import").click();
  await expect(button("Download catalog")).toBeEnabled();

  const search = page.getByRole("searchbox", { name: "Search tags" });
  const results = page.getByRole("table", { name: "Catalog results" });
  const rows = results.locator("tbody tr[data-tag]");
  const searchEndpoint = "**/api/catalog/search";
  await search.fill("LAKE");
  await expect(
    results.getByRole("cell", { name: "lake", exact: true }),
  ).toBeVisible();
  await search.fill("shore");
  await expect(page.getByText("No matching tags.")).toBeVisible();
  await page.getByRole("checkbox", { name: "Outdated", exact: true }).check();
  await expect(
    results.getByRole("cell", { name: "shore", exact: true }),
  ).toBeVisible();
  await button("Clear search and filters").click();
  await expect(search).toHaveValue("");

  const searchable = Array.from(
    { length: 102 },
    (_, index) =>
      `search_fixture_${String(index).padStart(3, "0")},4,${index},${index === 0 ? "marker alias" : ""}\n`,
  ).join("");
  await preview("tag,category,count,alias\n" + searchable);
  await activate();
  await search.fill("alias marker");
  await expect(rows).toHaveCount(1);
  const imported = results.getByRole("cell", {
    name: "search fixture 000",
    exact: true,
  });
  await imported.click();
  const details = page.locator(".catalog-tag-pane");
  await expect(details.getByText("marker alias")).toBeVisible();
  await button("Edit tag").click();
  await expect(details.getByLabel("Canonical name")).toHaveCount(0);
  await details.getByLabel("Custom aliases").fill("personal sample");
  await button("Save tag").click();
  await expect(details.getByText("personal sample")).toBeVisible();
  await expect(details.getByText("marker alias")).toBeVisible();
  await button("Close details").click();
  await page
    .getByRole("checkbox", { name: "Character", exact: true })
    .uncheck();
  await expect(page.getByText("No matching tags.")).toBeVisible();
  await button("Clear search and filters").click();
  await search.fill("fixture search");
  await expect(results).toHaveAttribute("aria-rowcount", "101");
  await expect(rows.first()).toContainText("search fixture 101");
  expect(await rows.count()).toBeLessThan(100);
  await rows.first().getByRole("button").press("End");
  await expect(rows.last()).toContainText("search fixture 002");
  await expect(rows.last().getByRole("button")).toBeFocused();
  await rows.last().getByRole("button").press("Home");
  await expect(rows.first()).toContainText("search fixture 101");
  const firstPage = await rows.allTextContents();
  await expect(button("Previous page")).toBeDisabled();
  await button("Next page").click();
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("search fixture 001");
  await expect(rows.last()).toContainText("search fixture 000");
  await expect(button("Next page")).toBeDisabled();
  await button("Previous page").click();
  await expect(results).toHaveAttribute("aria-rowcount", "101");
  expect(await rows.allTextContents()).toEqual(firstPage);
  await page.getByLabel("Min. posts").fill("101");
  await expect(rows).toHaveCount(1);
  await expect(
    results.getByRole("cell", { name: "search fixture 101", exact: true }),
  ).toBeVisible();
  await expect(button("Previous page")).toHaveCount(0);

  // Simulate an expired cursor and verify that the next request restarts at page one.
  await page.getByLabel("Min. posts").fill("");
  await expect(results).toHaveAttribute("aria-rowcount", "101");
  await page.route(searchEndpoint, async (route) => {
    if (route.request().postDataJSON().cursor)
      await route.fulfill({ status: 409 });
    else await route.continue();
  });
  await button("Next page").click();
  await expect(results).toHaveAttribute("aria-rowcount", "101");
  await expect(button("Previous page")).toBeDisabled();
  await page.unroute(searchEndpoint);

  // A failed search provides a retry using the same filters.
  await page.route(searchEndpoint, (route) => route.fulfill({ status: 500 }), {
    times: 1,
  });
  await search.fill("lake");
  await expect(
    page.getByText("Could not search the catalog. Try again."),
  ).toBeVisible();
  await button("Retry").click();
  await expect(
    results.getByRole("cell", { name: "lake", exact: true }),
  ).toBeVisible();

  // Hold the old search until the client aborts it. Chromium closes the
  // intercepted route on cancellation, so there is no second abort to send.
  const pending = page.waitForRequest(searchEndpoint, { timeout: 5000 });
  const cancelled = page.waitForEvent("requestfailed", {
    predicate: (request) =>
      request.url().endsWith("/api/catalog/search") &&
      request.postDataJSON().query === "fixture search",
    timeout: 5000,
  });
  await page.route(
    searchEndpoint,
    async () => {
      await cancelled;
    },
    { times: 1 },
  );
  await search.fill("fixture search");
  await pending;
  await search.fill("LAKE");
  await cancelled;
  await expect(
    results.getByRole("cell", { name: "lake", exact: true }),
  ).toBeVisible();
  await screenshot("catalog-search");
  await button("Library").click();
}
