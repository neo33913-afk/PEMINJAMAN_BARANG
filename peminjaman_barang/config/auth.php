<?php
// Fungsi-fungsi autentikasi dan keamanan. Di-require oleh semua file di folder api/.
require_once __DIR__ . '/koneksi.php';

ini_set('display_errors', '0');   // jangan tampilkan error PHP ke layar

// ---------- Response JSON ----------
function json_keluar($data, $status = 200)
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
    exit;
}

function sukses($data = null, $pesan = 'OK', $status = 200)
{
    json_keluar(['success' => true, 'message' => $pesan, 'data' => $data], $status);
}

function gagal($pesan, $status = 400, $errors = [])
{
    json_keluar(['success' => false, 'message' => $pesan, 'errors' => $errors], $status);
}

// ---------- Catat error (detail ke file, pengguna hanya lihat pesan umum) ----------
function catat_error($e)
{
    $dir = __DIR__ . '/../storage';
    if (!is_dir($dir)) {
        mkdir($dir, 0775, true);
    }
    $baris = '[' . date('Y-m-d H:i:s') . '] ' . get_class($e) . ': ' . $e->getMessage()
           . ' @ ' . basename($e->getFile()) . ':' . $e->getLine() . PHP_EOL;
    file_put_contents($dir . '/error.log', $baris, FILE_APPEND | LOCK_EX);
}

set_exception_handler(function ($e) {
    catat_error($e);
    gagal('Terjadi kesalahan pada server.', 500);
});

// ---------- Sesi ----------
function mulai_sesi()
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    session_name('PEMINJAMAN_SID');
    session_set_cookie_params([
        'lifetime' => 0,
        'path'     => '/',
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

// ---------- Input ----------
function wajib_method($method)
{
    if ($_SERVER['REQUEST_METHOD'] !== $method) {
        header('Allow: ' . $method);
        gagal('Method tidak diizinkan. Gunakan ' . $method . '.', 405);
    }
}

function ambil_input()
{
    $json = json_decode((string) file_get_contents('php://input'), true);
    return is_array($json) ? $json : $_POST;
}

// ---------- CSRF ----------
function csrf_token()
{
    mulai_sesi();
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf'];
}

function cek_csrf()
{
    mulai_sesi();
    $kirim = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    $asli  = $_SESSION['csrf'] ?? '';
    if ($asli === '' || !hash_equals($asli, $kirim)) {
        gagal('Token CSRF tidak valid. Ambil token baru dari /api/csrf.php.', 403);
    }
}

// ---------- Password (mendukung hash lama SHA2 dan hash baru bcrypt) ----------
function ganti_hash($pdo, $id_user, $password_asli)
{
    $baru = password_hash($password_asli, PASSWORD_DEFAULT);
    $st = $pdo->prepare('UPDATE users SET password = ? WHERE id_user = ?');
    $st->execute([$baru, $id_user]);
}

function cek_password($pdo, $user, $input)
{
    $hash = $user['password'];

    // Hash lama dari soal: SHA2-256 = tepat 64 karakter hex
    if (preg_match('/^[a-f0-9]{64}$/i', $hash)) {
        if (!hash_equals(strtolower($hash), hash('sha256', $input))) {
            return false;
        }
        ganti_hash($pdo, $user['id_user'], $input);   // migrasi ke bcrypt
        return true;
    }

    // Hash baru: bcrypt
    if (!password_verify($input, $hash)) {
        return false;
    }
    if (password_needs_rehash($hash, PASSWORD_DEFAULT)) {
        ganti_hash($pdo, $user['id_user'], $input);
    }
    return true;
}

// ---------- Cek login dan role ----------
function wajib_login()
{
    mulai_sesi();
    if (empty($_SESSION['id_user'])) {
        gagal('Anda belum login.', 401);
    }

    // Cek ulang ke database: akun yang dinonaktifkan langsung tidak bisa dipakai.
    $st = koneksi()->prepare(
        'SELECT id_user, nama_lengkap, username, role, status FROM users WHERE id_user = ?'
    );
    $st->execute([$_SESSION['id_user']]);
    $user = $st->fetch();

    if (!$user || $user['status'] !== 'aktif') {
        $_SESSION = [];
        session_destroy();
        gagal('Sesi tidak valid atau akun dinonaktifkan. Silakan login ulang.', 401);
    }
    unset($user['status']);
    return $user;
}

function wajib_role($daftar_role)
{
    $user = wajib_login();
    if (!in_array($user['role'], $daftar_role, true)) {
        gagal('Anda tidak memiliki hak akses untuk fitur ini.', 403);
    }
    return $user;
}