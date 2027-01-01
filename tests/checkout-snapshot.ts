import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
const root = process.cwd();
export function snapshot(base = root) {
  const entries: string[] = [];
  function visit(directory: string) {
    for (const name of readdirSync(directory).sort()) {
      if ([".git", "node_modules", ".idea"].includes(name)) continue;
      const path = join(directory, name);
      const stat = lstatSync(path);
      const key = relative(base, path);
      if (stat.isDirectory()) {
        entries.push(key + "/");
        visit(path);
      } else if (
        stat.isFile() &&
        (base !== root ||
          !/(^\.env|\.sqlite|\.db($|-)|\.log$|\.bak$)/i.test(name))
      ) {
        entries.push(
          key +
            ":" +
            createHash("sha256").update(readFileSync(path)).digest("hex"),
        );
      } else {
        entries.push(key);
      }
    }
  }
  visit(base);
  return entries;
}
