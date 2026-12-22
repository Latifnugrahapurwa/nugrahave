# Nugrahave v13

Panel CEP untuk Premiere Pro 22.0 ke atas.

## Fitur
- Browse: impor folder preset (`.mogrt`, `.mp4`, `.mov`), cari, pratinjau, klik dua kali atau + Add untuk memasang di playhead. Seret ke Timeline aktif secara default (centang "Seret") dan bersifat eksperimental: Premiere dapat menimpa klip di titik lepas.
- Edit: ubah teks, warna, dan parameter klip yang dipilih.
- Media Replacement: panel hanya mengimpor file; mengisi slot tetap lewat Properties karena ExtendScript tidak mendukungnya.

## Instalasi pengembangan
- Windows: jalankan `Install-Nugrahave.bat`.
- macOS: `sh install-mac.command` (belum diuji).

Keduanya mengaktifkan `PlayerDebugMode`, yang mengizinkan ekstensi tak bertanda tangan. Untuk distribusi, gunakan ZXP bertanda tangan (`Build-ZXP.bat`).

## Distribusi
ZXP dan installer hanya menyertakan `presets/built-in`. Isi `presets/user` tidak ikut.

## Data pengguna
Folder `Nugrahave` di data aplikasi pengguna (Windows: `%APPDATA%\Nugrahave`).

## Struktur client
`core.js`, `library.js`, `preview.js`, `dragdrop.js`, `browser.js`, `editor.js`, `main.js` (dimuat berurutan).

## Catatan
Render pratinjau dan penambahan track memakai QE API yang tidak terdokumentasi. Uji ulang setiap Premiere diperbarui.
