@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title Что поесть? — локальный сервер

where node >nul 2>nul
if not errorlevel 1 goto use_node

where py >nul 2>nul
if not errorlevel 1 goto use_py

where python >nul 2>nul
if not errorlevel 1 goto use_python

echo.
echo Не найден ни Node.js, ни Python.
echo Установите Node.js с https://nodejs.org или Python с https://python.org
echo и запустите этот файл снова.
echo.
pause
exit /b 1

:use_node
node scripts\serve.mjs %*
goto done

:use_py
py -3 scripts\serve.py %*
goto done

:use_python
python scripts\serve.py %*
goto done

:done
if errorlevel 1 pause
endlocal
