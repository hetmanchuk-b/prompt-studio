# 006 · Catalog identity

Stage 2.1 adds empty tables to the existing private profile. A catalog tag has a stable UUID for external references and an integer key for local joins. Millions of statistics rows can reference short keys without repeating names or UUIDs. Export and restore must map keys through stable IDs.

A source key identifies a dataset across revisions. Its revision identifies the active import. Match an external ID within its source first. A known ID may be renamed if the new canonical name is free. A name already assigned to a different identity is a conflict. When no ID is supplied, match only the exact canonical name in that source. Flag an incoming ID colliding with an existing name-only row for review. Do not use search normalization or aliases to establish identity. Manual tags occupy their own namespace.

Keep personal metadata, aliases and relationships independent of source refreshes. A catalog tag can point to one personal tag. Multiple sources may resolve to that same Library identity. Linking is explicit and never changes card occurrences. A fresh migration creates no tags, links or downloads.

Store one positive count per unordered pair in a source. Keep both directions indexed. A package replacement must clear obsolete pairs in the same transaction as updating the revision. Directional source implications are separate from statistics and from personal Related and Incompatible pairs. See the [source review](../specs/02-package.md).
