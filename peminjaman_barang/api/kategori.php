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

function ambil_kategori($pdo, $id)
{
    $st = $pdo->prepare('SELECT id_kategori, nama_kategori, deskripsi FROM kategori WHERE id_kategori = ?');
    $st->execute([$id]);
    $k = $st->fetch();
    if (!$k) {
        gagal('Kategori tidak ditemukan.', 404);
    }
    $k['id_kategori'] = (int) $k['id_kategori'];
    return $k;
}

function validasi_kategori($in, &$errors)
{
    $d = [];
    $d['nama_kategori'] = teks($in, 'nama_kategori', 50, $errors);
    $d['deskripsi']     = teks($in, 'deskripsi', 255, $errors, false);
    return $d;
}

if ($method === 'GET') {
    if ($id !== null) {
        sukses(ambil_kategori($pdo, $id), 'Detail kategori.');
    }
    $rows = $pdo->query(
        'SELECT k.id_kategori, k.nama_kategori, k.deskripsi, COUNT(b.id_barang) AS jumlah_barang
         FROM kategori k LEFT JOIN barang b ON b.id_kategori = k.id_kategori
         GROUP BY k.id_kategori, k.nama_kategori, k.deskripsi
         ORDER BY k.nama_kategori'
    )->fetchAll();
    foreach ($rows as &$r) {
        $r['id_kategori']   = (int) $r['id_kategori'];
        $r['jumlah_barang'] = (int) $r['jumlah_barang'];
    }
    unset($r);
    sukses($rows, 'Daftar kategori.');
}

if ($method === 'POST') {
    $errors = [];
    $d = validasi_kategori(ambil_input(), $errors);
    validasi_selesai($errors);
    try {
        $st = $pdo->prepare('INSERT INTO kategori (nama_kategori, deskripsi) VALUES (?, ?)');
        $st->execute([$d['nama_kategori'], $d['deskripsi']]);
    } catch (PDOException $e) {
        if (kode_db($e) === 1062) {
            gagal('Nama kategori sudah ada.', 409, ['nama_kategori' => 'Sudah dipakai.']);
        }
        throw $e;
    }
    sukses(ambil_kategori($pdo, (int) $pdo->lastInsertId()), 'Kategori ditambahkan.', 201);
}

if ($method === 'PUT') {
    $id = wajib_id();
    ambil_kategori($pdo, $id);
    $errors = [];
    $d = validasi_kategori(ambil_input(), $errors);
    validasi_selesai($errors);
    try {
        $st = $pdo->prepare('UPDATE kategori SET nama_kategori = ?, deskripsi = ? WHERE id_kategori = ?');
        $st->execute([$d['nama_kategori'], $d['deskripsi'], $id]);
    } catch (PDOException $e) {
        if (kode_db($e) === 1062) {
            gagal('Nama kategori sudah ada.', 409, ['nama_kategori' => 'Sudah dipakai.']);
        }
        throw $e;
    }
    sukses(ambil_kategori($pdo, $id), 'Kategori diubah.');
}

if ($method === 'DELETE') {
    $id = wajib_id();
    ambil_kategori($pdo, $id);
    try {
        $st = $pdo->prepare('DELETE FROM kategori WHERE id_kategori = ?');
        $st->execute([$id]);
    } catch (PDOException $e) {
        if (kode_db($e) === 1451) {
            gagal('Kategori masih dipakai oleh barang dan tidak bisa dihapus.', 409);
        }
        throw $e;
    }
    sukses(null, 'Kategori dihapus.');
}