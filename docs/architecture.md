# Architecture

A Windows batch launcher starts one Node.js process. Fastify serves the built React client and a same-origin local API on loopback. Development uses Vite. Reject unexpected hosts and origins. Do not enable permissive CORS.

| Component                                        | Responsibility                                                          |
| ------------------------------------------------ | ----------------------------------------------------------------------- |
| React, TypeScript, Vite, Tailwind CSS, shadcn/ui | Workspace, accessible controls and local interaction state              |
| TypeScript domain modules                        | Prompt parsing, ordering, routing, serialization and undo operations    |
| Fastify services                                 | Input validation, workflow inspection, projects and transfer operations |
| SQLite with Drizzle ORM                          | Versioned migrations, relationships, indexing and durable preferences   |
| Profile storage                                  | Managed images, previews and backups referenced by stable IDs           |

Use pnpm, ESLint, Prettier, Vitest and Playwright. Keep state management simple until editing requirements justify another dependency.

On a port conflict the launcher sends a fresh random challenge to loopback. The server computes an HMAC using a random secret stored in the local database, the canonical database path, port and challenge. Only a matching response permits browser launch. The secret is machine-local metadata and must be excluded from portable archives. This check identifies a running instance and does not authenticate API clients.

The editor should keep a single ordered model with raw text spans for unfamiliar syntax. Store template revisions and resolved prompt content with project versions so later library edits cannot rewrite history. Treat workflow files as data and never execute embedded content.
