import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { expect, test } from "vitest";
import { createServer } from "../src/server/app.js";
import type { Card } from "../src/shared/card.js";
import type { Category } from "../src/shared/category.js";
import type { Tag } from "../src/shared/tag.js";

type Server = ReturnType<typeof createServer>;
import type { TrashEntry } from "../src/shared/trash.js";

function withProfile(run: (directory: string) => Promise<void>) {
  const directory = mkdtempSync(join(tmpdir(), "prompt-studio-trash-"));
  return run(directory).finally(() => {
    rmSync(directory, { recursive: true, force: true });
  });
}

async function request<T>(
  server: Server,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  status: number,
  payload?: Record<string, unknown>,
) {
  const response = await server.inject({
    method,
    url,
    ...(payload === undefined ? {} : { payload }),
  });
  expect(response.statusCode, `${method} ${url}: ${response.body}`).toBe(
    status,
  );
  return status < 400 && method === "GET" ? response.json<T>() : undefined;
}

async function category(server: Server, name: string, parentId?: string) {
  const response = await server.inject({
    method: "POST",
    url: "/api/categories",
    payload: { name, ...(parentId ? { parentId } : {}) },
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<Category>();
}

async function card(server: Server, payload: Record<string, unknown>) {
  const response = await server.inject({
    method: "POST",
    url: "/api/cards",
    payload: { parts: [{ kind: "text", text: "fixture" }], ...payload },
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<Card>();
}

async function trash(server: Server) {
  return (await request<TrashEntry[]>(server, "GET", "/api/trash", 200))!;
}

async function cards(server: Server) {
  return (await request<Card[]>(server, "GET", "/api/cards", 200))!;
}

async function categories(server: Server) {
  return (await request<Category[]>(server, "GET", "/api/categories", 200))!;
}

async function entry(server: Server, kind: TrashEntry["kind"], title: string) {
  const found = (await trash(server)).find(
    (item) => item.kind === kind && item.title === title,
  );
  expect(found).toBeDefined();
  if (!found) throw new Error("Missing trash entry");
  expect(found.id).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  );
  expect(Number.isNaN(Date.parse(found.deletedAt))).toBe(false);
  return found;
}

test("S1-9: branch recovery preserves shared memberships and category order after restart", () =>
  withProfile(async (directory) => {
    const env = { PROMPT_STUDIO_PROFILE_DIR: directory };
    let server = createServer(env);
    try {
      const parent = await category(server, "Parent");
      const branch = await category(server, "Branch", parent.id);
      const child = await category(server, "Child", branch.id);
      const outside = await category(server, "Outside");
      const only = await card(server, {
        title: "Only",
        categoryIds: [child.id],
        parts: [{ kind: "tag", name: "fog" }],
      });
      const shared = await card(server, {
        title: "Shared",
        categoryIds: [branch.id, outside.id],
        parts: [{ kind: "tag", name: "fog" }],
      });
      const other = await card(server, {
        title: "Other",
        categoryIds: [outside.id],
      });
      const original = await cards(server);
      await request(server, "POST", "/api/trash/category", 200, {
        id: branch.id,
        mode: "branch",
      });
      const deleted = await entry(server, "category", "Branch");
      expect(deleted.id).not.toBe(branch.id);
      expect(deleted).toMatchObject({ cardCount: 1, categoryCount: 2 });
      expect((await categories(server)).map((item) => item.id)).toEqual([
        parent.id,
        outside.id,
      ]);
      expect((await cards(server)).map((item) => item.id).sort()).toEqual(
        [shared.id, other.id].sort(),
      );
      expect(
        (await cards(server)).find((item) => item.id === shared.id)
          ?.categoryIds,
      ).toEqual([outside.id]);
      await request(server, "GET", `/api/cards/${only.id}`, 404);
      await request(server, "PATCH", `/api/cards/${only.id}`, 404, {
        title: "Hidden",
      });
      await request(server, "PATCH", `/api/categories/${branch.id}`, 404, {
        name: "Hidden",
      });
      await request(server, "PATCH", `/api/cards/${shared.id}`, 200, {
        title: "Edited outside",
      });
      await server.close();
      server = createServer(env);
      expect((await trash(server)).map((item) => item.id)).toEqual([
        deleted.id,
      ]);
      await request(
        server,
        "POST",
        `/api/trash/${deleted.id}/restore`,
        200,
        {},
      );
      expect(await trash(server)).toEqual([]);
      expect((await categories(server)).map((item) => item.id)).toEqual([
        parent.id,
        branch.id,
        child.id,
        outside.id,
      ]);
      const restored = await cards(server);
      expect(restored.find((item) => item.id === shared.id)?.title).toBe(
        "Edited outside",
      );
      for (const id of [only.id, shared.id, other.id]) {
        const before = original.find((item) => item.id === id)!;
        const after = restored.find((item) => item.id === id)!;
        expect(after.parts).toEqual(before.parts);
        expect(after.categoryIds).toEqual(before.categoryIds);
        expect(after.categoryPositions).toEqual(before.categoryPositions);
      }
    } finally {
      await server.close();
    }
  }));

test("S1-9: promotion and detach keep cards active and restore an empty category", () =>
  withProfile(async (directory) => {
    const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
    try {
      const parent = await category(server, "Parent");
      const branch = await category(server, "Branch", parent.id);
      const child = await category(server, "Child", branch.id);
      const direct = await card(server, {
        title: "Direct",
        categoryIds: [branch.id],
      });
      const nested = await card(server, {
        title: "Nested",
        categoryIds: [child.id, parent.id],
      });
      expect(await trash(server)).toEqual([]);
      await request(server, "POST", "/api/trash/category", 200, {
        id: branch.id,
        mode: "promote",
      });
      const deleted = await entry(server, "category", "Branch");
      expect(await categories(server)).toContainEqual(
        expect.objectContaining({ id: child.id, parentId: parent.id }),
      );
      const active = await cards(server);
      expect(active.find((item) => item.id === direct.id)?.categoryIds).toEqual(
        [parent.id],
      );
      expect(active.find((item) => item.id === nested.id)?.categoryIds).toEqual(
        [child.id, parent.id],
      );
      await request(
        server,
        "POST",
        `/api/trash/${deleted.id}/restore`,
        200,
        {},
      );
      expect(await categories(server)).toContainEqual(
        expect.objectContaining({ id: branch.id, parentId: parent.id }),
      );
      expect(
        (await cards(server)).every(
          (item) => !item.categoryIds.includes(branch.id),
        ),
      ).toBe(true);
      expect(await categories(server)).toContainEqual(
        expect.objectContaining({ id: child.id, parentId: parent.id }),
      );
      await request(server, "POST", "/api/cards/detach", 200, {
        ids: [direct.id, nested.id],
        categoryId: parent.id,
      });
      const detached = await cards(server);
      expect(
        detached.find((item) => item.id === direct.id)?.categoryIds,
      ).toEqual([]);
      expect(
        detached.find((item) => item.id === nested.id)?.categoryIds,
      ).toEqual([child.id]);
      expect(await trash(server)).toEqual([]);
      const root = await category(server, "Root");
      const rootChild = await category(server, "Root child", root.id);
      const rootCard = await card(server, {
        title: "Root card",
        categoryIds: [root.id],
      });
      await request(server, "POST", "/api/trash/category", 200, {
        id: root.id,
        mode: "promote",
      });
      expect(await categories(server)).toContainEqual(
        expect.objectContaining({ id: rootChild.id, parentId: null }),
      );
      expect(
        (await cards(server)).find((item) => item.id === rootCard.id)
          ?.categoryIds,
      ).toEqual([]);
    } finally {
      await server.close();
    }
  }));

test("S1-9: grouped validation rolls back and purge requires confirmation without deleting tags", () =>
  withProfile(async (directory) => {
    const env = { PROMPT_STUDIO_PROFILE_DIR: directory };
    let server = createServer(env);
    try {
      const group = await category(server, "Group");
      const image = await sharp({
        create: { width: 24, height: 16, channels: 3, background: "#a65e39" },
      })
        .png()
        .toBuffer();
      const first = await card(server, {
        title: "First",
        categoryIds: [group.id],
        preview: image.toString("base64"),
        parts: [{ kind: "tag", name: "fog" }],
      });
      const second = await card(server, {
        title: "Second",
        categoryIds: [group.id],
        parts: [{ kind: "tag", name: "fog" }],
      });
      const baseline = await cards(server);
      const tags = (await request<Tag[]>(server, "GET", "/api/tags", 200))!;
      for (const [url, payload, status] of [
        ["/api/trash/cards", { ids: [] }, 400],
        ["/api/trash/cards", { ids: [first.id, first.id] }, 400],
        ["/api/trash/cards", { ids: [first.id, "missing"] }, 404],
        ["/api/trash/category", { id: group.id, mode: "invalid" }, 400],
        ["/api/trash/category", { id: "missing", mode: "branch" }, 404],
        [
          "/api/cards/detach",
          { ids: [first.id, "missing"], categoryId: group.id },
          404,
        ],
      ] as const) {
        await request(server, "POST", url, status, payload);
        expect(await cards(server)).toEqual(baseline);
        expect(await trash(server)).toEqual([]);
      }
      await request(server, "POST", "/api/trash/cards", 200, {
        ids: [first.id, second.id],
      });
      const firstEntry = await entry(server, "card", "First");
      const secondEntry = await entry(server, "card", "Second");
      expect(firstEntry.id).not.toBe(first.id);
      expect(secondEntry.id).not.toBe(firstEntry.id);
      expect(firstEntry.previewId).toBe(first.previewId);
      expect(await cards(server)).toEqual([]);
      await server.close();
      server = createServer(env);
      await request(server, "DELETE", `/api/trash/${firstEntry.id}`, 400, {});
      await request(server, "DELETE", `/api/trash/${firstEntry.id}`, 400, {
        confirm: false,
      });
      expect(await trash(server)).toHaveLength(2);
      await request(
        server,
        "POST",
        `/api/trash/${firstEntry.id}/restore`,
        200,
        {},
      );
      const restored = (await request<Card>(
        server,
        "GET",
        `/api/cards/${first.id}`,
        200,
      ))!;
      expect(restored.parts).toEqual(first.parts);
      expect(restored.categoryIds).toEqual([group.id]);
      expect(restored.previewId).toBe(first.previewId);
      expect(first.previewId).toBeTruthy();
      const preview = await server.inject(`/api/previews/${first.previewId}`);
      expect(preview.statusCode).toBe(200);
      await request(server, "POST", "/api/trash/cards", 200, {
        ids: [first.id],
      });
      const again = await entry(server, "card", "First");
      expect(again.id).not.toBe(firstEntry.id);
      await request(server, "DELETE", `/api/trash/${again.id}`, 200, {
        confirm: true,
      });
      await request(server, "DELETE", `/api/trash/${secondEntry.id}`, 200, {
        confirm: true,
      });
      expect(await trash(server)).toEqual([]);
      expect((await request<Tag[]>(server, "GET", "/api/tags", 200))!).toEqual(
        tags,
      );
      const reused = await card(server, {
        title: "Reused",
        parts: [{ kind: "tag", name: "fog" }],
      });
      expect(reused.parts[0]).toMatchObject({
        kind: "tag",
        tagId: tags[0]?.id,
      });
    } finally {
      await server.close();
    }
  }));

test("S1-9: overlapping branches preserve ordering and shared cards in either purge order", () =>
  withProfile(async (directory) => {
    const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
    try {
      const a = await category(server, "A"),
        b = await category(server, "B"),
        c = await category(server, "C", a.id);
      const item = await card(server, {
        title: "Shared",
        categoryIds: [a.id, b.id, c.id],
      });
      async function remove(group: Category) {
        await request(server, "POST", "/api/trash/category", 200, {
          mode: "branch",
          id: group.id,
        });
        return (await entry(server, "category", group.name)).id;
      }
      const restore = (id: string) =>
        request(server, "POST", "/api/trash/" + id + "/restore", 200, {});
      const purge = (id: string) =>
        request(server, "DELETE", "/api/trash/" + id, 200, { confirm: true });
      await restore(await remove(a));
      expect((await cards(server))[0]?.categoryIds).toEqual(item.categoryIds);
      const first = await remove(a),
        second = await remove(b);
      expect(await cards(server)).toEqual([]);
      await restore(first);
      await purge(second);
      expect((await cards(server))[0]?.categoryIds).toEqual([a.id, c.id]);
      const d = await category(server, "D");
      await request(server, "PATCH", "/api/cards/" + item.id, 200, {
        categoryIds: [d.id, a.id],
      });
      const third = await remove(d),
        last = await remove(a);
      await purge(last);
      expect((await trash(server))[0]?.cardCount).toBe(1);
      await restore(third);
      expect((await cards(server))[0]?.categoryIds).toEqual([d.id]);
    } finally {
      await server.close();
    }
  }));

test("S1-9: restore at root after parent purge and preserve live order on a position collision", () =>
  withProfile(async (directory) => {
    const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
    try {
      const root = await category(server, "Root"),
        group = await category(server, "Group", root.id);
      const first = await card(server, {
        title: "First",
        categoryIds: [group.id],
      });
      const second = await card(server, {
        title: "Second",
        categoryIds: [group.id],
      });
      const third = await card(server, {
        title: "Third",
        categoryIds: [group.id],
      });
      await request(server, "POST", "/api/trash/cards", 200, {
        ids: [second.id],
      });
      await request(server, "POST", "/api/cards/bulk", 200, {
        action: "reorder",
        categoryId: group.id,
        ids: [third.id],
        position: 0,
      });
      for (const id of [group.id, root.id])
        await request(server, "POST", "/api/trash/category", 200, {
          id,
          mode: "branch",
        });
      const parent = await entry(server, "category", "Root"),
        branch = await entry(server, "category", "Group"),
        hidden = await entry(server, "card", "Second");
      await request(server, "DELETE", "/api/trash/" + parent.id, 200, {
        confirm: true,
      });
      await request(
        server,
        "POST",
        "/api/trash/" + branch.id + "/restore",
        200,
        {},
      );
      expect(await categories(server)).toEqual([{ ...group, parentId: null }]);
      expect(await trash(server)).toEqual([hidden]);
      await request(
        server,
        "POST",
        "/api/trash/" + hidden.id + "/restore",
        200,
        {},
      );
      const ordered = (await cards(server)).sort(
        (x, y) =>
          x.categoryPositions[group.id]! - y.categoryPositions[group.id]!,
      );
      expect(ordered.map((c) => c.id)).toEqual([third.id, second.id, first.id]);
      await request(server, "DELETE", "/api/trash/" + hidden.id, 404, {
        confirm: true,
      });
    } finally {
      await server.close();
    }
  }));

test("S1-9: separately trashed cards recover links when their category returns", () =>
  withProfile(async (directory) => {
    const server = createServer({ PROMPT_STUDIO_PROFILE_DIR: directory });
    try {
      const group = await category(server, "Group");
      const item = await card(server, {
        title: "Item",
        categoryIds: [group.id],
      });
      await request(server, "POST", "/api/trash/cards", 200, {
        ids: [item.id],
      });
      const itemEntry = await entry(server, "card", "Item");
      await request(server, "POST", "/api/trash/category", 200, {
        id: group.id,
        mode: "branch",
      });
      const groupEntry = await entry(server, "category", "Group");
      await request(
        server,
        "POST",
        `/api/trash/${itemEntry.id}/restore`,
        200,
        {},
      );
      expect(
        (await cards(server)).find((card) => card.id === item.id)?.categoryIds,
      ).toEqual([]);
      await request(
        server,
        "POST",
        `/api/trash/${groupEntry.id}/restore`,
        200,
        {},
      );
      expect(
        (await cards(server)).find((card) => card.id === item.id)?.categoryIds,
      ).toEqual([group.id]);
    } finally {
      await server.close();
    }
  }));
