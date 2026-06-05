@echo off
setlocal
cd /d "%~dp0"

if not exist config.json (
  echo config.json not found.
  echo Copying config.example.json to config.json...
  copy config.example.json config.json >nul
  echo.
  echo Edit config.json and set your Discord Application Client ID before running again.
  pause
  exit /b 1
)

node src\index.js
