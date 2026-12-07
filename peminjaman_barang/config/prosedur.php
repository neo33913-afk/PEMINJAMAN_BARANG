<?php
// Fungsi untuk memanggil stored procedure lewat PDO.
require_once __DIR__ . '/auth.php';

// Jalankan CALL, ambil baris pertama hasilnya, lalu buang sisa result set.
// (Tanpa closeCursor/nextRowset, PDO akan error "unbuffered queries are active".)
function panggil_prosedur($pdo, $sql, $params)
{
    $st = $pdo->prepare($sql);
    $st->execute($params);
    $baris = $st->fetch();
    while ($st->nextRowset()) {
        // lewati result set berikutnya (status OK dari CALL)
    }
    $st->closeCursor();
    return $baris ?: null;
}

// Procedure kita melaporkan hasil lewat kolom "hasil": berawalan BERHASIL atau GAGAL.
function hasil_prosedur($baris)
{
    $pesan = (string) ($baris['hasil'] ?? '');
    if ($pesan === '') {
        throw new RuntimeException('Procedure tidak mengembalikan kolom hasil.');
    }
    if (str_starts_with($pesan, 'GAGAL')) {
        gagal($pesan, 409);
    }
    return $pesan;
}