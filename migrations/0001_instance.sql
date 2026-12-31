CREATE TABLE local_instance (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  secret BLOB NOT NULL
);
--> statement-breakpoint
INSERT INTO local_instance (id, secret) VALUES (1, randomblob(32));
