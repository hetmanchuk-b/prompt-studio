import type { Card } from "./card.js";
import type { Category } from "./category.js";
export interface TrashEntry {
  id: string;
  kind: "card" | "category";
  title: string;
  deletedAt: string;
  cardCount: number;
  categoryCount: number;
  previewId: string | null;
}
export interface LibrarySnapshot {
  cards: Card[];
  categories: Category[];
  trash: TrashEntry[];
}
