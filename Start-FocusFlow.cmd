@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo 請先安裝 Node.js 24 LTS。 & pause & exit /b 1)
if not exist node_modules\express\package.json (
 call npm.cmd ci --no-audit
 if errorlevel 1 (pause & exit /b 1)
)
node scripts\tour-local.mjs
pause
