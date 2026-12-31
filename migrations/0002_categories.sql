CREATE TABLE categories (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description TEXT,
  icon TEXT,
  color TEXT,
  parent_id TEXT REFERENCES categories(id) ON DELETE RESTRICT,
  position INTEGER NOT NULL CHECK (position >= 0),
  CHECK (parent_id <> id)
) STRICT;
--> statement-breakpoint
CREATE INDEX categories_by_parent ON categories(parent_id, position);
