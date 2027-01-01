import { appName } from "../shared/app.js";
import { cardMessages } from "./library/card-messages.js";
import { libraryMessages } from "./library/library-messages.js";

import { tagMessages } from "./library/tag-messages.js";
import { categoryTreeMessages } from "./library/category-tree-messages.js";
import { selectionMessages } from "./library/selection-messages.js";
import { trashMessages } from "./library/trash-messages.js";
import { tagPaneMessages } from "./catalog/tag-pane-messages.js";
import { catalogMessages } from "./catalog/catalog-messages.js";
export const english = {
  ...catalogMessages,
  ...tagPaneMessages,
  ...trashMessages,
  ...categoryTreeMessages,
  ...selectionMessages,
  ...tagMessages,
  ...libraryMessages,
  ...cardMessages,
  appName,
  themeGroup: "Color theme",
  themeDark: "Dark",
  themeLight: "Light",
  themeSystem: "System",
  workspace: "Workspace",
  collapseNavigation: "Collapse navigation",
  showNavigation: "Show navigation",
  collapseInspector: "Collapse Inspector",
  showInspector: "Show Inspector",
  resizeNavigation: "Resize navigation",
  resizeInspector: "Resize Inspector",
  resetLayout: "Reset layout",
  resizeHelp:
    "Drag or use arrow keys to resize. Double-click or press Home to reset.",
  layoutPixels: "{width} pixels",
  layoutSaveFailed:
    "Could not save the layout. Your changes still apply in this session.",
  layoutLoadFailed: "Could not load the layout. Using default widths.",
  browseLibrary: "Browse Library",
  workspaceCards: "Cards",
  inspector: "Inspector",
  selectToInspect: "Select a card to inspect its contents.",
  openLibrary: "Open Library",
  workspaceCategoriesHelp: "Organize cards into categories in Library.",
  workspaceFavoritesHelp: "Star a card in Library to see it here.",
  workspaceNoCards: "Cards without a category appear here.",
  workspaceCategoryHelp: "Add cards to this category in Library.",
  themeLoading: "Loading your theme preference…",
  themeSaving: "Saving your theme preference…",
  themeLoadError: "Could not load your theme preference.",
  themeSaveError: "Could not save your theme preference. Please try again.",
  retry: "Retry",
} as const;

export type Messages = { [Key in keyof typeof english]: string };
