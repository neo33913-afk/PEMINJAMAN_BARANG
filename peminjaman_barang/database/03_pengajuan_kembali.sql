USE `db_peminjaman_barang`;

-- Pengajuan pengembalian oleh peminjam. Status peminjaman tetap 'disetujui' sampai petugas memprosesnya.
ALTER TABLE `peminjaman`
  ADD COLUMN IF NOT EXISTS `minta_kembali` TINYINT(1) NOT NULL DEFAULT 0 AFTER `catatan`,
  ADD COLUMN IF NOT EXISTS `tgl_minta_kembali` DATETIME NULL AFTER `minta_kembali`,
  ADD COLUMN IF NOT EXISTS `catatan_kembali` VARCHAR(255) NULL AFTER `tgl_minta_kembali`;
