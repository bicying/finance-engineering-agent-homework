@echo off
chcp 65001 >nul
cd /d "%~dp0"
py -3 -c "import sys" >nul 2>nul
if errorlevel 1 (
  python "01 工作台程序\serve.py"
) else (
  py -3 "01 工作台程序\serve.py"
)
if errorlevel 1 (
  echo.
  echo 工作台启动失败。请确认已安装 Python 3，并重新运行此文件。
  pause
)
