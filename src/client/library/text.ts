// Textareas expose LF even for stored CRLF. Keep the original separators
// outside the edited range and use the browser value for newly typed text.
export function editLiteral(previous: string, next: string) {
  if (!previous.includes("\r")) return next;
  const normalized = previous.replace(/\r\n?/g, "\n");
  let start = 0;
  while (start < normalized.length && normalized[start] === next[start])
    start++;
  let end = normalized.length;
  let nextEnd = next.length;
  while (
    end > start &&
    nextEnd > start &&
    normalized[end - 1] === next[nextEnd - 1]
  ) {
    end--;
    nextEnd--;
  }
  let index = 0;
  let raw = 0;
  function offset(target: number) {
    while (index < target) {
      if (previous[raw] === "\r" && previous[raw + 1] === "\n") raw++;
      raw++;
      index++;
    }
    return raw;
  }
  return (
    previous.slice(0, offset(start)) +
    next.slice(start, nextEnd) +
    previous.slice(offset(end))
  );
}
