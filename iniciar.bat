@echo off
chcp 65001 >nul
title Malla al Tiro
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Malla al Tiro necesita Node.js para correr en tu computador.
  echo  Instalalo desde https://nodejs.org  ^(boton LTS^)  y despues haz doble clic aqui de nuevo.
  echo.
  pause
  exit /b 1
)

echo.
echo  Iniciando Malla al Tiro...
node servidor-local.mjs
if errorlevel 1 (
  echo.
  echo  Algo fallo al iniciar el servidor. Revisa el mensaje de arriba.
  pause
)
