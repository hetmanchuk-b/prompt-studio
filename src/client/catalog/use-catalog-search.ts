import { useEffect, useState } from "react";
import type {
  CatalogSearch,
  CatalogPage,
} from "../../shared/catalog-search.js";
export function useCatalogSearch(input: CatalogSearch, shown: boolean) {
  const [cursors, setCursors] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; page?: CatalogPage }>();
  const query = input.query ?? "";
  const cursor = cursors.at(-1);
  const invalidQuery =
    query
      .trim()
      .split(/[\s_]+/)
      .filter(Boolean).length > 16;
  const body = JSON.stringify({ ...input, cursor });
  const key = `${attempt}:${body}`;
  const current = result?.key === key ? result : undefined;
  const page = current?.page;

  function reset() {
    setCursors([]);
    setResult(undefined);
    setAttempt((old) => old + 1);
  }
  useEffect(() => {
    if (!shown || invalidQuery) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/catalog/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 409 && cursor) {
          setCursors([]);
          setResult(undefined);
          return;
        }
        if (!response.ok) throw new Error();
        const page: CatalogPage = await response.json();
        if (!controller.signal.aborted) setResult({ key, page });
      } catch {
        if (!controller.signal.aborted) setResult({ key });
      }
    }, 125);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [body, cursor, invalidQuery, key, shown]);

  return {
    page,
    current,
    key,
    cursor,
    invalidQuery,
    reset,
    number: cursors.length + 1,
    retry: () => setAttempt((old) => old + 1),
    previous: () => {
      setCursors((old) => old.slice(0, -1));
      setResult(undefined);
    },
    next: () => {
      if (page?.next) {
        setCursors([...cursors, page.next]);
        setResult(undefined);
      }
    },
  };
}
