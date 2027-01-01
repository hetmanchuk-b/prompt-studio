# Catalog experience

Part of [Stage 2](02-catalog.md) · LIB-3.

## Browse and edit

Place **Catalog** alongside **Library**. Use a compact virtualized list with search, filters and a collapsible details pane. Keep English UI strings in the existing message catalog. Do not provide tag translations or language-specific translation fields.

Show all source types by default. Let users filter General, Artist, Copyright, Character and Meta independently, filter by post count and remember their choices. Keep source types independent of personal categories. Provide In Library, Hidden and Outdated filters. Omit hidden and outdated tags from ordinary suggestions. Hiding a tag must not change existing cards.

Store the exact original name, for example `blue_eyes`. Display `blue eyes` by default and provide an underscore switch. Let the user choose the format for **Copy tag**. Changing presentation must never rewrite a stored tag or prompt.

Details show the canonical name, type, post count when known, source, status, aliases, optional user description and notes, links to personal cards and available relationships. Allow users to create custom tags, edit personal fields, hide or unhide a tag and open linked cards. Distinguish source aliases from editable custom aliases.

### Editing and preferences (2.5)

Manual tags use a separate namespace and default to General. Preserve exact spelling after trimming the name. Reject duplicate manual names. Only manual tags allow changing the canonical name and type. Personal edits to any tag cover its display name, description, notes and custom aliases. Each alias occupies one line. Keep imported aliases read-only. Hiding and renaming never modify Library tags or card content.

Remember the selected categories, post count range, Library, Hidden and Outdated filters and the two underscore switches per profile. Both switches default to spaces. Copy from the canonical name independently of the display label. Clear search and filters without resetting the format switches. Search text, selection and open drafts are transient.

Keep server pages bounded and render a window of visible rows with keyboard navigation. Open linked active cards in the Library editor. Show existing personal relationships. Recommendation ranking and relationship controls follow in 2.6, creation of Library links in 2.7.

## Search

Match names and aliases case-insensitively. Treat spaces and underscores alike. All query terms must match, in any order, including partial words. For example, `blue_eyes`, `blue eyes`, `eyes blue` and `blu ey` should find the same tag.

Rank exact canonical matches first, then exact aliases, name prefixes, whole-word matches and partial matches. Break ties by descending post count, then canonical name and stable ID. Keep an exact match ahead of a more popular partial match. Defer typo correction. See the [search contract and measurements](02-search.md).

Use server-side indexed SQLite search with bounded result pages. Evaluate FTS5 and supplementary indexes against all required match types. Avoid loading the full catalog into React. Start with 100 results per page and 100–150 ms input debounce. Benchmark one million synthetic tags. Target typical local search responses within 100 ms excluding debounce. Report the hardware, query mix, median and 95th percentile. These are design targets pending measurement.

## Recommendations

Show ranked tags that frequently occur with the selected tag using the local companion dataset. Explain the statistical basis and keep scores distinct from post counts. Do not call co-occurrence a probability unless the source defines it that way. Suppress duplicate suggestions, the selected tag and unresolved endpoints. Show a clear empty state when statistics are unavailable.

Keep **Related** and **Incompatible** as the symmetric personal relationships defined in [Stage 1](01-cards.md#shared-tags). **Implies** is directional, from a specific tag to a broader one. Import and display it only if a compatible verified source exists. Never derive implications from co-occurrence. Suggestions and relationships do not insert, remove or replace prompt content automatically.

### Ranking and personal links (2.6)

Read both directions of the current source's statistics. Exclude hidden and outdated candidates. For a manual or outdated selection, or a source without matching statistics, explain that data is unavailable. Distinguish this from a valid package with no eligible neighbors.

Rank by joint count divided by the geometric mean of the two post counts. This reduces the advantage of very common tags observed in the [package review](02-package.md). Show the raw count separately. If either post count is missing, zero or less than the joint count, leave the score unavailable and place that pair after scored results. Break ties by descending joint count, canonical name and stable ID. Return at most 20 results.

Keep personal links in their own section, including when a linked tag also appears in the statistics. Allow opening either endpoint, searching for an active target, adding a single symmetric pair across catalog sources and removing it from either end. Reject self-links, missing tags, duplicates and conflicting types. An incompatible link is advisory. Preserve the statistical record and all Library data. There is no verified implication source for this increment.

## Add to Library

Support single selection and ordered multiple selection. Show the selected order and allow review before saving.

- **Create separate cards** creates one independent single-tag card per selected tag.
- **Create preset** opens one editable universal card with the selected tags in order. Allow title, literal text, weights and categories through the existing editor.

Reuse exact shared tag identities. If a tag already has personal cards, offer **Open in Library** and make intentional duplication explicit. Show all linked cards where relevant. Do not merge tags solely because their display names or aliases match. Canceling leaves Library unchanged. Save a batch atomically.

Keep selection order across searches and result pages. Review current names and active cards without writing to Library. Prefer a linked Library ID even after a rename, otherwise reuse the exact canonical name or create a shared tag on save. Require explicit confirmation for existing cards or repeated names in a separate batch. Apply the chosen category to each separate card. In the preset editor keep identity through reordering and weight changes. Removed or renamed occurrences do not establish links to their original catalog tags. Reject stale names and recheck duplicates at save time. Confirmation applies only to the active cards reviewed for each tag.
