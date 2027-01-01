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
  themeLoading: "Loading your theme preference…",
  themeSaving: "Saving your theme preference…",
  themeLoadError: "Could not load your theme preference.",
  themeSaveError: "Could not save your theme preference. Please try again.",
  retry: "Retry",
} as const;

export type Messages = { [Key in keyof typeof english]: string };
