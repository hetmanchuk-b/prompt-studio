CREATE TABLE catalog_sources (
  id INTEGER PRIMARY KEY,
  source_key TEXT NOT NULL UNIQUE CHECK (length(trim(source_key)) > 0),
  revision TEXT NOT NULL CHECK (length(trim(revision)) > 0),
  pairs_revision TEXT CHECK (pairs_revision IS NULL OR pairs_revision = revision)
) STRICT;
--> statement-breakpoint
CREATE TABLE catalog_tags (
  tag_key INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE CHECK (length(trim(id)) > 0),
  source_id INTEGER REFERENCES catalog_sources(id) ON DELETE RESTRICT,
  external_id TEXT CHECK (external_id IS NULL OR length(trim(external_id)) > 0),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  category INTEGER NOT NULL CHECK (category IN (0,1,3,4,5)),
  post_count INTEGER CHECK (post_count IS NULL OR post_count >= 0),
  outdated INTEGER NOT NULL DEFAULT 0 CHECK (outdated IN (0,1)),
  CHECK (source_id IS NOT NULL OR (external_id IS NULL AND outdated = 0)),
  UNIQUE (source_id, name),
  UNIQUE (source_id, tag_key)
) STRICT;
--> statement-breakpoint
CREATE UNIQUE INDEX catalog_external_id ON catalog_tags(source_id, external_id) WHERE external_id IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX catalog_manual_name ON catalog_tags(name) WHERE source_id IS NULL;
--> statement-breakpoint
CREATE TABLE catalog_personal (
  tag_key INTEGER PRIMARY KEY REFERENCES catalog_tags(tag_key) ON DELETE RESTRICT,
  display_name TEXT,
  description TEXT,
  notes TEXT,
  hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0,1)),
  library_tag_id TEXT REFERENCES tags(id) ON DELETE RESTRICT
) STRICT;
--> statement-breakpoint
CREATE INDEX catalog_library_links ON catalog_personal(library_tag_id) WHERE library_tag_id IS NOT NULL;
--> statement-breakpoint
CREATE TABLE catalog_aliases (
  tag_key INTEGER NOT NULL REFERENCES catalog_tags(tag_key) ON DELETE RESTRICT,
  origin TEXT NOT NULL CHECK (origin IN ('source','user')),
  position INTEGER NOT NULL CHECK (position >= 0),
  alias TEXT NOT NULL CHECK (length(trim(alias)) > 0),
  PRIMARY KEY (tag_key,origin,position),
  UNIQUE (tag_key,origin,alias)
) STRICT, WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE catalog_pairs (
  source_id INTEGER NOT NULL,
  tag_a INTEGER NOT NULL,
  tag_b INTEGER NOT NULL,
  pair_count INTEGER NOT NULL CHECK (pair_count > 0),
  PRIMARY KEY (tag_a,tag_b),
  CHECK (tag_a < tag_b),
  FOREIGN KEY (source_id,tag_a) REFERENCES catalog_tags(source_id,tag_key),
  FOREIGN KEY (source_id,tag_b) REFERENCES catalog_tags(source_id,tag_key)
) STRICT, WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX catalog_pairs_reverse ON catalog_pairs(tag_b,tag_a);
--> statement-breakpoint
CREATE TABLE catalog_implications (
  source_id INTEGER NOT NULL,
  antecedent INTEGER NOT NULL,
  consequent INTEGER NOT NULL,
  PRIMARY KEY (antecedent,consequent),
  CHECK (antecedent <> consequent),
  FOREIGN KEY (source_id,antecedent) REFERENCES catalog_tags(source_id,tag_key),
  FOREIGN KEY (source_id,consequent) REFERENCES catalog_tags(source_id,tag_key)
) STRICT, WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE catalog_user_relations (
  tag_a INTEGER NOT NULL REFERENCES catalog_tags(tag_key) ON DELETE RESTRICT,
  tag_b INTEGER NOT NULL REFERENCES catalog_tags(tag_key) ON DELETE RESTRICT,
  type TEXT NOT NULL CHECK (type IN ('related','incompatible')),
  PRIMARY KEY (tag_a,tag_b),
  CHECK (tag_a < tag_b)
) STRICT, WITHOUT ROWID;
