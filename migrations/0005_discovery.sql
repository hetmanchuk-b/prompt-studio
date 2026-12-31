ALTER TABLE cards ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1));
--> statement-breakpoint
CREATE TABLE card_aliases (
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  alias TEXT NOT NULL CHECK (length(trim(alias)) > 0),
  PRIMARY KEY (card_id, position),
  UNIQUE (card_id, alias)
) STRICT;
--> statement-breakpoint
CREATE TABLE tag_aliases (
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  alias TEXT NOT NULL CHECK (length(trim(alias)) > 0),
  PRIMARY KEY (tag_id, position),
  UNIQUE (tag_id, alias)
) STRICT;
--> statement-breakpoint
CREATE TABLE tag_relations (
  source_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('related', 'incompatible')),
  PRIMARY KEY (source_id, target_id),
  CHECK (source_id < target_id)
) STRICT;
--> statement-breakpoint
CREATE INDEX tag_relations_by_target ON tag_relations(target_id);
