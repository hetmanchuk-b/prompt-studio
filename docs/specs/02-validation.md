# Validation and activation

[Stage 2.3](02-catalog.md) · [Transfer](02-import.md) · [Package format](02-package.md)

## Preview

Start validation from staged files. The recommended package replaces only its pinned source. Local CSVs use a separate, case-sensitive source label (trimmed, 1–80 characters, default `default`). Reuse the same label to update that catalog. Default to a partial update. Allow explicit full replacement. Use both file digests to identify a local revision.

Read UTF-8 CSV records in order. Count the header as record 1 even when a quoted value spans multiple lines. Invalid encoding, malformed quoting, records over 1 MiB and unreadable files stop validation. Report individual field errors by file, record number and reason. Keep private values out of reports and logs.

- Expect four tag fields. Preserve exact nonblank names without surrounding whitespace. Allow category codes 0, 1, 3, 4 and 5. Require nonnegative integer post counts. Split aliases after CSV decoding, trim, drop blanks and retain the first occurrence of each exact value. Reject NUL characters.
- Expect three statistics fields. Match both endpoints to accepted tags in the same input, ignore direction and reject self-links. Accept positive whole counts including a zero fractional part. All counts must be safe integers.
- Count identical repetitions separately. If valid definitions disagree, reject the first and conflicting definitions for that key. Earlier identical repetitions stay in the duplicate count. A rejected tag row blocks retirement of missing tags for the entire import. Pair errors do not affect retirement.
- Compare accepted tags by [source identity](../adr/006-catalog-identity.md), category, post count, ordered source aliases and availability. Returning outdated tags count as updated. Count newly outdated tags separately from input totals. Show accepted and rejected pair totals and distinct covered tags. Page through errors in groups of 50.

## Apply

Require at least one accepted tag and explicit confirmation. Canceling before confirmation drops the staged data. Replace statistics for this source with only the reviewed pairs, including clearing old statistics for a tag-only import. Warn before clearing prior statistics. Never alter personal rows or other sources.

Keep the [package credits and license](02-package.md) with each downloaded revision in the profile. A local label never grants a package attribution.

Run validation and activation off the server event loop. Use a disposable profile database for validated data and issues. Refuse a stale preview if the source revision has changed. Activate in one SQLite transaction. A failure rolls back all writes. Once activation begins, wait for the result before discarding. Dismiss the result to start another import.
