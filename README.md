# Nugrahave 13.5.0

Panel CEP untuk Premiere Pro. Manifest menargetkan Premiere 22+ dengan CSXS 11+. Verifikasi versi Premiere yang dipakai sebelum menggunakan panel pada project produksi.

## Memasang pembaruan

1. Tutup Premiere. Cadangkan project dan folder data Nugrahave di AppData.
2. Ekstrak isi ZIP di root salinan repository berbasis commit `c1b603d`. Gabungkan folder, timpa file yang sama. Pertahankan file lama lain, termasuk CSInterface.js, history.js, scrub.js, effects.js dan presets/built-in.
3. Untuk GitHub, commit isi hasil ekstraksi termasuk .github/workflows dan .gitignore. ZIP ini hanya berisi perubahan. Di Windows, bila sudah memakai junction ke folder tersebut, buka lagi Premiere. Untuk instalasi pengembangan pertama, jalankan Install-Nugrahave.bat. Di macOS gunakan `sh install-mac.command` (belum diuji).
4. Buka Window → Extensions → Nugrahave. Uji pada salinan project dahulu.

Skrip instalasi pengembangan mengaktifkan PlayerDebugMode. Installer Inno 13.5 tidak mengubah registry dan memerlukan CEP yang sudah mengizinkan ekstensi development. Untuk paket bertanda tangan gunakan Build-ZXP.bat beserta ZXPSignCmd. Paket hanya menyertakan preset built-in. Folder built-in masih kosong pada versi awal.

## Penggunaan

- Browse → Import Folder untuk MOGRT, MOV dan MP4. Tombol Batal menghentikan impor setelah operasi file yang sedang berjalan selesai. File asli tetap di tempatnya.
- Klik dua kali atau + Add untuk MOGRT. Sediakan track video atas dan satu track audio yang tidak dikunci, tidak di-mute dan kosong dari playhead hingga akhir. Ini berlaku juga untuk template tanpa audio. Panel tidak menambah track atau membuat marker.
- Untuk MP4/MOV, + Bin atau klik dua kali mengimpor salinan ke Nugrahave Media. Tempatkan video di timeline lewat Premiere. Salinan video dipertahankan saat folder dihapus agar referensi project tetap tersedia.
- Preview memakai thumbnail MOGRT atau file pendamping bernama sama dengan ekstensi gif, webm, png atau jpg. Render AE menggunakan aerender.exe Windows untuk template After Effects yang kompatibel dan template Lossless AVI tanpa kompresi. Klik kanan pada kartu MOGRT untuk merender ulang. Cache lama mungkin perlu dirender lagi. Render melalui sequence aktif dan drag dari Browse telah dihapus.
- Edit mengubah klip pertama yang dipilih. Undo/Redo berlaku untuk properti yang diedit lewat panel selama sesi tersebut. Jika pilihan, susunan efek, atau nilai berubah di luar panel, tekan Sync dan periksa kembali. Ganti media lewat Properties di Premiere.
- Effects dan transisi memakai QE API. Uji kembali setelah pembaruan Premiere.

## Data dan pengujian

Data pengguna Windows berada di %APPDATA%/Nugrahave. Penghapusan folder menyimpan manifest terlebih dahulu, kemudian membersihkan salinan MOGRT dan preview lokal yang tidak dipakai. Cadangkan aset lama sebelum menghapus folder. Jangan gunakan dua instance panel untuk menulis library yang sama bersamaan.

Jalankan `node --test tests/regression.test.js` dengan Node 22 atau 24. Tes memakai simulasi API Adobe dan DOM. Sampel lama di presets/user bersifat opsional. .gitignore tidak menghapus aset atau dump yang sudah dilacak Git. Tinjau hak distribusi sebelum memublikasikan repository. Untuk berhenti melacaknya sambil mempertahankan salinan lokal, gunakan `git rm -r --cached --ignore-unmatch presets/user nugrahave-dump.txt` dan tinjau staged changes. Riwayat Git lama tetap tersimpan.

### Pemeriksaan di Adobe

- Buka sequence duplikat, coba Add pada track sibuk dan terkunci, lalu pada track kosong. Pastikan tidak ada klip yang terpotong dan bin lama tetap utuh.
- Pindah klip dan sequence saat mengedit. Periksa Undo/Redo pada properti video, audio dan warna. Periksa pergantian media manual.
- Impor folder dua kali, batalkan impor lain, cari preset, ubah ukuran panel dan gulir hingga kartu terakhir.
- Render satu template AE tepercaya dan satu template tidak kompatibel. Periksa error, kemampuan merender ulang dan posisi playhead.
- Uji installer dan ZXP secara terpisah di mesin uji sebelum distribusi.
