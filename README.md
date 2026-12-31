# Nugrahave 14.7.1

Panel CEP untuk Premiere Pro. Manifest menargetkan Premiere 22+ dengan CSXS 11+. Verifikasi versi Premiere yang dipakai sebelum menggunakan panel pada project produksi.

## Memasang pembaruan

1. Tutup Premiere. Cadangkan project dan folder data Nugrahave di AppData.
2. Ekstrak ZIP ke root repository v14.7.0 (commit `364f4d4`). Timpa seluruh file yang sama, termasuk host/index.jsx, client/NativePreview.cs dan workflow GitHub. Jangan hapus library pengguna.
3. Untuk GitHub, commit isi hasil ekstraksi termasuk .github/workflows. ZIP ini hanya berisi perubahan. Di Windows, bila sudah memakai junction ke folder tersebut, buka lagi Premiere. Untuk instalasi pengembangan pertama, jalankan Install-Nugrahave.bat. Di macOS gunakan `sh install-mac.command` (belum diuji).
4. Buka Window → Extensions → Nugrahave. Uji pada salinan project dahulu.

Skrip instalasi pengembangan mengaktifkan PlayerDebugMode. Installer Inno Windows menyediakan opsi PlayerDebugMode yang awalnya tidak dicentang. Ekstensi development tanpa tanda tangan perlu izin tersebut. Pengaturan berlaku untuk seluruh CEP 11/12 dan bertahan setelah uninstall. Installer menolak folder junction. Workflow GitHub Actions membangun installer development setelah tes lulus. Untuk paket bertanda tangan gunakan Build-ZXP.bat beserta ZXPSignCmd. Paket hanya menyertakan preset built-in. Folder built-in masih kosong pada versi awal.

## Seret dari Browse

- **Drag MOGRT** · Seret dari thumbnail saat bingkai biru. Premiere menangani preview MOV dan snapping. Perlindungan native memerlukan track video kosong. Untuk celah di track berisi, gunakan + di playhead. [Hasil audit dan batas penggunaan](DRAG-14.1.md).
- **Browse** · Gunakan ikon kiri pencarian untuk menyembunyikan folder. Slider mengatur ukuran kartu. Tombol + tetap memasang di playhead. Drag langsung tidak meminta konfirmasi dan tidak memakai kotak drop.
- **MP4/MOV** · Seret langsung ke Premiere atau klik ganda untuk impor ke bin. Drag video mengikuti perilaku Premiere dan dapat menimpa klip. Gunakan area kosong untuk video beserta audionya. Pemeriksaan celah hanya untuk MOGRT.
- Uji dahulu pada sequence duplikat. AUDIT-14.0.1.md adalah catatan versi sebelumnya.

## Fitur v14

- **Browse** · Klik bintang pada kartu untuk menandai favorit. Pilih Favorit, Terakhir dipakai atau Sering dipakai di atas daftar folder. Urutan mengikuti penggunaan yang berhasil. Pencarian dan filter folder tetap berlaku.
- **Penempatan MOGRT** · Klik ganda atau + memasang di playhead setelah pemeriksaan track tanpa meminta konfirmasi. Drag memakai posisi pointer.
- **Edit → Preset parameter** · Pilih klip sumber, ambil parameter, centang kolom yang ingin disalin, beri nama dan simpan. Pilih satu atau beberapa klip tujuan, lalu Terapkan. Tinjau jumlah perubahan dan kolom yang dilewati. Satu Undo panel mengembalikan satu batch selama target masih cocok. Bila gagal, panel mencoba mengembalikan nilai sebelumnya. Periksa hasilnya.
- **Kompatibilitas gaya** · Efek dan parameter harus memiliki posisi, identitas dan jenis yang sesuai. Mendukung angka, sakelar, titik 2D, warna yang terbaca dan atribut font satu nilai. Isi teks, Blend Mode, media dan parameter animasi dikecualikan. Gaya dan statistik disimpan lokal di studio-v14.json.
- **Tools → Antrean** · Jalankan Render AE dari Browse atau menu folder. Lihat progres, jeda, lanjutkan, batalkan sisa atau ulangi kegagalan. Render aktif diselesaikan dahulu. Antrean tidak bertahan setelah panel ditutup.
- **Tools → Library** · Ekspor item yang tampil di Browse sebagai folder pack berisi aset, file pendamping dan indeks pack.json. Pilih folder pack lewat Impor pack untuk membaca struktur folder. Statistik, gaya, dependensi eksternal dan cache tidak ikut. Hanya bagikan aset yang boleh didistribusikan.
- **Cache internal** · Batas awal 512 MB. Setelah render, preview terlama dibersihkan sampai di bawah batas. Bersihkan manual tidak menghapus sumber atau preview yang disimpan di samping aset.
- **Tools → Log** · Tinjau file hilang, deteksi aerender dan 150 pesan sesi terakhir. Simpan JSON lokal bila perlu. Periksa nama file dan path sebelum membagikan log.

## Penggunaan

- Browse → Import Folder untuk MOGRT, MOV dan MP4. Tombol Batal menghentikan impor setelah operasi file yang sedang berjalan selesai. File asli tetap di tempatnya.
- Untuk MOGRT, tombol + atau klik ganda memeriksa ruang di playhead dari track aktif tertinggi yang tidak terkunci. Jika durasi tidak terbaca, track harus kosong dari playhead hingga akhir. Template yang terbaca tanpa suara tidak membutuhkan celah audio.
- Untuk MP4/MOV, + Bin atau klik dua kali mengimpor salinan ke Nugrahave Media. Tempatkan video di timeline lewat Premiere. Salinan video dipertahankan saat folder dihapus agar referensi project tetap tersedia.
- Preview memakai thumbnail MOGRT atau file pendamping bernama sama dengan ekstensi gif, webm, png atau jpg. Render AE menggunakan aerender.exe Windows untuk template After Effects yang kompatibel dan template Lossless AVI tanpa kompresi. Klik kanan pada kartu MOGRT untuk merender ulang. Cache lama mungkin perlu dirender lagi. Render tidak menggunakan sequence aktif.
- Edit mengubah klip pertama yang dipilih. Undo/Redo berlaku untuk properti yang diedit lewat panel selama sesi tersebut. Jika pilihan, susunan efek, atau nilai berubah di luar panel, tekan Sync dan periksa kembali. Ganti media lewat Properties di Premiere.
- Effects dan transisi memakai QE API. Uji kembali setelah pembaruan Premiere.

## Data dan pengujian

Data pengguna Windows berada di %APPDATA%/Nugrahave. Penghapusan folder menyimpan manifest terlebih dahulu, kemudian membersihkan salinan MOGRT dan preview lokal yang tidak dipakai. Cadangkan aset lama sebelum menghapus folder. Jangan gunakan dua instance panel untuk menulis library yang sama bersamaan.

Jalankan `node --test tests/regression.test.js tests/cursor.test.js` dengan Node 22 atau 24. Tes memakai simulasi API Adobe dan DOM. Sampel lama di presets/user bersifat opsional. .gitignore tidak menghapus aset atau dump yang sudah dilacak Git. Tinjau hak distribusi sebelum memublikasikan repository. Untuk berhenti melacaknya sambil mempertahankan salinan lokal, gunakan `git rm -r --cached --ignore-unmatch presets/user nugrahave-dump.txt` dan tinjau staged changes. Riwayat Git lama tetap tersimpan.

### Pemeriksaan di Adobe

- Buka sequence duplikat, coba Add pada track sibuk dan terkunci, lalu pada track kosong. Pastikan tidak ada klip yang terpotong dan bin lama tetap utuh.
- Pindah klip dan sequence saat mengedit. Periksa Undo/Redo pada properti video, audio dan warna. Periksa pergantian media manual.
- Ekspor pack, impor folder dua kali, batalkan impor lain, cari preset, ubah ukuran panel dan gulir hingga kartu terakhir.
- Render satu template AE tepercaya dan satu template tidak kompatibel. Periksa error, kemampuan merender ulang dan posisi playhead.
- Uji installer dan ZXP secara terpisah di mesin uji sebelum distribusi.
