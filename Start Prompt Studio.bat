@echo off
setlocal
cd /d "%~dp0" || exit /b 1
node -e "process.exit(process.versions.node === '24.24.0' ? 0 : 1)" || goto missing
if not exist "dist\server\main.js" goto missing
if not exist "dist\client\index.html" goto missing
if not exist "migrations\meta\_journal.json" goto missing
if not exist "node_modules\fastify\package.json" goto missing
node "dist\server\main.js"
if errorlevel 1 goto failed
exit /b 0
:missing
echo Check Node.js 24.24.0 and run Install Prompt Studio.bat first.
:failed
if not "%PROMPT_STUDIO_NO_BROWSER%"=="1" pause
exit /b 1
