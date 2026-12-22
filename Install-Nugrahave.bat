@echo off
title Installer Ekstensi Nugrahave
echo Memasang ekstensi Nugrahave ke Premiere Pro...

:: 1. Aktifkan PlayerDebugMode untuk CSXS 11 & 12
reg add "HKCU\Software\Adobe\CSXS.11" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul
reg add "HKCU\Software\Adobe\CSXS.12" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul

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
