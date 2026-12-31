import {
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";
import type { Card } from "../src/shared/card.js";

type Server = ReturnType<typeof createServer>;

function withProfiles(run: (directory: string) => Promise<void>) {
  const directory = mkdtempSync(join(tmpdir(), "prompt-studio-previews-"));
  return run(directory).finally(() => {
    rmSync(directory, { recursive: true, force: true });
  });
}

async function image(format: "png" | "jpeg" | "webp", background: string) {
  return sharp({
    create: { width: 900, height: 600, channels: 3, background },
  })
    .withMetadata({ density: 144 })
    .withExif({ IFD0: { Artist: "Synthetic fixture" } })
    .toFormat(format)
    .toBuffer();
}

async function create(server: Server, preview: string) {
  const response = await server.inject({
    method: "POST",
    url: "/api/cards",
    payload: {
      title: "Synthetic image",
      parts: [{ kind: "text", text: "fog" }],
      preview,
    },
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<Card>();
}

async function patch(
  server: Server,
  id: string,
  payload: Record<string, unknown>,
) {
  const response = await server.inject({
    method: "PATCH",
    url: `/api/cards/${id}`,
    payload,
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<Card>();
}

async function read(server: Server, id: string) {
  const response = await server.inject(`/api/cards/${id}`);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<Card>();
}

function previewId(card: Card) {
  expect(card.previewId).toBeTruthy();
  if (!card.previewId) throw new Error("Expected preview ID");
  return card.previewId;
}

async function verifyImages(server: Server, id: string) {
  for (const [suffix, format, mime] of [
    ["", "png", "image/png"],
    ["/thumbnail", "webp", "image/webp"],
  ] as const) {
    const response = await server.inject(`/api/previews/${id}${suffix}`);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["content-type"]).toContain(mime);
    const metadata = await sharp(response.rawPayload).metadata();
    expect(metadata.format).toBe(format);
    expect(metadata.exif).toBeUndefined();
    expect(metadata.xmp).toBeUndefined();
    expect(metadata.iptc).toBeUndefined();
    expect(metadata.icc).toBeUndefined();
    expect(metadata.density).not.toBe(144);
    if (suffix) {
      expect(metadata.width).toBeLessThanOrEqual(480);
      expect(metadata.height).toBeLessThanOrEqual(320);
      expect((metadata.width ?? 0) / (metadata.height ?? 1)).toBeCloseTo(
        1.5,
        2,
      );
    } else {
      expect(metadata.width).toBe(900);
      expect(metadata.height).toBe(600);
    }
  }
}

test("S1-6: managed previews strip metadata, survive restart and stay in their profile", () =>
  withProfiles(async (directory) => {
    const env = { PROMPT_STUDIO_PROFILE_DIR: join(directory, "primary") };
    let server = createServer(env);
    try {
      const isolated = createServer({
        PROMPT_STUDIO_PROFILE_DIR: join(directory, "secondary"),
      });
      try {
        for (const format of ["png", "jpeg", "webp"] as const) {
          const source = await image(format, "#a65e39");
          const sourceMetadata = await sharp(source).metadata();
          expect(sourceMetadata.exif).toBeDefined();
          const sourcePath = join(directory, `synthetic.${format}`);
          writeFileSync(sourcePath, source);
          const encoded = readFileSync(sourcePath).toString("base64");
          const card = await create(server, encoded);
          const id = previewId(card);
          const serialized = JSON.stringify(card);
          expect(serialized).not.toContain(encoded);
          expect(serialized).not.toContain(directory);
          expect(serialized).not.toContain(sourcePath);
          expect(readFileSync(sourcePath)).toEqual(source);
          unlinkSync(sourcePath);
          await server.close();
          server = createServer(env);
          expect(await read(server, card.id)).toEqual(card);
          await verifyImages(server, id);
          expect(
            (await isolated.inject(`/api/previews/${id}`)).statusCode,
          ).toBe(404);
          expect(
            (await isolated.inject(`/api/previews/${id}/thumbnail`)).statusCode,
          ).toBe(404);
        }
        expect((await isolated.inject("/api/cards")).json()).toEqual([]);
      } finally {
        await isolated.close();
      }
    } finally {
      await server.close();
    }
  }));

test("S1-6: failed replacements preserve the card and image; replacement and removal retire old IDs", () =>
  withProfiles(async (directory) => {
    const env = { PROMPT_STUDIO_PROFILE_DIR: directory };
    let server = createServer(env);
    try {
      const original = await image("png", "#a65e39");
      const replacement = await image("jpeg", "#3467ab");
      const card = await create(server, original.toString("base64"));
      const id = previewId(card);
      const originalBytes = (await server.inject(`/api/previews/${id}`))
        .rawPayload;
      const kept = await patch(server, card.id, { title: "Renamed" });
      expect(kept.previewId).toBe(id);

      for (const bad of [
        "not base64!",
        Buffer.from("not an image").toString("base64"),
        `data:image/png;base64,${original.toString("base64")}`,
        original.subarray(0, 30).toString("base64"),
        original.subarray(0, -12).toString("base64"),
        replacement.subarray(0, -2).toString("base64"),
        (await image("webp", "#abc123")).subarray(0, -1).toString("base64"),
        Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
        ).toString("base64"),
      ]) {
        const response = await server.inject({
          method: "PATCH",
          url: `/api/cards/${card.id}`,
          payload: { title: "Must roll back", preview: bad },
        });
        expect(response.statusCode).toBe(400);
        expect(await read(server, card.id)).toEqual(kept);
        expect((await server.inject(`/api/previews/${id}`)).rawPayload).toEqual(
          originalBytes,
        );
      }
      const failedWrite = await server.inject({
        method: "PATCH",
        url: `/api/cards/${card.id}`,
        payload: {
          title: "Must also roll back",
          parts: [{ kind: "tag", tagId: "missing" }],
          preview: replacement.toString("base64"),
        },
      });
      expect(failedWrite.statusCode).toBe(404);
      expect(await read(server, card.id)).toEqual(kept);
      expect((await server.inject(`/api/previews/${id}`)).rawPayload).toEqual(
        originalBytes,
      );
      const changed = await patch(server, card.id, {
        preview: replacement.toString("base64"),
      });
      const nextId = previewId(changed);
      expect(nextId).not.toBe(id);
      expect((await server.inject(`/api/previews/${id}`)).statusCode).toBe(404);
      expect(
        (await server.inject(`/api/previews/${id}/thumbnail`)).statusCode,
      ).toBe(404);
      await verifyImages(server, nextId);
      const removed = await patch(server, card.id, { preview: null });
      expect(removed.previewId).toBeNull();
      await server.close();
      server = createServer(env);
      expect(await read(server, card.id)).toEqual(removed);
      expect((await server.inject(`/api/previews/${nextId}`)).statusCode).toBe(
        404,
      );
      expect(
        (await server.inject(`/api/previews/${nextId}/thumbnail`)).statusCode,
      ).toBe(404);
      expect((await server.inject("/api/previews/missing")).statusCode).toBe(
        404,
      );
    } finally {
      await server.close();
    }
  }));

test("S1-6: orientation is applied and small thumbnails are not enlarged", () =>
  withProfiles(async (directory) => {
    const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
    try {
      const source = await sharp({
        create: { width: 60, height: 40, channels: 3, background: "#a65e39" },
      })
        .withMetadata({ orientation: 6 })
        .jpeg()
        .toBuffer();
      const card = await create(server, source.toString("base64"));
      const id = previewId(card);
      for (const suffix of ["", "/thumbnail"]) {
        const response = await server.inject(`/api/previews/${id}${suffix}`);
        expect(response.statusCode).toBe(200);
        const metadata = await sharp(response.rawPayload).metadata();
        expect([metadata.width, metadata.height]).toEqual([40, 60]);
        expect(metadata.orientation).toBeUndefined();
      }
    } finally {
      await server.close();
    }
  }));

test("S1-6: animated WebP stores only its first frame", () =>
  withProfiles(async (directory) => {
    const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
    try {
      const input = await sharp(Buffer.from([255, 0, 0, 0, 0, 255]), {
        raw: { width: 1, height: 2, channels: 3, pageHeight: 1 },
      })
        .webp({ lossless: true, delay: [150, 150] })
        .toBuffer();
      expect((await sharp(input).metadata()).pages).toBe(2);
      const card = await create(server, input.toString("base64"));
      const saved = await server.inject("/api/previews/" + previewId(card));
      const rgb = await sharp(saved.rawPayload).removeAlpha().raw().toBuffer();
      expect([...rgb]).toEqual([255, 0, 0]);
    } finally {
      await server.close();
    }
  }));

test("S1-6: reject images beyond the byte or pixel limit", () =>
  withProfiles(async (directory) => {
    const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
    try {
      const large = await sharp({
        create: { width: 8001, height: 4000, channels: 3, background: "black" },
      })
        .png()
        .toBuffer();
      const tooMuchText = await server.inject({
        method: "POST",
        url: "/api/cards",
        payload: {
          title: "Too large",
          parts: [{ kind: "text", text: "a".repeat(1024 * 1024) }],
        },
      });
      expect(tooMuchText.statusCode).toBe(413);
      const padded = Buffer.alloc(16 * 1024 * 1024 + 1);
      (await image("jpeg", "#111111")).copy(padded);
      for (const input of [large, padded]) {
        const response = await server.inject({
          method: "POST",
          url: "/api/cards",
          payload: {
            title: "Too large",
            parts: [{ kind: "text", text: "Synthetic" }],
            preview: input.toString("base64"),
          },
        });
        expect(response.statusCode).toBe(400);
      }
      expect((await server.inject("/api/cards")).json()).toEqual([]);
    } finally {
      await server.close();
    }
  }));

test("S1-6: invalid preview on creation does not create a card", () =>
  withProfiles(async (directory) => {
    const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
    try {
      const response = await server.inject({
        method: "POST",
        url: "/api/cards",
        payload: {
          title: "Invalid",
          parts: [{ kind: "tag", name: "transient" }],
          preview: Buffer.from("invalid image").toString("base64"),
        },
      });
      expect(response.statusCode).toBe(400);
      expect((await server.inject("/api/cards")).json()).toEqual([]);
    } finally {
      await server.close();
    }
  }));
