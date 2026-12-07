<?php
// Koneksi database memakai PDO (cara aman, anti SQL injection).
date_default_timezone_set('Asia/Jakarta');

$db_host = '127.0.0.1';
$db_name = 'db_peminjaman_barang';
$db_user = 'root';   // bawaan XAMPP
$db_pass = '';       // bawaan XAMPP: kosong

function koneksi()
{
    global $db_host, $db_name, $db_user, $db_pass;
    static $pdo = null;              // koneksi dibuat sekali, lalu dipakai ulang

    if ($pdo === null) {
        $pdo = new PDO(
            "mysql:host=$db_host;dbname=$db_name;charset=utf8mb4",
            $db_user,
            $db_pass,
            [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
            ]
        );
        $pdo->exec("SET time_zone = '+07:00'");
    }
    return $pdo;
}