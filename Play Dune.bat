@echo off
rem Double-click to build (the first time) and play Dune in your browser. It runs tools\launch.py.
cd /d "%~dp0"
where py >nul 2>&1 && (py -3 -I tools\launch.py %* & goto end)
where python >nul 2>&1 && (python -I tools\launch.py %* & goto end)
echo Python 3 is needed. Install it from https://www.python.org/downloads/ and try again.
:end
echo.
pause
