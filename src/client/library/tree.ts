import type { Category } from "../../shared/category.js";
import type { Card } from "../../shared/card.js";

export function categoryChoices(categories: Category[]) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const c of categories) {
    if (seen.has(c.name)) duplicates.add(c.name);
    seen.add(c.name);
  }
  return categories.map((category) => {
    if (!duplicates.has(category.name)) return category;
    const path = [category.name];
    let parent = category.parentId;
    while (parent) {
      const item = byId.get(parent);
      if (!item) break;
      path.push(item.name);
      parent = item.parentId;
    }
    return { ...category, name: path.reverse().join(" / ") };
  });
}

// The API returns parents before their descendants.
export function branchIds(categories: Category[], root: string) {
  const ids = new Set([root]);
  for (const category of categories)
    if (category.parentId && ids.has(category.parentId)) ids.add(category.id);
  return ids;
}

export function visibleRows(categories: Category[], collapsed: Set<string>) {
  const depths = new Map<string, number>();
  const parents = new Set(categories.map((c) => c.parentId));
  const rows = [];
  for (const category of categories) {
    const parent = category.parentId;
    if (parent && (collapsed.has(parent) || !depths.has(parent))) continue;
    const depth = parent ? depths.get(parent)! + 1 : 0;
    depths.set(category.id, depth);
    rows.push({ category, depth, hasChildren: parents.has(category.id) });
  }
  return rows;
}

export function filterCards(
  cards: Card[],
  categories: Category[],
  active: string,
  include: boolean,
) {
  if (active === "all") return cards;
  if (active === "favorites") return cards.filter((card) => card.favorite);
  if (active === "recent")
    return [...cards].sort(
      (a, b) =>
        b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id),
    );
  if (active === "uncategorized")
    return cards.filter((c) => !c.categoryIds.length);
  const ids = include ? branchIds(categories, active) : new Set([active]);
  const visible = cards.filter((card) =>
    card.categoryIds.some((id) => ids.has(id)),
  );
  // Keep direct members first, followed by descendant-only matches.
  const rank = (card: Card) =>
    card.categoryPositions[active] ?? Number.MAX_SAFE_INTEGER;
  return visible.sort((a, b) => rank(a) - rank(b));
}
