# Trash and recovery

Part of [Stage 1](01-library.md) · S1-9 and S1-10.

Delete and **Move to Trash** remove the selected cards from all normal views. **Remove from category** detaches only the current direct membership. Keep keyboard shortcuts out of text fields. Trash lists individual cards and deleted category groups, newest first. Restore or permanently delete a group as a unit. Never expire items.

- Promote moves direct children to the deleted category's place among its siblings. Move direct memberships to the parent, merging duplicates. At the root, drop just that membership. Put the empty category in Trash.
- Branch removal includes descendants and cards with no surviving membership. Keep shared cards editable in surviving categories. Restore valid memberships without replacing content edited since removal. Restore at the root if the original parent is unavailable.
- Keep IDs, aliases, tags, weights, notes, previews and original positions where available. Preserve relative order among live items. Restore links when both endpoints return. Permanent deletion discards only the chosen entry and its exclusive contents. Preserve shared tags and active cards.

A card hidden only by branch deletions returns when any of its linked categories is restored. If its current branch is purged, keep the card with another recoverable branch. Explicitly trashed cards remain separate until restored or permanently deleted.

The offline restart check includes an idle browser connection that has not sent an HTTP request. Shutdown must still release the port and database without interrupting requests already being handled.

## Local API

`GET /api/trash` lists entries with a fresh entry ID, kind, title, deletion timestamp, card and category counts and optional preview ID. All writes are atomic and return 200 with the refreshed cards, categories and Trash list. Invalid requests return 400 and missing targets return 404.

| Method | Path                     | Body                                                          |
| ------ | ------------------------ | ------------------------------------------------------------- |
| POST   | `/api/cards/detach`      | Distinct card `ids` and a direct `categoryId`                 |
| POST   | `/api/trash/cards`       | Distinct card `ids`                                           |
| POST   | `/api/trash/category`    | Category `id` and `mode` of `branch` or `promote`             |
| POST   | `/api/trash/:id/restore` | Empty object                                                  |
| DELETE | `/api/trash/:id`         | Explicit `confirm: true` after a separate confirmation dialog |
