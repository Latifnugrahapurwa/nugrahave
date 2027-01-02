# Nugrahave 14.8.0

## Seret kartu

Premiere menerima MOV tanpa suara dengan durasi template dan menangani preview serta snapping. Panel meminta gambar seret transparan. Setelah drop, panel mencari path unik penanda di sequence aktif, melepasnya tanpa ripple, lalu memanggil importMGT pada track dan waktu yang sama. Tidak ada perubahan kunci, pemindahan playhead, pembuatan track oleh skrip atau perpindahan sequence.

Drag mengikuti perilaku overwrite Premiere. Bagian klip yang tertimpa bisa hilang sejak MOV masuk, termasuk jika impor MOGRT kemudian gagal. Untuk template bersuara, panel mencari celah audio lebih dahulu. Bila semua celah audio terlalu pendek, drag dapat menimpa track audio pertama yang tidak terkunci. Gunakan + untuk menghindari penimpaan.

MOV memiliki nama unik per drag agar penanda lama tidak diganti. File di drag-media dan item Project dapat tersisa. Jika drop terganggu, periksa Timeline dan Undo di Premiere sebelum mengulangi. Jangan hapus media yang masih direferensikan project.

## Tombol + dan klik ganda

Panel memeriksa V1, V2, dan seterusnya pada posisi playhead. Track yang dikunci atau dinonaktifkan dilewati. Durasi metadata dibulatkan ke atas ke frame sequence. Klip dan transisi yang beririsan menggugurkan track itu. Klip yang berakhir tepat di awal atau dimulai tepat di akhir masih diperbolehkan. Template tanpa suara tidak membutuhkan celah audio.

Jika metadata tidak lengkap, panel mencari ruang video dan audio dari playhead sampai akhir. Panel memeriksa kembali posisi dan track sebelum memasang. Jika ruang tidak cukup, panel memberi pesan tanpa mengimpor.
