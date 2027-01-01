import { useEffect, useState } from "react";
import type { Card } from "../../shared/card.js";
import type { Category } from "../../shared/category.js";
import type { Tag } from "../../shared/tag.js";
import type { TrashEntry } from "../../shared/trash.js";

export async function request<T>(
  url: string,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error("Library request failed.");
  return response.json();
}

export function useLibraryData() {
  const [revision, setRevision] = useState(0);
  const [trash, setTrash] = useState<TrashEntry[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );

  useEffect(() => {
    if (status !== "loading") return;
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([
      request<Category[]>("/api/categories", { signal }),
      request<Card[]>("/api/cards", { signal }),
      request<Tag[]>("/api/tags", { signal }),
      request<TrashEntry[]>("/api/trash", { signal }),
    ])
      .then(([tree, items, shared, entries]) => {
        if (!signal.aborted) {
          setCategories(tree);
          setCards(items);
          setTags(shared);
          setTrash(entries);
          setStatus("ready");
        }
      })
      .catch(() => {
        if (!signal.aborted) setStatus("failed");
      });
    return () => controller.abort();
  }, [status, revision]);

  return {
    cards,
    setCards,
    categories,
    setCategories,
    tags,
    setTags,
    trash,
    setTrash,
    status,
    refresh() {
      setStatus("loading");
      setRevision((value) => value + 1);
    },
  };
}
export type LibraryData = ReturnType<typeof useLibraryData>;
