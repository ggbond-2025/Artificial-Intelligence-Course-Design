@echo off
setlocal
title QuickGuess
cd /d "%~dp0" || exit /b 1
set "PYTHON_EXE=python"
if exist ".venv\Scripts\python.exe" set "PYTHON_EXE=.venv\Scripts\python.exe"
"%PYTHON_EXE%" launch.py
if errorlevel 1 pause
