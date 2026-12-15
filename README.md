# NihonSekai di Cloudflare
1. Cloudflare: tambahkan domain nihonsekai.my.id, lalu ganti nameserver di tempat beli domain. Tunggu sampai Active.
2. Upload semua file ini ke repo GitHub.
3. Cloudflare > D1: buat database `nihonsekai`, jalankan isi schema.sql di Console, salin Database ID.
4. Edit wrangler.jsonc: isi database_id dan ADMIN_EMAILS (huruf kecil, pisahkan dengan koma).
5. Cloudflare > Workers & Pages > Create > import repo GitHub > Deploy.
6. Di Worker > Settings > Variables and Secrets, tambah Secret ADMIN_KEY (kata sandi admin yang panjang).
7. Masuk dengan email admin + ADMIN_KEY, buka /admin, daftarkan email anggota.

Halaman admin: https://nihonsekai.my.id/admin

## Prompt lanjutan (lampirkan zip ini)
Proyek NihonSekai: web belajar kanji di Cloudflare Workers + D1 (login email terdaftar, satu akun satu perangkat, peringkat kuis, admin). Jangan tulis ulang file, edit seperlunya. Tolong: [isi permintaan]


## Update fitur
Jalankan lagi isi schema.sql di Console D1 (ada tabel baru: progress). Harga ada di public/login.html.
