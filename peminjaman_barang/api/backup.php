<?php
require_once __DIR__ . '/../config/helper.php';
require_once __DIR__ . '/../config/backup.php';

$method = $_SERVER['REQUEST_METHOD'];
if ($method !== 'GET' && $method !== 'POST') {
    gagal('Method tidak diizinkan.', 405);
}
$user = wajib_role(['admin']);
if ($method === 'POST') {
    cek_csrf();
}
$pdo  = koneksi();
$uid  = (int) $user['id_user'];
$aksi = $_GET['aksi'] ?? '';

function catat_backup($pdo, $uid, $aktivitas, $keterangan)
{
    try {
        $st = $pdo->prepare('INSERT INTO log_aktivitas (id_user, aktivitas, keterangan) VALUES (?, ?, ?)');
        $st->execute([$uid, $aktivitas, $keterangan]);
    } catch (Throwable $e) {
        // Setelah restore, id user bisa saja tidak ada lagi. Pencatatan log dilewati.
    }
}

// ---------------- GET ----------------
if ($method === 'GET') {
    if ($aksi === 'unduh') {
        $f = $_GET['file'] ?? '';
        $p = backup_dir() . '/' . $f;
        if (!backup_nama_valid($f) || !is_file($p)) {
            gagal('File backup tidak ditemukan.', 404);
        }
        header('Content-Type: application/octet-stream');
        header('Content-Disposition: attachment; filename="' . $f . '"');
        header('Content-Length: ' . filesize($p));
        readfile($p);
        exit;
    }
    sukses(['items' => backup_daftar()], 'Daftar backup.');
}

// ---------------- POST ----------------
$in = ambil_input();

if ($aksi === 'buat') {
    try {
        $nama = backup_buat($pdo);
    } catch (Throwable $e) {
        gagal('Backup gagal: ' . $e->getMessage(), 500);
    }
    catat_backup($pdo, $uid, 'BACKUP DATABASE', $nama);
    sukses(['file' => $nama], 'Backup dibuat.', 201);
}

if ($aksi === 'hapus') {
    $f = $in['file'] ?? '';
    $p = backup_dir() . '/' . $f;
    if (!backup_nama_valid($f) || !is_file($p)) {
        gagal('File backup tidak ditemukan.', 404);
    }
    unlink($p);
    catat_backup($pdo, $uid, 'HAPUS BACKUP', $f);
    sukses(['file' => $f], 'Backup dihapus.');
}

if ($aksi === 'restore' || $aksi === 'restore_unggah') {
    if (($in['konfirmasi'] ?? '') !== 'RESTORE') {
        gagal('Konfirmasi restore tidak valid.', 422);
    }

    if ($aksi === 'restore') {
        $f = $in['file'] ?? '';
        $p = backup_dir() . '/' . $f;
        if (!backup_nama_valid($f) || !is_file($p)) {
            gagal('File backup tidak ditemukan.', 404);
        }
        $isi = file_get_contents($p);
        $sumber = $f;
    } else {
        $isi = $in['isi'] ?? '';
        if (!is_string($isi) || $isi === '') {
            gagal('File kosong atau tidak terbaca.', 422);
        }
        $sumber = 'file unggahan';
    }

    $perintah = backup_pecah($isi);
    if ($perintah === null || count($perintah) === 0) {
        gagal('Bukan file backup Peminjaman Barang yang valid.', 422);
    }
    foreach ($perintah as $i => $s) {
        if (!backup_aman($s)) {
            gagal('File ditolak: perintah ke-' . ($i + 1) . ' tidak diizinkan.', 422);
        }
    }

    ignore_user_abort(true);

    // 1. Cadangan otomatis sebelum menimpa data
    try {
        $pre = backup_buat($pdo, 'sebelum-restore');
    } catch (Throwable $e) {
        gagal('Restore dibatalkan karena cadangan otomatis gagal dibuat: ' . $e->getMessage(), 500);
    }

    // 2. Restore. Jika gagal, coba kembalikan data lama.
    try {
        backup_jalankan($pdo, $perintah);
    } catch (Throwable $e) {
        $pulih = false;
        try {
            backup_jalankan($pdo, backup_pecah(file_get_contents(backup_dir() . '/' . $pre)));
            $pulih = true;
        } catch (Throwable $e2) {
            $pulih = false;
        }
        gagal('Restore gagal. ' . $e->getMessage() . ' ' . ($pulih
            ? 'Data lama sudah dikembalikan otomatis.'
            : 'Pemulihan otomatis juga gagal. Impor manual file ' . $pre . ' lewat phpMyAdmin.'), 500);
    }

    catat_backup($pdo, $uid, 'RESTORE DATABASE', 'Dari ' . $sumber . ', cadangan: ' . $pre);
    sukses(['pre_backup' => $pre], 'Restore berhasil.');
}

gagal('Parameter aksi harus "buat", "hapus", "restore", atau "restore_unggah".', 422);