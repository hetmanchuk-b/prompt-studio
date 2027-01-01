import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import {
  WorkspaceShell,
  type ThemeStatus,
} from "../src/client/components/workspace-shell.js";
import { english, type Messages } from "../src/client/messages.js";

const substituted: Messages = {
  ...english,
  appName: "Demo name",
  themeGroup: "Demo theme group",
  themeDark: "Demo dark",
  themeLight: "Demo light",
  themeSystem: "Demo system",
  workspace: "Demo workspace",
  browseLibrary: "Demo navigation",
  workspaceCards: "Demo cards",
  inspector: "Demo inspector",
  selectToInspect: "Demo hint",
  libraryLoading: "Demo library loading",
  themeLoading: "Demo loading",
  themeSaving: "Demo saving",
  themeLoadError: "Demo load error",
  themeSaveError: "Demo save error",
  retry: "Demo retry",
};

function render(messages: Messages, status: ThemeStatus) {
  return renderToStaticMarkup(
    <WorkspaceShell
      messages={messages}
      status={status}
      theme="dark"
      onThemeChange={() => {}}
      onRetry={() => {}}
    />,
  );
}

test("shell renders English copy and accessible labels locally", () => {
  const markup = render(english, "ready");
  expect(markup).toContain(">Prompt Studio</h1>");
  expect(markup).toContain('aria-label="Color theme"');
  expect(markup).toContain('aria-label="Dark"');
  expect(markup).toContain('aria-label="Light"');
  expect(markup).toContain('aria-label="System"');
  expect(markup).toContain('aria-label="Workspace"');
  expect(markup).toContain(english.libraryLoading);
});

test("shell uses the supplied message catalog for copy, statuses and accessible labels", () => {
  const markup = render(substituted, "ready");
  for (const key of ["appName", "libraryLoading"] as const) {
    expect(markup).toContain(`>${substituted[key]}<`);
    expect(markup).not.toContain(english[key]);
  }
  for (const key of [
    "themeGroup",
    "themeDark",
    "themeLight",
    "themeSystem",
    "workspace",
    "browseLibrary",
    "workspaceCards",
    "inspector",
  ] as const) {
    expect(markup).toContain(`aria-label="${substituted[key]}"`);
    expect(markup).not.toContain(`aria-label="${english[key]}"`);
  }
  expect(markup).toContain(substituted.selectToInspect);
  for (const [status, key] of [
    ["loading", "themeLoading"],
    ["saving", "themeSaving"],
    ["loadError", "themeLoadError"],
    ["saveError", "themeSaveError"],
  ] as const) {
    const stateMarkup = render(substituted, status);
    expect(stateMarkup).toContain(`>${substituted[key]}<`);
    expect(stateMarkup).not.toContain(english[key]);
  }
  expect(render(substituted, "loadError")).toContain(`>${substituted.retry}<`);
});
