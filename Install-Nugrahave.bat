@echo off
setlocal
title Nugrahave v14.2.0 - Development
for %%F in (client\studio.js client\index.html client\CSInterface.js host\index.jsx CSXS\manifest.xml) do (
  if not exist "%~dp0%%F" (
    echo File %%F tidak ada. Gabungkan patch dengan repository lengkap.
    pause
    exit /b 1
  )
)
echo Mode development mengizinkan ekstensi CEP tanpa tanda tangan untuk CSXS 11 dan 12.
choice /C YN /M "Lanjutkan"
if errorlevel 2 exit /b 1
echo Memasang ekstensi Nugrahave ke Premiere Pro...

:: 1. Aktifkan PlayerDebugMode untuk CSXS 11 & 12
reg add "HKCU\Software\Adobe\CSXS.11" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul || goto :gagal
reg add "HKCU\Software\Adobe\CSXS.12" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul || goto :gagal

:: 2. Pastikan folder CEP user ada
if not exist "%APPDATA%\Adobe\CEP\extensions" mkdir "%APPDATA%\Adobe\CEP\extensions"

:: 3. Hapus link lama jika ada, lalu buat junction baru ke folder ini
if exist "%APPDATA%\Adobe\CEP\extensions\Nugrahave" rmdir "%APPDATA%\Adobe\CEP\extensions\Nugrahave"
if exist "%APPDATA%\Adobe\CEP\extensions\Nugrahave" goto :gagal
mklink /J "%APPDATA%\Adobe\CEP\extensions\Nugrahave" "%~dp0." || goto :gagal

echo.
echo Selesai! Silakan restart Premiere Pro lalu buka Window ^> Extensions ^> Nugrahave.
pause
exit /b 0

:gagal
echo.
echo GAGAL: folder "%APPDATA%\Adobe\CEP\extensions\Nugrahave" masih ada atau link tidak bisa dibuat.
echo Pindahkan atau hapus folder tersebut, lalu jalankan lagi.
pause
exit /b 1
