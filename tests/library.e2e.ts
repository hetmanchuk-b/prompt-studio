import { expect, type Page } from "@playwright/test";

export async function checkLibrary(
  page: Page,
  screenshot: (name: string) => Promise<void>,
) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Library").click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const dialog = page.getByRole("dialog");
  const root = "Environments";
  const child = "Woodlands";
  const shared = "Forest path";
  const childOnly = "Pine canopy";

  await button("All Cards").click();
  await button("New category").click();
  await dialog
    .getByLabel("Name", { exact: true })
    .fill("Synthetic original category");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(button("Synthetic original category")).toBeVisible();

  await button("Edit category").click();
  await dialog
    .getByLabel("Name", { exact: true })
    .fill("Synthetic canceled name");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(button("Synthetic original category")).toBeVisible();
  await expect(button("Synthetic canceled name")).toHaveCount(0);

  await button("Edit category").click();
  await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue(
    "Synthetic original category",
  );
  await dialog.getByLabel("Name", { exact: true }).fill(root);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(button(root)).toBeVisible();
  await button("New category").click();
  await dialog.getByLabel("Name", { exact: true }).fill(child);
  await expect(
    dialog
      .getByRole("combobox", { name: "Parent category", exact: true })
      .locator("option:checked"),
  ).toHaveText(root);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(button(child)).toBeVisible();

  await button("New card").click();
  await dialog.getByLabel("Title", { exact: true }).fill(shared);
  await dialog.getByRole("button", { name: "Add text", exact: true }).click();
  await dialog
    .getByLabel("Text 1", { exact: true })
    .fill("Synthetic shared text");
  await dialog.getByLabel(root, { exact: true }).check();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(button(`Edit ${shared}`)).toHaveCount(1);

  await button("New card").click();
  await dialog.getByLabel("Title", { exact: true }).fill(childOnly);
  await dialog.getByRole("button", { name: "Add text", exact: true }).click();
  await dialog
    .getByLabel("Text 1", { exact: true })
    .fill("Tall pines, soft light through the branches");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(button(`Edit ${childOnly}`)).toHaveCount(1);

  await button("List").click();
  await expect(button("List")).toHaveAttribute("aria-pressed", "true");
  await button("Grid").click();
  await expect(button("Grid")).toHaveAttribute("aria-pressed", "true");
  await button(root).click();
  await expect(button(`Edit ${shared}`)).toHaveCount(1);
  await expect(button(`Edit ${childOnly}`)).toHaveCount(0);
  const descendants = field("Include subcategories");
  await descendants.check();
  await expect(button(`Edit ${shared}`)).toHaveCount(1);
  await expect(button(`Edit ${childOnly}`)).toHaveCount(1);
  await descendants.uncheck();
  await expect(button(`Edit ${childOnly}`)).toHaveCount(0);

  await button(child).click();
  await button(`Edit ${shared}`).click();
  await dialog
    .getByLabel("Title", { exact: true })
    .fill("Synthetic canceled card");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(button(`Edit ${shared}`)).toHaveCount(1);
  await button(`Edit ${shared}`).click();
  await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue(shared);
  await dialog
    .getByLabel("Text 1", { exact: true })
    .fill("Synthetic edited in child");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();

  await button(root).click();
  await button(`Edit ${shared}`).click();
  await expect(dialog.getByLabel("Text 1", { exact: true })).toHaveValue(
    "Synthetic edited in child",
  );
  await dialog
    .getByLabel("Text 1", { exact: true })
    .fill("A winding trail through sunlit birch trees");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await button(child).click();
  await button(`Edit ${shared}`).click();
  await expect(dialog.getByLabel("Text 1", { exact: true })).toHaveValue(
    "A winding trail through sunlit birch trees",
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.reload();
  await button("Library").click();
  await button(root).click();
  await button(`Edit ${shared}`).click();
  await expect(dialog.getByLabel("Text 1", { exact: true })).toHaveValue(
    "A winding trail through sunlit birch trees",
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await button("Collapse " + root).click();
  await expect(button(child)).toHaveCount(0);
  await button("Expand " + root).click();
  await button("Uncategorized").click();
  await screenshot("empty");
  await button("New card").click();
  await field("Title").fill("Evening mist");
  await field("Tag 1").fill("fog");
  await expect(field("Title")).toBeInViewport();
  const bounds = await dialog.evaluate((element) => {
    const body = element.querySelector(".form-body")!;
    const footer = element.querySelector(".form-footer")!;
    return (
      body.getBoundingClientRect().bottom <=
      footer.getBoundingClientRect().top + 1
    );
  });
  expect(bounds).toBe(true);
  await field("Default weight").fill("1.25");
  await button("Increase Tag 1 weight by 0.05").click();
  await expect(field("Tag 1 weight")).toHaveValue("1.3");
  await screenshot("editor");
  await button("Reset Tag 1 weight").click();
  await expect(field("Tag 1 weight")).toHaveValue("");
  await button("Add text").click();
  const text = "  dusk, lanterns,\n  soft blue haze,  ";
  await field("Text 2").fill(text);
  await button("Move Text 2 up").click();
  await expect(field("Text 1")).toHaveValue(text);
  await page.route("**/api/cards", (route) => route.fulfill({ status: 503 }), {
    times: 1,
  });
  await button("Save").click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(field("Text 1")).toHaveValue(text);
  await button("Save").click();
  await button("Edit Evening mist").click();
  await expect(field("Text 1")).toHaveValue(text);
  await expect(field("Tag 2")).toHaveValue("fog");
  await expect(field("Tag 2 weight")).toHaveAttribute("placeholder", "1.25");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await button("All Cards").click();
  await button("List").click();
  await screenshot("list");
  await button("Grid").click();
  await button("Workspace").click();
  await button("Evening mist").click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector).toContainText("soft blue haze");
  await expect(inspector).toContainText("1.25");
  await expect(button("Edit Evening mist")).toHaveCount(0);
  await screenshot("workspace-cards");
  await button("Library").click();
  await expect(button("Edit Evening mist")).toBeVisible();
}
