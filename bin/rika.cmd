@echo off
rem rika on the PATH for cmd and PowerShell. Node, or else Bun.
where node >nul 2>nul
if errorlevel 1 (bun "%~dp0rika.mjs" %*) else (node "%~dp0rika.mjs" %*)
