<?php
// Daftar peminjam aktif, dipakai petugas/admin untuk memilih siapa yang meminjam.
require_once __DIR__ . '/../config/helper.php';
wajib_method('GET');
wajib_role(['admin', 'petugas']);
$pdo = koneksi();

$sql = "SELECT u.id_user, u.nama_lengkap, u.username, u.no_telp, fn_pinjam_aktif(u.id_user) AS pinjam_aktif
        FROM users u WHERE u.role = 'peminjam' AND u.status = 'aktif'";
$p = [];
$q = trim((string) ($_GET['q'] ?? ''));
if ($q !== '') {
    $sql .= ' AND (u.nama_lengkap LIKE ? OR u.username LIKE ?)';
    $p[] = '%' . $q . '%';
    $p[] = '%' . $q . '%';
}
$sql .= ' ORDER BY u.nama_lengkap LIMIT 50';
$st = $pdo->prepare($sql);
$st->execute($p);
$rows = $st->fetchAll();
foreach ($rows as &$r) {
    $r['id_user']      = (int) $r['id_user'];
    $r['pinjam_aktif'] = (int) $r['pinjam_aktif'];
}
unset($r);
sukses(['items' => $rows], 'Daftar peminjam.');