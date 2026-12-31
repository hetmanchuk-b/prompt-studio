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
  await button("Library").click();
}
