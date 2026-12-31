CREATE TABLE preferences (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light', 'system'))
);
--> statement-breakpoint
INSERT INTO preferences (id) VALUES (1);
