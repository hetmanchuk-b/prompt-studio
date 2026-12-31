import { useEffect, useState } from "react";
import { themes, type Theme } from "../shared/theme.js";
import { english, type Messages } from "./messages.js";
import {
  WorkspaceShell,
  type ThemeStatus,
} from "./components/workspace-shell.js";

const themePath = "/api/preferences/theme";

async function readTheme(response: Response): Promise<Theme> {
  if (!response.ok) throw new Error();
  const body: unknown = await response.json();
  if (typeof body !== "object" || body === null || !("theme" in body)) {
    throw new Error();
  }
  const theme = themes.find((item) => item === body.theme);
  if (!theme) throw new Error();
  return theme;
}

export function App({ messages = english }: { messages?: Messages }) {
  const [theme, setTheme] = useState<Theme>("dark");
  const [status, setStatus] = useState<ThemeStatus>("loading");
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    document.title = messages.appName;
  }, [messages.appName]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(themePath, { signal: controller.signal });
        const saved = await readTheme(response);
        if (controller.signal.aborted) return;
        setTheme(saved);
        setStatus("ready");
      } catch {
        if (!controller.signal.aborted) setStatus("loadError");
      }
    })();
    return () => controller.abort();
  }, [loadAttempt]);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const dark =
        theme === "dark" || (theme === "system" && preference.matches);
      document.documentElement.classList.toggle("dark", dark);
    };
    applyTheme();
    if (theme === "system") {
      preference.addEventListener("change", applyTheme);
      return () => preference.removeEventListener("change", applyTheme);
    }
  }, [theme]);

  async function changeTheme(next: Theme) {
    if (status !== "ready" && status !== "saveError") return;
    setStatus("saving");
    try {
      const response = await fetch(themePath, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: next }),
      });
      setTheme(await readTheme(response));
      setStatus("ready");
    } catch {
      setStatus("saveError");
    }
  }

  function retry() {
    setStatus("loading");
    setLoadAttempt((attempt) => attempt + 1);
  }

  return (
    <WorkspaceShell
      messages={messages}
      theme={theme}
      status={status}
      onThemeChange={(next) => void changeTheme(next)}
      onRetry={retry}
    />
  );
}
