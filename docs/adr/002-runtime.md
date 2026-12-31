# 002 · Windows runtime and SQLite

Status: accepted for Stage 0, verified on Windows x64.

Use one package with separate client, server, domain and shared modules. Keep domain logic independent of React and storage. A single package simplifies installation and builds for one local application.

Target Node.js 24.24.0 LTS and pnpm 11.25.0. Use React 19, Tailwind CSS 4 and Fastify 5 with the [architecture stack](../architecture.md). Pin compatible stable versions in 0.1.

Use better-sqlite3 13.2.0 (SQLite 3.54.1) with Drizzle ORM 0.45.4. The package ships Windows binaries. The implicit node-gyp rebuild failed on Windows, so pnpm skips that build for this package. The bundled binary passed the migration and FTS5 test. Recheck binary availability when upgrading.

Separate installation and build from offline startup. The initial release uses an installed Node.js runtime and the default browser. Bundling a desktop runtime is deferred.
