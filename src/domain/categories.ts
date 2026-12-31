import type { Category } from "../shared/category.js";

// The storage query orders each sibling group. Use an explicit stack so
// deeply nested libraries need neither recursive calls nor nested JSON.
export function preorder(rows: Category[]): Category[] {
  const groups = new Map<string | null, Category[]>();
  for (const row of rows) {
    const siblings = groups.get(row.parentId);
    if (siblings) siblings.push(row);
    else groups.set(row.parentId, [row]);
  }
  const result: Category[] = [];
  const stack = (groups.get(null) ?? []).reverse();
  while (stack.length) {
    const row = stack.pop()!;
    result.push(row);
    const children = groups.get(row.id);
    if (children) {
      for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]!);
    }
  }
  if (result.length !== rows.length)
    throw new Error("Invalid category hierarchy.");
  return result;
}
