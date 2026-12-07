<?php
require_once __DIR__ . '/../config/helper.php';

$method = $_SERVER['REQUEST_METHOD'];
$pdo    = koneksi();

$SELECT = "SELECT u.id_unit, u.id_barang, u.nomor_unit, u.kode_unit, u.status, u.kondisi,
                  b.kode_barang, b.nama_barang, k.nama_kategori, b.stok
           FROM unit_barang u
           JOIN barang b   ON b.id_barang = u.id_barang
           JOIN kategori k ON k.id_kategori = b.id_kategori";

function rapikan_unit($r)
{
    foreach (['id_unit', 'id_barang', 'nomor_unit', 'stok'] as $k) {
        $r[$k] = (int) $r[$k];
    }
    return $r;
}

if ($method === 'GET') {
    $user = wajib_login();

    // Cari satu unit dari kode hasil scan (semua role yang login)
    if (isset($_GET['kode'])) {
        $kode = trim((string) $_GET['kode']);
        if ($kode === '' || strlen($kode) > 40) {
            gagal('Kode unit tidak valid.', 422);
        }
        $st = $pdo->prepare($SELECT . ' WHERE u.kode_unit = ?');
        $st->execute([$kode]);
        $r = $st->fetch();
        if (!$r) {
            gagal('Unit tidak ditemukan.', 404);
        }
        sukses(rapikan_unit($r), 'Detail unit.');
    }

    // Daftar unit (admin dan petugas)
    wajib_role(['admin', 'petugas']);
    $sql = $SELECT;
    $p   = [];
    if (isset($_GET['id_barang']) && $_GET['id_barang'] !== '') {
        if (!ctype_digit((string) $_GET['id_barang'])) {
            gagal('Filter id_barang harus angka.', 422);
        }
        $sql .= ' WHERE u.id_barang = ?';
        $p[]  = (int) $_GET['id_barang'];
    }
    $sql .= ' ORDER BY b.nama_barang, u.nomor_unit LIMIT 2000';
    $st = $pdo->prepare($sql);
    $st->execute($p);
    $rows = array_map('rapikan_unit', $st->fetchAll());
    sukses(['items' => $rows, 'total' => count($rows)], 'Daftar unit.');
}

if ($method === 'POST') {
    // Sinkronkan: buat unit yang kurang sampai jumlahnya sama dengan stok
    wajib_role(['admin']);
    cek_csrf();
    if (!isset($_GET['id_barang']) || !ctype_digit((string) $_GET['id_barang'])) {
        gagal('Parameter id_barang wajib berupa angka.', 422);
    }
    $id = (int) $_GET['id_barang'];

    $st = $pdo->prepare('SELECT kode_barang, stok, kondisi FROM barang WHERE id_barang = ?');
    $st->execute([$id]);
    $b = $st->fetch();
    if (!$b) {
        gagal('Barang tidak ditemukan.', 404);
    }
    $st = $pdo->prepare('SELECT COALESCE(MAX(nomor_unit), 0) FROM unit_barang WHERE id_barang = ?');
    $st->execute([$id]);
    $maks = (int) $st->fetchColumn();

    $stok = (int) $b['stok'];
    $baru = 0;
    if ($stok > $maks) {
        $pdo->beginTransaction();
        $ins = $pdo->prepare('INSERT INTO unit_barang (id_barang, nomor_unit, kode_unit, kondisi) VALUES (?, ?, ?, ?)');
        for ($n = $maks + 1; $n <= $stok; $n++) {
            $ins->execute([$id, $n, $b['kode_barang'] . '-' . str_pad((string) $n, 3, '0', STR_PAD_LEFT), $b['kondisi']]);
            $baru++;
        }
        $pdo->commit();
    }
    sukses(['unit_baru' => $baru], $baru > 0 ? "$baru unit dibuat." : 'Unit sudah sesuai stok.');
}

gagal('Method tidak diizinkan.', 405);