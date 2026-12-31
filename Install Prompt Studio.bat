@echo off
setlocal
cd /d "%~dp0" || exit /b 1
node -e "process.exit(process.versions.node === '24.24.0' ? 0 : 1)" || goto prerequisites
where npm.cmd >nul 2>&1 || goto prerequisites
call npm.cmd exec --yes --package=pnpm@11.25.0 -- pnpm install --frozen-lockfile --strict-peer-dependencies || goto failed
call npm.cmd exec --yes --package=pnpm@11.25.0 -- pnpm build || goto failed
echo Installation complete. Run Start Prompt Studio.bat.
if not "%PROMPT_STUDIO_NO_BROWSER%"=="1" pause
exit /b 0
:prerequisites
echo Install Node.js 24.24.0 with npm first.
:failed
echo Installation failed.
if not "%PROMPT_STUDIO_NO_BROWSER%"=="1" pause
exit /b 1
