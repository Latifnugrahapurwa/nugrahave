@echo off
title Build ZXP Nugrahave
echo Menyiapkan package .zxp untuk Nugrahave...
echo.
echo Pastikan ZXPSignCmd.exe tersedia di PATH atau di folder ini.
set EXT_DIR=%~dp0.
set CERT_FILE=%~dp0nugrahave-cert.p12
set OUT_ZXP=%~dp0Nugrahave-v1.0.0.zxp

if not exist "%CERT_FILE%" (
  echo [1/2] Membuat sertifikat self-signed baru...
  ZXPSignCmd -selfSignedCert ID Yogyakarta Nugrahave "Nugrahave Studio" "nugrahave123" "%CERT_FILE%"
)

echo [2/2] Menandatangani dan mengemas ke %OUT_ZXP%...
ZXPSignCmd -sign "%EXT_DIR%" "%OUT_ZXP%" "%CERT_FILE%" "nugrahave123" -tsa http://timestamp.digicert.com

echo.
echo Selesai! File siap dipasang lewat ZXP Installer: %OUT_ZXP%
pause
