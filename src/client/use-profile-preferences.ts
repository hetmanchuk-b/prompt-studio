import { useEffect, useRef, useState } from "react";

// The endpoint is fixed for the lifetime of the view.
export function useProfilePreferences<T extends object>(
  path: string,
  shown: boolean,
  validate?: (value: unknown) => value is T,
) {
  const [settings, setSettings] = useState<T>();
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
        const value: T = await response.json();
        if (validate && !validate(value)) throw new Error();
        if (!controller.signal.aborted) {
          setSettings(value);
          setError(false);
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    })();
    return () => controller.abort();
  }, [shown, settings, attempt, path, validate]);

  // Serialize writes so a slow save cannot overwrite a newer choice.
  function save(next: T) {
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
