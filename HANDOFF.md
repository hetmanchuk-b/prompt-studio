# Handoff

[Stage 2 · Catalog](docs/specs/02-catalog.md) specification published as `ad10cdd`. Published 2.1 (`80d92b1`), 2.2 (`b14d3d7`), 2.3 (`bb59e43`) and 2.4 (`2b6d2f5`). Increment 2.5 implemented and verified locally.

- S2-1 passed. The [package review](docs/specs/02-package.md) records both verified downloads, terms, schemas and 2,629 unresolved pairs. No implication source was found in the package. Confirm notices before redistribution.
- Migration 0007 and [catalog identity](docs/adr/006-catalog-identity.md) passed source, rename, collision and relationship checks. Two opens of a populated Stage 1 profile retained migration history, IDs, card parts, memberships, aliases, relations, preview bytes and Trash. A second profile remained empty.
- The 2.1 check passed lint, formatting, type checks, 52 tests, both builds and Windows launcher and Library Playwright checks. No real dataset was added to the checkout.
- S2-2 passed. Windows Playwright covered the Catalog view, one-click download with a simulated failure, tag-only and paired CSV selection, reload, discard and cancellation after 1 MiB. Reviewed the English file controls in the Catalog screenshot.
- Synthetic download streams exercised the pinned request, abort, size and SHA-256 checks, truncated, corrupt and unavailable second files, cleanup and recovery. Isolated API checks preserved the active catalog and Library. The live package was inspected in 2.1, not fetched through the new UI. Activation follows in 2.3.
- The 2.2 check passed lint, formatting, type checks, 63 tests, both builds and the Windows launcher and Library regression suite.
- S2-3 passed. [Validation and activation](docs/specs/02-validation.md) and [ADR-007](docs/adr/007-catalog-activation.md) describe the review and transaction boundary. Playwright covered preview counts, paging through 51 errors, cancellation, reload, repeated apply, retirement and blocking empty imports.
- Synthetic profile tests preserved IDs, personal overrides, aliases, links and cards across reimport and restart. Covered conflicting pairs, malformed input, cleanup, stale previews, rollback via a SQLite abort trigger, retry and package credits (migration 0008). No live package activation or forced process kill was exercised. Large-scale measurements remain in 2.8.
- The 2.3 check passed lint, formatting, type checks, 85 tests, both builds and Windows launcher, Library and Catalog Playwright checks.
- S2-4 passed. [Catalog search](docs/specs/02-search.md) covers canonical and alias matches, short and reordered terms, five ranking tiers, filters and stable pagination. Migration 0009 indexed a populated 2.3 fixture across two starts. An injected index failure rolled back the import and preserved the previous search results. See [ADR-008](docs/adr/008-catalog-search.md).
- The 2.4 check passed lint, formatting, type checks, 92 tests, both builds and Windows launcher, Library and Catalog Playwright checks. Browser coverage included retry, stale cursors, cancellation of obsolete searches and navigation across 102 results. Reviewed the search screenshot.
- The million-tag synthetic benchmark measured first-page API latency of 11.1 ms median and 95.4 ms p95 over 60 requests. Later pages and broad partial matches may take longer. Measure the full workflow in 2.8.
- S2-5 passed. [Catalog editing](docs/specs/02-discovery.md) supports offline creation, manual renaming, separate personal and imported aliases, hiding, linked card navigation and independent display and copy formats. Migration 0010 stores validated per-profile preferences.
- Isolated tests covered editing, rejected writes, rollback, restart and profile isolation. Playwright checked virtual rows and keyboard navigation, a failed save with retry, hide and unhide, imported aliases, settings after service restart and an unsaved draft across a linked Library card visit. Used a synthetic clipboard and a seeded card link. Creating links remains in 2.7.
- The 2.5 check passed lint, formatting, type checks, 97 tests, both builds and Windows launcher, Library and Catalog Playwright checks. Corrected the CSS layer order and verified the details pane screenshot.

[Stage 1 · Library](docs/specs/01-library.md) specification published as `3295d1a`. Published 1.1 (`a9d3b22`), 1.2 (`ae79660`), 1.3 (`7ab9f79`), 1.4 (`4eb30d2`), 1.5 (`9a4c1c8`), 1.6 (`e677f6c`) and 1.7 (`eb1607c`). Stage 1 is complete.

- S1-1 passed. A disposable Stage 0 profile retained its theme and original migration history across two upgrades. A second profile stayed empty.
- S1-2 passed. Nested ordering, moves, metadata and IDs survived restart. Invalid moves and a simulated write failure left both sibling groups intact. An iterative traversal handled 15,000 levels.
- S1-3 passed. Single tags, literal text and 36 tag occurrences interleaved with multiline text survived restart. A failed membership change rolled back card edits, new tags and category order.
- S1-4 passed. Weight inheritance, explicit overrides, reset and decimal steps preserved shared tag identity and independent card values.
- S1-5 passed in Playwright on a disposable Windows profile. Created and edited nested categories and shared cards, canceled edits, switched Grid/List and verified deduplication and persistence. A failed save kept the draft. Weight steps, reset and mixed part reordering passed.
- S1-6 passed. Playwright exercised selection, drop, synthetic paste, cancel, missing thumbnails, replacement and removal in an isolated profile. API tests covered PNG, JPEG, WebP, size limits, orientation, metadata removal, restart without the source, profile isolation and rollback. See [ADR-004](docs/adr/004-card-previews.md).
- The 1.4 check passed lint, formatting, type checks, 36 tests and both builds. Both BAT files and browser checks passed in a fresh directory with spaces using the frozen lockfile and cached dependencies including Sharp.
- S1-7 passed. Playwright checked every search field, Ukrainian aliases, note exclusion, category filtering, failed favorite writes, reload, recent ordering and tag management in both directions. Isolated API tests verified restart, invalid aliases, self-links, reverse duplicates, conflicting pairs and link removal.
- The 1.5 check passed lint, formatting, type checks, 39 tests, both builds and the Windows launcher suite. An in-memory 1.4 migration fixture retained card content, tag identity, timestamps and preview bytes.
- S1-8 passed. Playwright covered disjoint, range and filtered selection, text shortcuts, context actions, dragging, Ctrl+Drag, keyboard ordering, category reparenting and reload. A delayed rejected request blocked stale edits and retained selection. API tests covered independent category order, grouped rollback, membership replacement and independent preview copies.
- The 1.6 check passed lint, formatting, type checks, 42 tests, both builds and Windows launcher checks with temporary profiles. Reviewed selection and context menu screenshots.
- S1-9 passed. Playwright exercised detaching a membership, grouped Delete, both category choices, cancellation, branch recovery after a server restart and confirmed permanent deletion. API tests verified rollback, overlapping branches, shared cards and tags, preview retention, restored order after collisions and fallback when a parent was purged. See [ADR-005](docs/adr/005-trash.md).
- S1-10 passed. Lint, formatting, type checks, 48 tests and both builds passed. The offline Playwright flow passed in the checkout and in a fresh Windows copy installed from the frozen lockfile using cached packages. Both BAT launchers ran from paths with spaces. Profile isolation, migrations, blocked external requests and unchanged checkout and production snapshots were verified.
- The first clean-copy run timed out during shutdown. Reproduced a shutdown delay with an idle TCP connection and added a regression test. The launcher now closes connections still waiting for their first HTTP request on shutdown. Both reruns released the port and reopened the same isolated profile. No outstanding check failures.
- Windows launcher checks passed with the compiled library API. A foreign origin could not create a category. A category and card survived restart without appearing in launcher output or the checkout.

[Stage 0](docs/specs/00-foundation.md) · Windows x64. Published 0.1 (`0ce82b8`), 0.2 (`2c0e948`) and 0.3 (`a7c24c0`) on main.

- S0-1 passed. With Node.js 24.24.0 and pnpm 11.25.0, dependencies installed from the frozen lockfile with strict peers in a fresh directory using cached packages. Lint, formatting, type checks, tests and both builds passed. The compiled Fastify health route responded in process.
- S0-2 passed in the checkout. Git excluded synthetic private paths and kept migration, configuration example and lockfile paths eligible. This test skips in copies without Git metadata.
- S0-8 passed. The bundled better-sqlite3 binary ran a Drizzle migration and FTS5 query in a disposable database. See [ADR-002](docs/adr/002-runtime.md) for versions and the native build workaround.

- S0-3 passed. All three themes survived server restarts with a stable migration count. Invalid requests preserved the saved choice. The compiled server also reopened a temporary profile with System selected.
- S0-4 passed. Isolated profiles started with Dark. Invalid roots, checkout junctions, blocked paths, linked files, corrupt databases and read-only storage failed without fallback.

- S0-5 passed. Both BAT launchers ran from paths with spaces. Playwright blocked off-origin requests, changed themes and restored System after restarting the server. Installation used cached packages.
- S0-6 passed with a simulated browser handoff. Loopback, Host and Origin checks, same-profile reuse, conflicts and a forwarding listener were exercised. An isolated Windows Ctrl+C signal released the compiled server port and database. The browser command was captured without opening the owner's default browser.
- S0-7 passed. Production and checkout snapshots were unchanged. Launcher output contained no test profile path or theme value.
- S0-9 passed. Playwright verified fixed and system themes, load retry and failed saves. Render tests substituted the English catalog.

Next action: review 2.5 with the owner before starting 2.6 (recommendations and relationships).
