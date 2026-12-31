import type Database from "better-sqlite3";
import { toUSVString } from "node:util";

type Identity =
  | { sourceId: number; name: string; externalId?: string }
  | { sourceId: null; name: string; externalId?: never };

type Resolution =
  | { kind: "new" }
  | { kind: "match"; id: string }
  | { kind: "conflict"; occupiedBy: string };

function validate(value: string) {
  if (!value.trim() || value.includes("\0") || toUSVString(value) !== value)
    throw new Error("Invalid catalog identity.");
}

// Resolve against the active catalog without allocating IDs during preview.
export function catalogIdentity(db: Database.Database) {
  const byName = db.prepare<[number | null, string], { id: string }>(
    "SELECT id FROM catalog_tags WHERE source_id IS ? AND name = ?",
  );
  const byExternal = db.prepare<[number, string], { id: string }>(
    "SELECT id FROM catalog_tags WHERE source_id = ? AND external_id = ?",
  );
  return ({ sourceId, name, externalId }: Identity): Resolution => {
    validate(name);
    const named = byName.get(sourceId, name);
    if (externalId === undefined)
      return named ? { kind: "match", id: named.id } : { kind: "new" };

    validate(externalId);
    const known = byExternal.get(sourceId, externalId);
    if (named && named.id !== known?.id)
      return { kind: "conflict", occupiedBy: named.id };
    return known ? { kind: "match", id: known.id } : { kind: "new" };
  };
}
