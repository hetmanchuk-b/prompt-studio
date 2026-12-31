# Product requirements

| ID      | Observable behavior                                                                                                                                                                                            |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LIB-1   | Create, rename, move and reorder nested categories and cards by drag and drop. Prevent cycles. Support single and multiple selection.                                                                          |
| LIB-2   | Require title and prompt value. Allow multiple tags per card, optional description, preview, default weight, aliases, favorite, related and incompatible tags.                                                 |
| LIB-3   | Import a large local Danbooru tag dataset. Report rejected rows and duplicates. Search names and aliases. Preserve custom edits on reimport.                                                                   |
| WF-1    | Import ComfyUI workflow JSON for inspection. Show detected text fields and node IDs. Flag ambiguous fields for review. Allow manual creation and correction.                                                   |
| WF-2    | Save editable templates with names, roles, defaults, visibility, category mappings, field order and character binding. Switching templates updates visible fields without losing drafts.                       |
| ROUTE-1 | Default to active-field insertion. Offer automatic routing by category with per-tag overrides and manual corrections. Preserve manual ordering over template category order.                                   |
| EDIT-1  | Synchronize text and visual editing. Preserve unknown text, support autocomplete, weight adjustment, reordering, disabling, undo and redo. Warn about duplicates and conflicts. Copy each field independently. |
| CHAR-1  | Support independent character tabs A–E where applicable. Save, load, duplicate and edit presets. Scene changes leave saved traits intact until explicit update.                                                |
| PROJ-1  | Autosave named projects. Support folders, favorites, versions and result images. Reopen or branch from an earlier version without overwriting it.                                                              |
| UI-1    | Restore panel layout and per-category display preferences after restart. See [workspace](workspace.md).                                                                                                        |
| DATA-1  | Keep the profile private and independent of source checkout. See [storage](privacy.md).                                                                                                                        |
| DATA-2  | Export and restore Settings, Library and Full Backup independently. Verify recovery after failed imports.                                                                                                      |
