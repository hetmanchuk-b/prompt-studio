# Catalog search

[Stage 2.4](02-catalog.md) · [Catalog experience](02-discovery.md)

## Query

Send a JSON body to `POST /api/catalog/search`. The local service accepts up to 256 characters and 16 terms. Normalize Unicode to NFC, lowercase, and collapse runs of underscores and whitespace to one space. Keep punctuation and accents literal. Search across the canonical name and both alias origins. A tag appears once even if several fields match. Never use normalization for identity.

Match every term as a substring in any order. Prefer the exact normalized canonical name, then an exact alias, then a canonical prefix of the full query, then all terms as whole words, then remaining partial matches. The empty query browses by popularity. Within a tier use descending post count (unknown last), then original name and stable ID in SQLite binary order.

## Filters and pages

Omit categories to include all five types. An empty category list selects none. Bounds on post counts are inclusive and exclude unknown counts. Hidden and outdated default to false and can be selected independently. The optional Library filter checks for a personal tag link. Apply filters before pagination.

Return at most 100 rows with a continuation cursor or null. A changed catalog invalidates old pages. Restart from the first page on a stale cursor. Do not put private query text into URLs or logs. Debounce input for 125 ms and ignore obsolete responses. See [editing and preferences](02-discovery.md) for persisted filters and display choices.

## Million-tag benchmark

Run `node tests/catalog-search.bench.mjs` after building. This isolated Windows 11 run used an AMD Ryzen 5 7535HS, 12 logical processors, 15 GiB reported RAM, Node 24.24.0 and SQLite 3.54.1. One million synthetic General tags had varied counts and 200,000 aliases. The initial index refresh plus first browse took 15.5 seconds. The complete fixture database occupied 400 MiB.

Measured first-page Fastify requests through in-process injection, including JSON handling and excluding browser debounce and transport. One warm-up pass preceded five measured passes over browse, `blue_eyes`, `eyes blue`, `blu ey`, `lue`, `ey`, `blue`, `b`, `quiet 731`, `7319`, `moon417` and `missing`. Across 60 requests the median was **11.1 ms** and the nearest-rank 95th percentile was **95.4 ms**. One `lue` request took 120.8 ms. The 100 ms target is for typical responses.

Two additional first-page probes, `quiet` (200,000 matches) and `tone` (990,000), each took about 3 ms with the [ordered window](../adr/008-catalog-search.md). Later pages and broad partial matches can require ranking all candidates. This fixture does not measure package download, CSV validation, real-world term distributions or rendering. See [the 2.8 workflow measurements](02-workflow.md) for imports and HTTP latency after restart.
