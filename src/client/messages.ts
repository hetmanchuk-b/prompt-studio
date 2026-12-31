import { appName } from "../shared/app.js";

export const english = {
  appName,
  themeGroup: "Color theme",
  themeDark: "Dark",
  themeLight: "Light",
  themeSystem: "System",
  workspace: "Workspace",
  workspaceEmpty: "Your workspace is empty",
  themeLoading: "Loading your theme preference…",
  themeSaving: "Saving your theme preference…",
  themeLoadError: "Could not load your theme preference.",
  themeSaveError: "Could not save your theme preference. Please try again.",
  retry: "Retry",
} as const;

export type Messages = { [Key in keyof typeof english]: string };
