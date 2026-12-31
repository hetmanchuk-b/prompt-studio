# Catalog sources and updates

Part of [Stage 2](02-catalog.md) · LIB-3.

## Recommended package

Offer **Download catalog** for [newtextdoc1111/danbooru-tag-csv on Hugging Face](https://huggingface.co/datasets/newtextdoc1111/danbooru-tag-csv/tree/main). Present both files as one optional package. Estimated download sizes are planning figures and may change.

| File                             | Expected content                                  | Approximate size |
| -------------------------------- | ------------------------------------------------- | ---------------: |
| `danbooru_tags.csv`              | Names, source categories, post counts and aliases |          1.57 MB |
| `danbooru_tags_cooccurrence.csv` | Statistics for tag recommendations                |           103 MB |

Show the source, revision and total download size (about 105 MB) before starting. Follow the [verified package mapping and usage terms](02-package.md). This is a filtered snapshot. Keep real datasets out of the repository and test fixtures.

Download both files from the same revision through the local service only on explicit request. No startup checks, automatic downloads, uploads of personal data or remote search. Keep the two existing launchers. A fresh installation remains usable offline.

**Import from file** accepts a compatible local CSV and an optional matching statistics file. Explain the supported layout and show a synthetic example. A tag-only import works without recommendations. **Create tag** works even without a dataset.

## Transfer boundary (2.2)

Keep one pending transfer per running service. Stage tags first, then optional statistics. Track combined bytes, enforce file order and check the exact header (UTF-8, optional BOM, LF or CRLF). Local files use bounded chunks up to 1 MiB and a 2 GiB limit per file. Send only contents and byte counts to the local service. The recommended package also requires both pinned sizes and digests.

A staged transfer is pending review. Reloading the page shows its status. Discard interrupted local transfers before selecting files again. Cancellation, failure and service shutdown clear temporary contents. Recover abandoned files from terminated processes without disrupting a second launcher. Continue to [validation and activation](02-validation.md) only on request.

## Identity and ownership

Keep catalog records in separate SQLite tables in the private profile. Give each a stable internal ID. Match by source and stable external ID where available, otherwise by source and exact canonical name. Search normalization must never silently merge distinct records. Report ambiguous matches and preserve existing links.

- Source data includes canonical name, source category, post count, imported aliases, source revision and availability. Store source relationships separately from user relationships.
- User data includes manual tags, custom aliases, optional display name, description, notes, hidden state and personal relationships. Keep user changes independent of imported values. Descriptions are optional and low priority.
- Link catalog records to [personal tags](01-cards.md#shared-tags) by stable identity. Preserve existing shared tag names, card text, category order and per-occurrence weights. Do not populate Library or its tag manager with every imported row.

## Import lifecycle

1. Stream data into temporary profile storage. Show progress and allow cancellation. Validate fields and references before activation. Report rejected rows with row numbers and reasons. Count identical duplicates separately and flag conflicting definitions.
2. Show a preview with input totals and separate counts for new, updated, unchanged, duplicate, rejected and outdated records. Report recommendation coverage and rejected pairs separately. A user may apply valid rows after reviewing the report or cancel.
3. On confirmation, activate the validated data and matching indexes atomically. A missing required file, incompatible schema, unreadable input, storage failure or interrupted update must leave the prior version usable. Clean up abandoned temporary data on recovery.
4. Update source-owned fields only. Mark missing entries outdated only for a complete replacement of the same source. A partial import cannot retire unrelated tags. Never infer removal from rejected rows. Keep outdated records accessible to existing cards and restore their status if they reappear. Never pair a new catalog with unverified statistics from another revision.

## Privacy and future transfer

Follow the [profile and archive rules](../privacy.md). Keep downloads, indexes, staging and reports outside the checkout. Keep local paths, prompts and raw private rows out of logs. Settings carry display and filter preferences. Library transfers preserve manual tags, user edits, relations, source identifiers and enough canonical data to resolve linked cards offline. Full Backup also preserves the active catalog and recommendation data subject to verified source terms. Rebuild derived indexes and exclude download caches.
