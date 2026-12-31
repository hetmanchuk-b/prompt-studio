export function searchKey(value: string) {
  return value.normalize("NFC").toLowerCase();
}

export function normalizeAliases(input: string[]) {
  const seen = new Set<string>();
  return input.map((value) => {
    const alias = value.trim();
    const key = searchKey(alias);
    if (!alias || /[\r\n\0\uD800-\uDFFF]/u.test(value) || seen.has(key))
      throw new Error("Invalid alias.");
    seen.add(key);
    return alias;
  });
}
