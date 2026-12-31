export interface Category {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  parentId: string | null;
  position: number;
}

export type CategoryPatch = Partial<Omit<Category, "id">>;
export type NewCategory = CategoryPatch & Pick<Category, "name">;
