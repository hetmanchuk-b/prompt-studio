# Delivery roadmap

Each stage ends with a working demonstration, tests and review. Write detailed specs just before the corresponding stage.

| Stage           | Exit demonstration                                                                | Requirements |
| --------------- | --------------------------------------------------------------------------------- | ------------ |
| 0 · Foundation  | Launch offline, persist a preference privately, restart and verify isolation      | DATA-1       |
| 1 · Library     | Manage nested categories, cards and relations                                     | LIB-1, LIB-2 |
| 2 · Catalog     | Import and search a large local Danbooru dataset twice without duplicates         | LIB-3        |
| 3 · Workspace   | Browse three resizable panels and restore category views                          | UI-1         |
| 4 · Editor      | Compose, edit, undo and copy a field without losing raw text                      | EDIT-1       |
| 5 · Workflows   | Inspect JSON, customize templates and switch drafts safely                        | WF-1, WF-2   |
| 6 · Routing     | Exercise both modes and override assignment and order                             | ROUTE-1      |
| 7 · Characters  | Reuse a preset in independent character slots                                     | CHAR-1       |
| 8 · Projects    | Autosave a scene, attach a result and branch a prior version                      | PROJ-1       |
| 9 · Portability | Restore all three scopes, verify rollback and automatic backups                   | DATA-2       |
| 10 · Release    | Run offline, accessibility, large-library, privacy and recovery checks on Windows | All          |

Keep profile isolation and migration tests active throughout. Include each new data type in the transfer design as it is introduced.
