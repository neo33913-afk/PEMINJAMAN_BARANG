# Peminjaman Alat dan Barang

Aplikasi web untuk mengelola peminjaman alat dan barang, dari pengajuan, persetujuan, dan pengembalian sampai denda keterlambatan. Mendukung scan barcode per unit barang, tiga peran pengguna (admin, petugas, peminjam), dan dashboard dengan grafik donat.

## Akun demo

Semua akun berikut sudah ada di `db_peminjaman_barang.sql` dan password-nya sudah dicocokkan dengan hash di database.

| Peran | Username | Password | Halaman setelah login |
|---|---|---|---|
| Admin | `admin` | `admin123` | `admin/dashboard.html` |
| Petugas | `petugas1` | `petugas123` | `petugas/dashboard.html` |
| Peminjam | `siswa1` | `siswa123` | `peminjam/pinjam.html` |
| Peminjam | `siswa2` | `siswa123` | `peminjam/pinjam.html` |

Setelah login pertama, hash password otomatis diganti dari SHA-256 ke bcrypt. Password-nya tetap sama.

> Hanya untuk demo. Sebelum dipakai sungguhan, ganti semua password lewat menu **Pengguna** (Reset PW) dan nonaktifkan akun yang tidak dipakai.

## Fitur

**Admin**
- Dashboard: kartu ringkasan, donat status peminjaman, donat akun aktif, daftar keterlambatan, dan aktivitas terbaru.
- Kelola pengguna, kategori, dan barang (tambah, ubah, hapus, aktif/nonaktif, reset password).
- Barcode: sinkronkan unit sesuai stok, cetak label per unit (3 ukuran), dan scan untuk cek unit.
- Peminjaman dan pengembalian: setujui atau tolak pengajuan, setujui pengajuan pengembalian, dan terima pengembalian langsung.
- Pinjamkan barang langsung ke peminjam.
- Laporan (sedang dipinjam, keterlambatan, denda, inventaris) dengan unduh CSV dan cetak.
- Log aktivitas dengan filter dan paginasi.

**Petugas**
- Dashboard: pengajuan yang menunggu, pengajuan pengembalian, keterlambatan, dan donat ketepatan waktu.
- Peminjaman dan pengembalian, sama seperti admin.
- **Pinjamkan barang langsung**: pilih peminjam, scan barcode, lalu simpan. Peminjaman langsung disetujui dan stok berkurang.
- Lihat data barang dan laporan. Petugas tidak bisa mengelola pengguna, kategori, barang, dan log.

**Peminjam**
- Cari barang atau scan barcode (scanner USB atau kamera), lalu ajukan peminjaman.
- Kuota pinjam (cincin progres), status peminjaman (donat), riwayat, dan denda.
- Ajukan pengembalian dan lihat alasan kalau ditolak petugas.

## Aturan sistem

- Satu peminjam maksimal **3 peminjaman aktif** (status menunggu atau disetujui).
- Barang berkondisi **rusak berat** atau stok habis tidak bisa dipinjam.
- Stok berkurang saat peminjaman **disetujui** dan bertambah saat **dikembalikan**. Perubahan stok ini dilakukan stored procedure dan trigger database.
- **Denda Rp 2.000 per hari per unit** untuk keterlambatan, dihitung database dari tanggal rencana kembali sampai tanggal kembali.
- Tanggal kembali tidak boleh di masa depan dan tidak boleh sebelum tanggal pinjam.
- Setiap perubahan status dicatat di log aktivitas.

## Teknologi

- **Backend:** PHP (PDO) dan MariaDB/MySQL dengan stored procedure, function, dan trigger.
- **Frontend:** HTML, CSS, dan JavaScript biasa dengan Bootstrap 5. Tanpa framework dan tanpa CDN, jadi bisa berjalan tanpa internet.
- **Grafik:** donat dan cincin SVG buatan sendiri (`assets/js/efek.js`).
- **Barcode:** JsBarcode (Code 128) untuk label, dan `BarcodeDetector` browser untuk scan kamera.
- **Keamanan:** sesi PHP, token CSRF untuk semua aksi tulis, query berparameter, output teks lewat `textContent`, dan pembatasan percobaan login.

## Instalasi (XAMPP, Windows)

1. Pasang XAMPP, lalu jalankan **Apache** dan **MySQL** dari XAMPP Control Panel.
2. Salin folder project ke `C:\xampp\htdocs\` dengan nama **`peminjaman_barang`** (nama folder harus persis ini, karena alamat API di `assets/js/app.js` memakainya).
3. Buka `http://localhost/phpmyadmin`, buat database `db_peminjaman_barang` dengan collation `utf8mb4_general_ci`.
4. Pilih database itu, lalu tab **Import**. Impor file berikut **sesuai urutan**:
   1. `database/db_peminjaman_barang.sql`
   2. `database/01_routines_triggers.sql`
   3. `database/02_unit_barang.sql`
   4. `database/03_pengajuan_kembali.sql`
5. Cek `config/koneksi.php` dan sesuaikan host, user, dan password database. Bawaan XAMPP biasanya user `root` tanpa password.
6. Buka `http://localhost/peminjaman_barang/` dan login dengan akun demo di atas.

Catatan:
- `03_pengajuan_kembali.sql` memakai `ADD COLUMN IF NOT EXISTS`, yang didukung MariaDB (bawaan XAMPP), tetapi tidak oleh MySQL biasa.
- Kalau kamu memakai `database/reset_db.ps1`, pastikan skrip itu juga menjalankan `03_pengajuan_kembali.sql`. Kalau tidak, kolom pengajuan pengembalian hilang dan `peminjaman.php` akan error 500.

## Struktur folder

```
peminjaman_barang/
├── index.html            Login
├── admin/                Halaman admin (dashboard, pengguna, kategori, barang,
│                         barcode, peminjaman, pinjamkan, laporan, log)
├── petugas/              Halaman petugas (dashboard, peminjaman, pinjamkan,
│                         barang, laporan)
├── peminjam/pinjam.html  Halaman peminjam
├── api/                  Endpoint JSON (satu file = satu resource)
├── assets/
│   ├── css/app.css       Tema, kartu, donat, animasi
│   ├── js/               Skrip tiap halaman, app.js (fungsi bersama), efek.js
│   └── vendor/           Bootstrap dan JsBarcode
├── config/               Koneksi, autentikasi, helper, pemanggil procedure
├── database/             Skema, procedure/trigger, data unit, migrasi
├── docs/API.md           Dokumentasi endpoint dan hak akses per peran
└── storage/              Log error server
```

Folder `config`, `database`, `docs`, dan `storage` diblokir dari akses langsung lewat `.htaccess`.

## Mencoba alur lengkap (skenario demo)

1. **Siapkan unit barcode.** Login sebagai `admin`, buka **Barcode**, klik **Sinkronkan unit**, lalu pilih beberapa unit dan klik **Buat label**.
2. **Ajukan peminjaman.** Login sebagai `siswa1`. Scan atau cari barang (misalnya `BRG-001`), klik **Pinjam**, lalu **Ajukan**.
3. **Setujui.** Login sebagai `petugas1`. Dashboard menampilkan kartu "Menunggu persetujuan". Buka **Peminjaman**, lalu klik **Setujui**. Stok barang berkurang.
4. **Pinjam langsung.** Sebagai `petugas1`, buka **Pinjamkan**, pilih `siswa2`, scan barcode barang, lalu klik **Pinjamkan sekarang**.
5. **Ajukan pengembalian.** Kembali sebagai `siswa1`, klik **Ajukan pengembalian** pada peminjaman yang disetujui.
6. **Setujui pengembalian.** Sebagai `petugas1`, filter **Pengajuan pengembalian**, klik **Setujui pengembalian**, isi kondisi dan tanggal. Kalau tanggalnya melewati rencana kembali, denda dihitung otomatis.
7. **Lihat hasilnya.** Buka **Laporan** (denda dan inventaris) sebagai petugas atau admin, dan **Log** sebagai admin.

## API

Semua endpoint ada di `/peminjaman_barang/api/`. Daftar lengkap, hak akses per peran, dan kode respons ada di [`docs/API.md`](docs/API.md). Ringkasnya:

- Respons selalu `{"success", "message", "data", "errors"}`.
- Login memakai cookie sesi. Semua `POST`, `PUT`, `PATCH`, dan `DELETE` wajib header `X-CSRF-Token` (ambil dari `csrf.php`).
- Identitas pengguna selalu diambil dari sesi, bukan dari body request.
- File `api/tes_*.html` adalah halaman uji manual API.

## Pemecahan masalah

| Gejala | Penyebab dan solusi |
|---|---|
| Error 500 / "Terjadi kesalahan pada server" | Lihat baris terakhir `storage/error.log`. Penyebab paling umum: file SQL belum diimpor berurutan, atau kolom pengajuan pengembalian belum ada (jalankan `03_pengajuan_kembali.sql`). |
| Login berhasil tapi langsung kembali ke halaman login | Nama folder bukan `peminjaman_barang`, atau cookie sesi diblokir. Cek `API` dan `HALAMAN_LOGIN` di `assets/js/app.js`. |
| Tampilan atau skrip tidak berubah setelah file diganti | Cache browser. Tekan **Ctrl+F5**. |
| "Token CSRF tidak valid" | Muat ulang halaman supaya token baru diambil. |
| Scan kamera tidak jalan | `BarcodeDetector` butuh browser Chromium (Chrome/Edge) dan akses lewat `localhost` atau HTTPS. Alternatifnya pakai scanner USB atau ketik kode lalu Enter. |
| Login diblokir sementara | Gagal login 5 kali memblokir 60 detik. Tunggu sebentar. |
| Menu Laporan atau Log tidak bisa diklik | `assets/js/app.js` versi lama. Timpa dengan versi terbaru. |

## Sebelum dipakai sungguhan

- Ganti semua password demo dan buat user database khusus (jangan `root` tanpa password).
- Aktifkan HTTPS.
- Hapus semua file `api/tes_*.html`.
- Cadangkan database secara berkala.

## Batasan yang diketahui

- Stok dikelola per jenis barang. Kode unit (`BRG-003-002`) dipakai untuk label dan scan, tetapi tidak dicatat per peminjaman.
- Satu jenis barang dihitung satu peminjaman terhadap batas 3 peminjaman aktif.
- Denda dihitung sampai tanggal kembali yang diisi saat pengembalian diproses, jadi pengembalian yang diproses terlambat oleh petugas bisa menambah denda kecuali tanggalnya diubah manual.
