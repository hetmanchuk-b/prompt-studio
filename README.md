# Prompt Studio

A local Windows workspace for building ComfyUI prompts by hand. Organize reusable tags and text presets in a private library. Workflow editing and copying assembled prompts are planned.

## Manage the library

Choose **New category** to create a top-level category or a child of the current category. Use the pencil beside the category heading to rename it or change its parent. **Include subcategories** shows combined results without duplicates.

Choose **New card** to combine tags and literal text. Use **Add text** on a fresh card for a text-only preset. Set a default weight, override individual tags or reset them to inherit. Choose the primary category and any additional categories, then save. Edit a card with its pencil button, a double-click or F2. Grid and List display the same saved cards.

Use **Add preview** in the card editor, drop an image into the preview area or paste it into the form. PNG, JPEG and WebP files up to 16 MiB and 32 megapixels are supported. **Save** stores the first frame (the default image for animated PNG) without embedded metadata and a thumbnail in the private profile. Replacing or removing a preview leaves the original file untouched. **Cancel** discards pending changes.

Search the current view by title, prompt, tag, alias or description. Combine words to narrow the results and press Escape to clear the search. Private notes stay out of results. Use the star on a card to toggle **Favorites**. **Recent** lists cards by their last edit, including changes to favorites.

Enter **Card aliases** in the editor to name a single preset in other ways. Open **Manage tags** to add aliases shared by every card using a tag. Link two saved tags as **Related** or **Incompatible**. You can remove the link from either tag. Links leave prompt content unchanged.

## Select and organize cards

Click a card to select it. Ctrl+Click toggles individual cards, Shift+Click selects a range, Ctrl+A selects visible cards and Escape clears the selection. Use the action bar or right-click a selection to move, add to a category, duplicate or change favorites. Double-click to edit or press F2 to rename.

- Drag cards to a category to replace their current membership. From All Cards, Favorites or Recent, this replaces the primary category. With subcategories included, cards outside the direct category move from their first membership in that branch. Other memberships stay intact.
- Hold Ctrl while dropping to add a membership. **Duplicate** creates independent cards and previews with the same shared tags.
- Open a category without search or subcategories to reorder cards by dragging or using **Move earlier** and **Move later**. Each category keeps its own order.
- Drop a category on the middle of another to nest it, near an edge to reorder it or on the Categories heading to move it to the root. Use Alt+Up/Down to reorder siblings or F2 to edit the parent.

## Recover deleted items

Use **Remove from category** to detach selected cards from the current category only. **Delete** or **Move to Trash** removes the cards from all normal views. Open **Trash** to restore individual cards or deleted branches. Items stay there until restored or explicitly deleted.

**Delete category** offers two choices. Move the contents up one level to put just the empty category in Trash, or move the whole branch there. Shared cards remain available in their other categories. At the root, cards with no other memberships become Uncategorized when you move contents up.

**Delete permanently** requires confirmation. It also removes previews belonging to permanently deleted cards. Shared tags remain in the library.

## Run on Windows

1. Install Node.js 24.24.0 with npm. Double-click **Install Prompt Studio.bat** while online. It runs pnpm 11.25.0 through npm, installs locked packages and builds the application. Repeat after updating the source.
2. Double-click **Start Prompt Studio.bat**. The default browser opens at [127.0.0.1:3210](http://127.0.0.1:3210). No internet connection or ComfyUI is required after installation.
3. Keep the console open. Press Ctrl+C in it to stop the server, or type `stop` and press Enter. Closing the tab leaves the server running.

If the browser stays closed, open the address printed in the console. A repeat launch reuses the running instance for the same profile. If another application or profile owns the port, choose a free one in PowerShell and start again in the same window.

```powershell
$env:PROMPT_STUDIO_PORT = "3211"
& ".\Start Prompt Studio.bat"
```

Use a decimal port from 1 to 65535. Set `PROMPT_STUDIO_NO_BROWSER=1` for automation without browser launch or BAT pauses. If startup reports a missing build, check `node --version` and rerun the installer. For storage errors check the profile location and write permissions. Preserve the original database when troubleshooting.

## Windows development

Install Git, Node.js 24.24.0 and pnpm 11.25.0. From the checkout root in PowerShell, run

```powershell
node --version
pnpm.cmd --version
pnpm.cmd install --frozen-lockfile --strict-peer-dependencies
pnpm.cmd check
```

The first install needs network access for packages and the native SQLite driver. The pinned SQLite package includes Windows binaries. Keep its implicit native rebuild disabled in `pnpm-workspace.yaml`.

`check` runs ESLint, Prettier, TypeScript, Vitest and the client and server builds. The ignore test needs a Git checkout. Run `pnpm.cmd test:e2e` after building for Windows launcher checks with Playwright Chromium or installed Microsoft Edge. All tests use disposable profiles. If global pnpm cannot switch versions, replace `pnpm.cmd` with `npm.cmd exec --yes --package=pnpm@11.25.0 -- pnpm`.

The Vite-only preview (`pnpm.cmd dev`) has no preferences API. Use the built application for theme changes. Build output goes to `dist/client` and `dist/server` with shared modules under `dist/shared`.

## Private profile

The server factory accepts an explicit environment. It uses `%LOCALAPPDATA%\PromptStudio\studio.sqlite` by default. To select a separate profile, supply `PROMPT_STUDIO_PROFILE_DIR` as an absolute directory outside the checkout. On Windows use a drive letter. UNC paths are rejected. Keep the top-level `migrations/` directory beside `dist/` when running compiled code.

See the [Stage 0 contract](docs/specs/00-foundation.md) for API details.

## Project guides

- [Agent instructions](AGENTS.md) cover spec-driven development and documentation rules.
- [Handoff](HANDOFF.md) records current progress and the next task.
- [Documentation index](docs/README.md) links product requirements, design and delivery stages.

Keep personal data outside the source tree. Only use synthetic examples in public materials.
