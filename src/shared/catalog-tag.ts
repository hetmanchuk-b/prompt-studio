import type { CatalogHit } from "./catalog-search.js";

export interface CatalogTag extends Omit<CatalogHit, "match"> {
  description: string | null;
  notes: string | null;
  aliases: string[];
  sourceAliases: string[];
  cards: { id: string; title: string }[];
  relations: { id: string; name: string; type: "related" | "incompatible" }[];
}

export interface CatalogRecommendations {
  available: boolean;
  items: {
    id: string;
    name: string;
    pairCount: number;
    score: number | null;
  }[];
}

export type CatalogTagPatch = Partial<
  Pick<
    CatalogTag,
    | "name"
    | "category"
    | "displayName"
    | "description"
    | "notes"
    | "aliases"
    | "hidden"
  >
>;
export type NewCatalogTag = Pick<CatalogTag, "name" | "category"> &
  CatalogTagPatch;
