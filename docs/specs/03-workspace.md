# Stage 3 · Workspace

Product decisions agreed. Increment 3.1 verified locally. Covers [UI-1](../requirements.md) under [DATA-1 and DATA-2](../privacy.md).

Open Prompt Studio directly into a compact, three-panel browser for the personal Library. A creator can move between categories, inspect a preset and return after a restart to the same layout and category views.

## Scope and boundaries

- Keep three top-level destinations in the header. **Workspace** is the startup view for browsing. **Library** keeps its [management interactions](01-management.md), including multiple selection, drag and drop and editing. **Catalog** remains the separate [tag discovery and import area](02-catalog.md).
- Reuse the Library tree, card data and presentation components where practical. A Workspace click selects one card for inspection. It never inserts content, changes memberships or enters bulk selection. Edits use the existing Library editor.
- Follow the [layout, browsing and preference contract](03-browsing.md). Use the compact Linear-inspired style, shadcn/ui conventions, restrained transitions, legible typography and compact toolbars. Keep Light, Dark and System, English UI strings and localization support.
- The right panel is **Inspector** in Stage 3. Stage 4 will use that area for prompt editing and retain access to inspection. Defer prompt insertion, serialization for workflows, undo and redo, workflow selectors, routing, character tabs, projects and usage statistics to their [roadmap stages](../roadmap.md). The [long-term workspace](../workspace.md) describes the later editing experience.

## Increments and acceptance cases

Implement one increment at a time. Use synthetic cards, local media and disposable profiles. Test failure paths as well as successful interactions.

### 3.1 · Workspace shell

- S3-1: Launch offline into Workspace with navigation on the left, cards in the center and Inspector on the right. Check useful empty states in a fresh profile. Switch to Library and Catalog and back. Existing workflows and theme switching still work. The same saved card appears in Library and Workspace.

### 3.2 · Resizing and layout recovery

- S3-2: Resize each side by pointer and keyboard, collapse and reopen it, then restart and verify the saved widths and visibility. Check individual and full resets. Narrow and widen the window without losing the preferred layout. Verify recovery from invalid settings and a failed save.

### 3.3 · Navigation and search

- S3-3: Browse a nested tree, Favorites, Recent, All Cards and Uncategorized. Check direct and descendant results for a shared card. Switch search scope, find a card outside the active category, then clear the query and recover the category. Test empty results, independent scrolling and removal of the active category in Library.

### 3.4 · Card presentation

- S3-4: Switch among all four modes using a single tag, literal text and a long mixed preset. Exercise both size ranges, title visibility, every image ratio and both fit modes. Check missing and unreadable previews, long names and narrow widths. Changing presentation preserves content and manual order.

### 3.5 · Category views and restoration

- S3-5: Give two categories and a virtual view different settings. Verify sorting, initial inheritance, independent changes, rename, move and restart. Restore the active category and expanded branches. Verify session-only state expires and a second profile remains independent. A failed preference write leaves the last saved state recoverable.

### 3.6 · Inspector and quick preview

- S3-6: Inspect a card by click and keyboard. Check delayed hover, cancellation, disabled hover and Space. Verify repeated tags, effective weights, exact literal fragments, missing media, copy success and clipboard failure. Open the existing editor, cancel once, then save and verify the updated card in both views. Remove the card and check that stale details disappear.

### 3.7 · Keyboard, performance and end-to-end review

- S3-7: Complete the three-panel journey on Windows in Playwright with pointer and keyboard. Check focus, contextual actions, themes, narrow-window recovery and restart. Exercise a large synthetic personal Library in all four modes, record fixture size, hardware, search and switching timings, scrolling behavior and preview loading. Check offline operation, checkout privacy, profile isolation, migration and Library and Catalog regressions. Record results and outstanding issues in the [handoff](../../HANDOFF.md).
