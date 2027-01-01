export interface CatalogSearch {
  query?: string;
  categories?: number[];
  minPosts?: number;
  maxPosts?: number;
  hidden?: boolean;
  outdated?: boolean;
  inLibrary?: boolean;
  limit?: number;
  cursor?: string;
}

export interface CatalogHit {
  id: string;
  name: string;
  category: number;
  postCount: number | null;
  displayName: string | null;
  hidden: boolean;
  outdated: boolean;
  inLibrary: boolean;
  source: string | null;
  match: "exact" | "alias" | "prefix" | "word" | "partial" | "browse";
}

export interface CatalogPage {
  items: CatalogHit[];
  next: string | null;
}
