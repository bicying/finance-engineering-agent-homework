@echo off
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 serve.py
) else (
  python serve.py
)
if errorlevel 1 (
  echo.
  echo 工作台启动失败。请确认已安装 Python 3，并重新运行此文件。
  pause
)
