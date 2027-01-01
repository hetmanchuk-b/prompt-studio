CREATE TABLE catalog_documents (
  tag_key INTEGER PRIMARY KEY,
  canonical TEXT NOT NULL,
  aliases TEXT NOT NULL
) STRICT;
--> statement-breakpoint
CREATE INDEX catalog_name_lookup ON catalog_documents(canonical);
--> statement-breakpoint
CREATE TABLE catalog_alias_lookup (
  tag_key INTEGER NOT NULL,
  spelling TEXT NOT NULL,
  PRIMARY KEY(tag_key,spelling)
) STRICT, WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX catalog_alias_spelling ON catalog_alias_lookup(spelling);
--> statement-breakpoint
CREATE VIRTUAL TABLE catalog_terms USING fts5(
  terms, tokenize='trigram case_sensitive 1', content='', contentless_delete=1
);
--> statement-breakpoint
CREATE INDEX catalog_browse ON catalog_tags(outdated, -coalesce(post_count,-1), name, id);
--> statement-breakpoint
CREATE TABLE catalog_search_pending (tag_key INTEGER PRIMARY KEY) STRICT;
--> statement-breakpoint
CREATE TABLE catalog_search_version (version INTEGER NOT NULL) STRICT;
--> statement-breakpoint
INSERT INTO catalog_search_version VALUES (0);
--> statement-breakpoint
INSERT INTO catalog_search_pending SELECT tag_key FROM catalog_tags;
--> statement-breakpoint
CREATE TRIGGER search_tags_insert AFTER INSERT ON catalog_tags
BEGIN
  INSERT INTO catalog_search_pending VALUES (NEW.tag_key) ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER search_tags_update AFTER UPDATE ON catalog_tags
BEGIN
  INSERT INTO catalog_search_pending VALUES (OLD.tag_key) ON CONFLICT DO NOTHING;
  INSERT INTO catalog_search_pending VALUES (NEW.tag_key) ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER search_tags_delete AFTER DELETE ON catalog_tags
BEGIN
  INSERT INTO catalog_search_pending VALUES (OLD.tag_key) ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER search_aliases_insert AFTER INSERT ON catalog_aliases
BEGIN
  INSERT INTO catalog_search_pending VALUES (NEW.tag_key) ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER search_aliases_update AFTER UPDATE ON catalog_aliases
BEGIN
  INSERT INTO catalog_search_pending VALUES (OLD.tag_key) ON CONFLICT DO NOTHING;
  INSERT INTO catalog_search_pending VALUES (NEW.tag_key) ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER search_aliases_delete AFTER DELETE ON catalog_aliases
BEGIN
  INSERT INTO catalog_search_pending VALUES (OLD.tag_key) ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER search_personal_insert AFTER INSERT ON catalog_personal
BEGIN
  INSERT INTO catalog_search_pending VALUES (NEW.tag_key) ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER search_personal_update AFTER UPDATE ON catalog_personal
BEGIN
  INSERT INTO catalog_search_pending VALUES (OLD.tag_key) ON CONFLICT DO NOTHING;
  INSERT INTO catalog_search_pending VALUES (NEW.tag_key) ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER search_personal_delete AFTER DELETE ON catalog_personal
BEGIN
  INSERT INTO catalog_search_pending VALUES (OLD.tag_key) ON CONFLICT DO NOTHING;
END;
