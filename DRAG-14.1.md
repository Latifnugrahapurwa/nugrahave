# Nugrahave 14.4 · Preview di Timeline asli

Drag MOGRT memakai overlay Windows. Tidak ada tab baru, duplikasi sequence, perubahan gembok, impor gambar sementara atau kotak drop. Tombol + dan klik ganda masih memakai playhead. Mode MP4/MOV terpisah dan tidak mendapat pemeriksaan ini.

## Kalibrasi

1. Buka salinan project untuk pengujian pertama. Hentikan playback. Pastikan V1 terlihat dan panel Timeline berada di satu monitor. Atur zoom dan scroll agar lokasi tujuan terlihat.
2. Di Browse klik **Kalibrasi**. Tunggu petunjuk mengambang. Klik pada ruler waktu di kiri area klip, tunggu petunjuk berikutnya, lalu klik jauh di kanan pada tinggi yang sama. Gunakan dua titik yang benar-benar memindahkan playhead. Klik ini memindahkan playhead dan membatasi jangkauan horizontal drag. Hindari marker dan area di luar durasi yang dapat dijangkau.
3. Saat layar sedikit meredup, klik garis batas bawah V1. Lanjutkan dari bawah ke atas dengan klik batas atas V1, batas atas V2 dan seterusnya. Boleh klik kanan untuk selesai setelah track tujuan dipetakan. Bila semua track dipetakan, pengaturan selesai otomatis. Esc membatalkan.
4. Seret thumbnail ke bagian Timeline yang dipetakan. Awal blok mengikuti posisi horizontal mouse, dibulatkan ke frame terdekat. Label menampilkan nomor track, awal dan akhir relatif terhadap awal sequence dalam detik, serta durasi. Tanda > menunjukkan akhir di luar area pemetaan. Jika merah, geser ke celah lain. Lepas ketika hijau dan posisi sudah sesuai. Esc membatalkan. Jika titik lepas tidak sama dengan preview terakhir yang sudah digambar, drop dibatalkan.
5. Ulangi kalibrasi setelah zoom, scroll horizontal atau vertikal, perubahan tinggi track, susunan panel, DPI, monitor atau sequence. Pendeteksian perubahan ruler hanya pemeriksaan tambahan. Jika posisi tidak cocok, tekan Esc. Jangan mengubah tampilan saat menyeret.

## Lingkup dan batas

- Khusus Windows 10/11 dengan Windows PowerShell 5.1, .NET Framework dan izin menjalankan Add-Type. Sumber helper ada di client/TimelineOverlay.cs. Helper berjalan lokal selama sesi, membandingkan potongan ruler dalam memori tanpa menyimpan file atau mengirim data melalui jaringan. Jika kebijakan komputer memblokir helper, drag tidak aktif.
- Overlay menghitung waktu dari dua titik ruler. Akurasinya bergantung pada zoom dan kalibrasi. Tidak ada snapping bawaan Premiere. Pada zoom jauh satu piksel dapat mewakili beberapa frame.
- Panel membaca durasi dan status audio dari sourceInfoLocalized di definition.json. Drag ditolak jika informasi itu tidak lengkap atau bertentangan. Durasi dibulatkan ke atas ke frame sequence. Klip dan transisi video pada track tujuan diperiksa sepanjang rentang ini. MOGRT tanpa audio tidak memerlukan ruang audio. Untuk MOGRT dengan audio standar, panel mencari celah pada satu track audio. Hindari template dengan beberapa keluaran audio atau durasi dinamis.
- Warna memakai data saat drag dimulai. Sebelum importMGT, panel mengecek kembali sequence, aset, status track dan rentang klip. Perubahan yang terdeteksi membatalkan pemasangan. Premiere tetap menentukan hasil impor. Jika durasi aktual berbeda dari metadata, peringatan muncul setelah impor. Periksa hasil lalu gunakan Undo Premiere jika perlu. Tidak ada jaminan rollback otomatis.
- Uji dengan dua klip yang menyisakan celah. Periksa batas kiri dan kanan, transisi, track terkunci, audio penuh, Esc dan perubahan zoom. Cocokkan posisi awal serta akhir hasil impor dengan preview dan pastikan klip lama utuh. Pengujian lokal memakai simulasi host. Operasi nyata pada Windows dan Premiere belum diverifikasi.
