#!/bin/sh
# Instalasi pengembangan di macOS
set -e
SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="$HOME/Library/Application Support/Adobe/CEP/extensions/Nugrahave"
defaults write com.adobe.CSXS.11 PlayerDebugMode 1
defaults write com.adobe.CSXS.12 PlayerDebugMode 1
mkdir -p "$(dirname "$DEST")"
if [ -e "$DEST" ] && [ ! -L "$DEST" ]; then
  echo "GAGAL: $DEST sudah ada dan bukan link."
  exit 1
fi
ln -sfn "$SRC" "$DEST"
echo "Selesai. Restart Premiere Pro, lalu buka Window > Extensions > Nugrahave."
