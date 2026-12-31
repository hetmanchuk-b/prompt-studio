# Private data and device transfer

## DATA-1 · Profile boundary

Default to %LOCALAPPDATA%\PromptStudio outside the checkout. Keep SQLite and sidecars, preferences, imported data, workflow definitions, media, backups and temporary work there. Use managed copies of attached media. Keep exports outside the checkout. Fail clearly if storage is unavailable. Never fall back to the working directory.

A fresh profile contains no personal content. Ship synthetic examples only. Avoid telemetry, external assets, prompt-bearing logs, local paths in public reports and production data in tests. Add ignore rules for databases, environment files, backups and generated reports. Review staged files and history before first publication.

Local storage does not imply encryption. Treat archives as private. Keep an independent backup before removing a profile.

## DATA-2 · Export scopes

| Scope       | Portable content                                                                                                                                            |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Settings    | Theme, panel layout, editor defaults and display preferences. Exclude personal content and machine-specific paths.                                          |
| Library     | Categories, tags, aliases, relations, favorites, previews, character presets, workflow templates, rules and category-specific views. Exclude scene history. |
| Full Backup | Both scopes plus projects, versions, drafts, attached images and all dependencies. Exclude caches, logs and previous backups.                               |

Use one versioned archive per export with a manifest, relative asset references and integrity checks. Preview scope, counts and conflicts before changes. Reject unsupported versions, unsafe paths, broken references, oversized contents or damaged files before activation.

Stage imports separately. Back up the current state before replacement. Require explicit confirmation for replacement, preserve unrelated scopes and roll back on failure. Block partial imports that would orphan project data. Schedule automatic local backups with bounded retention.

## Acceptance

Restore each scope into an isolated second profile. Check exclusions, stable references and identical copied prompt text after full restore with the original media directory unavailable. Simulate a corrupt archive and interrupted import. The original profile must reopen unchanged.
