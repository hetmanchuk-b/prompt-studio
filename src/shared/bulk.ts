type Selection = { ids: string[] };

export type BulkAction = Selection &
  (
    | {
        action: "move";
        categoryId: string;
        sourceId?: string;
        sourceIds?: string[];
      }
    | { action: "add"; categoryId: string }
    | { action: "favorite"; favorite: boolean }
    | { action: "duplicate"; suffix: string }
    | { action: "reorder"; categoryId: string; position: number }
  );
