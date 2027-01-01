import { expect, type Page } from "@playwright/test";
import { mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import type { Card } from "../src/shared/card.ts";

async function landscape(variant: number) {
  const sky =
    variant === 0
      ? ["#25385b", "#e8a483"]
      : variant === 1
        ? ["#193d51", "#7fbfb4"]
        : ["#523859", "#e5a16f"];
  const svg = `<svg width="960" height="600" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient>
      <linearGradient id="water" x2="0" y2="1"><stop stop-color="#a7b9bc"/><stop offset="1" stop-color="#304e61"/></linearGradient>
    </defs>
    <path fill="url(#sky)" d="M0 0h960v600H0z"/>
    <circle cx="690" cy="220" r="51" fill="#ffdb9b"/>
    <path fill="#7b8397" d="M0 340 130 218 220 273 340 155 470 291 570 218 710 318 830 247 960 310v130H0z"/>
    <path fill="#505f77" d="m0 331 170-73 112 69 140-100 150 108 112-53 133 61 143-75v170H0z"/>
    <path fill="url(#water)" d="M0 351h960v249H0z"/>
    <path fill="#e2b69e" opacity=".65" d="M639 367h105l-25 4h-72zm-31 20h162l-35 4H629zm26 21h109l-24 4h-77z"/>
    <path fill="#293f51" d="M0 318q100 13 205 68l126 37-105 13L0 420zM960 349q-91 16-159 52l-79 27 106 6 132-21z"/>
    <path fill="#203747" d="M0 438q102-12 211 27t181 82l103 53H0zm960-13q-90 17-148 69t-82 106h230z"/>
    <path fill="none" stroke="#a4b5bb" opacity=".45" stroke-width="2" d="M347 463h140m36 21h153m-242 35h99m62 25h117"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().withMetadata().toBuffer();
}

export async function checkPreviews(
  page: Page,
  screenshot: (name: string) => Promise<void>,
) {
  const dir = await mkdtemp(join(tmpdir(), "prompt-preview-test-"));
  const dialog = page.getByRole("dialog");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Library").click();
  const dialogButton = (name: string) =>
    dialog.getByRole("button", { name, exact: true });
  const origin = new URL(page.url()).origin;
  const cards = (await (
    await page.request.get(origin + "/api/cards")
  ).json()) as Card[];
  const card = cards.find(({ title }) => title === "Forest path")!;
  const other = cards.find(({ title }) => title === "Golden hour")!;
  async function currentUrl() {
    const saved = (await (
      await page.request.get(origin + "/api/cards/" + card.id)
    ).json()) as Card;
    expect(saved.previewId).toBeTruthy();
    return origin + "/api/previews/" + saved.previewId;
  }
  const tile = page.locator("article").filter({ has: button(card.title) });
  const preview = dialog.getByRole("img", { name: "Card preview" });
  const source = join(dir, "landscape.png");
  const first = await landscape(0);
  const second = await landscape(1);
  const third = await landscape(2);
  async function transfer(buffer: Buffer, type: "drop" | "paste") {
    const target =
      type === "drop"
        ? dialog.locator("[data-preview-drop]")
        : dialog.locator("form");
    await target.evaluate(
      (element, { data, type }) => {
        const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(
          new File([bytes], "synthetic.png", { type: "image/png" }),
        );
        if (type === "drop") {
          element.dispatchEvent(
            new DragEvent("dragover", {
              bubbles: true,
              cancelable: true,
              dataTransfer: transfer,
            }),
          );
          element.dispatchEvent(
            new DragEvent("drop", {
              bubbles: true,
              cancelable: true,
              dataTransfer: transfer,
            }),
          );
        } else {
          element.dispatchEvent(
            new ClipboardEvent("paste", {
              bubbles: true,
              cancelable: true,
              clipboardData: transfer,
            }),
          );
        }
      },
      { data: buffer.toString("base64"), type },
    );
  }
  try {
    await writeFile(source, first);
    await button("All Cards").click();
    await button("Grid").click();
    await button(`Edit ${card.title}`).click();
    await dialog.locator('input[type="file"]').setInputFiles(source);
    await expect(preview).toBeVisible();
    await screenshot("preview-editor");
    await dialogButton("Save").click();
    await expect(dialog).toBeHidden();
    expect(await readFile(source)).toEqual(first);
    await unlink(source);

    let url = await currentUrl();
    const saved = await page.request.get(url);
    expect(saved.ok()).toBeTruthy();
    const image = await saved.body();
    const metadata = await sharp(image).metadata();
    expect(metadata.exif).toBeUndefined();
    const thumbnail = await page.request.get(url + "/thumbnail");
    expect(thumbnail.ok()).toBeTruthy();
    const thumb = await sharp(await thumbnail.body()).metadata();
    expect(thumb.width!).toBeLessThan(metadata.width!);
    await expect(tile.locator("img")).toBeVisible();

    // Both views request the thumbnail independently.
    await page.route(url + "/thumbnail", (route) =>
      route.fulfill({ status: 404 }),
    );
    await page.reload();
    await expect(tile.locator(".tile-icon")).toBeVisible();
    await button("Library").click();
    await expect(tile.locator(".tile-icon")).toBeVisible();
    await page.unroute(url + "/thumbnail");
    await page.reload();
    await expect(tile.locator("img")).toBeVisible();
    await button("Library").click();
    await expect(tile.locator("img")).toBeVisible();
    await button(`Edit ${card.title}`).click();
    await expect(preview).toBeVisible();
    await transfer(second, "drop");
    await expect(preview).toHaveAttribute("src", /^data:/);
    await expect(preview).toBeVisible();
    await dialogButton("Save").click();
    await expect(dialog).toBeHidden();
    url = await currentUrl();
    const replaced = await (await page.request.get(url)).body();
    expect(replaced.equals(image)).toBeFalsy();

    await button(`Edit ${card.title}`).click();
    await transfer(third, "paste");
    await expect(preview).toHaveAttribute("src", /^data:/);
    await expect(preview).toBeVisible();
    await dialogButton("Cancel").click();
    expect(await (await page.request.get(url)).body()).toEqual(replaced);

    await button(`Edit ${card.title}`).click();
    await dialog.locator('input[type="file"]').setInputFiles({
      name: "invalid.png",
      mimeType: "image/png",
      buffer: Buffer.from("synthetic invalid image"),
    });
    await expect(dialog.getByRole("alert")).toBeVisible();
    await dialogButton("Cancel").click();
    expect(await (await page.request.get(url)).body()).toEqual(replaced);

    await button(`Edit ${other.title}`).click();
    await transfer(third, "paste");
    await expect(preview).toHaveAttribute("src", /^data:/);
    await expect(preview).toBeVisible();
    await dialogButton("Save").click();
    await expect(dialog).toBeHidden();
    await button("List").click();
    await expect(tile.locator("img")).toBeVisible();
    await button("Grid").click();
    await expect(page.locator("article img")).toHaveCount(2);
    await screenshot("preview-grid");

    await button(`Edit ${card.title}`).click();
    await dialogButton("Remove preview").click();
    await dialogButton("Save").click();
    await expect(dialog).toBeHidden();
    await expect(tile.locator("img")).toHaveCount(0);
    expect((await page.request.get(url)).status()).toBe(404);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
