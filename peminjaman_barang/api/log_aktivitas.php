<?php
require_once __DIR__ . '/../config/helper.php';
wajib_method('GET');

wajib_role(['admin']);
$pdo = koneksi();

function tanggal_valid($s)
{
    if (!is_string($s)) {
        return false;
    }
    $d = DateTime::createFromFormat('Y-m-d', $s);
    return $d && $d->format('Y-m-d') === $s;
}

$where = [];
$p     = [];

if (isset($_GET['id_user']) && $_GET['id_user'] !== '') {
    if (!ctype_digit((string) $_GET['id_user'])) {
        gagal('Filter id_user harus angka.', 422);
    }
    $where[] = 'l.id_user = ?';
    $p[]     = (int) $_GET['id_user'];
}
$akt = trim((string) ($_GET['aktivitas'] ?? ''));
if ($akt !== '') {
    $where[] = 'l.aktivitas LIKE ?';
    $p[]     = '%' . $akt . '%';
}
if (!empty($_GET['dari'])) {
    if (!tanggal_valid($_GET['dari'])) {
        gagal('Filter dari harus berformat YYYY-MM-DD.', 422);
    }
    $where[] = 'l.waktu >= ?';
    $p[]     = $_GET['dari'];
}
if (!empty($_GET['sampai'])) {
    if (!tanggal_valid($_GET['sampai'])) {
        gagal('Filter sampai harus berformat YYYY-MM-DD.', 422);
    }
    $where[] = 'l.waktu < DATE_ADD(?, INTERVAL 1 DAY)';
    $p[]     = $_GET['sampai'];
}
$sqlW = $where ? ' WHERE ' . implode(' AND ', $where) : '';

[$page, $per, $off] = halaman();
$st = $pdo->prepare('SELECT COUNT(*) FROM log_aktivitas l' . $sqlW);
$st->execute($p);
$total = (int) $st->fetchColumn();

$st = $pdo->prepare(
    'SELECT l.id_log, l.id_user, u.nama_lengkap, l.aktivitas, l.keterangan, l.waktu
     FROM log_aktivitas l LEFT JOIN users u ON u.id_user = l.id_user' . $sqlW .
    " ORDER BY l.id_log DESC LIMIT $per OFFSET $off"
);
$st->execute($p);
$rows = $st->fetchAll();
foreach ($rows as &$r) {
    $r['id_log']  = (int) $r['id_log'];
    $r['id_user'] = $r['id_user'] === null ? null : (int) $r['id_user'];
}
unset($r);

sukses(['items' => $rows, 'paginasi' => meta_halaman($page, $per, $total)], 'Log aktivitas.');