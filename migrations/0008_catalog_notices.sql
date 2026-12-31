CREATE TABLE catalog_source_notices (
  source_id INTEGER NOT NULL REFERENCES catalog_sources(id) ON DELETE RESTRICT,
  revision TEXT NOT NULL,
  notice TEXT NOT NULL,
  PRIMARY KEY (source_id, revision)
) STRICT, WITHOUT ROWID;
