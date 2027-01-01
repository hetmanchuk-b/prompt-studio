export const catalogCategories = [0, 1, 3, 4, 5] as const;

export interface CatalogPreferences {
  categories: number[];
  minPosts: number | null;
  maxPosts: number | null;
  hidden: boolean;
  outdated: boolean;
  inLibrary: boolean;
  underscores: boolean;
  copyUnderscores: boolean;
}

export const defaultCatalogPreferences: CatalogPreferences = {
  categories: [...catalogCategories],
  minPosts: null,
  maxPosts: null,
  hidden: false,
  outdated: false,
  inLibrary: false,
  underscores: false,
  copyUnderscores: false,
};
