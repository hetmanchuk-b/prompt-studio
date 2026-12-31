export interface TextPart {
  kind: "text";
  text: string;
}

export interface TagPart {
  kind: "tag";
  tagId: string;
  name: string;
  weight: number | null;
  effectiveWeight: number;
}

export type PartInput =
  | TextPart
  | ({
      kind: "tag";
      weight?: number | null;
    } & ({ tagId: string; name?: string } | { name: string; tagId?: string }));

export interface Card {
  favorite: boolean;
  aliases: string[];
  previewId: string | null;
  id: string;
  title: string;
  description: string | null;
  notes: string | null;
  defaultWeight: number | null;
  categoryIds: string[];
  categoryPositions: Record<string, number>;
  parts: (TextPart | TagPart)[];
  createdAt: string;
  updatedAt: string;
}

export interface NewCard {
  favorite?: boolean;
  aliases?: string[];
  preview?: string | null;
  title: string;
  parts: PartInput[];
  description?: string | null;
  notes?: string | null;
  defaultWeight?: number | null;
  categoryIds?: string[];
}

export type CardPatch = Partial<NewCard>;
