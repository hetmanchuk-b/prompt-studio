import type Database from "better-sqlite3";
import type { ImportIssue, ImportPreview } from "../shared/catalog-import.js";

// Only the disposable database is written during validation.
export function validation(db: Database.Database, report: ImportPreview) {
  db.exec(`
    CREATE TABLE stage.incoming(
      row INTEGER PRIMARY KEY, name TEXT UNIQUE, category INTEGER, posts INTEGER,
      aliases TEXT, conflict INTEGER DEFAULT 0
    );
    CREATE TABLE stage.statistics(
      a INTEGER, b INTEGER, row INTEGER, frequency INTEGER, conflict INTEGER DEFAULT 0,
      PRIMARY KEY(a,b)
    ) WITHOUT ROWID;
    CREATE TABLE stage.issues(file TEXT, row INTEGER, reason TEXT, PRIMARY KEY(file DESC,row)) WITHOUT ROWID;
  `);
  const issue = db.prepare("INSERT INTO stage.issues VALUES (?,?,?)");
  function reject(
    file: ImportIssue["file"],
    row: number,
    reason: ImportIssue["reason"],
  ) {
    report[file].rejected++;
    issue.run(file, row, reason);
  }
  const addTag = db.prepare(
    "INSERT INTO stage.incoming(row,name,category,posts,aliases) VALUES(?,?,?,?,?) ON CONFLICT(name) DO NOTHING",
  );
  const existingTag = db.prepare<
    [string],
    {
      row: number;
      category: number;
      posts: number;
      aliases: string;
      conflict: number;
    }
  >("SELECT * FROM stage.incoming WHERE name=?");
  const conflictTag = db.prepare(
    "UPDATE stage.incoming SET conflict=1 WHERE row=?",
  );
  const addPair = db.prepare(
    "INSERT INTO stage.statistics(a,b,row,frequency) VALUES(?,?,?,?) ON CONFLICT DO NOTHING",
  );
  const existingPair = db.prepare<
    [number, number],
    { row: number; frequency: number; conflict: number }
  >("SELECT * FROM stage.statistics WHERE a=? AND b=?");
  const conflictPair = db.prepare(
    "UPDATE stage.statistics SET conflict=1 WHERE a=? AND b=?",
  );
  const find = db.prepare<[string], { row: number }>(
    "SELECT row FROM stage.incoming WHERE name=? AND conflict=0",
  );
  // The package repeatedly references the same small set of names.
  const cache = new Map<string, number>();
  function endpoint(name: string) {
    if (name.includes("\0")) return;
    const known = cache.get(name);
    if (known) return known;
    const id = find.get(name)?.row;
    if (id && name.length <= 256 && cache.size < 50000) cache.set(name, id);
    return id;
  }

  function tag(row: number, fields: string[]) {
    report.tags.total++;
    const [name, category, count, aliases] = fields;
    if (
      fields.length !== 4 ||
      name === undefined ||
      category === undefined ||
      count === undefined ||
      aliases === undefined
    )
      return reject("tags", row, "columns");
    if (
      !name ||
      name.trim() !== name ||
      name.includes("\0") ||
      aliases.includes("\0")
    )
      return reject("tags", row, "name");
    if (!/^[01345]$/.test(category)) return reject("tags", row, "category");
    if (!/^\d+$/.test(count) || !Number.isSafeInteger(Number(count)))
      return reject("tags", row, "count");
    const values = JSON.stringify([
      ...new Set(
        aliases
          .split(",")
          .map((a) => a.trim())
          .filter(Boolean),
      ),
    ]);
    if (addTag.run(row, name, Number(category), Number(count), values).changes)
      return;
    const previous = existingTag.get(name)!;
    if (!previous.conflict) {
      if (
        previous.category === Number(category) &&
        previous.posts === Number(count) &&
        previous.aliases === values
      ) {
        report.tags.duplicate++;
        return;
      }
      conflictTag.run(previous.row);
      reject("tags", previous.row, "conflict");
    }
    reject("tags", row, "conflict");
  }

  function pair(row: number, fields: string[]) {
    report.pairs.total++;
    const [left, right, count] = fields;
    if (
      fields.length !== 3 ||
      left === undefined ||
      right === undefined ||
      count === undefined
    )
      return reject("pairs", row, "columns");
    const x = endpoint(left),
      y = endpoint(right);
    if (!x || !y) return reject("pairs", row, "unknown");
    if (x === y) return reject("pairs", row, "self");
    const value = Number(count);
    if (
      !/^\d+(?:\.0+)?$/.test(count) ||
      !Number.isSafeInteger(value) ||
      value <= 0
    )
      return reject("pairs", row, "count");
    const a = Math.min(x, y),
      b = Math.max(x, y);
    if (addPair.run(a, b, row, value).changes) {
      report.pairs.accepted++;
      return;
    }
    const previous = existingPair.get(a, b)!;
    if (!previous.conflict) {
      if (previous.frequency === value) {
        report.pairs.duplicate++;
        return;
      }
      conflictPair.run(a, b);
      report.pairs.accepted--;
      reject("pairs", previous.row, "conflict");
    }
    reject("pairs", row, "conflict");
  }
  return { tag, pair };
}
