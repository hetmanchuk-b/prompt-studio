import type Database from "better-sqlite3";
import { toUSVString } from "node:util";
import type { TransferInput, TransferTag } from "../shared/catalog-transfer.js";
import type { NewCard } from "../shared/card.js";
import { type cardStore } from "./cards.js";
import { type prepareCard } from "./card-routes.js";
import { CatalogTagError } from "./catalog-tags.js";
import { refreshCatalogIndex } from "./catalog-index.js";

type ResolvedTag = TransferTag & { libraryTagId: string | null };
type PreparedPreset = Awaited<ReturnType<typeof prepareCard<NewCard>>>;

export function catalogLibrary(
  db: Database.Database,
  store: ReturnType<typeof cardStore>,
) {
  const resolve = db.prepare<[string], Omit<ResolvedTag, "cards">>(`
    SELECT c.id,coalesce(linked.name,c.name) name,c.name canonicalName,s.source_key source,
      coalesce(linked.id,exact.id) libraryTagId
    FROM catalog_tags c LEFT JOIN catalog_personal p USING(tag_key)
    LEFT JOIN catalog_sources s ON s.id=c.source_id
    LEFT JOIN tags linked ON linked.id=p.library_tag_id
    LEFT JOIN tags exact ON exact.name=c.name WHERE c.id=?
  `);
  const cards = db.prepare<[string | null], TransferTag["cards"][number]>(`
    SELECT DISTINCT c.id,c.title FROM card_parts p JOIN active_cards c ON c.id=p.card_id
    WHERE p.tag_id=? ORDER BY c.title,c.id
  `);
  const link = db.prepare(`
    INSERT INTO catalog_personal(tag_key,library_tag_id)
      SELECT tag_key,? FROM catalog_tags WHERE id=?
    ON CONFLICT(tag_key) DO UPDATE SET library_tag_id=excluded.library_tag_id
  `);

  function resolveTags(ids: string[]): ResolvedTag[] {
    if (!ids.length || new Set(ids).size !== ids.length)
      throw new CatalogTagError(400);
    return ids.map((id) => {
      if (!id.trim() || id.includes("\0") || toUSVString(id) !== id)
        throw new CatalogTagError(400);
      const tag = resolve.get(id);
      if (!tag) throw new CatalogTagError(404);
      return { ...tag, cards: cards.all(tag.libraryTagId) };
    });
  }

  const review = db.transaction((ids: string[]): TransferTag[] =>
    resolveTags(ids).map(({ id, name, canonicalName, source, cards }) => ({
      id,
      name,
      canonicalName,
      source,
      cards,
    })),
  );

  const create = db.transaction(
    (input: TransferInput, preset?: PreparedPreset) => {
      const tags = resolveTags(input.tags.map(({ id }) => id));
      if (
        tags.some((tag, index) => {
          const reviewed = input.tags[index]!;
          const ids = new Set(reviewed.cardIds);
          return (
            tag.name !== reviewed.name ||
            tag.cards.length !== ids.size ||
            tag.cards.some((card) => !ids.has(card.id))
          );
        })
      )
        throw new CatalogTagError(409);
      function checkDuplicate(tag: ResolvedTag) {
        if (!input.allowDuplicates && tag.cards.length)
          throw new CatalogTagError(409);
      }
      function partFor(tag: ResolvedTag) {
        return {
          kind: "tag" as const,
          name: tag.name,
          ...(tag.libraryTagId ? { tagId: tag.libraryTagId } : {}),
        };
      }

      if ("categoryIds" in input) {
        const names = tags.map(({ name }) => name);
        if (!input.allowDuplicates && new Set(names).size !== names.length)
          throw new CatalogTagError(409);
        tags.forEach(checkDuplicate);
        const result = tags.map((tag) => {
          const card = store.create({
            title: tag.name,
            parts: [partFor(tag)],
            categoryIds: input.categoryIds,
          });
          const part = card.parts[0]!;
          if (part.kind !== "tag") throw new Error("Missing catalog part.");
          link.run(part.tagId, tag.id);
          return card;
        });
        refreshCatalogIndex(db);
        return result;
      }

      if (!preset || preset.parts.length !== input.origins.length)
        throw new CatalogTagError(400);
      const byId = new Map(tags.map((tag) => [tag.id, tag]));
      const parts = preset.parts.map((part, index) => {
        const origin = input.origins[index];
        if (origin === null) return part;
        const tag = byId.get(origin!);
        if (
          !tag ||
          part.kind !== "tag" ||
          (part.name !== undefined && part.name !== tag.name) ||
          (part.tagId !== undefined && part.tagId !== tag.libraryTagId)
        )
          throw new CatalogTagError(400);
        checkDuplicate(tag);
        return { ...part, ...partFor(tag) };
      });
      const card = store.create({ ...preset, parts });
      card.parts.forEach((part, index) => {
        const origin = input.origins[index];
        if (origin !== null && part.kind === "tag")
          link.run(part.tagId, origin);
      });
      refreshCatalogIndex(db);
      return [card];
    },
  );

  return { review: review.deferred, create: create.immediate };
}
