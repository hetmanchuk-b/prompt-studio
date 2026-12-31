# Library cards and tags

Part of [Stage 1](01-library.md) · LIB-2.

## Universal card

Require a nonblank title and a prompt value containing at least one tag or nonblank text. The display title can use any language and differ from the prompt. Do not impose a single-tag format or a small preset size limit.

The prompt value is an ordered sequence. Each element is either a reference to a shared tag or a literal text fragment. Allow repeated references, text alone and any mixture. Preserve whitespace, line breaks, commas, punctuation and unfamiliar syntax in text exactly. Never split literal text on commas or silently replace it with catalog matches.

The card editor supports adding, editing, removing and reordering individual elements. For example, a synthetic preset may contain the tag `fog`, the text `, lanterns along a quiet pier, ` and the tag `moonlight`. The middle fragment remains one editable literal.

Optional card fields include description, private notes, aliases, favorite status, one preview and a default weight. Generate a stable ID and creation and modification timestamps. See [management](01-management.md) for memberships and order.

## Local API

`POST /api/cards` creates a card (201). `GET /api/cards` lists cards. `GET` and `PATCH /api/cards/:id` read and edit one card (200). Writes return the saved card. A patch leaves omitted fields intact and replaces each supplied array in full. Reject invalid input with 400 and missing references with 404. Roll back all changes on failure, including new tags.

- Require a trimmed `title` and ordered `parts`. Allow nullable `description`, `notes` and `defaultWeight`. Generate `id`, `createdAt` and `updatedAt`.
- A text part has `kind: "text"` and verbatim `text`. A tag part has `kind: "tag"` and either a `tagId` or a `name`. Reuse an exact, case-sensitive name after trimming. If both are supplied they must agree. Reject malformed Unicode and NUL characters.
- Return the tag ID, name, nullable `weight` and computed `effectiveWeight`. Only finite numbers are valid weights. Use null to reset a default or override.
- Optional `categoryIds` lists distinct memberships, primary first. An empty array means Uncategorized. Preserve the order of existing cards in each category and append new memberships. Responses include a read-only `categoryPositions` map keyed by category ID for ordering the library view.
- Optional `favorite` and `aliases` default to false and an empty list. Card and tag aliases are ordered, trimmed, nonblank single lines, unique per owner ignoring case and canonical Unicode differences.

## Weights

Use 1.00 when no card default is set. Each tag occurrence inherits the card default unless explicitly overridden. An explicit 1.00 still overrides a different default. Resetting an override restores inheritance. Literal text stays unchanged.

Support direct input, small steps of 0.05, large steps of 0.10 and reset. Reject invalid numeric input without losing the saved value. Future prompt edits operate on a separate copy. Omit explicit weights at an effective 1.00 when the editor serializes a prompt.

## Shared tags

Keep the personal library separate from the future catalog. Multiple cards can reference one tag. Card edits change that card's references without silently renaming shared tags. Card aliases help find a preset independently of tag aliases.

Related and Incompatible are symmetric tag relationships. Reject self-links, duplicate pairs in either direction and conflicting types on one pair. A related tag is a suggestion. Incompatibility is advisory and future warnings must respect character context. Neither relationship changes a prompt automatically.

Manage saved tags independently of card drafts. `GET /api/tags` returns each tag with its ID, name, aliases and relations. `PATCH /api/tags/:id` replaces its aliases. `POST /api/tags/:id/relations` adds a pair using `tagId` and `type` (related or incompatible). `DELETE /api/tags/:id/relations/:targetId` removes it. Return the updated source tag, with 201 for addition and 200 otherwise. Reject invalid pairs with 400 and missing references with 404.

## Preview and transfer

Accept PNG, JPEG and WebP through file selection, drag and drop or clipboard paste. Validate image content before replacing an existing preview. Keep one managed image without embedded metadata and generate a thumbnail inside the profile. Leave the source untouched. Allow replacement and removal, and show a fallback for missing images. Galleries are deferred.

For 1.4 limit input to 16 MiB and 32 megapixels. Use the first frame (the default image for animated PNG), apply orientation and encode a full-size PNG and a WebP thumbnail fitting 480 × 320 without enlargement. Reject unsupported or damaged content. Never import filenames or source paths.

Card writes accept an optional base64 `preview` string. Omission preserves the image and null removes it. Save media and card edits atomically. Return only a nullable `previewId`. Serve the image at `GET /api/previews/:id` and its thumbnail at `GET /api/previews/:id/thumbnail`. Replacement assigns a new ID. Removed, replaced or unknown IDs return 404.

For future Library and Full Backup transfers preserve stable IDs, ordered content, weights, card metadata, categories, memberships, positions, tags, aliases, relations and managed previews. Use relative media references. Regenerate thumbnails and exclude local paths and machine secrets. Follow the [transfer scopes](../privacy.md).
