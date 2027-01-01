import type Database from "better-sqlite3";

export function normalizeSearch(value: string) {
  return value
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\s_]+/gu, " ")
    .trim();
}

// A trigram normally cannot represent a one- or two-character term.
// Delimit code points so even a single character occupies one full trigram.
export function trigrams(text: string) {
  return "\x01" + text.replace(/./gsu, "$&\x01");
}

// Called inside the import transaction, or before reading older profiles.
export function refreshCatalogIndex(db: Database.Database) {
  if (!db.prepare("SELECT 1 FROM catalog_search_pending LIMIT 1").get()) return;
  db.function("search_normalize", { deterministic: true }, normalizeSearch);
  db.function("search_trigrams", { deterministic: true }, trigrams);
  db.exec(`
    DELETE FROM catalog_terms WHERE rowid IN (SELECT tag_key FROM catalog_search_pending);
    DELETE FROM catalog_documents WHERE tag_key IN (SELECT tag_key FROM catalog_search_pending);
    DELETE FROM catalog_alias_lookup WHERE tag_key IN (SELECT tag_key FROM catalog_search_pending);
    INSERT OR IGNORE INTO catalog_alias_lookup(tag_key,spelling)
      SELECT tag_key,search_normalize(alias) FROM catalog_aliases
      WHERE tag_key IN (SELECT tag_key FROM catalog_search_pending);
    INSERT INTO catalog_documents(tag_key,canonical,aliases)
      SELECT t.tag_key, search_normalize(t.name),
        char(10) || coalesce((SELECT group_concat(spelling,char(10))
          FROM catalog_alias_lookup WHERE tag_key=t.tag_key),'') || char(10)
      FROM catalog_search_pending p JOIN catalog_tags t USING(tag_key);
    INSERT INTO catalog_terms(rowid,terms)
      SELECT tag_key,search_trigrams(canonical || aliases)
      FROM catalog_documents WHERE tag_key IN (SELECT tag_key FROM catalog_search_pending);
    DELETE FROM catalog_search_pending;
    UPDATE catalog_search_version SET version=version+1;
  `);
}
