@echo off
rem Windows: dois cliques aqui abre o escritorio. Deixe esta janela aberta enquanto usa (fechar a janela fecha o escritorio).
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta o Node.js. Baixe a versao LTS em https://nodejs.org e abra de novo.
  pause
  exit /b 1
)
start "" "http://127.0.0.1:4747"
node servidor\index.js
pause
