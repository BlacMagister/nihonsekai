# NihonSekai

Website belajar bahasa Jepang (Cloudflare Workers + D1).
- https://nihonsekai.my.id/
- Admin: https://nihonsekai.my.id/admin

## Update rutin (proyek sudah live)
Edit fitur/tampilan di GitHub, commit ke branch `main`; Cloudflare Workers Builds menjalankan `npx wrangler deploy` secara otomatis. Tidak perlu daftar ulang pelanggan, mengatur PIN admin, menjalankan SQL, atau membuat database baru.

**Wajib baca [AGENTS.md](AGENTS.md)** sebelum mengubah proyek. Email anggota yang sudah membeli akses, skor, status, kartu sulit, dan progres tersimpan di D1 produksi, bukan dalam repo. PIN disimpan hanya sebagai Cloudflare runtime Secret `ADMIN_KEY`. Jangan menaruh nilainya di GitHub.

## Struktur repository

| Path | Fungsi |
| --- | --- |
| `public/index.html` | Markup belajar, navigasi, profil dan Buku Belajar |
| `public/css/`, `public/js/`, `public/data/` | Aset belajar, logika, materi kanji dan statistik terpisah |
| `public/admin-backup.mjs`, `public/learning-archive.mjs`, `public/admin-recovery-key.mjs` | Arsip pelanggan dan belajar terenkripsi |
| `src/study-activity.mjs`, `src/quiz-abuse.mjs` | Riwayat harian terverifikasi dan pembatasan kuis |
| `src/customer-archive.mjs`, `src/quiz-points.mjs` | Arsip belajar dan poin kumulatif |
| `public/profile.css` | Desain kartu anggota dan animasi profil |
| `public/auth.js` | Sesi, profil, username dan logout |
| `public/pro.js` | Latihan dan sinkronisasi progres |
| `public/verb-data.js` | Materi kata kerja |
| `public/login.html`, `public/admin.html` | Halaman login dan panel admin |
| `src/worker.js` | Worker, otorisasi dan rute API |
| `src/learning-integrity.mjs`, `src/learning-routes.mjs` | Validasi kuis dan progres |
| `src/quiz-data.mjs` | Data kuis server; tes memeriksa konsistensi dengan materi frontend |
| `tests/`, `.github/workflows/learning-tests.yml` | Pengujian regresi dengan data sintetis |
| `AGENTS.md`, `wrangler.jsonc`, `schema.sql`, `verify-production.mjs` | Aturan dan pengaman produksi; jangan diubah tanpa persetujuan |

Gunakan `public/index.html` sebagai sumber utama tampilan. Versi lama dan rancangan sebelumnya tersedia di riwayat Git; hindari menyimpan salinan HTML lama dalam direktori aset publik.

## Pengujian sebelum merge

Gunakan Node.js 22. Jalankan pemeriksaan lokal berikut tanpa mengakses database produksi:

```sh
node verify-production.mjs
node --check src/worker.js
node --check public/auth.js
node --check public/pro.js
node --test tests/*.test.mjs
```

Workflow GitHub Actions menjalankan pengujian pada branch pengembangan dan pull request menuju `main`. Pastikan semua tes lulus sebelum merge; status CI bukan bukti bahwa deployment Cloudflare sudah selesai.

## Buku Belajar dan arsip

Buku Belajar menampilkan 30 hari terakhir dari kuis terverifikasi sejak fitur aktif, grafik tujuh hari, misi harian 30 jawaban benar dan tiga kuis (WIB), level per 250 poin, serta stempel yang dihitung dari kondisi akun saat ini. Tidak ada rekonstruksi riwayat lama atau hadiah poin tambahan. Batas mulai kuis 30 per menit dan pemeriksaan durasi minimum mengurangi otomasi sederhana, bukan jaminan anti-bot.

Panel admin menyediakan daftar pelanggan yang bisa diimpor untuk email baru dan arsip belajar lebih lengkap (username, progres mentah termasuk kartu sulit, poin jika aktif). Arsip lengkap masih ekspor dan pemeriksaan saja; tidak memulihkan poin/progres/username secara otomatis. Sesi, PIN, kuitansi kuis dan statistik harian tidak disertakan. Simpan file terenkripsi dan kunci pemulihan terpisah, di luar Git. Hindari perubahan data selama ekspor karena halaman bukan snapshot transaksi lintas penyimpanan.

CI otomatis hanya menjalankan guard produksi, pemeriksaan sintaks dan tes regresi sintetis. Browser smoke test tidak lagi dijalankan otomatis; bila diperlukan, jalankan secara manual menggunakan Chromium dan API sintetis, tanpa mengakses produksi:
```sh
npm install --no-save --package-lock=false playwright@1.56.1
npx playwright install chromium
node tests/browser/smoke.mjs
```
Pemeriksaan ketersediaan publik terjadwal setiap enam jam hanya memeriksa login dan favicon, tanpa login atau data pelanggan. Ini bukan verifikasi D1 atau deployment.

## Pengaman deployment
- `wrangler.jsonc`: mengikat D1 dan domain yang sudah ada; `keep_vars` mempertahankan variabel dashboard.
- `secrets.required`: Wrangler menolak deployment apabila secret `ADMIN_KEY` tidak tersedia. Ini tidak membuat atau mengganti PIN.
- `verify-production.mjs`: pemeriksaan sebelum build, read-only, menolak perubahan konfigurasi produksi atau schema tanpa persetujuan pemilik. Uji lokal: `node verify-production.mjs`.
- Jangan jalankan `schema.sql` pada setiap update. File tersebut hanya untuk inisialisasi database **lokal baru**; migrasi produksi memerlukan persetujuan, backup dan uji non-destruktif.
- Jangan menghapus atau mengubah pengaman agar deploy berhasil. Jika validasi gagal, selidiki terlebih dulu.
- Backup/pemulihan: gunakan Cloudflare D1 Time Travel (sesuai retensi paket), serta backup terenkripsi di luar repo apabila dibutuhkan. Jangan memulihkan database produksi tanpa persetujuan pemilik.

## Penyiapan awal (hanya jika benar-benar membuat lingkungan baru)
Untuk proyek produksi yang sudah aktif, lewati bagian ini. Gunakan lingkungan lokal/test terpisah, bukan database pelanggan. Buat database test, jalankan schema pada database test, konfigurasi binding test, dan secret test menggunakan file lokal yang diabaikan Git. Jangan mengganti `wrangler.jsonc` produksi untuk kebutuhan testing. Untuk lingkungan produksi baru, minta persetujuan pemilik terlebih dahulu.
