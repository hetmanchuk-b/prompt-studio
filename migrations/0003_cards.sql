CREATE TABLE cards (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  description TEXT,
  notes TEXT,
  default_weight REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
--> statement-breakpoint
CREATE TABLE tags (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE CHECK (length(trim(name)) > 0)
) STRICT;
--> statement-breakpoint
CREATE TABLE card_parts (
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  tag_id TEXT REFERENCES tags(id) ON DELETE RESTRICT,
  literal TEXT,
  weight REAL,
  PRIMARY KEY (card_id, position),
  CHECK ((tag_id IS NULL) <> (literal IS NULL)),
  CHECK (tag_id IS NOT NULL OR weight IS NULL)
) STRICT;
--> statement-breakpoint
CREATE INDEX card_parts_by_tag ON card_parts(tag_id) WHERE tag_id IS NOT NULL;
--> statement-breakpoint
CREATE TABLE card_categories (
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  membership_order INTEGER NOT NULL CHECK (membership_order >= 0),
  position INTEGER NOT NULL CHECK (position >= 0),
  PRIMARY KEY (card_id, category_id),
  UNIQUE (category_id, position)
) STRICT;
