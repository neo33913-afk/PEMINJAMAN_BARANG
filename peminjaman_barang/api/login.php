<?php
require_once __DIR__ . '/../config/auth.php';
wajib_method('POST');
mulai_sesi();
cek_csrf();

// Batas percobaan gagal (berbasis sesi): 5 kali, lalu tunggu 60 detik
if (!empty($_SESSION['login_blokir_sampai'])) {
    if (time() < $_SESSION['login_blokir_sampai']) {
        gagal('Terlalu banyak percobaan gagal. Coba lagi beberapa saat lagi.', 429);
    }
    unset($_SESSION['login_blokir_sampai']);
    $_SESSION['login_gagal'] = 0;
}

// Validasi input
$in       = ambil_input();
$username = trim((string) ($in['username'] ?? ''));
$password = (string) ($in['password'] ?? '');

$errors = [];
if ($username === '' || strlen($username) > 50) {
    $errors['username'] = 'Username wajib diisi (maksimal 50 karakter).';
}
if ($password === '' || strlen($password) > 255) {
    $errors['password'] = 'Password wajib diisi.';
}
if ($errors) {
    gagal('Data tidak valid.', 422, $errors);
}

// Cari user (prepared statement)
$pdo = koneksi();
$st  = $pdo->prepare('SELECT id_user, nama_lengkap, username, password, role, status FROM users WHERE username = ?');
$st->execute([$username]);
$user = $st->fetch();

// Pesan sama untuk "user tidak ada" dan "password salah"
if (!$user || !cek_password($pdo, $user, $password)) {
    $_SESSION['login_gagal'] = ($_SESSION['login_gagal'] ?? 0) + 1;
    if ($_SESSION['login_gagal'] >= 5) {
        $_SESSION['login_blokir_sampai'] = time() + 60;
    }
    gagal('Username atau password salah.', 401);
}

if ($user['status'] !== 'aktif') {
    gagal('Akun Anda dinonaktifkan. Hubungi admin.', 403);
}

// Login sukses
session_regenerate_id(true);          // cegah session fixation
$_SESSION['id_user']     = (int) $user['id_user'];
$_SESSION['login_gagal'] = 0;
unset($_SESSION['csrf']);             // buat token CSRF baru
$token = csrf_token();

sukses([
    'id_user'      => (int) $user['id_user'],
    'nama_lengkap' => $user['nama_lengkap'],
    'username'     => $user['username'],
    'role'         => $user['role'],
    'csrf_token'   => $token,
], 'Login berhasil.');