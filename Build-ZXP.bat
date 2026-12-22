@echo off
setlocal
title Build ZXP Nugrahave
echo Pastikan ZXPSignCmd.exe tersedia di PATH atau di folder ini.
set "SRC=%~dp0"
set "STAGE=%TEMP%\nugrahave-build"
set "CERT_FILE=%USERPROFILE%\nugrahave-cert.p12"
set "OUT_ZXP=%~dp0Nugrahave-v13.0.0.zxp"
set /p "CERT_PASS=Password sertifikat: "
if "%CERT_PASS%"=="" goto :gagal

if not exist "%CERT_FILE%" (
  ZXPSignCmd -selfSignedCert ID Yogyakarta Nugrahave "Nugrahave Studio" "%CERT_PASS%" "%CERT_FILE%" || goto :gagal
)

:: Hanya folder ekstensi yang dikemas (tanpa .git, skrip build, atau sertifikat)
if exist "%STAGE%" rmdir /s /q "%STAGE%"
for %%D in (CSXS client host presets\built-in) do (
  xcopy "%SRC%%%D" "%STAGE%\%%D\" /e /i /q /y >nul || goto :gagal
)

if exist "%OUT_ZXP%" del "%OUT_ZXP%"
ZXPSignCmd -sign "%STAGE%" "%OUT_ZXP%" "%CERT_FILE%" "%CERT_PASS%" -tsa http://timestamp.digicert.com || goto :gagal
rmdir /s /q "%STAGE%"
echo Selesai: %OUT_ZXP%
pause
exit /b 0

:gagal
echo Build GAGAL.
pause
exit /b 1
