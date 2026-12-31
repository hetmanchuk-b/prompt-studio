# 005 · Trash

Keep trashed card bodies in the profile database. A separate mapping hides them from normal card reads and writes while keeping their preview bytes, aliases, parts and shared tag references intact. Snapshot category rows in preorder and suspend removed memberships separately. This leaves the active category tree and manual reorder operations free of hidden rows.

A fresh Trash entry ID scopes each restore or confirmed purge to one deletion. Suspended links follow the lifetime of the card and can wait for a separately deleted category. Purging a branch discards its suspended links, while purging a card cascades only to data owned by that card. Each operation runs in one SQLite transaction.
