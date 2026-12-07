CREATE TABLE IF NOT EXISTS unit_barang (
  id_unit    INT AUTO_INCREMENT PRIMARY KEY,
  id_barang  INT NOT NULL,
  nomor_unit INT NOT NULL,
  kode_unit  VARCHAR(40) NOT NULL,
  status     ENUM('tersedia','dipinjam','rusak') NOT NULL DEFAULT 'tersedia',
  kondisi    ENUM('baik','rusak ringan','rusak berat') NOT NULL DEFAULT 'baik',
  UNIQUE KEY uq_unit_kode (kode_unit),
  UNIQUE KEY uq_unit_nomor (id_barang, nomor_unit),
  CONSTRAINT fk_unit_barang FOREIGN KEY (id_barang) REFERENCES barang (id_barang) ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT IGNORE INTO unit_barang (id_barang, nomor_unit, kode_unit, kondisi)
SELECT b.id_barang, n.n, CONCAT(b.kode_barang, '-', LPAD(n.n, 3, '0')), b.kondisi
FROM barang b
JOIN (SELECT a.d + 10 * b2.d + 100 * c.d + 1 AS n
      FROM (SELECT 0 d UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) a,
           (SELECT 0 d UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) b2,
           (SELECT 0 d UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) c) n
  ON n.n <= b.stok;