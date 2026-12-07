<?php
require_once __DIR__ . '/../config/auth.php';
wajib_method('POST');
mulai_sesi();
cek_csrf();

$_SESSION = [];
$p = session_get_cookie_params();
setcookie(session_name(), '', [
    'expires'  => time() - 3600,
    'path'     => $p['path'],
    'httponly' => true,
    'samesite' => 'Lax',
]);
session_destroy();

sukses(null, 'Logout berhasil.');