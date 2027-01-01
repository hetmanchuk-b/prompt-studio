import type Database from "better-sqlite3";
import type { CatalogRecommendations } from "../shared/catalog-tag.js";

export function catalogRecommendations(db: Database.Database) {
  const available = db
    .prepare<[number], number>(
      `
    SELECT t.source_id FROM catalog_tags t JOIN catalog_sources s ON s.id=t.source_id
    WHERE t.tag_key=? AND t.outdated=0 AND s.pairs_revision=s.revision
  `,
    )
    .pluck();

  // An unordered pair is stored once. Each branch uses its own leading-key index.
  const ranked = db.prepare<
    [{ key: number; source: number; posts: number | null }],
    CatalogRecommendations["items"][number]
  >(`
    WITH neighbors(other,frequency) AS (
      SELECT tag_b,pair_count FROM catalog_pairs WHERE tag_a=@key AND source_id=@source
      UNION ALL
      SELECT tag_a,pair_count FROM catalog_pairs WHERE tag_b=@key AND source_id=@source
    )
    SELECT t.id,t.name,n.frequency pairCount,
      CASE WHEN @posts>=n.frequency AND t.post_count>=n.frequency
        THEN n.frequency / sqrt(1.0 * @posts * t.post_count)
      END score
    FROM neighbors n JOIN catalog_tags t ON t.tag_key=n.other AND t.source_id=@source
    LEFT JOIN catalog_personal p ON p.tag_key=t.tag_key
    WHERE t.tag_key<>@key AND t.outdated=0 AND coalesce(p.hidden,0)=0
    ORDER BY score DESC NULLS LAST,pairCount DESC,t.name,t.id LIMIT 20
  `);

  return (key: number, posts: number | null): CatalogRecommendations => {
    const source = available.get(key);
    if (source === undefined) return { available: false, items: [] };
    return { available: true, items: ranked.all({ key, source, posts }) };
  };
}
