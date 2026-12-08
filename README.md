# Juragan Roti Canai

Website e-commerce statis dengan HTML, CSS, dan JavaScript vanilla. Halaman toko, katalog, detail menu, keranjang, checkout, pembayaran, pelacakan, dan admin berada di root proyek. Folder `old/` hanya arsip referensi dan tidak diterbitkan.

## Jalankan lokal

Jalankan server file statis dari root proyek, misalnya Live Server di VS Code, lalu buka `index.html`. Jangan membuka halaman langsung melalui `file://`. Tanpa konfigurasi Supabase, katalog draf dan alur keranjang bisa dicoba; checkout, pelacakan, serta dashboard admin tetap nonaktif.

## Siapkan Supabase

1. Buat proyek di [Supabase](https://supabase.com/).
2. Buka **SQL Editor**, jalankan [`supabase/schema.sql`](./supabase/schema.sql), lalu jalankan [`supabase/seed.sql`](./supabase/seed.sql). Seed berisi 30 menu utama, 20 side dish/tambahan, 15 minuman, dan 8 dessert. Nama, deskripsi, serta harga masih draf yang dapat diubah. Foto katalog sengaja memakai placeholder sampai kamu menambahkan foto sendiri.
3. Buat akun melalui **Authentication → Users**. Salin UUID pengguna, lalu daftarkan sebagai admin di SQL Editor:

   ```sql
   insert into public.admins (user_id)
   values ('UUID-PENGGUNA-ADMIN')
   on conflict (user_id) do nothing;
   ```

4. Untuk pengujian lokal, masukkan **Project URL** dan **publishable key** (proyek lama mungkin menyebutnya `anon` key) ke `js/config.js`. Publishable key memang terlihat di browser; akses data dibatasi oleh RLS. Jangan menaruh `service_role` key, password database, atau kredensial rahasia di frontend/repository.
5. Tambahkan domain GitHub Pages ke daftar URL yang diizinkan pada pengaturan Authentication Supabase jika diminta.

Checkout memakai fungsi database yang menghitung ulang harga produk dan tambahan di server. Pembayaran checkout adalah simulasi: pesanan demo langsung berstatus berhasil, tetapi tidak ada uang yang ditarik atau ditransfer. Ini bukan integrasi pembayaran sungguhan. Pelanggan hanya dapat membaca menu tersedia, mengirim pesanan tervalidasi, dan melacak pesanan menggunakan kode serta nomor telepon. Data kontak dan daftar pesanan tidak dapat dibaca secara publik.

## Deploy draf ke GitHub Pages

1. Buat repository GitHub, unggah proyek ini, dan gunakan branch `main`.
2. Pada repository, buka **Settings → Pages**, lalu atur **Build and deployment → Source** ke **GitHub Actions**.
3. Workflow [`.github/workflows/pages.yml`](./.github/workflows/pages.yml) memeriksa JavaScript, membangun artifact dari allowlist halaman/aset, lalu menerbitkannya. `old/` dan file SQL Supabase tidak disalin ke situs.
4. Untuk mengaktifkan database online, tambahkan dua **Repository Variables** pada **Settings → Secrets and variables → Actions → Variables**:
   - `SUPABASE_URL`: Project URL HTTPS.
   - `SUPABASE_PUBLISHABLE_KEY`: publishable/anon key publik.

   Jika keduanya tidak diisi, workflow tetap menerbitkan pratinjau statis, tetapi checkout, pelacakan, dan admin tidak aktif. Isi keduanya bersama-sama untuk mengaktifkan Supabase. Jangan pernah masukkan service-role key ke Variables, Secrets yang diteruskan ke frontend, atau file publik.

Build lokal yang sama dapat dijalankan dari PowerShell dengan direktori output baru di luar proyek:

```powershell
$env:SITE_OUTPUT = Join-Path $env:TEMP "jrc-pages-preview"
node scripts/build-site.mjs $env:SITE_OUTPUT
```

Variabel Supabase lokal boleh dibiarkan kosong untuk pratinjau statis; atau isi `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY` sebelum build untuk mengaktifkan konfigurasi publik. Build gagal jika hanya salah satunya yang diisi atau key tampak rahasia.

Untuk memperbarui katalog draf, edit `js/catalog-data.js`, lalu jalankan `node scripts/generate-seed.mjs` agar [`supabase/seed.sql`](./supabase/seed.sql) tetap sinkron. Menjalankan seed kembali mengganti foto lama katalog bawaan dengan placeholder, tetapi mempertahankan URL foto kustom; perubahan katalog lain setelah database aktif dikelola melalui admin atau migrasi SQL.

Rollback kode situs dilakukan dengan me-revert perubahan di GitHub lalu menjalankan ulang workflow. Perubahan data Supabase terpisah dari deploy situs: buat backup database sebelum migrasi/perubahan data dan pulihkan melalui prosedur backup Supabase yang sesuai paket proyek.

## Catatan operasional

- Admin mengelola produk, ketersediaan, status pesanan, status pembayaran, serta moderasi ulasan. Pembayaran pesanan baru adalah simulasi dan otomatis berstatus berhasil; tidak ada transaksi uang nyata. Ulasan pelanggan hanya dapat dikirim untuk menu dalam pesanan selesai dan diverifikasi dengan kode pesanan serta nomor telepon.
- Foto produk menerima path `assets/...` atau URL HTTPS. Di dashboard admin, ganti `assets/images/menu-placeholder.svg` dengan path atau URL foto pilihanmu. Foto pada bagian hero/cerita landing page adalah visual umum dan terpisah dari foto produk.
- Status pesanan di admin diperbarui otomatis tiap 30 detik; halaman pembayaran/pelacakan mengecek tiap 15 detik.
- Jangan gunakan status simulasi ini untuk menerima pesanan atau pembayaran sungguhan. Untuk produksi, ubah alur checkout, tambahkan perlindungan spam/rate limit, dan integrasikan gateway melalui fungsi server Supabase; jangan pernah menaruh kredensial gateway di frontend.
- Atribusi foto yang disertakan tersedia di [`ASSETS.md`](./ASSETS.md).
