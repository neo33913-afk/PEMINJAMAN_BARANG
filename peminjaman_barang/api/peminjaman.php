<?php
require_once __DIR__ . '/../config/helper.php';
require_once __DIR__ . '/../config/prosedur.php';

$method = $_SERVER['REQUEST_METHOD'];
if ($method === 'GET') {
    $user = wajib_login();                    // semua role, tapi data dibatasi per role
} elseif ($method === 'POST') {
    // Peminjam mengajukan sendiri. Petugas/admin meminjamkan langsung lewat ?langsung=1
    $user = isset($_GET['langsung']) ? wajib_role(['admin', 'petugas']) : wajib_role(['peminjam']);
    cek_csrf();
} elseif ($method === 'PATCH') {
    // Peminjam hanya boleh mengajukan pengembalian miliknya; aksi lain khusus admin/petugas
    $user = ($_GET['aksi'] ?? '') === 'ajukan_kembali' ? wajib_role(['peminjam']) : wajib_role(['admin', 'petugas']);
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
                  p.status, p.catatan, p.minta_kembali, p.tgl_minta_kembali, p.catatan_kembali, p.id_petugas, pt.nama_lengkap AS petugas,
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
    $r['minta_kembali']      = (int) $r['minta_kembali'];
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

function catat_log_pengembalian($pdo, $id_user, $aktivitas, $keterangan)
{
    $st = $pdo->prepare('INSERT INTO log_aktivitas (id_user, aktivitas, keterangan) VALUES (?, ?, ?)');
    $st->execute([$id_user, $aktivitas, $keterangan]);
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
    $langsung  = isset($_GET['langsung']);
    $pemilik   = $uid;                                   // peminjam: dari sesi
    if ($langsung) {
        $pemilik = angka($in, 'id_user', $errors, 1);    // petugas: peminjam yang dipilih
    }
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

    if ($langsung) {
        $st = $pdo->prepare("SELECT 1 FROM users WHERE id_user = ? AND role = 'peminjam' AND status = 'aktif'");
        $st->execute([$pemilik]);
        if (!$st->fetch()) {
            gagal('Peminjam tidak ditemukan atau tidak aktif.', 422, ['id_user' => 'Peminjam tidak valid.']);
        }
    }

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
        $h = panggil_prosedur($pdo, 'CALL sp_ajukan_peminjaman(?, ?, ?, ?, ?)', [$pemilik, $id_barang, $jumlah, $tp, $tk]);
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

    // Pinjam langsung: pengajuan langsung disetujui oleh petugas yang login (stok ikut berkurang)
    if ($langsung) {
        $h2 = panggil_prosedur($pdo, 'CALL sp_setujui_peminjaman(?, ?)', [$baru, $uid]);
        $pesan2 = (string) ($h2['hasil'] ?? '');
        if ($pesan2 === '' || str_starts_with($pesan2, 'GAGAL')) {
            // Bersihkan pengajuan yang baru dibuat supaya tidak menggantung berstatus menunggu
            $pdo->prepare("DELETE FROM peminjaman WHERE id_peminjaman = ? AND status = 'menunggu'")->execute([$baru]);
            gagal($pesan2 !== '' ? $pesan2 : 'Gagal menyetujui peminjaman.', 409);
        }
        sukses(ambil_peminjaman($pdo, $SELECT, $baru, $user), 'Barang dipinjamkan.', 201);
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

    // Peminjam mengajukan pengembalian. Petugas lalu menyetujui lewat pengembalian.php.
    if ($aksi === 'ajukan_kembali') {
        $st = $pdo->prepare("UPDATE peminjaman SET minta_kembali = 1, tgl_minta_kembali = NOW(), catatan_kembali = NULL
                             WHERE id_peminjaman = ? AND id_user = ? AND status = 'disetujui' AND minta_kembali = 0");
        $st->execute([$id, $uid]);
        if ($st->rowCount() === 0) {
            gagal('Hanya peminjaman yang sedang dipinjam dan belum diajukan pengembaliannya yang bisa diajukan.', 409);
        }
        catat_log_pengembalian($pdo, $uid, 'PENGAJUAN PENGEMBALIAN', 'Peminjaman ID ' . $id);
        sukses(ambil_peminjaman($pdo, $SELECT, $id, $user), 'Pengajuan pengembalian dikirim. Serahkan barang ke petugas.');
    }

    // Petugas menolak pengajuan pengembalian (misalnya barang belum diserahkan)
    if ($aksi === 'tolak_kembali') {
        $errors  = [];
        $catatan = teks(ambil_input(), 'catatan', 255, $errors);
        validasi_selesai($errors);
        $st = $pdo->prepare("UPDATE peminjaman SET minta_kembali = 0, tgl_minta_kembali = NULL, catatan_kembali = ?
                             WHERE id_peminjaman = ? AND status = 'disetujui' AND minta_kembali = 1");
        $st->execute([$catatan, $id]);
        if ($st->rowCount() === 0) {
            gagal('Tidak ada pengajuan pengembalian yang bisa ditolak untuk peminjaman ini.', 409);
        }
        catat_log_pengembalian($pdo, $uid, 'TOLAK PENGEMBALIAN', 'Peminjaman ID ' . $id . ': ' . $catatan);
        sukses(ambil_peminjaman($pdo, $SELECT, $id, $user), 'Pengajuan pengembalian ditolak.');
    }

    gagal('Parameter aksi harus "setujui", "tolak", "ajukan_kembali", atau "tolak_kembali".', 422);
}