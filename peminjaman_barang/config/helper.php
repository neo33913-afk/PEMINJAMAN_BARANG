<?php
// Fungsi bantu: validasi input, paginasi, deteksi error database.
require_once __DIR__ . '/auth.php';

function param_id()
{
    if (!isset($_GET['id']) || $_GET['id'] === '') {
        return null;
    }
    if (!ctype_digit((string) $_GET['id'])) {
        gagal('Parameter id harus berupa angka.', 422);
    }
    return (int) $_GET['id'];
}

function wajib_id()
{
    $id = param_id();
    if ($id === null) {
        gagal('Parameter id wajib diisi, contoh: ?id=1', 422);
    }
    return $id;
}

function halaman()
{
    $page = max(1, (int) ($_GET['page'] ?? 1));
    $per  = (int) ($_GET['per_page'] ?? 20);
    if ($per < 1) {
        $per = 20;
    }
    if ($per > 100) {
        $per = 100;
    }
    return [$page, $per, ($page - 1) * $per];
}

function meta_halaman($page, $per, $total)
{
    return [
        'page'          => $page,
        'per_page'      => $per,
        'total'         => $total,
        'total_halaman' => (int) ceil($total / $per),
    ];
}

// Ambil teks. Kalau kosong dan tidak wajib, kembalikan null.
function teks($in, $k, $maks, &$errors, $wajib = true)
{
    $v = $in[$k] ?? null;
    if ($v !== null && !is_string($v) && !is_int($v)) {
        $errors[$k] = 'Format tidak valid.';
        return null;
    }
    $v = $v === null ? '' : trim((string) $v);
    if ($v === '') {
        if ($wajib) {
            $errors[$k] = 'Wajib diisi.';
        }
        return null;
    }
    if (mb_strlen($v) > $maks) {
        $errors[$k] = 'Maksimal ' . $maks . ' karakter.';
        return null;
    }
    return $v;
}

function angka($in, $k, &$errors, $min = 0)
{
    $v = $in[$k] ?? null;
    if (is_string($v) && preg_match('/^-?[0-9]+$/', $v)) {
        $v = (int) $v;
    }
    if (!is_int($v)) {
        $errors[$k] = 'Harus berupa bilangan bulat.';
        return null;
    }
    if ($v < $min) {
        $errors[$k] = 'Minimal ' . $min . '.';
        return null;
    }
    return $v;
}

function pilihan($in, $k, $daftar, &$errors, $default = null)
{
    $v = $in[$k] ?? $default;
    if ($v === null) {
        $errors[$k] = 'Wajib diisi.';
        return null;
    }
    if (!in_array($v, $daftar, true)) {
        $errors[$k] = 'Pilihan harus salah satu dari: ' . implode(', ', $daftar) . '.';
        return null;
    }
    return $v;
}

function validasi_selesai($errors)
{
    if ($errors) {
        gagal('Data tidak valid.', 422, $errors);
    }
}

// Kode error MySQL: 1062 = duplikat, 1451 = masih dipakai tabel lain, 1452 = FK tidak ada
function kode_db($e)
{
    return (int) ($e->errorInfo[1] ?? 0);
}