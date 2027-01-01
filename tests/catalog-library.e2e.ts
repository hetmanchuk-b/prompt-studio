import { expect, type Page } from "@playwright/test";
import type { Card } from "../src/shared/card.ts";

export async function checkCatalogLibrary(
  page: Page,
  screenshot: (name: string) => Promise<void>,
  restart: () => Promise<void>,
) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const action = (name: string) =>
    dialog.getByRole("button", { name, exact: true });
  const field = (name: string) => dialog.getByLabel(name, { exact: true });
  const cards = async (): Promise<Card[]> =>
    (await page.request.get(new URL("/api/cards", page.url()).href)).json();
  const before = await cards();
  await button("Catalog").click();
  const search = page.getByRole("searchbox", { name: "Search tags" });
  const names = ["003", "001", "005", "002", "004"].map(
    (id) => "search_fixture_" + id,
  );
  async function select() {
    for (const name of names) {
      await search.fill(name);
      await page
        .getByRole("checkbox", {
          name: "Select " + name.replaceAll("_", " "),
          exact: true,
        })
        .check();
    }
    await button("Add to Library (5)").click();
    await expect(dialog.locator("ol strong")).toHaveText(names);
  }
  await select();
  await action("Move " + names[0] + " down").click();
  await expect(dialog.locator("ol strong").nth(1)).toHaveText(names[0]!);
  await action("Create preset").click();
  await expect(field("Tag 2")).toHaveValue(names[0]!);
  await action("Cancel").click();
  await expect(dialog).toBeHidden();
  expect(await cards()).toEqual(before);
  await button("Add to Library (5)").click();
  await dialog
    .getByRole("combobox", { name: "Category for separate cards" })
    .selectOption({
      label: "Environments",
    });
  await page.route(
    "**/api/catalog/library",
    (route) => route.fulfill({ status: 500 }),
    { times: 1 },
  );
  await action("Create separate cards").click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Could not create cards",
  );
  expect(await cards()).toEqual(before);
  await action("Create separate cards").click();
  await expect(dialog).toBeHidden();
  const separate = await cards();
  expect(separate).toHaveLength(before.length + 5);
  const parts = names.map((name) => {
    const card = separate.find((c) => c.title === name)!;
    expect(card.categoryIds).toHaveLength(1);
    expect(card.parts).toHaveLength(1);
    return card.parts[0]!;
  });
  await select();
  await expect(action("Create preset")).toBeDisabled();
  await expect(action("Create separate cards")).toBeDisabled();
  await expect(dialog.getByText("Open in Library")).toHaveCount(5);
  await screenshot("catalog-library");
  await dialog.getByRole("checkbox").check();
  await action("Create preset").click();
  await field("Title").fill("Ordered landscape");
  for (const [index, name] of names.entries())
    await expect(field("Tag " + (index + 1))).toHaveValue(name);
  await field("Tag 1 weight").fill("1.4");
  await action("Add text").click();
  await field("Text 6").fill(" at sunrise");
  await dialog
    .getByRole("combobox", { name: "Primary category" })
    .selectOption({ label: "Environments" });
  await action("Save").click();
  await expect(dialog).toBeHidden();
  const after = await cards();
  expect(after).toHaveLength(before.length + 6);
  const preset = after.find((c) => c.title === "Ordered landscape")!;
  expect(preset.parts).toEqual([
    { ...parts[0], weight: 1.4, effectiveWeight: 1.4 },
    ...parts.slice(1),
    { kind: "text", text: " at sunrise" },
  ]);
  await page
    .getByRole("table", { name: "Catalog results" })
    .getByText("search fixture 004", { exact: true })
    .click();
  await button("Add to Library").click();
  await expect(action("Create one card")).toBeDisabled();
  await action("Ordered landscape").click();
  await expect(field("Title")).toHaveValue("Ordered landscape");
  await action("Cancel").click();
  await button("Catalog").click();
  await page.getByLabel("Tag CSV (required)").setInputFiles({
    name: "refresh.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "tag,category,count,alias\n" +
        names.map((name) => name + ",4,99,\n").join(""),
    ),
  });
  await button("Import from file").click();
  await page.getByLabel("Source label").fill("synthetic");
  await button("Validate and preview").click();
  await button("Apply import").click();
  await button("Done").click();
  await restart();
  await page.reload();
  await button("Library").click();
  expect(await cards()).toEqual(after);
  await button("Edit Ordered landscape").click();
  await expect(field("Tag 1 weight")).toHaveValue("1.4");
  await expect(field("Text 6")).toHaveValue(" at sunrise");
  await action("Cancel").click();
}
