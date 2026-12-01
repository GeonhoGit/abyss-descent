@echo off
setlocal
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required to run this game.
  pause
  exit /b 1
)
node "%~dp0tools\launch-game.cjs"
if errorlevel 1 pause
