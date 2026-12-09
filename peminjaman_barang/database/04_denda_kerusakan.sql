USE db_peminjaman_barang;

ALTER TABLE pengembalian
  ADD COLUMN jml_baik INT NOT NULL DEFAULT 0,
  ADD COLUMN jml_rusak_ringan INT NOT NULL DEFAULT 0,
  ADD COLUMN jml_rusak_berat INT NOT NULL DEFAULT 0,
  ADD COLUMN denda_rusak_ringan DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN denda_rusak_berat DECIMAL(12,2) NOT NULL DEFAULT 0;

-- Data lama: anggap seluruh unit sesuai kondisi_kembali yang tercatat
UPDATE pengembalian pg
JOIN peminjaman p ON p.id_peminjaman = pg.id_peminjaman
SET pg.jml_baik         = IF(pg.kondisi_kembali = 'baik', p.jumlah, 0),
    pg.jml_rusak_ringan = IF(pg.kondisi_kembali = 'rusak ringan', p.jumlah, 0),
    pg.jml_rusak_berat  = IF(pg.kondisi_kembali = 'rusak berat', p.jumlah, 0);