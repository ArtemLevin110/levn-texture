@echo off
rem Локальный просмотр сайта: модули JS не работают при открытии index.html двойным кликом
cd /d "%~dp0"
start "" http://localhost:5500/
python -m http.server 5500
