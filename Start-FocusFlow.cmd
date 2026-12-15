@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo 請先安裝 Node.js 24 LTS，再重新開啟此檔案。 & pause & exit /b 1)
where ffprobe >nul 2>nul || echo 提醒：影片上傳需安裝 FFmpeg 並加入 PATH。
where ffmpeg >nul 2>nul || echo 提醒：自動製片需安裝 FFmpeg。
if not exist node_modules\sharp\package.json (
 call npm.cmd ci --include=dev --no-audit
 if errorlevel 1 (pause & exit /b 1)
)
node scripts\lab.js --local
pause
