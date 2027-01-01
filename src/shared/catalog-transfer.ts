import type { NewCard } from "./card.js";

export interface TransferTag {
  id: string;
  name: string;
  canonicalName: string;
  source: string | null;
  cards: { id: string; title: string }[];
}

export type TransferInput = {
  tags: (Pick<TransferTag, "id" | "name"> & { cardIds: string[] })[];
  allowDuplicates: boolean;
} & (
  { categoryIds: string[] } | { preset: NewCard; origins: (string | null)[] }
);
