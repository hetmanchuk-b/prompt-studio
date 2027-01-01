# 008 · Catalog search

Use a contentless SQLite FTS5 trigram index keyed by the local tag key. Ordinary trigrams cannot find terms shorter than three characters. Separate Unicode code points with a marker, including both ends. Even one character now occupies a trigram. This increases index size and avoids an unindexed substring scan for short fragments. Quote each literal term and intersect the results. Normalized names and newline-delimited aliases supply [ranking](../specs/02-search.md) without changing canonical storage.

For very broad first pages, use B-tree lookups to rule out exact names and aliases and determine whether a canonical prefix exists. Inspect at most 1,024 tags in popularity and tie-break order. Return early only if the best possible tier fills the page plus one continuation row after filtering. Otherwise rank the FTS candidates. Later pages seek past the last rank, count, name and stable ID. Bind cursors to the filters and index version.

Migration 0009 queues existing keys. SQLite triggers queue changes to tags, aliases and personal metadata. Refresh derived rows and increment the index version inside catalog activation. Drain pending keys on profile open and before search for edits from other writers. The main profile connection uses a 32 MiB SQLite page cache target. Only the profile stores search data.
