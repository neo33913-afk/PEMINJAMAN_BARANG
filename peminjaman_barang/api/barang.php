<?php
require_once __DIR__ . '/../config/helper.php';

$method = $_SERVER['REQUEST_METHOD'];
if (!in_array($method, ['GET', 'POST', 'PUT', 'DELETE'], true)) {
    gagal('Method tidak diizinkan.', 405);
}

if ($method === 'GET') {
    wajib_login();                       // semua role boleh melihat
} else {
    wajib_role(['admin']);               // hanya admin yang boleh mengubah
    cek_csrf();
}
$pdo = koneksi();
$id  = param_id();

$KONDISI = ['baik', 'rusak ringan', 'rusak berat'];

// Kolom ditulis satu per satu (bukan SELECT *) supaya aman kalau nanti ada kolom barcode.
$SELECT = 'SELECT b.id_barang, b.id_kategori, k.nama_kategori, b.kode_barang, b.nama_barang,
                  b.stok, b.kondisi, b.keterangan
           FROM barang b JOIN kategori k ON k.id_kategori = b.id_kategori';

function rapikan_barang($r)
{
    $r['id_barang']   = (int) $r['id_barang'];
    $r['id_kategori'] = (int) $r['id_kategori'];
    $r['stok']        = (int) $r['stok'];
    $r['tersedia']    = $r['stok'] > 0;
    return $r;
}

function ambil_barang($pdo, $SELECT, $id)
{
    $st = $pdo->prepare($SELECT . ' WHERE b.id_barang = ?');
    $st->execute([$id]);
    $b = $st->fetch();
    if (!$b) {
        gagal('Barang tidak ditemukan.', 404);
    }
    return rapikan_barang($b);
}

function validasi_barang($in, &$errors, $KONDISI)
{
    $d = [];
    $d['id_kategori'] = angka($in, 'id_kategori', $errors, 1);
    $d['kode_barang'] = teks($in, 'kode_barang', 20, $errors);
    $d['nama_barang'] = teks($in, 'nama_barang', 100, $errors);
    $d['stok']        = angka($in, 'stok', $errors, 0);
    $d['kondisi']     = pilihan($in, 'kondisi', $KONDISI, $errors, 'baik');
    $d['keterangan']  = teks($in, 'keterangan', 255, $errors, false);
    return $d;
}

// Ubah error database menjadi pesan yang ramah
function tangani_error_barang($e)
{
    $kode = kode_db($e);
    if ($kode === 1062) {
        gagal('Kode barang sudah dipakai.', 409, ['kode_barang' => 'Sudah dipakai.']);
    }
    if ($kode === 1452) {
        gagal('Kategori tidak ditemukan.', 422, ['id_kategori' => 'Kategori tidak ada.']);
    }
    throw $e;
}

// ---------------- GET ----------------
if ($method === 'GET') {
    if ($id !== null) {
        sukses(ambil_barang($pdo, $SELECT, $id), 'Detail barang.');
    }

    $where = [];
    $p     = [];
    $q     = trim((string) ($_GET['q'] ?? ''));
    if ($q !== '') {
        $where[] = '(b.nama_barang LIKE ? OR b.kode_barang LIKE ?)';
        $p[] = '%' . $q . '%';
        $p[] = '%' . $q . '%';
    }
    if (isset($_GET['id_kategori']) && $_GET['id_kategori'] !== '') {
        if (!ctype_digit((string) $_GET['id_kategori'])) {
            gagal('Filter id_kategori harus angka.', 422);
        }
        $where[] = 'b.id_kategori = ?';
        $p[]     = (int) $_GET['id_kategori'];
    }
    if (!empty($_GET['kondisi'])) {
        if (!in_array($_GET['kondisi'], $KONDISI, true)) {
            gagal('Filter kondisi tidak valid.', 422);
        }
        $where[] = 'b.kondisi = ?';
        $p[]     = $_GET['kondisi'];
    }
    if (($_GET['tersedia'] ?? '') === '1') {
        $where[] = 'b.stok > 0';
    }
    $sqlW = $where ? ' WHERE ' . implode(' AND ', $where) : '';

    [$page, $per, $off] = halaman();
    $st = $pdo->prepare('SELECT COUNT(*) FROM barang b' . $sqlW);
    $st->execute($p);
    $total = (int) $st->fetchColumn();

    $st = $pdo->prepare($SELECT . $sqlW . " ORDER BY b.nama_barang LIMIT $per OFFSET $off");
    $st->execute($p);
    $rows = array_map('rapikan_barang', $st->fetchAll());

    sukses(['items' => $rows, 'paginasi' => meta_halaman($page, $per, $total)], 'Daftar barang.');
}

// ---------------- POST ----------------
if ($method === 'POST') {
    $errors = [];
    $d = validasi_barang(ambil_input(), $errors, $KONDISI);
    validasi_selesai($errors);
    try {
        $st = $pdo->prepare('INSERT INTO barang (id_kategori, kode_barang, nama_barang, stok, kondisi, keterangan)
                             VALUES (?, ?, ?, ?, ?, ?)');
        $st->execute([$d['id_kategori'], $d['kode_barang'], $d['nama_barang'], $d['stok'], $d['kondisi'], $d['keterangan']]);
    } catch (PDOException $e) {
        tangani_error_barang($e);
    }
    sukses(ambil_barang($pdo, $SELECT, (int) $pdo->lastInsertId()), 'Barang ditambahkan.', 201);
}

// ---------------- PUT ----------------
if ($method === 'PUT') {
    $id = wajib_id();
    ambil_barang($pdo, $SELECT, $id);
    $errors = [];
    $d = validasi_barang(ambil_input(), $errors, $KONDISI);
    validasi_selesai($errors);
    try {
        $st = $pdo->prepare('UPDATE barang SET id_kategori = ?, kode_barang = ?, nama_barang = ?, stok = ?, kondisi = ?, keterangan = ?
                             WHERE id_barang = ?');
        $st->execute([$d['id_kategori'], $d['kode_barang'], $d['nama_barang'], $d['stok'], $d['kondisi'], $d['keterangan'], $id]);
    } catch (PDOException $e) {
        tangani_error_barang($e);
    }
    sukses(ambil_barang($pdo, $SELECT, $id), 'Barang diubah.');
}

// ---------------- DELETE ----------------
if ($method === 'DELETE') {
    $id = wajib_id();
    ambil_barang($pdo, $SELECT, $id);
    try {
        $st = $pdo->prepare('DELETE FROM barang WHERE id_barang = ?');
        $st->execute([$id]);
    } catch (PDOException $e) {
        if (kode_db($e) === 1451) {
            gagal('Barang sudah pernah dipinjam dan tidak bisa dihapus.', 409);
        }
        throw $e;
    }
    sukses(null, 'Barang dihapus.');
}