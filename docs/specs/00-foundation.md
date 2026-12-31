# Stage 0 · Foundation

Status: increments 0.1–0.3 implemented. See [handoff](../../HANDOFF.md) for Windows verification and limits. Covers DATA-1 and the first persistence check for UI-1.

Goal: launch a minimal local shell on Windows and verify a private profile survives restart. Defer user libraries, workflow parsing, editor behavior and archive implementation.

## 0.1 · Toolchain

Follow [ADR-002](../adr/002-runtime.md). Scaffold one package with separate modules under `src/client`, `src/server`, `src/domain` and `src/shared`. Pin dependencies, add ignore rules and document reproducible Windows setup.

- S0-1: A clean install with the lockfile passes lint, formatting, type checks, unit tests and build.
- S0-2: A synthetic SQLite file, sidecars, local environment and backup files are excluded once Git is available. Track migrations and safe configuration examples.
- S0-8: On Windows, load the selected driver, run a Drizzle migration and query an FTS5 table using a disposable database. Record the verified versions.

## 0.2 · Private profile

Use `studio.sqlite` under the [default profile](../privacy.md) or the directory specified by `PROMPT_STUDIO_PROFILE_DIR`. Create storage only as needed. Persist the theme through the local API. Run integration tests with disposable directories.

Require an absolute profile path and check the resolved parent before creating missing directories. On Windows require a drive letter and reject UNC aliases. Reject linked database files and sidecars. Startup errors must not disclose local paths. Close the database on shutdown or failed initialization.

`GET /api/preferences/theme` returns the current choice. `PUT` accepts exactly one field, e.g. `{"theme":"system"}`, and returns the saved choice. The allowed values are `dark`, `light` and `system`. Reject invalid JSON bodies with HTTP 400. Exercise the API in process until 0.3 adds the listener.

- S0-3: A fresh profile outside the source root defaults to Dark. Light, Dark and System persist across restarts without duplicate migrations. Invalid values are rejected and leave the previous choice intact.
- S0-4: An unwritable path or path resolving inside the checkout stops startup with a useful error and no fallback database. A second isolated profile sees only defaults.

## 0.3 · Windows launch

Provide two launchers. `Install Prompt Studio.bat` installs locked dependencies and builds the app. `Start Prompt Studio.bat` checks prerequisites, starts the built server and opens the default browser after startup succeeds. Default to `http://127.0.0.1:3210` with a configurable port. Document setup, overrides, Ctrl+C shutdown and troubleshooting.

Use `PROMPT_STUDIO_PORT` for a decimal port from 1 to 65535. Set `PROMPT_STUDIO_NO_BROWSER=1` to suppress browser launch and interactive pauses in automation. On a busy port, verify a fresh challenge against the selected profile before opening the URL. Never send the profile path or its private key over HTTP. Test shutdown through the same close routine as Ctrl+C.

Show the app name, a top bar with a shadcn/ui theme control and an empty workspace. Use shared color, spacing and typography tokens and local fonts and icons. Ship English only. Keep UI messages in an English catalog with stable keys, including accessible labels and errors. Defer other translations, a language selector and the editor layout.

- S0-5: After installation, launch from a path containing spaces without internet or ComfyUI. Playwright changes the preference and confirms persistence after server restart.
- S0-6: Verify loopback binding and rejection of unexpected hosts and origins. A repeat launch opens a verified running instance for the same profile. An unrelated listener or different profile produces a clear error without opening the browser. Ctrl+C releases the port and database.
- S0-7: Compare the checkout before and after the production session. No profile files or user values appear in source, generated reports or logs.
- S0-9: System follows OS theme changes. Explicit Light and Dark remain fixed. Verify English UI offline and substitute test messages without editing components.

Record check results by case ID and unresolved issues in the [handoff](../../HANDOFF.md).
