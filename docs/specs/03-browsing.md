# Workspace browsing and preferences

Part of [Stage 3](03-workspace.md) · UI-1.

## Panel layout

| Panel  |   Initial width | Minimum width | Contents                                          |
| ------ | --------------: | ------------: | ------------------------------------------------- |
| Left   |          240 px |        180 px | Search, quick views and collapsible category tree |
| Center | Remaining space |        320 px | Current view, display controls and results        |
| Right  |          380 px |        280 px | Inspector for the selected card                   |

Scroll panels independently. Drag either separator to resize. Give each separator a keyboard focus stop, an accessible name, its current value and arrow-key adjustments. Double-click restores that side's initial width. Provide a keyboard-accessible equivalent. Allow either side to collapse and reopen at its previous width. **Reset layout** restores the initial widths and opens both sides without changing category preferences.

When space runs out, temporarily collapse the tree first. Keep the center usable and provide access to collapsed panels even when all three cannot fit. Restore the preferred layout when space returns. Automatic adjustments must preserve deliberate collapses and saved widths.

Use horizontal arrow keys to move a focused separator by 10 px and Home to reset that side. Save a pointer resize on release. A cancelled drag restores the prior preference. When a side cannot fit beside the cards, let its toolbar button open a temporary panel that closes with Escape. Opening this panel leaves the saved layout unchanged.

## Navigation, search and sorting

Use [Library search and membership rules](01-management.md#interface-and-discovery). Start with direct members. **Include subcategories** adds descendants and shows each card once. Keep **All Cards**, **Favorites**, **Recent** and **Uncategorized** accessible alongside the tree. Manage Trash in Library.

Offer **Current category** for the active category or quick view and **Entire library** for all active personal cards. Keep the current location while searching globally. Clearing search returns to that location. Catalog has its own search. Keep query text out of persistent preferences, URLs and logs.

Offer **Manual**, **Name A–Z**, **Name Z–A**, **Recently created** and **Recently modified**. Respect each category's stored manual order and the existing default ordering of quick views. Only offer manual order where one exists. Sorting is a display choice. Reordering remains a Library action.

## Card modes

| Mode         | Presentation                                                                |
| ------------ | --------------------------------------------------------------------------- |
| List         | Compact rows about 36–48 px high, title, content excerpt and favorite state |
| Text buttons | Wrapping, content-width buttons labeled with card titles                    |
| Small cards  | Adjustable 96–160 px tiles, the default mode                                |
| Large cards  | Adjustable 180–320 px tiles with larger previews and additional information |

Use size controls in both tile modes. Allow hiding visible titles on image tiles while retaining accessible names. Keep text labels in List and Text buttons. Support **Square** (1:1), **Portrait** (2:3), **Landscape** (3:2) and **Original** aspect ratios. **Contain** fits the whole image. **Cover** fills the frame and may crop it. Start with Square and Contain. Preserve the original media. Use a compact textual fallback when an image is missing or unreadable, even with titles hidden.

## Inspection and actions

Selecting a card shows its image, title, full ordered contents, weights, description and categories in Inspector. Preserve [universal card semantics](01-cards.md), including repeated occurrences, inherited and explicit weights, whitespace and line breaks. Offer copying the card's prompt content and opening the existing editor. Exclude metadata and private notes from copied content. Report clipboard errors and allow manual text selection.

After about 400 ms of hover, show an enlarged preview with title, image, full content, description, tag occurrence count and weights. Leaving early cancels the preview. Allow disabling automatic previews. Space on a focused card opens the preview even when hover is disabled. Escape dismisses it and returns focus. Previewing leaves the Inspector selection unchanged.

Keep secondary actions in a context menu. Reveal card controls on hover or keyboard focus. Provide keyboard access to menus and alternatives for dragging and wheel adjustments. Keep shortcuts out of text inputs. Distinguish focus, selection, disabled controls and conflicts using more than color.

## Restoration

| Scope                       | State                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Profile                     | Preferred panel widths and collapsed states, automatic preview preference, last active category or quick view, expanded tree branches |
| Each category or quick view | Display mode, tile sizes, title visibility, image ratio and fit, sort choice and descendant inclusion where applicable                |
| Current session only        | Search query and scroll positions by view                                                                                             |

Store preferences privately by stable category ID or distinct quick-view key. A new child category copies its parent's initial display settings once. Subsequent changes are independent. Renaming or moving a category preserves its settings. Fall back to All Cards if the active category is unavailable. Ignore unresolved references safely.

Restore valid preferences after restart. Use defaults for missing or invalid settings, keep browsing usable after a failed save and offer retry. Include layout and display preferences in the [Settings and Full Backup design](../privacy.md#data-2--export-scopes). Resolve category references against available identities on restore. Archive implementation belongs to Stage 9.
