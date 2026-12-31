# Nugrahave · Audit v14.0 dan perbaikan 14.0.1

Patch kumulatif untuk GitHub 76659b0 dan source 14.0.0. Ekstrak ke root repository lengkap. Sertakan folder tersembunyi .github saat commit. Project dan aset personal tidak disertakan.

| Area | Masalah di v14 | Perubahan |
|---|---|---|
| Penempatan | Ruang setelah playhead hanya memeriksa klip | Periksa juga transisi jika tersedia. Tolak perubahan target setelah konfirmasi. |
| Edit | Input kosong bisa mengirim nol. Array kompleks dikirim sebagai teks. | Abaikan nilai kosong, arahkan properti kompleks ke Premiere dan sinkronkan ulang setelah galat. |
| Riwayat | Track bisa dikunci atau parameter menjadi ber-keyframe setelah edit | Validasi semua target sebelum Undo atau Redo. Jika konflik, buka kunci atau periksa nilai secara manual. |
| Batch | Track terkunci dapat ikut dihitung. Identitas gaya tidak membedakan jenis media. | Lewati target terkunci, validasi ulang sebelum menerapkan, simpan jenis media untuk gaya baru. Gaya 14.0.0 tanpa jenis media tetap memakai pencocokan lama. |
| Penyimpanan | Perubahan gaya bisa tampak tersimpan saat penulisan gagal | Kembalikan daftar gaya sebelumnya jika penyimpanan gagal. |
| Browse | Filter hanya memengaruhi kartu. Render AE dapat mengerjakan seluruh library. | Tree dan grid memakai koleksi yang sama. Tombol Render AE memakai hasil filter. Menu folder tetap untuk seluruh folder. |
| Antrean | Item yang sudah dihapus tetap menunggu. Impor pack saat impor lain berjalan bisa memicu Batal. | Bersihkan antrean dan statistik terkait. Tolak permintaan impor yang tumpang tindih. |
| Tampilan | Lebar minimum kontrol, header dan menu berpotensi terpotong. Grup MOGRT dapat terbuka lagi setelah Sync. | Tata ulang panel sempit, menu bergulir, status grup tersimpan selama sesi, hentikan scrub saat fokus hilang. |
| Effects | Kegagalan eksplisit QE dapat ikut dihitung berhasil | Lewati audio dan video terkunci. Abaikan hasil false. Periksa hasil manual bila QE tidak mengembalikan status. |

## Rencana drag-and-drop MOGRT langsung

1. Verifikasi pada versi Premiere dan CEP yang ditargetkan apakah host menyediakan ID sequence, track dan waktu drop yang bisa dibaca sebelum timeline berubah. Jangan menebak waktu dari koordinat layar atau memindahkan playhead otomatis.
2. Jika data tersedia, validasi ulang target, durasi aktual, transisi, audio, track terkunci, dan pembatalan sebelum memanggil importMGT. Jangan membuat AVI penanda atau menghapus bin pengguna.
3. Uji zoom, scroll, frame rate berbeda, timeline bertumpuk, pembatalan dan perpindahan sequence. Aktifkan drop langsung hanya jika kegagalan tidak mengubah klip lain. Hingga saat itu gunakan zona Playhead.

## Verifikasi

- Jalankan `node --test tests/regression.test.js`. Tes memakai simulasi CEP, DOM dan host, termasuk transfer drag serta pemeriksaan file.
- Jalankan `node tests/layout.cjs` dengan Google Chrome di PATH atau variabel CHROME. Pemeriksaan Chrome 320, 380, 420 dan 720 px disiapkan di GitHub Actions. Periksa hasil job layout, test dan installer.
- Di Premiere, duplikasi sequence sebelum mengetes. Uji pembatalan drop, video dengan audio, locked track, transisi, perubahan playhead setelah dialog dan Undo/Redo batch. Bandingkan timeline sebelum dan sesudah.
- Coba render AE, jeda, hapus folder uji dan lanjutkan. Uji cache, log, dropdown dan input pada panel docked serta floating. Uji pemasangan Inno dan ZXP secara terpisah.

Chrome, Adobe, Windows installer dan macOS memerlukan verifikasi langsung. Tidak ada jaminan kompatibilitas semua versi host.
