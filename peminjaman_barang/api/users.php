<?php
require_once __DIR__ . '/../config/helper.php';

$method = $_SERVER['REQUEST_METHOD'];
if (!in_array($method, ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], true)) {
    gagal('Method tidak diizinkan.', 405);
}

$admin = wajib_role(['admin']);         // modul ini khusus admin
if ($method !== 'GET') {
    cek_csrf();
}
$pdo = koneksi();
$id  = param_id();

function ambil_user($pdo, $id)
{
    $st = $pdo->prepare('SELECT id_user, nama_lengkap, username, role, no_telp, status, created_at FROM users WHERE id_user = ?');
    $st->execute([$id]);
    $u = $st->fetch();
    if (!$u) {
        gagal('Pengguna tidak ditemukan.', 404);
    }
    $u['id_user'] = (int) $u['id_user'];
    return $u;
}

// Jumlah admin aktif selain user ini (supaya admin terakhir tidak hilang)
function admin_aktif_lain($pdo, $id)
{
    $st = $pdo->prepare("SELECT COUNT(*) FROM users WHERE role = 'admin' AND status = 'aktif' AND id_user <> ?");
    $st->execute([$id]);
    return (int) $st->fetchColumn();
}

function validasi_user($in, &$errors, $butuh_password)
{
    $d = [];
    $d['nama_lengkap'] = teks($in, 'nama_lengkap', 100, $errors);
    $d['username']     = teks($in, 'username', 50, $errors);
    if ($d['username'] !== null && !preg_match('/^[A-Za-z0-9_.-]{3,50}$/', $d['username'])) {
        $errors['username'] = 'Username 3-50 karakter: huruf, angka, titik, garis bawah, atau strip.';
    }
    $d['role']    = pilihan($in, 'role', ['admin', 'petugas', 'peminjam'], $errors, 'peminjam');
    $d['no_telp'] = teks($in, 'no_telp', 15, $errors, false);
    if ($d['no_telp'] !== null && !preg_match('/^[0-9+]{6,15}$/', $d['no_telp'])) {
        $errors['no_telp'] = 'Nomor telepon hanya angka (boleh diawali +), 6-15 digit.';
    }
    if ($butuh_password) {
        $pw = (string) ($in['password'] ?? '');
        if (strlen($pw) < 6 || strlen($pw) > 255) {
            $errors['password'] = 'Password 6-255 karakter.';
        }
        $d['password'] = $pw;
    }
    return $d;
}

// ---------------- GET ----------------
if ($method === 'GET') {
    if ($id !== null) {
        sukses(ambil_user($pdo, $id), 'Detail pengguna.');
    }

    $where = [];
    $p     = [];
    $q     = trim((string) ($_GET['q'] ?? ''));
    if ($q !== '') {
        $where[] = '(nama_lengkap LIKE ? OR username LIKE ?)';
        $p[] = '%' . $q . '%';
        $p[] = '%' . $q . '%';
    }
    if (!empty($_GET['role'])) {
        if (!in_array($_GET['role'], ['admin', 'petugas', 'peminjam'], true)) {
            gagal('Filter role tidak valid.', 422);
        }
        $where[] = 'role = ?';
        $p[]     = $_GET['role'];
    }
    if (!empty($_GET['status'])) {
        if (!in_array($_GET['status'], ['aktif', 'nonaktif'], true)) {
            gagal('Filter status tidak valid.', 422);
        }
        $where[] = 'status = ?';
        $p[]     = $_GET['status'];
    }
    $sqlW = $where ? 'WHERE ' . implode(' AND ', $where) : '';

    [$page, $per, $off] = halaman();
    $st = $pdo->prepare("SELECT COUNT(*) FROM users $sqlW");
    $st->execute($p);
    $total = (int) $st->fetchColumn();

    $st = $pdo->prepare("SELECT id_user, nama_lengkap, username, role, no_telp, status, created_at
                         FROM users $sqlW ORDER BY id_user LIMIT $per OFFSET $off");
    $st->execute($p);
    $rows = $st->fetchAll();
    foreach ($rows as &$r) {
        $r['id_user'] = (int) $r['id_user'];
    }
    unset($r);

    sukses(['items' => $rows, 'paginasi' => meta_halaman($page, $per, $total)], 'Daftar pengguna.');
}

// ---------------- POST: tambah ----------------
if ($method === 'POST') {
    $in     = ambil_input();
    $errors = [];
    $d      = validasi_user($in, $errors, true);
    $d['status'] = pilihan($in, 'status', ['aktif', 'nonaktif'], $errors, 'aktif');
    validasi_selesai($errors);

    try {
        $st = $pdo->prepare('INSERT INTO users (nama_lengkap, username, password, role, no_telp, status) VALUES (?, ?, ?, ?, ?, ?)');
        $st->execute([
            $d['nama_lengkap'], $d['username'], password_hash($d['password'], PASSWORD_DEFAULT),
            $d['role'], $d['no_telp'], $d['status'],
        ]);
    } catch (PDOException $e) {
        if (kode_db($e) === 1062) {
            gagal('Username sudah dipakai.', 409, ['username' => 'Sudah dipakai.']);
        }
        throw $e;
    }
    sukses(ambil_user($pdo, (int) $pdo->lastInsertId()), 'Pengguna ditambahkan.', 201);
}

// ---------------- PUT: ubah data ----------------
if ($method === 'PUT') {
    $id  = wajib_id();
    $lama = ambil_user($pdo, $id);
    $in     = ambil_input();
    $errors = [];
    $d      = validasi_user($in, $errors, false);
    validasi_selesai($errors);

    if ($d['role'] !== $lama['role']) {
        if ($id === (int) $admin['id_user']) {
            gagal('Anda tidak boleh mengubah role akun sendiri.', 409);
        }
        if ($lama['role'] === 'admin' && $lama['status'] === 'aktif' && admin_aktif_lain($pdo, $id) === 0) {
            gagal('Tidak bisa mengubah role admin aktif terakhir.', 409);
        }
    }

    try {
        $st = $pdo->prepare('UPDATE users SET nama_lengkap = ?, username = ?, role = ?, no_telp = ? WHERE id_user = ?');
        $st->execute([$d['nama_lengkap'], $d['username'], $d['role'], $d['no_telp'], $id]);
    } catch (PDOException $e) {
        if (kode_db($e) === 1062) {
            gagal('Username sudah dipakai.', 409, ['username' => 'Sudah dipakai.']);
        }
        throw $e;
    }
    sukses(ambil_user($pdo, $id), 'Pengguna diubah.');
}

// ---------------- PATCH: status / password ----------------
if ($method === 'PATCH') {
    $id   = wajib_id();
    $lama = ambil_user($pdo, $id);
    $aksi = $_GET['aksi'] ?? '';
    $in   = ambil_input();

    if ($aksi === 'status') {
        $errors = [];
        $status = pilihan($in, 'status', ['aktif', 'nonaktif'], $errors);
        validasi_selesai($errors);

        if ($status === 'nonaktif') {
            if ($id === (int) $admin['id_user']) {
                gagal('Anda tidak boleh menonaktifkan akun sendiri.', 409);
            }
            if ($lama['role'] === 'admin' && $lama['status'] === 'aktif' && admin_aktif_lain($pdo, $id) === 0) {
                gagal('Tidak bisa menonaktifkan admin aktif terakhir.', 409);
            }
        }
        $st = $pdo->prepare('UPDATE users SET status = ? WHERE id_user = ?');
        $st->execute([$status, $id]);
        sukses(ambil_user($pdo, $id), 'Status akun diubah.');
    }

    if ($aksi === 'password') {
        $pw = (string) ($in['password_baru'] ?? '');
        if (strlen($pw) < 6 || strlen($pw) > 255) {
            gagal('Data tidak valid.', 422, ['password_baru' => 'Password 6-255 karakter.']);
        }
        $st = $pdo->prepare('UPDATE users SET password = ? WHERE id_user = ?');
        $st->execute([password_hash($pw, PASSWORD_DEFAULT), $id]);
        sukses(null, 'Password diubah.');
    }

    gagal('Parameter aksi harus "status" atau "password".', 422);
}

// ---------------- DELETE ----------------
if ($method === 'DELETE') {
    $id   = wajib_id();
    $lama = ambil_user($pdo, $id);

    if ($id === (int) $admin['id_user']) {
        gagal('Anda tidak boleh menghapus akun sendiri.', 409);
    }
    if ($lama['role'] === 'admin' && $lama['status'] === 'aktif' && admin_aktif_lain($pdo, $id) === 0) {
        gagal('Tidak bisa menghapus admin aktif terakhir.', 409);
    }

    try {
        $st = $pdo->prepare('DELETE FROM users WHERE id_user = ?');
        $st->execute([$id]);
    } catch (PDOException $e) {
        if (kode_db($e) === 1451) {
            gagal('Pengguna sudah punya riwayat transaksi dan tidak bisa dihapus. Nonaktifkan saja.', 409);
        }
        throw $e;
    }
    sukses(null, 'Pengguna dihapus.');
}