# Nugrahave 14.7 · Drop di track pilihan

Seret kartu ke celah di track video aktif. Lepas pada posisi tujuan. Esc membatalkan. Tidak ada pilihan track otomatis. Track lain tidak dikunci dan panel tidak membuat track tambahan. Jika V6 penuh pada saat yang dituju, drop batal meskipun V9 kosong.

## Cara kerja

Windows OLE mengirim MOV tanpa audio sebagai preview selama drag. Saat mouse dilepas, helper meminta pembatalan drag file dan hanya mengirim lokasi untuk pemeriksaan. Panel menghitung frame dari posisi mouse, playhead dan ruler. MOGRT dipasang dengan importMGT setelah pemeriksaan track, klip, transisi, perubahan sequence, file dan durasi. Untuk grafik bersuara, panel mencari celah audio yang cukup panjang. Tombol + tetap menggunakan playhead. Drag video MP4/MOV tetap mengikuti aturan Premiere dan dapat menimpa klip.

## Batas

- Khusus Windows dengan Windows PowerShell 5.1, .NET Framework dan izin Add-Type. Tidak ada overlay Windows. Helper membaca piksel area jendela Premiere sekali setelah pelepasan yang diterima, secara lokal dalam memori. Gambar tidak dikirim ke jaringan atau ditulis ke disk.
- Gunakan Timeline aktif dengan playback berhenti, ruler timecode standar, playhead biru, label V1 dan pemisah seluruh track video terlihat pada monitor yang sama. Jika pembacaan gagal, pemasangan dibatalkan. Tema, skala monitor, drop-frame, tampilan track dan zoom dapat memengaruhi ketelitian. Preview dapat mengikuti snapping Premiere, sedangkan pemasangan mengikuti piksel cursor yang dibulatkan ke frame.
- Preview MOV memakai metadata durasi antara 1/120 dan 300 detik. Bila Premiere mengimpor dengan durasi berbeda dari metadata, periksa hasil dan gunakan Undo bila perlu. Tidak ada rollback otomatis. Uji pada salinan project sebelum produksi.
- Saat mengganti versi, tutup Premiere terlebih dahulu. Jika versi lama terhenti di tengah drag, periksa kunci yang tertinggal. Versi ini menghormati kunci pengguna.
