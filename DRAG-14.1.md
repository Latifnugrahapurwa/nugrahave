# Nugrahave 14.2.0 · Seret MOGRT ke Timeline

Fitur eksperimen untuk panel CEP. Tes lokal menggunakan simulasi host. Perilaku drop dan penguncian harus diverifikasi di versi Premiere yang dipakai. Mulai pada salinan project yang sudah disimpan.

## Cara memakai

1. Buka salinan satu project saja. Hentikan playback. Siapkan track audio dan video kosong sepanjang sequence, termasuk transisi, tidak terkunci dan tidak di-mute. Jika seluruh track video berisi, panel juga menerima satu track baru yang ditambahkan Premiere di paling atas saat drop.
2. Di Browse tekan dan tahan tombol kiri pada gambar atau judul kartu MOGRT. Hindari tombol favorit dan + Add. Tidak perlu mengaktifkan Seret MP4/MOV. Bingkai kuning berarti pemeriksaan sedang berjalan.
3. Nugrahave mengunci sementara track video berisi di semua sequence project dan track audio berisi di sequence aktif, termasuk saat klik biasa sampai tombol dilepas. Kunci yang sudah ada dipertahankan. Bingkai biru dan daftar track berarti pemeriksaan berhasil. Jika bergerak terlalu cepat, file tidak dikirim. Lepas dan coba lagi dengan menahan kartu hingga biru. Jika host tidak mendukung pemeriksaan gunakan + Add.
4. Tanpa melepas tombol kiri, seret kartu ke salah satu track kosong yang disebutkan lalu lepas pada waktu tujuan. Jika V1–V8 berisi, arahkan ke area kosong tepat di atas V8. Jika Premiere menolak, batalkan dan tambahkan V9 kosong secara manual sebelum mengulangi. Mulai menarik dalam lima detik. Drag ini tidak meminta konfirmasi. Jangan mengubah kunci, menekan modifier, pindah sequence, mengedit timeline atau menutup panel selama drag. Esc untuk batal. Tombol + untuk playhead tetap terpisah.
5. Tunggu status akhir. Premiere menentukan titik awal aktual, termasuk snapping dan pembulatan frame. Nugrahave membaca tick dari titik tersebut, menggunakan track tempat penanda dilepas dan memeriksa hasil impor. Panjang bayangan gambar mengikuti durasi still Premiere, bukan panjang grafik. Cek durasi sesudah drop. Bila perlu, gunakan Undo Premiere dengan memeriksa setiap langkah. Undo panel hanya untuk parameter.

## Batas dan pemulihan

- CEP tidak menyediakan titik drop MOGRT siap pakai dalam alur ini. File gambar NV_Cursor.png tanpa audio diserahkan ke Premiere hanya setelah pemeriksaan kunci. Panel mengganti satu klip penanda dengan path yang cocok pada track kosong yang disetujui. File sumber berada di folder data Nugrahave/cursor. Project panel dapat menyimpan item gambar setelah drop. Ekstensi tidak menghapus bin pengguna.
- Hindari melepas ke panel Project, sequence lain, track di tengah yang baru disisipkan atau bagian di luar daftar. Jika drop terlambat, target berubah atau proses terputus, hentikan percobaan dan periksa hasil sebelum mengulang. Bila ada NV_Cursor.png tersisa di Timeline, pilih hanya penanda tersebut dan gunakan Clear tanpa ripple. Jangan hapus file sumber dari disk.
- Jika drag belum dimulai, lepas tombol mouse atau tekan Esc. Gunakan Pulihkan kunci apabila muncul. Jika Premiere berhenti mendadak, cek gembok di setiap sequence dan pulihkan hanya kunci yang sebelumnya terbuka. Status sesi tersimpan di memori host, tidak bertahan setelah Premiere ditutup.
- Proses tidak atomik. Perubahan oleh pengguna, ekstensi lain atau perilaku host setelah verifikasi dapat membatalkan perlindungan. Jika kartu tidak merespons, mulai ulang Premiere setelah semua file diganti. Jangan gunakan saat menyunting project produksi sebelum verifikasi.
- Untuk MOGRT pada track yang sudah terisi di tempat lain, gunakan + Add dengan playhead dan persyaratan ruang sesuai README. Mode Seret melarang seluruh track berisi, bahkan jika ada celah di bawah kursor.

## Uji Adobe sebelum produksi

Bandingkan nama, jumlah, posisi awal dan akhir seluruh klip lama serta status gembok sebelum dan sesudah. Coba sequence berbeda frame rate, zoom, scrolling, snapping, dua sequence dalam satu project, track terkunci manual, transisi, pembatalan, MOGRT rusak dan MOGRT dengan audio. Pastikan waktu mulai mengikuti titik lepas meski playhead di lokasi berbeda. Jika ada perubahan tak terduga, hentikan penggunaan dan kembali ke salinan project.

## Referensi

- [Adobe Premiere · Track lock](https://helpx.adobe.com/premiere/desktop/edit-projects/change-clip-sequence/track-lock-to-prevent-changes.html)
- [Premiere scripting · Sequence.importMGT](https://ppro-scripting.docsforadobe.dev/sequence/sequence/#sequenceimportmgt)
- [Adobe Developer Forums · keterbatasan Track.setLocked di CEP](https://forums.creativeclouddeveloper.com/t/track-lock-unlock-for-audiotrack-and-videotrack/12280)
