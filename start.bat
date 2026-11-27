@echo off
rem Startet die Goose Weboberflaeche. Benoetigt Node 23.6 oder neuer.
cd /d "%~dp0"
set URL=http://127.0.0.1:4777
start "" /b cmd /c "timeout /t 2 /nobreak >nul & (where msedge >nul 2>nul && start "" msedge --app=%URL% || start "" %URL%)"
node server\main.ts
pause
