<?php
require_once __DIR__ . '/../config/helper.php';
require_once __DIR__ . '/../config/prosedur.php';

$method = $_SERVER['REQUEST_METHOD'];
if ($method === 'GET') {
    $user = wajib_login();                    // semua role, tapi data dibatasi per role
} elseif ($method === 'POST') {
    $user = wajib_role(['peminjam']);         // hanya peminjam yang mengajukan
    cek_csrf();
} elseif ($method === 'PATCH') {
    $user = wajib_role(['admin', 'petugas']);          // hanya petugas yang menyetujui/menolak
    cek_csrf();
} else {
    gagal('Method tidak diizinkan.', 405);
}

$pdo = koneksi();
$id  = param_id();
$uid = (int) $user['id_user'];                // selalu dari sesi, bukan dari kiriman frontend

$SELECT = "SELECT p.id_peminjaman, p.id_user, u.nama_lengkap AS peminjam,
                  p.id_barang, b.kode_barang, b.nama_barang, k.nama_kategori,
                  p.jumlah, p.tgl_pengajuan, p.tgl_pinjam, p.tgl_kembali_rencana,
                  p.status, p.catatan, p.id_petugas, pt.nama_lengkap AS petugas,
                  pg.tgl_kembali, pg.hari_terlambat, pg.denda,
                  CASE WHEN p.status = 'disetujui'
                       THEN GREATEST(DATEDIFF(CURDATE(), p.tgl_kembali_rencana), 0)
                       ELSE NULL END AS terlambat_hari_ini
           FROM peminjaman p
           JOIN users u    ON u.id_user = p.id_user
           JOIN barang b   ON b.id_barang = p.id_barang
           JOIN kategori k ON k.id_kategori = b.id_kategori
           LEFT JOIN users pt       ON pt.id_user = p.id_petugas
           LEFT JOIN pengembalian pg ON pg.id_peminjaman = p.id_peminjaman";

function rapikan_peminjaman($r)
{
    foreach (['id_peminjaman', 'id_user', 'id_barang', 'jumlah'] as $k) {
        $r[$k] = (int) $r[$k];
    }
    $r['id_petugas']         = $r['id_petugas'] === null ? null : (int) $r['id_petugas'];
    $r['hari_terlambat']     = $r['hari_terlambat'] === null ? null : (int) $r['hari_terlambat'];
    $r['denda']              = $r['denda'] === null ? null : (float) $r['denda'];
    $r['terlambat_hari_ini'] = $r['terlambat_hari_ini'] === null ? null : (int) $r['terlambat_hari_ini'];
    return $r;
}

// Peminjam hanya bisa mengambil data miliknya. Data orang lain dijawab 404 (anti-IDOR).
function ambil_peminjaman($pdo, $SELECT, $id, $user)
{
    $sql = $SELECT . ' WHERE p.id_peminjaman = ?';
    $p   = [$id];
    if ($user['role'] === 'peminjam') {
        $sql .= ' AND p.id_user = ?';
        $p[]  = (int) $user['id_user'];
    }
    $st = $pdo->prepare($sql);
    $st->execute($p);
    $r = $st->fetch();
    if (!$r) {
        gagal('Data peminjaman tidak ditemukan.', 404);
    }
    return rapikan_peminjaman($r);
}

function tanggal_valid($s)
{
    if (!is_string($s)) {
        return false;
    }
    $d = DateTime::createFromFormat('Y-m-d', $s);
    return $d && $d->format('Y-m-d') === $s;
}

// ---------------- GET ----------------
if ($method === 'GET') {
    if ($id !== null) {
        sukses(ambil_peminjaman($pdo, $SELECT, $id, $user), 'Detail peminjaman.');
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
    if (!empty($_GET['status'])) {
        if (!in_array($_GET['status'], ['menunggu', 'disetujui', 'ditolak', 'dikembalikan'], true)) {
            gagal('Filter status tidak valid.', 422);
        }
        $where[] = 'p.status = ?';
        $p[]     = $_GET['status'];
    }
    $sqlW = $where ? ' WHERE ' . implode(' AND ', $where) : '';

    [$page, $per, $off] = halaman();
    $st = $pdo->prepare('SELECT COUNT(*) FROM peminjaman p' . $sqlW);
    $st->execute($p);
    $total = (int) $st->fetchColumn();

    $st = $pdo->prepare($SELECT . $sqlW . " ORDER BY p.id_peminjaman DESC LIMIT $per OFFSET $off");
    $st->execute($p);
    $rows = array_map('rapikan_peminjaman', $st->fetchAll());

    sukses(['items' => $rows, 'paginasi' => meta_halaman($page, $per, $total)], 'Daftar peminjaman.');
}

// ---------------- POST: ajukan ----------------
if ($method === 'POST') {
    $in     = ambil_input();
    $errors = [];
    $id_barang = angka($in, 'id_barang', $errors, 1);
    $jumlah    = angka($in, 'jumlah', $errors, 1);
    $tp        = $in['tgl_pinjam'] ?? '';
    $tk        = $in['tgl_kembali_rencana'] ?? '';

    if (!tanggal_valid($tp)) {
        $errors['tgl_pinjam'] = 'Format tanggal harus YYYY-MM-DD.';
    } elseif ($tp < date('Y-m-d')) {
        $errors['tgl_pinjam'] = 'Tanggal pinjam tidak boleh sebelum hari ini.';
    }
    if (!tanggal_valid($tk)) {
        $errors['tgl_kembali_rencana'] = 'Format tanggal harus YYYY-MM-DD.';
    } elseif (!isset($errors['tgl_pinjam']) && $tk < $tp) {
        $errors['tgl_kembali_rencana'] = 'Tanggal kembali tidak boleh sebelum tanggal pinjam.';
    }
    validasi_selesai($errors);

    // Aturan tambahan: barang harus ada, tidak rusak berat, stok cukup
    $st = $pdo->prepare('SELECT stok, kondisi FROM barang WHERE id_barang = ?');
    $st->execute([$id_barang]);
    $b = $st->fetch();
    if (!$b) {
        gagal('Barang tidak ditemukan.', 422, ['id_barang' => 'Barang tidak ada.']);
    }
    if ($b['kondisi'] === 'rusak berat') {
        gagal('Barang berkondisi rusak berat tidak dapat dipinjam.', 422, ['id_barang' => 'Barang rusak berat.']);
    }
    if ((int) $b['stok'] < $jumlah) {
        gagal('Stok tidak mencukupi (tersedia ' . (int) $b['stok'] . ').', 422, ['jumlah' => 'Melebihi stok tersedia.']);
    }

    try {
        $h = panggil_prosedur($pdo, 'CALL sp_ajukan_peminjaman(?, ?, ?, ?, ?)', [$uid, $id_barang, $jumlah, $tp, $tk]);
    } catch (PDOException $e) {
        if ($e->getCode() === '45000') {          // pesan SIGNAL buatan kita sendiri, aman ditampilkan
            gagal($e->errorInfo[2] ?? 'Pengajuan ditolak.', 409);
        }
        throw $e;
    }

    $baru = (int) ($h['id_peminjaman'] ?? 0);
    if ($baru === 0) {
        throw new RuntimeException('sp_ajukan_peminjaman tidak mengembalikan id_peminjaman.');
    }
    sukses(ambil_peminjaman($pdo, $SELECT, $baru, $user), 'Pengajuan peminjaman dibuat.', 201);
}

// ---------------- PATCH: setujui / tolak ----------------
if ($method === 'PATCH') {
    $id = wajib_id();
    ambil_peminjaman($pdo, $SELECT, $id, $user);   // 404 kalau tidak ada
    $aksi = $_GET['aksi'] ?? '';

    if ($aksi === 'setujui') {
        $h = panggil_prosedur($pdo, 'CALL sp_setujui_peminjaman(?, ?)', [$id, $uid]);
        hasil_prosedur($h);
        sukses(ambil_peminjaman($pdo, $SELECT, $id, $user), 'Peminjaman disetujui.');
    }

    if ($aksi === 'tolak') {
        $errors  = [];
        $catatan = teks(ambil_input(), 'catatan', 255, $errors);   // catatan wajib
        validasi_selesai($errors);
        $h = panggil_prosedur($pdo, 'CALL sp_tolak_peminjaman(?, ?, ?)', [$id, $uid, $catatan]);
        hasil_prosedur($h);
        sukses(ambil_peminjaman($pdo, $SELECT, $id, $user), 'Peminjaman ditolak.');
    }

    gagal('Parameter aksi harus "setujui" atau "tolak".', 422);
}