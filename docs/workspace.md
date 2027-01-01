# Workspace

[Stage 3](specs/03-workspace.md) introduces browsing with Inspector on the right. The editing checks below apply as the editor, workflows, routing and character features arrive.

Use a compact Linear-inspired dark theme with shadcn/ui, legible typography and restrained transitions. Make focus, disabled selections and conflicts distinguishable without color alone.

- Header: project, workflow selector, character tabs where relevant and routing mode.
- Left: collapsible category tree, search and favorites.
- Center: list, text buttons, small cards or large cards. Remember each category's view. Provide a fallback for missing previews.
- Right: visible workflow fields with node labels, active target, visual/text toggle and individual copy actions.

Allow resizing and collapsing panels. Keep keyboard alternatives for dragging and wheel changes.

## Editing checks

- Select a card in manual mode. Only the highlighted field changes. In automatic mode, show its destinations and let the user correct one.
- Scroll over a weight control or type a value. Toggle the tag off and verify it disappears from copied text while remaining editable.
- Type a custom phrase among known tags. Switch views and undo or redo with Ctrl+Z or Ctrl+Y. Preserve content and ordering.
- Switch from a single-character template to a group template. Edit one character and return. Restore the first draft and leave other characters untouched.
- Report clipboard failure and allow manual text selection.
