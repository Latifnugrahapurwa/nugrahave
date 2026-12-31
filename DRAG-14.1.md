# Nugrahave 14.5.0 · Drag langsung ke Timeline

Seret thumbnail MOGRT dari Browse ke Timeline aktif. Saat blok ungu muncul, periksa nomor track dan rentang waktu sebelum melepas. Blok merah menandakan benturan atau track nonaktif. Tekan Esc untuk membatalkan. Tidak ada langkah pemetaan manual dan tidak ada perpindahan sequence.

## Apa yang diperiksa

- Panel membaca durasi serta informasi audio dari definition.json. Durasi dibulatkan ke atas ke frame sequence. Klip dan transisi pada track tujuan diperiksa sepanjang rentang ini. MOGRT tanpa audio tidak perlu track audio kosong. Untuk template bersuara panel mencari satu celah audio. Metadata tidak lengkap atau bertentangan membatalkan drag.
- Posisi horizontal mengikuti piksel kursor dan dibulatkan ke frame terdekat. Baris status Browse menyatakan awal dan akhir relatif terhadap awal sequence dalam detik, serta durasi. Tanda > berarti akhir blok berada di luar rentang tampilan. Pada zoom jauh satu piksel dapat mewakili beberapa frame.
- Drop dibatalkan jika panel tidak bisa menentukan posisi, preview belum tampil, titik pelepasan berbeda dari preview terakhir, atau data sasaran berubah. Pemeriksaan diulang sebelum impor. Jika durasi aktual berbeda dari metadata, peringatan dapat muncul setelah impor. Tidak ada rollback otomatis. Periksa hasil dan gunakan Undo Premiere jika perlu.
- Drag MP4/MOV memakai mekanisme Premiere tanpa pencegahan benturan MOGRT. Klip video dan audio bisa tertimpa. Klik ganda mengimpor video ke bin.

## Lingkup deteksi otomatis

Versi uji ini menargetkan Windows 10/11 dengan Windows PowerShell 5.1, .NET Framework dan izin menjalankan Add-Type. Helper dimuat saat mouse memasuki kartu. Saat menyeret, helper membaca piksel area jendela Premiere yang terlihat di monitor kursor. Data gambar diproses di memori lokal tanpa disimpan ke disk atau diunggah. Area ruler dan label diperiksa kembali saat mouse dilepas.

Pengenalan dirancang untuk tema gelap seperti screenshot contoh, ruler timecode standar dengan minimal empat angka waktu berjarak teratur, garis playhead biru terlihat dan seluruh track video terlihat dengan garis pemisah jelas, V1 ringkas dan pembatas audio terlihat. Posisi terukur dapat meleset. Track yang tidak terlihat, label tersembunyi, pemutaran aktif, drop-frame, skala layar berbeda, atau beberapa monitor dapat menggagalkan pembacaan. Pada posisi yang sudah bebas, panel dapat merapatkan awal grafik ke playhead atau tepi celah dalam lima piksel. Ini terpisah dari snapping Premiere. Jika deteksi gagal, gunakan + untuk metode playhead. Drag MOGRT di macOS belum tersedia.

Uji dahulu pada salinan project dengan dua klip yang menyisakan celah. Periksa kedua batas celah, audio penuh, transisi, gembok, Esc, perubahan tampilan dan posisi grafik setelah impor. Pengujian lokal menggunakan simulasi dan pembacaan screenshot. Overlay belum diuji langsung di Premiere Windows.
