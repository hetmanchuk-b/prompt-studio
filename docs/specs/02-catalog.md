# Stage 2 · Catalog

Product decisions agreed. Increments 2.1–2.8 verified locally. Covers [LIB-3](../requirements.md) under [DATA-1 and DATA-2](../privacy.md).

Give a new user a searchable Danbooru catalog without manual data entry. Offer an optional download, local CSV import and manual tag creation. Keep Catalog separate from Library. Only an explicit user action creates personal cards. Search, recommendations and editing work offline after import.

- [Package review](02-package.md) records the verified revision, usage terms and CSV mapping.
- [ADR-006](../adr/006-catalog-identity.md) defines catalog identity and ownership.
- [Sources and updates](02-import.md) defines the two-file package, identity, validation and recovery.
- [Catalog experience](02-discovery.md) defines search, recommendations and transfer into Library.
- [Workflow measurements](02-workflow.md) cover two large imports, restart, offline use and isolation.
- [Library identity](../adr/003-library-identity.md) defines the shared tags and card occurrences that must survive updates.

## Increments and acceptance cases

Implement and verify one increment at a time. Use synthetic fixtures and isolated temporary profiles for tests. Record evidence and unresolved issues in the [handoff](../../HANDOFF.md).

### 2.1 · Source review, identity and migrations

- S2-1: Document both real file layouts, revision, usage terms and recommendation semantics before implementing their adapters. Record any limitations. Upgrade a populated Stage 1 fixture twice. Verify stable IDs, card content, aliases, relations, previews, memberships and Trash. A separate profile stays empty.

### 2.2 · Download and local import

- S2-2: Start the recommended package with one action. Exercise local import offline with a tag file alone and with its companion. Show progress, cancel mid-stream and simulate a failed second file. Verify the active catalog stays intact and no personal cards are created.

### 2.3 · Validation and reimport

- S2-3: Preview a mixed file and check exact counts for new, updated, unchanged, duplicate, rejected and outdated records. Cancel once, then apply. Repeat the same import twice without increasing tag, alias or relation counts. Change source metadata, omit a tag and interrupt activation. Verify manual edits, links and the last successful version after restart.

### 2.4 · Search and ranking

- S2-4: Check canonical names, imported and custom aliases, case, spaces, underscores, partial words and reversed terms. Verify ranking, ties, filters, empty results and stable pagination without skipped or repeated rows.

### 2.5 · Catalog interface

- S2-5: Create a tag in an empty offline profile. Edit its optional description and aliases, hide it, find it in Hidden and unhide it. Verify saved filter and display preferences after restart. Switching display format leaves the stored name and existing prompts unchanged.

### 2.6 · Recommendations and relations

- S2-6: Check ranked suggestions against known pair data. Reject unknown endpoints and self-pairs. Verify missing-data behavior and distinguish statistics from personal relations. If a verified implication source exists, check directionality. Otherwise record the missing source and omit implication results.

### 2.7 · Library integration

- S2-7: Select five tags and create five individual cards, then one ordered preset. Verify exact tag identity, editable occurrences, category assignment, repeat-add handling and cancellation. Reimport the catalog and verify the saved cards still work offline.

### 2.8 · Performance and end-to-end review

- S2-8: Import a large synthetic catalog twice on Windows, restart and run the complete offline flow in Playwright. Measure import time, memory, disk use and search latency. Verify profile isolation, rollback, checkout privacy and Stage 1 regression tests.

## Boundaries

Exclude tag translation, bulk Wiki descriptions, catalog image downloads, automatic prompt changes, AI services and background synchronization. Defer workflow-specific output formatting, prompt insertion and personal usage statistics to later stages. Stage 3 covers the resizable workspace.
