<?php
require_once __DIR__ . '/../config/helper.php';
require_once __DIR__ . '/../config/prosedur.php';
require_once __DIR__ . '/../config/denda.php';

$method = $_SERVER['REQUEST_METHOD'];
if ($method === 'GET') {
    $user = wajib_login();                    // semua role, data dibatasi per role
} elseif ($method === 'POST') {
    $user = wajib_role(['admin', 'petugas']);          // hanya petugas yang memproses
    cek_csrf();
} else {
    gagal('Method tidak diizinkan.', 405);
}

$pdo = koneksi();
$uid = (int) $user['id_user'];                // selalu dari sesi

$SELECT = "SELECT pg.id_pengembalian, pg.id_peminjaman, p.id_user, u.nama_lengkap AS peminjam,
                  b.kode_barang, b.nama_barang, p.jumlah,
                  p.tgl_pinjam, p.tgl_kembali_rencana, pg.tgl_kembali,
                  pg.kondisi_kembali, pg.hari_terlambat, pg.denda,
                  pg.jml_baik, pg.jml_rusak_ringan, pg.jml_rusak_berat,
                  pg.denda_rusak_ringan, pg.denda_rusak_berat,
                  pg.id_petugas, pt.nama_lengkap AS petugas_penerima, pg.catatan
           FROM pengembalian pg
           JOIN peminjaman p ON p.id_peminjaman = pg.id_peminjaman
           JOIN users u      ON u.id_user = p.id_user
           JOIN barang b     ON b.id_barang = p.id_barang
           JOIN users pt     ON pt.id_user = pg.id_petugas";

function rapikan_pengembalian($r)
{
    foreach (['id_pengembalian', 'id_peminjaman', 'id_user', 'jumlah', 'hari_terlambat', 'id_petugas',
              'jml_baik', 'jml_rusak_ringan', 'jml_rusak_berat'] as $k) {
        $r[$k] = (int) $r[$k];
    }
    $r['denda']              = (float) $r['denda'];               // denda keterlambatan
    $r['denda_rusak_ringan'] = (float) $r['denda_rusak_ringan'];
    $r['denda_rusak_berat']  = (float) $r['denda_rusak_berat'];
    $r['denda_total']        = $r['denda'] + $r['denda_rusak_ringan'] + $r['denda_rusak_berat'];
    return $r;
}

function tanggal_valid($s)
{
    if (!is_string($s)) {
        return false;
    }
    $d = DateTime::createFromFormat('Y-m-d', $s);
    return $d && $d->format('Y-m-d') === $s;
}

// Bilangan bulat >= 0. Kosong dianggap 0.
function baca_jumlah($in, $kunci, &$errors)
{
    $v = $in[$kunci] ?? 0;
    if ($v === '' || $v === null) {
        $v = 0;
    }
    if (!is_numeric($v) || (int) $v != $v || (int) $v < 0) {
        $errors[$kunci] = 'Harus bilangan bulat 0 atau lebih.';
        return 0;
    }
    return (int) $v;
}

// Peminjam hanya boleh melihat miliknya. Milik orang lain dijawab 404 (anti-IDOR).
function ambil_pengembalian($pdo, $SELECT, $kolom, $nilai, $user)
{
    $sql = $SELECT . " WHERE $kolom = ?";
    $p   = [$nilai];
    if ($user['role'] === 'peminjam') {
        $sql .= ' AND p.id_user = ?';
        $p[]  = (int) $user['id_user'];
    }
    $st = $pdo->prepare($sql);
    $st->execute($p);
    $r = $st->fetch();
    if (!$r) {
        gagal('Data pengembalian tidak ditemukan.', 404);
    }
    return rapikan_pengembalian($r);
}

// ---------------- GET ----------------
if ($method === 'GET') {
    // Tarif denda kerusakan (dipakai form untuk pratinjau)
    if (isset($_GET['tarif'])) {
        sukses(['rusak_ringan' => DENDA_RUSAK_RINGAN, 'rusak_berat' => DENDA_RUSAK_BERAT], 'Tarif denda kerusakan per unit.');
    }

    $id = param_id();
    if ($id !== null) {
        sukses(ambil_pengembalian($pdo, $SELECT, 'pg.id_pengembalian', $id, $user), 'Detail pengembalian.');
    }

    $where = [];
    $p     = [];
    if ($user['role'] === 'peminjam') {
        $where[] = 'p.id_user = ?';
        $p[]     = $uid;
    } elseif (isset($_GET['id_user']) && $_GET['id_user'] !== '') {
        if (!ctype_digit((string) $_GET['id_user'])) {
            gagal('Filter id_user harus angka.', 422);
        }
        $where[] = 'p.id_user = ?';
        $p[]     = (int) $_GET['id_user'];
    }
    if (isset($_GET['id_peminjaman']) && $_GET['id_peminjaman'] !== '') {
        if (!ctype_digit((string) $_GET['id_peminjaman'])) {
            gagal('Filter id_peminjaman harus angka.', 422);
        }
        $where[] = 'pg.id_peminjaman = ?';
        $p[]     = (int) $_GET['id_peminjaman'];
    }
    if (($_GET['terlambat'] ?? '') === '1') {
        $where[] = 'pg.hari_terlambat > 0';
    }
    $sqlW = $where ? ' WHERE ' . implode(' AND ', $where) : '';

    [$page, $per, $off] = halaman();
    $from = ' FROM pengembalian pg JOIN peminjaman p ON p.id_peminjaman = pg.id_peminjaman';
    $st = $pdo->prepare('SELECT COUNT(*), COALESCE(SUM(pg.denda), 0), COALESCE(SUM(pg.denda_rusak_ringan + pg.denda_rusak_berat), 0)' . $from . $sqlW);
    $st->execute($p);
    $row   = $st->fetch(PDO::FETCH_NUM);
    $total = (int) $row[0];

    $st = $pdo->prepare($SELECT . $sqlW . " ORDER BY pg.id_pengembalian DESC LIMIT $per OFFSET $off");
    $st->execute($p);
    $rows = array_map('rapikan_pengembalian', $st->fetchAll());

    sukses([
        'items'                => $rows,
        'total_denda'          => (float) $row[1],                       // denda keterlambatan (seperti sebelumnya)
        'total_denda_kerusakan' => (float) $row[2],
        'paginasi'             => meta_halaman($page, $per, $total),
    ], 'Riwayat pengembalian.');
}

// ---------------- POST: proses pengembalian ----------------
// Contoh: POST pengembalian.php?id_peminjaman=1
// body: {"jumlah_baik":1,"jumlah_rusak_ringan":1,"jumlah_rusak_berat":1,"tgl_kembali":"2026-12-07"}
if (!isset($_GET['id_peminjaman']) || !ctype_digit((string) $_GET['id_peminjaman'])) {
    gagal('Parameter id_peminjaman wajib berupa angka, contoh: ?id_peminjaman=1', 422);
}
$id_pinjam = (int) $_GET['id_peminjaman'];

$st = $pdo->prepare('SELECT status, tgl_pinjam, jumlah FROM peminjaman WHERE id_peminjaman = ?');
$st->execute([$id_pinjam]);
$pj = $st->fetch();
if (!$pj) {
    gagal('Data peminjaman tidak ditemukan.', 404);
}
$jumlah_pinjam = (int) $pj['jumlah'];

$in     = ambil_input();
$errors = [];

$ada_rincian = isset($in['jumlah_baik']) || isset($in['jumlah_rusak_ringan']) || isset($in['jumlah_rusak_berat']);
if ($ada_rincian) {
    $j_baik   = baca_jumlah($in, 'jumlah_baik', $errors);
    $j_ringan = baca_jumlah($in, 'jumlah_rusak_ringan', $errors);
    $j_berat  = baca_jumlah($in, 'jumlah_rusak_berat', $errors);
    if (!$errors && ($j_baik + $j_ringan + $j_berat) !== $jumlah_pinjam) {
        $errors['jumlah_baik'] = 'Total unit harus sama dengan jumlah dipinjam (' . $jumlah_pinjam . ').';
    }
} else {
    // Cara lama: satu kondisi untuk semua unit
    $k = pilihan($in, 'kondisi_kembali', ['baik', 'rusak ringan', 'rusak berat'], $errors, 'baik');
    $j_baik   = $k === 'baik' ? $jumlah_pinjam : 0;
    $j_ringan = $k === 'rusak ringan' ? $jumlah_pinjam : 0;
    $j_berat  = $k === 'rusak berat' ? $jumlah_pinjam : 0;
}

$tgl = $in['tgl_kembali'] ?? date('Y-m-d');
if (!tanggal_valid($tgl)) {
    $errors['tgl_kembali'] = 'Format tanggal harus YYYY-MM-DD.';
} elseif ($tgl > date('Y-m-d')) {
    $errors['tgl_kembali'] = 'Tanggal kembali tidak boleh di masa depan.';
} elseif ($tgl < $pj['tgl_pinjam']) {
    $errors['tgl_kembali'] = 'Tanggal kembali tidak boleh sebelum tanggal pinjam.';
}
validasi_selesai($errors);

// Kondisi terburuk dikirim ke prosedur (kolom kondisi_kembali tetap satu nilai)
$kondisi = $j_berat > 0 ? 'rusak berat' : ($j_ringan > 0 ? 'rusak ringan' : 'baik');

$h = panggil_prosedur($pdo, 'CALL sp_proses_pengembalian(?, ?, ?, ?)', [$id_pinjam, $uid, $tgl, $kondisi]);
hasil_prosedur($h);                     // GAGAL... jadi HTTP 409

// Simpan rincian per unit dan denda kerusakan (terpisah dari denda keterlambatan)
$st = $pdo->prepare('UPDATE pengembalian
                     SET jml_baik = ?, jml_rusak_ringan = ?, jml_rusak_berat = ?,
                         denda_rusak_ringan = ?, denda_rusak_berat = ?
                     WHERE id_peminjaman = ?');
$st->execute([$j_baik, $j_ringan, $j_berat, $j_ringan * DENDA_RUSAK_RINGAN, $j_berat * DENDA_RUSAK_BERAT, $id_pinjam]);

sukses(
    ambil_pengembalian($pdo, $SELECT, 'pg.id_peminjaman', $id_pinjam, $user),
    'Pengembalian diproses.',
    201
);