# Nugrahave 14.1 · Seret MOGRT ke Timeline

Fitur eksperimen untuk panel CEP. Tes lokal menggunakan simulasi host. Perilaku drop dan penguncian harus diverifikasi di versi Premiere yang dipakai. Mulai pada salinan project yang sudah disimpan.

## Cara memakai

1. Buka satu project saja. Hentikan playback. Siapkan track video kosong di atas footage dan track audio kosong. Keduanya harus kosong sepanjang sequence, termasuk transisi, tidak terkunci dan tidak di-mute. Panel tidak membuat track baru.
2. Di Browse, arahkan mouse ke kartu MOGRT dan klik **Seret** di samping **+ Add**. Opsi Seret video hanya untuk MP4/MOV.
3. Baca pesan penguncian. Setelah disetujui, Nugrahave mengunci sementara track video berisi di semua sequence project dan track audio berisi di sequence aktif. Track yang sudah terkunci tetap terkunci. Mode hanya siap setelah status kunci terverifikasi. Bila host tidak mendukung penguncian, gunakan + Add atau zona Playhead.
4. Mulai menarik pegangan biru dalam 15 detik. Lepas di track kosong yang tercantum, pada waktu yang diinginkan. Jangan tekan tombol modifier, mengubah kunci, beralih sequence, membuat track, mengedit timeline atau menutup panel ketika mode aktif. Esc membatalkan drag.
5. Tunggu status akhir. Premiere menentukan titik awal aktual, termasuk snapping dan pembulatan frame. Nugrahave membaca tick dari titik tersebut, menggunakan track tempat penanda dilepas dan memeriksa hasil impor. Panjang bayangan gambar mengikuti durasi still Premiere, bukan panjang grafik. Cek durasi sesudah drop. Bila perlu, gunakan Undo Premiere dengan memeriksa setiap langkah. Undo panel hanya untuk parameter.

## Batas dan pemulihan

- CEP tidak menyediakan titik drop MOGRT siap pakai dalam alur ini. File gambar NV_Cursor.png tanpa audio diserahkan ke Premiere hanya setelah pemeriksaan kunci. Panel mengganti satu klip penanda dengan path yang cocok pada track kosong yang disetujui. File sumber berada di folder data Nugrahave/cursor. Project panel dapat menyimpan item gambar setelah drop. Ekstensi tidak menghapus bin pengguna.
- Hindari melepas ke panel Project, sequence lain, track baru atau bagian di luar daftar. Jika drop terlambat, target berubah atau proses terputus, hentikan percobaan dan periksa hasil sebelum mengulang. Bila ada NV_Cursor.png tersisa di Timeline, pilih hanya penanda tersebut dan gunakan Clear tanpa ripple. Jangan hapus file sumber dari disk.
- Jika grip masih aktif setelah drag berhenti, tekan Batal. Gunakan Pulihkan kunci apabila muncul. Jika Premiere berhenti mendadak, cek gembok di setiap sequence dan pulihkan hanya kunci yang sebelumnya terbuka. Status sesi tersimpan di memori host, tidak bertahan setelah Premiere ditutup.
- Proses tidak atomik. Perubahan oleh pengguna, ekstensi lain atau perilaku host setelah verifikasi dapat membatalkan perlindungan. Jika tombol Seret tidak merespons, mulai ulang Premiere setelah semua file diganti. Jangan gunakan saat menyunting project produksi sebelum verifikasi.
- Untuk MOGRT pada track yang sudah terisi di tempat lain, gunakan + Add dengan playhead dan persyaratan ruang sesuai README. Mode Seret melarang seluruh track berisi, bahkan jika ada celah di bawah kursor.

## Uji Adobe sebelum produksi

Bandingkan nama, jumlah, posisi awal dan akhir seluruh klip lama serta status gembok sebelum dan sesudah. Coba sequence berbeda frame rate, zoom, scrolling, snapping, dua sequence dalam satu project, track terkunci manual, transisi, pembatalan, MOGRT rusak dan MOGRT dengan audio. Pastikan waktu mulai mengikuti titik lepas meski playhead di lokasi berbeda. Jika ada perubahan tak terduga, hentikan penggunaan dan kembali ke salinan project.

## Referensi

- [Adobe Premiere · Track lock](https://helpx.adobe.com/premiere/desktop/edit-projects/change-clip-sequence/track-lock-to-prevent-changes.html)
- [Premiere scripting · Sequence.importMGT](https://ppro-scripting.docsforadobe.dev/sequence/sequence/#sequenceimportmgt)
- [Adobe Developer Forums · keterbatasan Track.setLocked di CEP](https://forums.creativeclouddeveloper.com/t/track-lock-unlock-for-audiotrack-and-videotrack/12280)
