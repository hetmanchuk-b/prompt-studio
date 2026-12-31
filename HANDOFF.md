# Handoff

[Stage 0](docs/specs/00-foundation.md) · 0.1 and 0.2 verified on Windows x64. Published 0.1 as `0ce82b8` on main.

- S0-1 passed. With Node.js 24.24.0 and pnpm 11.25.0, dependencies installed from the frozen lockfile with strict peers in a fresh directory using cached packages. Lint, formatting, type checks, tests and both builds passed. The compiled Fastify health route responded in process.
- S0-2 passed in the checkout. Git excluded synthetic private paths and kept migration, configuration example and lockfile paths eligible. This test skips in copies without Git metadata.
- S0-8 passed. The bundled better-sqlite3 binary ran a Drizzle migration and FTS5 query in a disposable database. See [ADR-002](docs/adr/002-runtime.md) for versions and the native build workaround.

- S0-3 passed. All three themes survived server restarts with a stable migration count. Invalid requests preserved the saved choice. The compiled server also reopened a temporary profile with System selected.
- S0-4 passed. Isolated profiles started with Dark. Invalid roots, checkout junctions, blocked paths, linked files, corrupt databases and read-only storage failed without fallback. The full check passed with 13 tests.

Next action: confirm 0.3 before implementing launchers, loopback serving, the themed shell and browser tests.
