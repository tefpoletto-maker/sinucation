@echo off
cd /d "%~dp0"
echo Iniciando Sinucation v0.1 em http://127.0.0.1:8173 ...
start "" "http://127.0.0.1:8173"
python -m http.server 8173 --bind 127.0.0.1 --directory www
