@echo off
rem Startet die Goose Weboberflaeche als eigenes Fenster (Edge App Modus mit eigenem Profil). Benoetigt Node 23.6 oder neuer.
cd /d "%~dp0"
node start-app.mjs
if errorlevel 1 pause
