import { useEffect, useRef, useState } from "react";
import type { CatalogPreferences } from "../../shared/catalog-preferences.js";

const path = "/api/preferences/catalog";

export function useCatalogPreferences(shown: boolean) {
  const [settings, setSettings] = useState<CatalogPreferences>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const writes = useRef(Promise.resolve());
  const revision = useRef(0);
  useEffect(() => {
    if (!shown || settings) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(path, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const value: CatalogPreferences = await response.json();
        if (!controller.signal.aborted) {
          setSettings(value);
          setError(false);
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    })();
    return () => controller.abort();
  }, [shown, settings, attempt]);

  // Serialize writes so a slow save cannot overwrite a newer choice.
  function save(next: CatalogPreferences) {
    setSettings(next);
    setError(false);
    const version = ++revision.current;
    writes.current = writes.current.then(async () => {
      if (version !== revision.current) return;
      try {
        const response = await fetch(path, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(next),
          keepalive: true,
        });
        if (!response.ok) throw new Error();
      } catch {
        if (version === revision.current) setError(true);
      }
    });
  }
  function retry() {
    if (settings) save(settings);
    else {
      setError(false);
      setAttempt((n) => n + 1);
    }
  }
  return { settings, save, error, retry };
}
