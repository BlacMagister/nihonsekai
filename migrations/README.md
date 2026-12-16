# Migrasi poin kumulatif (001)

Perubahan pemilik: setiap jawaban benar pada kuis yang selesai dan diverifikasi server menghasilkan satu poin. Nilai awal adalah skor tertinggi sebelumnya (`users.best`), tanpa reset otomatis. Kolom tersebut tetap menyimpan rekor satu kuis, tidak diubah menjadi total poin. Kuis yang sudah selesai sebelum cutover tidak memperoleh poin tambahan. Percobaan yang dimulai sebelum cutover tetapi belum selesai perlu dimulai ulang.

## Gate produksi (WAJIB, belum diverifikasi)

1. Pastikan backup D1 yang dapat dipulihkan untuk database produksi yang sudah ada: bookmark Time Travel beserta timestamp/retensi, atau backup terenkripsi di luar Git. Jangan mencetak data anggota/secret atau melakukan restore produksi sebagai tes. Verifikasi pemulihan menggunakan lingkungan terisolasi sesuai prosedur pemilik.
2. Jalankan pengujian Node 22 pada branch ini dengan database SQLite sintetis; periksa juga migrasi pada D1 lokal dan browser sintetis. Gunakan konfigurasi produksi dan guard tanpa perubahan.
3. Setelah backup dan pengujian diverifikasi, jalankan hanya `migrations/001_quiz_points.sql` terhadap database yang sudah ada melalui Wrangler/D1 yang telah terautentikasi. Contoh perintah (JANGAN dijalankan sebelum gate lulus): `npx wrangler d1 execute nihonsekai --remote --file=migrations/001_quiz_points.sql`. Migrasi menambah dua tabel, indeks, dan trigger; tidak mengubah isi atau struktur tabel users/progress. Migrasi bisa dijalankan ulang. Jangan jalankan schema.sql di produksi.
4. Verifikasi metadata tabel/trigger hasil migrasi tanpa menampilkan data pelanggan. Jangan merge/deploy kode ini sebelum migrasi sukses. Merge ke main dengan judul perubahan, periksa deployment Cloudflare.
5. Rollback kode bila diperlukan; jangan DROP tabel, hapus kuitansi, atau restore data tanpa izin pemilik. Poin yang tercatat tetap dipertahankan. Apabila kode lama sempat digunakan lagi, skor terbaik lama tetap ada tetapi kuis era lama tidak ditambahkan ke total kumulatif. Tinjau rekonsiliasi sebelum re-deploy.

## Perilaku

- Poin awal dibaca dari skor lama sampai percobaan pertama tercatat. Kuitansi unik dan trigger SQLite membuat penambahan dan pembaruan rekor satu transaksi atomik.
- Pengiriman ulang attempt yang sama, termasuk kegagalan setelah commit D1 sebelum penyimpanan DO, tidak menghasilkan poin tambahan. Kuitansi disimpan permanen selama akun ada.
- Reset skor yang disengaja melalui panel admin juga mereset total poin; kuitansi tetap ada agar replay tidak menambah poin. Penghapusan akun yang disengaja menghapus tabel baru melalui foreign key cascade; tidak mengubah kebijakan penghapusan progres sebelumnya.
- Peringkat mengurutkan total poin, lalu waktu pencapaian, lalu identitas internal sebagai tie-breaker; anggota kedaluwarsa/diblokir tetap disaring.
- Poin berlaku untuk menu Kuis yang diverifikasi server, bukan latihan lokal. Jawaban tersedia di materi publik sehingga otomasi pengerjaan kuis baru tetap mungkin. Ini bukan sistem anti-bot.
