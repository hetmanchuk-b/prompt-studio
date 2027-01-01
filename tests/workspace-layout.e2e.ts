import { expect, type Page, type Locator } from "@playwright/test";
export async function checkLayout(
  page: Page,
  restart: () => Promise<void>,
  screenshot: (name: string) => Promise<void>,
) {
  const initial = page.viewportSize()!;
  const workspace = page.getByRole("main", { name: "Workspace" });
  const navigation = workspace.getByRole("navigation", {
    name: "Browse Library",
  });
  const inspector = workspace.getByRole("complementary", { name: "Inspector" });
  const cards = workspace.getByRole("region", { name: "Cards" });
  const button = (name: string) =>
    workspace.getByRole("button", { name, exact: true });
  const left = workspace.getByRole("separator", { name: "Resize navigation" });
  const right = workspace.getByRole("separator", { name: "Resize Inspector" });
  const path = "**/api/preferences/workspace-layout";
  async function write(action: () => Promise<void>, status = 200) {
    const saved = page.waitForResponse(
      (res) =>
        res.url().endsWith("/api/preferences/workspace-layout") &&
        res.request().method() === "PUT",
      { timeout: 6000 },
    );
    await action();
    expect((await saved).status()).toBe(status);
  }
  async function drag(handle: Locator, by: number) {
    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + by, y, { steps: 6 });
    await page.mouse.up();
  }
  async function widths(a: number, b: number) {
    await expect(navigation).toHaveCSS("width", a + "px");
    await expect(inspector).toHaveCSS("width", b + "px");
    await expect(left).toHaveAttribute("aria-valuenow", String(a));
    await expect(right).toHaveAttribute("aria-valuenow", String(b));
  }
  await widths(240, 380);
  await write(() => drag(left, 40));
  await write(() => drag(right, -50));
  await widths(280, 430);
  await write(() => left.press("ArrowLeft"));
  await write(() => right.press("ArrowRight"));
  await widths(270, 420);
  await write(() => left.dblclick());
  await write(() => right.press("Home"));
  await widths(240, 380);
  await write(() => left.press("ArrowRight"));
  await page.route(path, (route) => route.fulfill({ status: 503 }), {
    times: 1,
  });
  await write(() => right.press("ArrowLeft"), 503);
  await expect(workspace.getByRole("alert")).toContainText("Could not save");
  await widths(250, 390);
  await write(() => button("Retry").click());
  await expect(workspace.getByRole("alert")).toHaveCount(0);
  await write(() => button("Collapse navigation").click());
  await expect(navigation).toBeHidden();
  await write(() => button("Show navigation").click());
  await widths(250, 390);
  await write(() => button("Collapse Inspector").click());
  await restart();
  await page.reload();
  await expect(left).toHaveAttribute("aria-valuenow", "250");
  await expect(inspector).toBeHidden();
  await page.setViewportSize({ width: 470, height: 720 });
  await expect(navigation).toBeHidden();
  await page.setViewportSize(initial);
  await expect(inspector).toBeHidden();
  await write(() => button("Show Inspector").click());
  await widths(250, 390);
  const writes: string[] = [];
  page.on("request", (request) => {
    if (
      request.url().endsWith("/api/preferences/workspace-layout") &&
      request.method() === "PUT"
    )
      writes.push(request.method());
  });
  await page.setViewportSize({ width: 860, height: 720 });
  await widths(220, 320);
  const bounds = (await left.boundingBox())!;
  const x = bounds.x + bounds.width / 2,
    y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 30, y);
  await widths(190, 350);
  await page.mouse.move(x, y);
  await page.mouse.up();
  await widths(220, 320);
  await page.mouse.down();
  await page.mouse.move(x - 20, y);
  await widths(200, 340);
  await left.dispatchEvent("pointercancel", { pointerId: 1 });
  await page.mouse.up();
  await widths(220, 320);
  await page.setViewportSize({ width: 780, height: 720 });
  await widths(180, 280);
  await expect(cards).toHaveCSS("width", "320px");
  await page.setViewportSize({ width: 710, height: 720 });
  await expect(navigation).toBeHidden();
  await expect(inspector).toBeVisible();
  await button("Show navigation").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 480, height: 720 });
  await expect(inspector).toBeHidden();
  await button("Show Inspector").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await screenshot("workspace-compact");
  await page.keyboard.press("Escape");
  await page.setViewportSize(initial);
  await widths(250, 390);
  expect(writes).toHaveLength(0);
  await write(() => button("Collapse navigation").click());
  await write(() => button("Collapse Inspector").click());
  await write(() => button("Reset layout").click());
  await widths(240, 380);
  await page.route(path, (route) => route.fulfill({ status: 503 }), {
    times: 1,
  });
  await page.reload();
  await expect(workspace.getByRole("alert")).toContainText(
    "Could not load the layout",
  );
  await cards.getByRole("button", { name: "Golden hour" }).click();
  await expect(inspector).toContainText("Golden hour");
  await button("Retry").click();
  await widths(240, 380);
  await screenshot("workspace-layout");
}
