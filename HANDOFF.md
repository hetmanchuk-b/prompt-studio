# Handoff

[Stage 0](docs/specs/00-foundation.md) · 0.1 verified on Windows x64. Git origin points to the owner's empty GitHub repository. No publication yet.

- S0-1 passed. With Node.js 24.24.0 and pnpm 11.25.0, dependencies installed from the frozen lockfile with strict peers in a fresh directory using cached packages. Lint, formatting, type checks, tests and both builds passed. The compiled Fastify health route responded in process.
- S0-2 passed in the checkout. Git excluded synthetic private paths and kept migration, configuration example and lockfile paths eligible. This test skips in copies without Git metadata.
- S0-8 passed. The bundled better-sqlite3 binary ran a Drizzle migration and FTS5 query in a disposable database. See [ADR-002](docs/adr/002-runtime.md) for versions and the native build workaround.

Next action: confirm 0.2 before implementing profile resolution and theme persistence. The launchers and browser tests belong to 0.3.
