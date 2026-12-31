# 14.6 · Seret ke Timeline

Tekan thumbnail hingga bingkainya biru, seret ke track video kosong yang disebut pada status dan lepaskan. Jika semua track sudah berisi, coba area di atas track paling atas jika versi Premiere mendukung penambahan track saat drop. Esc membatalkan. Gunakan satu project dengan sequence aktif. Uji pada salinan dahulu.

Premiere menerima MOV Photo-JPEG tanpa suara melalui drag file CEP. Panjang media dibuat dari metadata MOGRT hingga ketelitian milidetik. Premiere menentukan bayangan klip, pembulatan frame, snapping dan waktu drop. Panel membaca posisi aktual dalam ticks, melepas hanya klip MOV yang cocok tanpa ripple lalu memanggil importMGT di posisi itu. Preview menunjukkan panjang klip, bukan animasi grafik final. Tidak ada overlay Windows, pembacaan layar, kalibrasi atau pergantian sequence.

Track video berisi di semua sequence dan track audio berisi di sequence aktif dikunci sementara. Jangan mengubah kunci, berpindah tab atau memakai modifier selama drag. Track video harus kosong sepanjang sequence termasuk transisi. Panel tidak bisa menolak benturan sebelum Premiere meletakkan MOV di track yang tidak dikunci. Template tanpa suara dapat dipasang saat audio penuh. Template bersuara membutuhkan satu track audio kosong. Metadata tidak lengkap atau durasi di luar 1/120 hingga 300 detik membatalkan drag.

File MOV cache ada di folder data Nugrahave/drag-media dan dapat tetap muncul di Project. Jangan menghapus sumber selama masih dirujuk project. Jika penggantian terputus, periksa Timeline dan gunakan Clear hanya pada NV_Duration yang tertinggal. Bila muncul Pulihkan kunci, gunakan setelah drag berakhir. Jika Premiere ditutup paksa, periksa gembok di tiap sequence. Impor dan pelepasan merupakan operasi terpisah dan Undo dapat memerlukan beberapa langkah.

Tes simulasi dan dekode media belum memverifikasi perilaku versi Premiere terpasang. Periksa posisi, durasi, pembatalan dan gembok pada project uji.
