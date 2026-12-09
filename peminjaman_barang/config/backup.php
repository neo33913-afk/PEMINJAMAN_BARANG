<?php
// Logika backup dan restore database (tanpa mysqldump).
const BACKUP_MAGIC = '-- PEMINJAMAN_BARANG_BACKUP v1';
const BACKUP_SEP   = "\n-- @@STMT@@\n";   // pemisah antar perintah SQL (tidak mungkin muncul di data karena baris baru di-escape)

function backup_dir()
{
    $dir = __DIR__ . '/../storage/backup';
    if (!is_dir($dir)) {
        mkdir($dir, 0775, true);
    }
    $ht = $dir . '/.htaccess';
    if (!is_file($ht)) {
        file_put_contents($ht, "Require all denied\n");
    }
    return $dir;
}

function backup_nama_valid($nama)
{
    return is_string($nama) && preg_match('/^backup_\d{8}_\d{6}(_[a-z\-]+)?\.sql$/', $nama) === 1;
}

function backup_daftar()
{
    $hasil = [];
    foreach (glob(backup_dir() . '/backup_*.sql') ?: [] as $path) {
        $nama = basename($path);
        if (!backup_nama_valid($nama)) {
            continue;
        }
        $hasil[] = ['file' => $nama, 'ukuran' => filesize($path), 'dibuat' => date('Y-m-d H:i:s', filemtime($path))];
    }
    usort($hasil, function ($a, $b) { return strcmp($b['file'], $a['file']); });
    return $hasil;
}

function backup_bersih($sql)
{
    // Buang DEFINER agar bisa dipulihkan di server/akun MySQL lain
    return preg_replace('/\sDEFINER=`[^`]*`@`[^`]*`/', '', $sql);
}

function backup_esc($nama)
{
    return str_replace('`', '``', $nama);
}

// Buat file backup. Mengembalikan nama file.
function backup_buat($pdo, $tag = '')
{
    @set_time_limit(300);
    $nama = 'backup_' . date('Ymd_His') . ($tag !== '' ? '_' . $tag : '') . '.sql';
    $path = backup_dir() . '/' . $nama;
    $fh   = fopen($path, 'wb');
    if (!$fh) {
        throw new RuntimeException('Folder storage/backup tidak bisa ditulis.');
    }

    try {
        $db     = $pdo->query('SELECT DATABASE()')->fetchColumn();
        $tulis  = function ($sql) use ($fh) { fwrite($fh, BACKUP_SEP . $sql); };

        fwrite($fh, BACKUP_MAGIC . "\n-- Database: " . $db . "\n-- Dibuat: " . date('Y-m-d H:i:s'));
        $tulis('SET NAMES utf8mb4');
        $tulis('SET FOREIGN_KEY_CHECKS=0');

        // Tabel: struktur + data
        $tabel = $pdo->query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'")->fetchAll(PDO::FETCH_NUM);
        foreach ($tabel as $t) {
            $n = backup_esc($t[0]);
            $row = $pdo->query("SHOW CREATE TABLE `$n`")->fetch(PDO::FETCH_NUM);
            $tulis("DROP TABLE IF EXISTS `$n`");
            $tulis($row[1]);

            $off = 0;
            while (true) {
                $rows = $pdo->query("SELECT * FROM `$n` LIMIT 500 OFFSET $off")->fetchAll(PDO::FETCH_NUM);
                if (!$rows) {
                    break;
                }
                $tuple = [];
                foreach ($rows as $r) {
                    $v = [];
                    foreach ($r as $x) {
                        $v[] = $x === null ? 'NULL' : $pdo->quote((string) $x);
                    }
                    $tuple[] = '(' . implode(',', $v) . ')';
                }
                $tulis("INSERT INTO `$n` VALUES " . implode(",\n", $tuple));
                $off += 500;
            }
        }

        // View
        $view = $pdo->query("SHOW FULL TABLES WHERE Table_type = 'VIEW'")->fetchAll(PDO::FETCH_NUM);
        foreach ($view as $t) {
            $n = backup_esc($t[0]);
            $row = $pdo->query("SHOW CREATE VIEW `$n`")->fetch(PDO::FETCH_NUM);
            $tulis("DROP VIEW IF EXISTS `$n`");
            $tulis(backup_bersih($row[1]));
        }

        // Function dan procedure
        $rt = $pdo->query("SELECT ROUTINE_NAME, ROUTINE_TYPE FROM information_schema.ROUTINES
                           WHERE ROUTINE_SCHEMA = DATABASE() ORDER BY ROUTINE_TYPE, ROUTINE_NAME")->fetchAll(PDO::FETCH_NUM);
        foreach ($rt as $r) {
            $n     = backup_esc($r[0]);
            $jenis = $r[1] === 'FUNCTION' ? 'FUNCTION' : 'PROCEDURE';
            $row   = $pdo->query("SHOW CREATE $jenis `$n`")->fetch(PDO::FETCH_NUM);
            if (empty($row[2])) {
                throw new RuntimeException("Definisi $jenis $r[0] tidak bisa dibaca (izin MySQL kurang).");
            }
            $tulis("DROP $jenis IF EXISTS `$n`");
            $tulis(backup_bersih($row[2]));
        }

        // Trigger
        $tg = $pdo->query("SELECT TRIGGER_NAME FROM information_schema.TRIGGERS
                           WHERE TRIGGER_SCHEMA = DATABASE() ORDER BY TRIGGER_NAME")->fetchAll(PDO::FETCH_NUM);
        foreach ($tg as $r) {
            $n   = backup_esc($r[0]);
            $row = $pdo->query("SHOW CREATE TRIGGER `$n`")->fetch(PDO::FETCH_NUM);
            if (empty($row[2])) {
                throw new RuntimeException("Definisi trigger $r[0] tidak bisa dibaca (izin MySQL kurang).");
            }
            $tulis("DROP TRIGGER IF EXISTS `$n`");
            $tulis(backup_bersih($row[2]));
        }

        $tulis('SET FOREIGN_KEY_CHECKS=1');
        fclose($fh);
        $fh = null;
    } catch (Throwable $e) {
        if (is_resource($fh)) {
            fclose($fh);
        }
        @unlink($path);
        throw $e;
    }
    return $nama;
}

// Pecah isi file menjadi daftar perintah. null jika bukan file backup aplikasi ini.
function backup_pecah($isi)
{
    $isi = str_replace("\r\n", "\n", (string) $isi);
    if (strncmp($isi, BACKUP_MAGIC, strlen(BACKUP_MAGIC)) !== 0) {
        return null;
    }
    $bagian = explode(BACKUP_SEP, $isi);
    array_shift($bagian);   // header
    $hasil = [];
    foreach ($bagian as $b) {
        $b = trim($b);
        if ($b !== '') {
            $hasil[] = $b;
        }
    }
    return $hasil;
}

// Hanya perintah yang dihasilkan backup yang boleh dijalankan
function backup_aman($sql)
{
    return preg_match('/^(SET\s+(NAMES|FOREIGN_KEY_CHECKS)\b|DROP\s+(TABLE|VIEW|PROCEDURE|FUNCTION|TRIGGER)\s+IF\s+EXISTS\b|CREATE\s+(TABLE|ALGORITHM|OR\s+REPLACE|SQL\s+SECURITY|VIEW|PROCEDURE|FUNCTION|TRIGGER)\b|INSERT\s+INTO\b)/i', $sql) === 1;
}

function backup_jalankan($pdo, $perintah)
{
    @set_time_limit(300);
    foreach ($perintah as $i => $s) {
        if (!backup_aman($s)) {
            throw new RuntimeException('Perintah ke-' . ($i + 1) . ' tidak diizinkan. File ditolak.');
        }
    }

    $tunda = [];
    foreach ($perintah as $i => $s) {
        try {
            $pdo->exec($s);
        } catch (PDOException $e) {
            // View yang bergantung pada view lain dicoba lagi di akhir
            if (preg_match('/^CREATE\s.{0,200}?\bVIEW\b/is', $s)) {
                $tunda[] = $s;
                continue;
            }
            throw new RuntimeException('Perintah ke-' . ($i + 1) . ' gagal: ' . $e->getMessage());
        }
    }
    for ($putaran = 0; $putaran < 3 && $tunda; $putaran++) {
        $sisa = [];
        foreach ($tunda as $s) {
            try { $pdo->exec($s); } catch (PDOException $e) { $sisa[] = $s; }
        }
        $tunda = $sisa;
    }
    if ($tunda) {
        throw new RuntimeException('Sebagian view gagal dibuat ulang.');
    }
}