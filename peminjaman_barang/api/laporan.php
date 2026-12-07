<?php
require_once __DIR__ . '/../config/helper.php';
wajib_method('GET');

wajib_role(['admin', 'petugas']);
$pdo   = koneksi();
$jenis = $_GET['jenis'] ?? '';

// Peminjaman yang sedang berjalan (status disetujui, belum dikembalikan)
if ($jenis === 'aktif') {
    $rows = $pdo->query(
        "SELECT p.id_peminjaman, u.nama_lengkap AS peminjam, b.kode_barang, b.nama_barang, p.jumlah,
                p.tgl_pinjam, p.tgl_kembali_rencana,
                GREATEST(DATEDIFF(CURDATE(), p.tgl_kembali_rencana), 0) AS terlambat_hari
         FROM peminjaman p
         JOIN users u  ON u.id_user = p.id_user
         JOIN barang b ON b.id_barang = p.id_barang
         WHERE p.status = 'disetujui'
         ORDER BY p.tgl_kembali_rencana, p.id_peminjaman"
    )->fetchAll();
    foreach ($rows as &$r) {
        $r['id_peminjaman']   = (int) $r['id_peminjaman'];
        $r['jumlah']          = (int) $r['jumlah'];
        $r['terlambat_hari']  = (int) $r['terlambat_hari'];
    }
    unset($r);
    sukses(['items' => $rows, 'total' => count($rows)], 'Laporan peminjaman aktif.');
}

// Barang yang belum kembali dan sudah lewat tenggat. Denda sementara dihitung fn_hitung_denda.
if ($jenis === 'keterlambatan') {
    $rows = $pdo->query(
        "SELECT p.id_peminjaman, u.nama_lengkap AS peminjam, u.no_telp, b.kode_barang, b.nama_barang, p.jumlah,
                p.tgl_kembali_rencana,
                DATEDIFF(CURDATE(), p.tgl_kembali_rencana) AS hari_terlambat,
                fn_hitung_denda(p.tgl_kembali_rencana, CURDATE(), p.jumlah) AS denda_sementara
         FROM peminjaman p
         JOIN users u  ON u.id_user = p.id_user
         JOIN barang b ON b.id_barang = p.id_barang
         WHERE p.status = 'disetujui' AND p.tgl_kembali_rencana < CURDATE()
         ORDER BY hari_terlambat DESC, p.id_peminjaman"
    )->fetchAll();
    $total = 0.0;
    foreach ($rows as &$r) {
        $r['id_peminjaman']   = (int) $r['id_peminjaman'];
        $r['jumlah']          = (int) $r['jumlah'];
        $r['hari_terlambat']  = (int) $r['hari_terlambat'];
        $r['denda_sementara'] = (float) $r['denda_sementara'];
        $total += $r['denda_sementara'];
    }
    unset($r);
    sukses(['items' => $rows, 'total' => count($rows), 'total_denda_sementara' => $total], 'Laporan keterlambatan.');
}

// Denda yang sudah tercatat di pengembalian, dijumlah per peminjam
if ($jenis === 'denda') {
    $rows = $pdo->query(
        "SELECT u.id_user, u.nama_lengkap AS peminjam,
                COUNT(*) AS jumlah_pengembalian_terlambat,
                SUM(pg.hari_terlambat) AS total_hari_terlambat,
                SUM(pg.denda) AS total_denda
         FROM pengembalian pg
         JOIN peminjaman p ON p.id_peminjaman = pg.id_peminjaman
         JOIN users u      ON u.id_user = p.id_user
         WHERE pg.denda > 0
         GROUP BY u.id_user, u.nama_lengkap
         ORDER BY total_denda DESC"
    )->fetchAll();
    $total = 0.0;
    foreach ($rows as &$r) {
        $r['id_user']                       = (int) $r['id_user'];
        $r['jumlah_pengembalian_terlambat'] = (int) $r['jumlah_pengembalian_terlambat'];
        $r['total_hari_terlambat']          = (int) $r['total_hari_terlambat'];
        $r['total_denda']                   = (float) $r['total_denda'];
        $total += $r['total_denda'];
    }
    unset($r);
    sukses(['items' => $rows, 'total_denda_semua' => $total], 'Laporan denda per peminjam.');
}

// Stok tersedia dan jumlah unit yang sedang dipinjam
if ($jenis === 'inventaris') {
    $rows = $pdo->query(
        "SELECT b.id_barang, b.kode_barang, b.nama_barang, k.nama_kategori, b.kondisi, b.stok,
                COALESCE(d.dipinjam, 0) AS sedang_dipinjam,
                b.stok + COALESCE(d.dipinjam, 0) AS total_unit
         FROM barang b
         JOIN kategori k ON k.id_kategori = b.id_kategori
         LEFT JOIN (SELECT id_barang, SUM(jumlah) AS dipinjam
                    FROM peminjaman WHERE status = 'disetujui' GROUP BY id_barang) d
                ON d.id_barang = b.id_barang
         ORDER BY b.nama_barang"
    )->fetchAll();
    foreach ($rows as &$r) {
        foreach (['id_barang', 'stok', 'sedang_dipinjam', 'total_unit'] as $k) {
            $r[$k] = (int) $r[$k];
        }
    }
    unset($r);
    sukses(['items' => $rows, 'total' => count($rows)], 'Laporan inventaris.');
}

gagal('Parameter jenis harus: aktif, keterlambatan, denda, atau inventaris.', 422);