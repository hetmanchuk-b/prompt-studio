import type { Card } from "../../shared/card.js";
import type { Tag } from "../../shared/tag.js";
import { searchKey } from "../../domain/aliases.js";

export function searchIndex(cards: Card[], tags: Tag[]) {
  const aliases = new Map(tags.map((t) => [t.id, t.aliases]));
  return new Map(
    cards.map((card) => {
      const fields = [card.title, card.description ?? "", ...card.aliases];
      let prompt = "";
      let previousTag = false;
      for (const part of card.parts) {
        if (part.kind === "text") prompt += part.text;
        else {
          prompt += (previousTag ? ", " : "") + part.name;
          fields.push(part.name, ...(aliases.get(part.tagId) ?? []));
        }
        previousTag = part.kind === "tag";
      }
      return [card.id, searchKey([...fields, prompt].join("\0"))];
    }),
  );
}

export function searchCards(
  cards: Card[],
  index: Map<string, string>,
  query: string,
) {
  const terms = searchKey(query.trim()).split(/\s+/);
  if (!terms[0]) return cards;
  return cards.filter((card) =>
    terms.every((term) => index.get(card.id)?.includes(term)),
  );
}

// A saved card can introduce new tags before the next library reload.
export function includeTags(tags: Tag[], card: Card) {
  const known = new Map(tags.map((t) => [t.id, t]));
  for (const part of card.parts) {
    if (part.kind === "tag" && !known.has(part.tagId))
      known.set(part.tagId, {
        id: part.tagId,
        name: part.name,
        aliases: [],
        relations: [],
      });
  }
  return [...known.values()];
}

export function updateTag(tags: Tag[], saved: Tag) {
  const reverse = new Map(saved.relations.map((r) => [r.tagId, r.type]));
  return tags.map((tag) => {
    if (tag.id === saved.id) return saved;
    const type = reverse.get(tag.id);
    const relations = tag.relations.filter((r) => r.tagId !== saved.id);
    if (type) relations.push({ tagId: saved.id, type });
    return { ...tag, relations };
  });
}
