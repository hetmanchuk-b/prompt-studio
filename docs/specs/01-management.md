# Library management

Part of [Stage 1](01-library.md) · LIB-1 and LIB-2.

## Categories

Start without sample cards or categories. Allow any practical nesting depth without an artificial level limit. Each category has a stable ID, required name, optional description, local icon, color and parent, and a manual sibling position. A category may hold both cards and subcategories. Prevent cycles on every move.

A categorized card has one primary category for future routing and any number of additional memberships. Store manual card order separately in each category. A card without memberships appears in Uncategorized. Editing a shared card updates every view. Duplicating creates an independent card with a new ID.

Show direct members by default. An **Include subcategories** switch adds descendants. Combined views show a card once even if several memberships match.

## Interface and discovery

Keep the Stage 0 header, themes and English message catalog. Use a collapsible category tree on the left and a searchable Grid or List on the right. Create and edit cards in a modal with Save and Cancel. Keep the future workflow panel available for [Stage 3](../workspace.md).

Search the personal library by title, prompt content, individual tags, aliases and description. Provide computed views for All Cards, Favorites, Recent (recently edited), Uncategorized and Trash. Exclude trashed items from ordinary views. Favorites and virtual views never duplicate stored cards.

Search within the active view using case-insensitive Unicode substring matching. Each whitespace-separated term must occur in at least one searchable field. Include card aliases and aliases of referenced tags. Exclude private notes. Keep the query when navigating and offer a clear action. Recent shows all cards by last edit, newest first, including creation and favorite changes. Break ties by stable ID. Shared tag edits leave card timestamps unchanged.

## Selection and actions

Stage 1 uses Manage behavior. Reserve Browse for future click-to-insert behavior.

- Click selects, Ctrl+Click toggles an item, Shift+Click selects a range, Ctrl+A selects all visible items and Escape clears selection.
- Double-click edits a card, F2 renames, right-click opens the context menu and Delete moves the selection to Trash. Keep normal text editing shortcuts inside inputs.
- Drag to move or reorder categories and cards. Ctrl+Drag adds a card to another category without moving it or changing its primary category. Provide keyboard-accessible alternatives for drag and wheel operations.
- Support single and multiple selection. Bulk card actions include move, add to category, favorite or unfavorite, duplicate and move to Trash. Keep focus, selection and disabled states distinguishable without relying on color alone.

Keep selection scoped to visible results. Clear it when switching views or changing filters. Right-click preserves a selected group or selects the clicked card. Use F2 to open editing with the name selected. Restrict manual card ordering to an unfiltered direct category. Drop on a card to insert before or after it. Provide earlier and later buttons. Drop a category between siblings to reorder or onto a category to nest it. Alt+Up/Down changes sibling order and editing the parent moves a branch.

`POST /api/cards/bulk` accepts distinct nonempty `ids` in view order and one action. Commit the entire request or roll it back. Return affected cards in request order, new cards for duplication or all direct members in the new order for reordering.

- `move` replaces the current category (`sourceId`) with `categoryId` while preserving other memberships. From virtual views replace each card's primary category. In combined views use the current membership where present, otherwise the first membership in the displayed branch. Send aligned `sourceIds` for mixed sources. Merge an existing destination without changing an unrelated primary.
- `add` appends `categoryId` without duplicating memberships. It becomes primary only for an uncategorized card.
- `favorite` sets the supplied boolean `favorite`.
- `duplicate` appends the localized `suffix` to each title and creates independent copies including aliases, favorite status, memberships and preview bytes. Reuse shared tag IDs.
- `reorder` inserts the ordered selection at zero-based `position` in `categoryId` after removing those cards. Preserve other categories' orders.

## Recovery

Distinguish removing a membership from trashing the card everywhere. When deleting a category, offer to move its contents to the parent, move the branch and its contents to Trash, or cancel. At the root, promote child categories to the root and keep cards without remaining memberships in Uncategorized.

Keep cards available in surviving categories when a branch is trashed. Preserve a single primary membership for categorized cards. Restore trashed items with their content and valid links. Require confirmation for permanent deletion. Never purge automatically or delete shared tags when deleting a card.
