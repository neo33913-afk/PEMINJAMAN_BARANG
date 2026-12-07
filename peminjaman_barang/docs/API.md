# Dokumentasi API Peminjaman Alat dan Barang

Base URL: `http://localhost/peminjaman_barang/api/`
Satu file PHP = satu resource. Method HTTP menentukan aksi. Parameter lewat query string (`?id=3`).

## Aturan umum

- Format response: `{"success": true/false, "message": "...", "data": ..., "errors": {...}}`
- Login memakai cookie sesi `PEMINJAMAN_SID` (kirim dengan `credentials: 'same-origin'`).
- Semua POST, PUT, PATCH, DELETE wajib header `X-CSRF-Token`. Ambil token dari `csrf.php`; token baru dikembalikan saat login.
- Identitas pengguna selalu dari sesi, tidak pernah dari body.
- Daftar mendukung `?page=1&per_page=20` (maksimal 100), hasil di `data.paginasi`.

| Kode | Arti |
|---|---|
| 200 / 201 | Berhasil / berhasil dibuat |
| 401 | Belum login atau sesi tidak valid |
| 403 | Role tidak berhak, atau token CSRF salah |
| 404 | Data tidak ada (untuk peminjam: juga data milik orang lain) |
| 405 | Method tidak diizinkan |
| 409 | Konflik aturan bisnis (duplikat, masih dipakai, status tidak sesuai, batas 3 peminjaman) |
| 422 | Validasi gagal, detail per kolom di `errors` |
| 429 | Terlalu banyak percobaan login |
| 500 | Kesalahan server, detail di `storage/error.log` |

Singkatan role: A = admin, P = petugas, M = peminjam.

## Autentikasi

| Method | URL | Role | Body / keterangan |
|---|---|---|---|
| GET | `csrf.php` | publik | Mengembalikan `csrf_token` |
| POST | `login.php` | publik | `{"username","password"}` (wajib CSRF). Gagal 5 kali: blokir 60 detik |
| POST | `logout.php` | login | - |
| GET | `me.php` | login | Data user dan token CSRF |

## Pengguna (khusus A)

| Method | URL | Body |
|---|---|---|
| GET | `users.php` | Filter: `q`, `role`, `status` |
| GET | `users.php?id=3` | - |
| POST | `users.php` | `nama_lengkap, username, password, role, no_telp, status` |
| PUT | `users.php?id=3` | `nama_lengkap, username, role, no_telp` |
| PATCH | `users.php?id=3&aksi=status` | `{"status":"aktif\|nonaktif"}` |
| PATCH | `users.php?id=3&aksi=password` | `{"password_baru":"..."}` |
| DELETE | `users.php?id=3` | 409 jika sudah punya transaksi |

Admin tidak bisa menghapus, menonaktifkan, atau mengubah role akunnya sendiri, dan admin aktif terakhir tidak bisa dihapus atau diturunkan.

## Kategori

| Method | URL | Role | Body |
|---|---|---|---|
| GET | `kategori.php`, `kategori.php?id=1` | login | Daftar menyertakan `jumlah_barang` |
| POST | `kategori.php` | A | `nama_kategori, deskripsi` |
| PUT | `kategori.php?id=1` | A | sama |
| DELETE | `kategori.php?id=1` | A | 409 jika masih dipakai barang |

## Barang

| Method | URL | Role | Body |
|---|---|---|---|
| GET | `barang.php` | login | Filter: `q`, `id_kategori`, `kondisi`, `tersedia=1` |
| GET | `barang.php?id=1` | login | - |
| POST | `barang.php` | A | `id_kategori, kode_barang, nama_barang, stok, kondisi, keterangan` |
| PUT | `barang.php?id=1` | A | sama |
| DELETE | `barang.php?id=1` | A | 409 jika pernah dipinjam |

`kondisi`: `baik`, `rusak ringan`, `rusak berat`. Stok dari peminjaman hanya berubah lewat procedure dan trigger database.

## Peminjaman

| Method | URL | Role | Body / keterangan |
|---|---|---|---|
| POST | `peminjaman.php` | M | `{"id_barang","jumlah","tgl_pinjam","tgl_kembali_rencana"}` (YYYY-MM-DD). Ditolak jika jumlah melebihi stok, barang rusak berat, atau sudah ada 3 peminjaman aktif |
| GET | `peminjaman.php` | A, P, M | M hanya milik sendiri. Filter: `status`, `id_user` (A dan P) |
| GET | `peminjaman.php?id=1` | A, P, M | M hanya milik sendiri |
| PATCH | `peminjaman.php?id=1&aksi=setujui` | P | Memanggil `sp_setujui_peminjaman` |
| PATCH | `peminjaman.php?id=1&aksi=tolak` | P | `{"catatan":"..."}` wajib |

`status`: `menunggu`, `disetujui`, `ditolak`, `dikembalikan`.

## Pengembalian

| Method | URL | Role | Body / keterangan |
|---|---|---|---|
| POST | `pengembalian.php?id_peminjaman=1` | P | `{"kondisi_kembali","tgl_kembali"}`, keduanya opsional (default `baik` dan hari ini). Tanggal masa depan ditolak. Denda dihitung database (Rp2.000 x hari x jumlah) |
| GET | `pengembalian.php` | A, P, M | M hanya milik sendiri. Filter: `id_user`, `id_peminjaman`, `terlambat=1`. Ada `total_denda` |
| GET | `pengembalian.php?id=1` | A, P, M | - |

## Dashboard, laporan, log

| Method | URL | Role | Keterangan |
|---|---|---|---|
| GET | `dashboard.php` | login | Isi menyesuaikan role |
| GET | `laporan.php?jenis=aktif` | A, P | Peminjaman berstatus disetujui |
| GET | `laporan.php?jenis=keterlambatan` | A, P | Belum kembali dan lewat tenggat, ada `denda_sementara` |
| GET | `laporan.php?jenis=denda` | A, P | Total denda per peminjam |
| GET | `laporan.php?jenis=inventaris` | A, P | Stok, sedang dipinjam, total unit |
| GET | `log_aktivitas.php` | A | Filter: `id_user`, `aktivitas`, `dari`, `sampai` |

## Catatan keamanan

- Hash password sampel (SHA2-256) otomatis diganti bcrypt saat login pertama.
- Folder `config`, `storage`, `database`, `docs` diblokir lewat `.htaccess`.
- Untuk produksi: ganti user `root` tanpa password dengan user khusus, aktifkan HTTPS, dan hapus semua file `tes_*.html`.