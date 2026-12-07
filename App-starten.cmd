@echo off
chcp 65001 >nul
title Stoff-App - Testserver
cd /d "%~dp0"
echo.
echo  Stoff-App wird vorbereitet ...
echo.
if not exist node_modules (
  echo  Erster Start: Bausteine werden geladen, das dauert einmalig etwas.
  call npm install || goto fehler
)
call npm run build || goto fehler
echo.
echo  =====================================================
echo   Stoff-App laeuft unter  http://localhost:4173/
echo   Dieses Fenster offen lassen, solange du testest.
echo   Zum Beenden: Fenster schliessen.
echo  =====================================================
echo.
start "" /min cmd /c "timeout /t 3 >nul & start chrome http://localhost:4173/"
call npm run preview
goto ende
:fehler
echo.
echo  Da ist etwas schiefgelaufen. Bitte ein Foto von diesem Fenster an Claude schicken.
pause
:ende
