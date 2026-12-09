<?php
require_once __DIR__ . '/../config/helper.php';
wajib_method('GET');

$user = wajib_login();
$pdo  = koneksi();
$uid  = (int) $user['id_user'];

// Jumlah peminjaman per status. $id_user diisi untuk peminjam (hanya miliknya).
function hitung_status($pdo, $id_user)
{
    $sql = 'SELECT status, COUNT(*) AS n FROM peminjaman';
    $p   = [];
    if ($id_user !== null) {
        $sql .= ' WHERE id_user = ?';
        $p[]  = $id_user;
    }
    $sql .= ' GROUP BY status';
    $st = $pdo->prepare($sql);
    $st->execute($p);

    $h = ['menunggu' => 0, 'disetujui' => 0, 'ditolak' => 0, 'dikembalikan' => 0];
    foreach ($st->fetchAll() as $r) {
        $h[$r['status']] = (int) $r['n'];
    }
    return $h;
}

if ($user['role'] === 'peminjam') {
    $st = $pdo->prepare('SELECT fn_pinjam_aktif(?)');
    $st->execute([$uid]);
    $aktif = (int) $st->fetchColumn();

    $st = $pdo->prepare("SELECT COUNT(*) FROM peminjaman
                         WHERE id_user = ? AND status = 'disetujui' AND tgl_kembali_rencana < CURDATE()");
    $st->execute([$uid]);
    $terlambat = (int) $st->fetchColumn();

    $st = $pdo->prepare('SELECT COALESCE(SUM(pg.denda), 0)
                         FROM pengembalian pg JOIN peminjaman p ON p.id_peminjaman = pg.id_peminjaman
                         WHERE p.id_user = ?');
    $st->execute([$uid]);
    $denda = (float) $st->fetchColumn();

    sukses([
        'role'               => 'peminjam',
        'peminjaman'         => hitung_status($pdo, $uid),
        'pinjam_aktif'       => $aktif,
        'sisa_kuota_pinjam'  => max(0, 3 - $aktif),
        'sedang_terlambat'   => $terlambat,
        'total_denda'        => $denda,
    ], 'Ringkasan peminjam.');
}

// ----- admin dan petugas -----
$terlambat = (int) $pdo->query(
    "SELECT COUNT(*) FROM peminjaman WHERE status = 'disetujui' AND tgl_kembali_rencana < CURDATE()"
)->fetchColumn();

$denda = (float) $pdo->query('SELECT COALESCE(SUM(denda), 0) FROM pengembalian')->fetchColumn();

$minta = (int) $pdo->query("SELECT COUNT(*) FROM peminjaman WHERE status = 'disetujui' AND minta_kembali = 1")->fetchColumn();

$b = $pdo->query('SELECT COUNT(*) AS jenis, COALESCE(SUM(stok), 0) AS total_stok,
                         COALESCE(SUM(stok = 0), 0) AS stok_habis
                  FROM barang')->fetch();

$data = [
    'role'             => $user['role'],
    'peminjaman'       => hitung_status($pdo, null),
    'sedang_terlambat' => $terlambat,
    'minta_kembali'    => $minta,
    'total_denda'      => $denda,
    'barang'           => [
        'jenis_barang' => (int) $b['jenis'],
        'total_stok'   => (int) $b['total_stok'],
        'stok_habis'   => (int) $b['stok_habis'],
    ],
];

if ($user['role'] === 'admin') {
    $akun = ['admin' => 0, 'petugas' => 0, 'peminjam' => 0];
    $rows = $pdo->query("SELECT role, COUNT(*) AS n FROM users WHERE status = 'aktif' GROUP BY role")->fetchAll();
    foreach ($rows as $r) {
        $akun[$r['role']] = (int) $r['n'];
    }
    $data['akun_aktif'] = $akun;
}

sukses($data, 'Ringkasan sistem.');