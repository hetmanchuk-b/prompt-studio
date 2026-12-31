CREATE TABLE trash_entries (
 id TEXT PRIMARY KEY NOT NULL,
 title TEXT NOT NULL,
 deleted_at TEXT NOT NULL,
 categories TEXT NOT NULL CHECK(json_valid(categories))
) STRICT;
--> statement-breakpoint
CREATE TABLE trash_cards (
 card_id TEXT PRIMARY KEY NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
 entry_id TEXT NOT NULL REFERENCES trash_entries(id) ON DELETE RESTRICT
) STRICT;
--> statement-breakpoint
CREATE INDEX trash_cards_by_entry ON trash_cards(entry_id);
--> statement-breakpoint
CREATE TABLE suspended_memberships (
 card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
 category_id TEXT NOT NULL,
 membership_order INTEGER NOT NULL,
 position INTEGER NOT NULL,
 PRIMARY KEY(card_id,category_id)
) STRICT;
--> statement-breakpoint
CREATE INDEX suspended_by_category ON suspended_memberships(category_id);
--> statement-breakpoint
CREATE VIEW active_cards AS SELECT * FROM cards WHERE id NOT IN (SELECT card_id FROM trash_cards);
