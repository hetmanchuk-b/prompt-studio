# Stage 1 · Library

Design approved. Increments 1.1–1.7 implemented. Covers [LIB-1 and LIB-2](../requirements.md) under the [private profile rules](../privacy.md).

Build a personal library that starts empty. A single card model supports one tag, arbitrary text or a full preset combining dozens of tags with free text. The owner can organize, find, preview, edit and recover cards offline.

- [Cards and tags](01-cards.md) defines content, weights, relations and media.
- [Library management](01-management.md) defines categories, views, selection and recovery.
- [Trash and recovery](01-trash.md) defines restoration and permanent deletion.
- [ADR-003](../adr/003-library-identity.md) explains shared identities and ordered content.

## Increments and acceptance cases

Implement one approved increment at a time. Verify each separately and keep its changes in a separate commit. Use synthetic fixtures and disposable profiles.

### 1.1 · Categories and migrations · LIB-1

Use the local API until the library UI arrives in 1.3. `GET /api/categories` returns a flat array in depth-first preorder. `POST /api/categories` creates a category (201). `PATCH /api/categories/:id` edits or moves it (200). Both writes return the saved category.

Generate a stable ID. Trim the required name. Allow nullable description, local icon key and six-digit hex color. A null parentId means root. Position is the zero-based final index among siblings. Omit it to append on creation or parent change, or keep the current position otherwise. Apply metadata and order changes atomically. Return 400 for invalid input, 404 for missing categories or parents and 409 for cycles.

- S1-1: Upgrade a Stage 0 profile twice. Its theme survives, migrations run once and the library starts empty. A second profile sees none of the first profile's changes.
- S1-2: Create a nested tree, rename, reorder and reparent a branch. Restart and verify IDs, metadata and order. Reject blank names, NUL or malformed Unicode in names or descriptions, missing parents and moves into self or descendants without changing the tree.

### 1.2 · Cards and weights · LIB-2

Use the [card API](01-cards.md#local-api) for persistence and weights. The editor controls arrive in 1.3, previews in 1.4 and aliases, favorites and relations in 1.5.

- S1-3: Save and reopen a single tag, a text-only card and a preset with 36 tag occurrences, repeated tags and interleaved multiline text. Compare order, exact text, references and overrides after restart. Reject blank titles or empty prompt values without partial writes.
- S1-4: Share a tag across two cards. Change one occurrence's weight, then change and reset the card default. Verify inheritance, explicit overrides and the untouched second card.

### 1.3 · Library interface · LIB-1, LIB-2

Show All Cards and Uncategorized alongside the collapsible tree. Open a modal to create or edit a category or card. Start a new card in the active category and allow changes to its primary and additional memberships. Use the existing API and English catalog. Preserve the draft after a failed save. Keep view and expansion state in memory. Defer search and multi-selection to 1.5 and 1.6 respectively.

- S1-5: Create and edit categories and cards in the two-pane UI. Cancel an edit without changes. Switch Grid/List and toggle descendant inclusion. A card in two visible categories appears once in combined results. Editing it from either location updates both.

### 1.4 · Previews · LIB-2

Stage changes in the card editor until Save. Cancel discards them. Use the [preview contract](01-cards.md#preview-and-transfer) for validation and display in Grid and List.

- S1-6: Exercise file selection, drop and paste with synthetic images. Remove the source and reopen the preview. Verify metadata removal and thumbnail generation. A failed replacement preserves the previous image. Remove the preview and verify the fallback.

### 1.5 · Search, favorites and relations · LIB-2

Filter the current view using [discovery rules](01-management.md#interface-and-discovery). Manage [shared tags](01-cards.md#shared-tags) independently from card drafts. Trash arrives in 1.7.

- S1-7: Find cards through each searchable field. Verify favorites and recent edits across restarts. Add a relation, verify both directions and reject self-links, duplicates and contradictory links.

### 1.6 · Selection and bulk actions · LIB-1

Use the [selection and action rules](01-management.md#selection-and-actions). Defer Delete and all Trash actions to 1.7.

- S1-8: Exercise single, range and disjoint selection, drag and keyboard alternatives. Reorder cards independently in two categories. Compare moving, adding a membership and duplicating. A rejected group move leaves all items in place.

### 1.7 · Trash and end-to-end review · LIB-1, LIB-2

Use [recovery](01-management.md#recovery) and the [Trash API](01-trash.md). Preserve data until a confirmed permanent deletion.

- S1-9: Cancel category deletion, then exercise both removal choices. Restore a trashed branch after restart. Verify surviving memberships, shared tags and previews. Cancel permanent deletion before testing confirmed deletion.
- S1-10: Run the complete offline library flow in Playwright. Verify profile isolation, migrations and checkout privacy again. Record results and outstanding failures in the [handoff](../../HANDOFF.md).

## Boundaries

Defer Danbooru import and implication rules to Stage 2, the resizable workspace and saved category views to Stage 3, and prompt insertion, parsing, conflict warnings and weight serialization to Stage 4 or later. Workflow routing, character slots, projects and archive operations follow the [roadmap](../roadmap.md). A library preset is reusable content, independent of those features.
