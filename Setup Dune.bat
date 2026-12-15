@echo off
rem Double-click to install what Play Dune.bat needs: Python 3 and ffmpeg, with winget. It runs tools\setup.ps1.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "tools\setup.ps1" %*
echo.
pause
