import { expect, type Page } from "@playwright/test";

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
  await button("Library").click();
}
