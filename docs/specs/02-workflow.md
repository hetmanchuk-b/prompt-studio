# Catalog workflow measurements

## Reproduce

Run `pnpm check`, `pnpm test:e2e` and then `node --experimental-strip-types tests/catalog-workflow.bench.mjs` from the checkout root. Use a quiet checkout and the pinned Node version with Chromium or Edge installed. The benchmark uses the production build, disposable profiles, a fresh browser context per service start and generated CSVs. It fails if browser traffic leaves the local origin, the checkout snapshot changes, staging files survive dismissal or another profile sees the data.

This Windows 11 run used build 22631, an AMD Ryzen 5 7535HS with 12 logical processors, 15,611 MiB of reported RAM and Node 24.24.0. Both imports used the same 35,038,918-byte tag file and 45,900,006-byte pair file. One million General tags have deterministic post counts, 200,000 aliases and one million distinct pairs forming a ring. Every tag has two neighbors. The fixture exercises size and indexing. Its pair distribution does not represent the most popular real tags.

## Two complete replacements

Playwright submitted both files, selected full replacement, checked the preview and explicitly applied it. Times are wall seconds including UI polling. The total starts at the import click and includes filling out the preview form. The input files were already generated and selected.

| Pass   | Upload | Validate and compare | Apply | Total | Server peak MiB | Profile peak MiB | After apply MiB |
| ------ | -----: | -------------------: | ----: | ----: | --------------: | ---------------: | --------------: |
| First  |   3.57 |                19.10 | 55.62 | 78.33 |           246.5 |            682.6 |           513.3 |
| Repeat |   2.87 |                26.71 | 50.55 | 80.17 |           251.9 |            941.2 |           513.5 |

Sampled process RSS and logical file lengths every 200 ms. Peaks can miss shorter spikes. RSS includes the Node service, SQLite and import worker, excluding the browser and Playwright driver. Profile sizes include staging and journal files while present, excluding original CSVs. SQLite 3.54.1 retained 513.5 MiB after shutdown. The two replacements produced one million tags, 200,000 aliases, one million pairs and zero Library cards. All tags were unchanged on the second pass. Reimport still rebuilds statistics and indexes, so allow extra disk space and time even with identical files.

## Search after restart

A fresh service process answered the [2.4 query mix](02-search.md#million-tag-benchmark) over loopback HTTP. Each of 12 queries ran once to warm up and five more times for 60 first-page samples. Timing includes request serialization, transport and JSON decoding, excluding UI debounce and rendering. Percentiles use nearest rank.

The median was **11.9 ms**, p95 **100.2 ms** and maximum **106.6 ms**. Four responses exceeded 100 ms, two each for `lue` and `blue`. Typical requests met the 100 ms design target. The slowest requests exceeded it. A preliminary run measured 14.1 ms median and 106.9 ms p95. The table uses the final run with Playwright loaded only in the driver. Timings vary with machine load.

## Offline and recovery checks

After restart, Playwright found an alias, verified the known pair count and score, edited personal fields and created a symmetric link. It selected tags across searches, reordered them, saved a preset with a weight and literal text, reloaded, then reopened the linked card. No off-origin requests occurred. A separate profile returned no tags or cards.

The Windows launcher suite checks Library editing, categories, previews, search, selection and Trash in addition to Catalog. Separate small fixtures in `tests/catalog-reimport.test.ts` inject activation failures in tag and index writes and verify the prior state after restart. The large run did not simulate power loss or download a live package.
