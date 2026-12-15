# NihonSekai

Website belajar bahasa Jepang (Cloudflare Workers + D1).
- https://nihonsekai.my.id/
- Admin: https://nihonsekai.my.id/admin

## Update rutin (proyek sudah live)
Edit fitur/tampilan di GitHub, commit ke branch `main`; Cloudflare Workers Builds menjalankan `npx wrangler deploy` secara otomatis. Tidak perlu daftar ulang pelanggan, mengatur PIN admin, menjalankan SQL, atau membuat database baru.

**Wajib baca [AGENTS.md](AGENTS.md)** sebelum mengubah proyek. Email anggota yang sudah membeli akses, skor, status, kartu sulit, dan progres tersimpan di D1 produksi, bukan dalam repo. PIN disimpan hanya sebagai Cloudflare runtime Secret `ADMIN_KEY`. Jangan menaruh nilainya di GitHub.

## Pengaman deployment
- `wrangler.jsonc`: mengikat D1 dan domain yang sudah ada; `keep_vars` mempertahankan variabel dashboard.
- `secrets.required`: Wrangler menolak deployment apabila secret `ADMIN_KEY` tidak tersedia. Ini tidak membuat atau mengganti PIN.
- `verify-production.mjs`: pemeriksaan sebelum build, read-only, menolak perubahan konfigurasi produksi atau schema tanpa persetujuan pemilik. Uji lokal: `node verify-production.mjs`.
- Jangan jalankan `schema.sql` pada setiap update. File tersebut hanya untuk inisialisasi database **lokal baru**; migrasi produksi memerlukan persetujuan, backup dan uji non-destruktif.
- Jangan menghapus atau mengubah pengaman agar deploy berhasil. Jika validasi gagal, selidiki terlebih dulu.
- Backup/pemulihan: gunakan Cloudflare D1 Time Travel (sesuai retensi paket), serta backup terenkripsi di luar repo apabila dibutuhkan. Jangan memulihkan database produksi tanpa persetujuan pemilik.

## Penyiapan awal (hanya jika benar-benar membuat lingkungan baru)
Untuk proyek produksi yang sudah aktif, lewati bagian ini. Gunakan lingkungan lokal/test terpisah, bukan database pelanggan. Buat database test, jalankan schema pada database test, konfigurasi binding test, dan secret test menggunakan file lokal yang diabaikan Git. Jangan mengganti `wrangler.jsonc` produksi untuk kebutuhan testing. Untuk lingkungan produksi baru, minta persetujuan pemilik terlebih dahulu.
