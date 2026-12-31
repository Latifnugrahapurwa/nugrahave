# Nugrahave 14.3.0 · Drag ke celah Timeline

## Cara memakai

1. Simpan cadangan dan buka satu project. Hentikan playback. Pilih sequence asal lalu pastikan track tujuan tidak terkunci dan tidak di-mute.
2. Tekan thumbnail MOGRT dan tahan sampai bingkai biru dan tab Timeline **NV Drop** aktif. Mulai menyeret dalam lima detik. Jika tab gagal terbuka atau mouse terlanjur bergerak, lepaskan dan periksa status.
3. Lepaskan di celah pada track video yang sudah ada di **NV Drop**. Posisi awal mengikuti snapping dan tampilan waktu pada salinan. Zoom dan scroll dapat berbeda dari sequence asal. Hindari tombol modifier, tab lain dan area pembuat track baru. Esc untuk batal.
4. Tunggu hingga sequence asal aktif kembali. Periksa status di bawah Browse. Pemasangan yang dibatalkan tidak dipindahkan ke track lain atau playhead. Tombol + dan klik ganda tetap memakai aturan playhead lama.

## Cara kerja dan batas

- Premiere menerima gambar penanda melalui CEP sebelum panel mengetahui lokasi drop. Karena itu, panel membuat salinan sequence sementara di project yang sama. Gambar hanya untuk membaca lokasi. Bayangan still selama drag dapat berbeda panjang dari grafik. Jangan mengedit tab NV Drop karena salinan ini akan dihapus.
- Panel mengunci sementara track video di sequence lain termasuk sequence asal. Setelah penanda dilepas, panel menguji impor MOGRT pada salinan. Panel membandingkan tick awal dan akhir grafik dengan klip dan transisi di track tujuan pada sequence asal. Dua batas yang tepat bersentuhan boleh. Klip di track video berbeda boleh berada pada waktu yang sama.
- MOGRT tanpa audio boleh melewati audio yang sedang dipakai. Untuk MOGRT bersuara panel memilih celah audio yang tersedia dan memeriksa perubahan pada salinan. Jika ada benturan, perubahan audio yang tidak dapat diverifikasi, penambahan track, atau perubahan struktur timeline, panel membatalkan pemasangan. Template multitrack atau template dengan audio lebih panjang dari grafik dapat ditolak.
- Impor uji dan impor akhir adalah dua operasi Premiere terpisah. Panel mengandalkan hasil keduanya konsisten. Jangan mengganti file, mengubah gembok, pindah tab atau menjalankan ekstensi penyunting lain saat proses berlangsung. Bila hasil akhir berbeda, periksa Timeline sebelum mencoba lagi. API kunci track bergantung pada versi Premiere. Tidak ada jaminan transaksi atomik.
- Salinan dapat memperlambat project besar. Riwayat Undo, status project dan item media di Project seperti NV_Cursor.png atau aset uji dapat berubah walau drop batal. Panel tidak membersihkan bin atau file sumber. Fungsi ini belum diuji pada instalasi Premiere asli.

## Pemulihan dan pengujian

Jika terputus, tunggu drag selesai lalu tekan Pulihkan kunci jika tersedia. Periksa status gembok di semua sequence. Jika Premiere ditutup paksa, sesi hilang. Cek salinan NV Drop yang tertinggal dan hapus manual hanya setelah memastikan identitasnya. Jangan menghapus sequence asli. Periksa tiap langkah Undo Premiere karena penguncian dan salinan bisa menjadi langkah terpisah.

Uji di salinan project. Gunakan V2 dengan dua klip dan semua track audio terisi. Coba grafik tanpa suara yang pas di celah, geser satu frame ke kanan, coba pada transisi, lalu ulangi dengan grafik bersuara. Pastikan posisi awal, akhir, durasi dan jumlah klip lama serta status gembok tetap sama. Ulangi dengan Esc dan uji gagalnya impor.
