# Prompt Studio

A local Windows workspace for building ComfyUI prompts by hand. The current development scaffold checks the toolchain. Prompt editing and the Windows launchers are still planned.

## Windows development

Install Git, Node.js 24.24.0 and pnpm 11.25.0. From the checkout root in PowerShell, run

```powershell
node --version
pnpm.cmd --version
pnpm.cmd install --frozen-lockfile --strict-peer-dependencies
pnpm.cmd check
```

The first install needs network access for packages and the native SQLite driver. The pinned SQLite package includes Windows binaries. Keep its implicit native rebuild disabled in `pnpm-workspace.yaml`.

`check` runs ESLint, Prettier, TypeScript, Vitest and the client and server builds. The SQLite test uses a disposable database. The ignore test needs a Git checkout. Playwright browsers are deferred to the launcher tests.

Run `pnpm.cmd dev` for the Vite client preview and stop it with Ctrl+C. The server factory is tested in process and does not start a listener. Build output goes to `dist/client` and `dist/server` with shared modules under `dist/shared`.

## Project guides

- [Agent instructions](AGENTS.md) cover spec-driven development and documentation rules.
- [Handoff](HANDOFF.md) records current progress and the next task.
- [Documentation index](docs/README.md) links product requirements, design and delivery stages.

Keep personal data outside the source tree. Only use synthetic examples in public materials.
