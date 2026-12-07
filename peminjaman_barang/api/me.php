<?php
require_once __DIR__ . '/../config/auth.php';
wajib_method('GET');

$user = wajib_login();
$user['csrf_token'] = csrf_token();
sukses($user, 'Data pengguna yang sedang login.');