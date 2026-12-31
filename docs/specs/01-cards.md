# Library cards and tags

Part of [Stage 1](01-library.md) · LIB-2.

## Universal card

Require a nonblank title and a prompt value containing at least one tag or nonblank text. The display title can use any language and differ from the prompt. Do not impose a single-tag format or a small preset size limit.

The prompt value is an ordered sequence. Each element is either a reference to a shared tag or a literal text fragment. Allow repeated references, text alone and any mixture. Preserve whitespace, line breaks, commas, punctuation and unfamiliar syntax in text exactly. Never split literal text on commas or silently replace it with catalog matches.

The card editor supports adding, editing, removing and reordering individual elements. For example, a synthetic preset may contain the tag `fog`, the text `, lanterns along a quiet pier, ` and the tag `moonlight`. The middle fragment remains one editable literal.

Optional card fields include description, private notes, aliases, favorite status, one preview and a default weight. Generate a stable ID and creation and modification timestamps. See [management](01-management.md) for memberships and order.

## Weights

Use 1.00 when no card default is set. Each tag occurrence inherits the card default unless explicitly overridden. An explicit 1.00 still overrides a different default. Resetting an override restores inheritance. Literal text stays unchanged.

Support direct input, small steps of 0.05, large steps of 0.10 and reset. Reject invalid numeric input without losing the saved value. Future prompt edits operate on a separate copy. Omit explicit weights at an effective 1.00 when the editor serializes a prompt.

## Shared tags

Keep the personal library separate from the future catalog. Multiple cards can reference one tag. Card edits change that card's references without silently renaming shared tags. Card aliases help find a preset independently of tag aliases.

Related and Incompatible are symmetric tag relationships. Reject self-links, duplicate pairs in either direction and conflicting types on one pair. A related tag is a suggestion. Incompatibility is advisory and future warnings must respect character context. Neither relationship changes a prompt automatically.

## Preview and transfer

Accept PNG, JPEG and WebP through file selection, drag and drop or clipboard paste. Validate image content before replacing an existing preview. Keep one managed image without embedded metadata and generate a thumbnail inside the profile. Leave the source untouched. Allow replacement and removal, and show a fallback for missing images. Galleries are deferred.

For future Library and Full Backup transfers preserve stable IDs, ordered content, weights, card metadata, categories, memberships, positions, tags, aliases, relations and managed previews. Use relative media references. Regenerate thumbnails and exclude local paths and machine secrets. Follow the [transfer scopes](../privacy.md).
