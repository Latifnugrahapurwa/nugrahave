# Audit dan perbaikan 14.7.1

Dasar pengujian adalah commit 364f4d4. Paket mengganti file di lokasi aslinya. Tutup Premiere sebelum menyalin file. Jangan menghapus folder data Nugrahave.

## Temuan yang ditangani

- Drag v14.7 mematikan draggable pada kartu dan menyerahkan proses ke helper OLE. Jika helper gagal dimuat, tidak ada preview. Jalur itu beserta pembacaan layar dihapus. Berkas NativePreview.cs kosong secara fungsional agar versi lama tertimpa.
- Tombol + sebelumnya bisa berhenti tanpa pesan ketika sesi drag aktif. Klik pada kontrol kini terpisah dari drag kartu. Add menunggu pembatalan sesi singkat dan melaporkan status sesi yang masih aktif.
- Add sebelumnya mensyaratkan ruang hingga akhir sequence. Jika metadata lengkap, Add mencari rentang yang cukup panjang dari playhead, termasuk transisi. Track diperiksa dari atas ke bawah. Grafik tanpa audio tidak perlu jalur audio kosong. Hasil impor Premiere bisa berbeda dari metadata.
- Pemilih folder kini memakai dialog Premiere. Impor membuka folder tujuan dan membersihkan filter. Pembacaan manifest mendukung BOM dan pemisah Windows, folder yang sudah hilang tidak lagi menyisakan filter aktif. Manifest yang tidak dapat dibaca tidak ditimpa.
- Navigasi folder mempertahankan scroll dan menampilkan isi saat nama folder dipilih. Menu dan tombol + mendapat bidang klik lebih besar. Panel Edit memisahkan status buka tiap efek dengan nama sama, membulatkan kanal warna, dan tidak menghapus kontrol saat jawaban sinkronisasi tidak valid.

## Batas drag

Tekan thumbnail sampai bingkai biru lalu seret ke track kosong yang ditampilkan di status. Gunakan satu project. Fitur ini memakai MOV Photo-JPEG sementara dengan durasi metadata 1/120 hingga 300 detik. Premiere menentukan preview dan snapping. Setelah drop, panel mengganti hanya MOV yang cocok dengan MOGRT di tick yang sama. Tidak ada overlay atau tab sequence tambahan.

Untuk mencegah overwrite oleh MOV sebelum panel menerima lokasi, track video berisi di seluruh sequence project dan track audio berisi pada sequence aktif dikunci sementara. Template dengan suara memerlukan satu track audio kosong. Jika semua jalur video berisi, Premiere dapat membuat jalur baru bila dilepas di atas track teratas. Jangan lepaskan di sana jika tidak ingin menambah track. Gunakan + pada celah. Add tidak menjamin nomor track tertentu.

Jangan pindah sequence atau mengubah gembok selama drag. Jika terputus, periksa gembok, gunakan Pulihkan kunci jika muncul dan periksa apakah NV_Duration tertinggal di Timeline. Bersihkan hanya penanda yang tersisa tanpa ripple. Media cache dapat tetap tercatat di Project. Undo Premiere dapat terdiri dari beberapa langkah.

## Verifikasi

Tes otomatis menggunakan host simulasi dan file lokal. Uji tata letak menggunakan Qt WebEngine dengan pengganti CSInterface pada lebar 320, 380, 420, 680, dan 720 piksel. Belum diuji di Premiere Windows. Uji pada duplikat project sebelum digunakan untuk produksi, khususnya pengembalian kunci, durasi grafik, Add pada celah, dan impor folder. Jangan mengandalkan Undo panel untuk operasi Timeline.
