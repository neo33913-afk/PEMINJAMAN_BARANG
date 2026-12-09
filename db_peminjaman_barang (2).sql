-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Generation Time: Dec 09, 2026 at 06:38 AM
-- Server version: 10.4.32-MariaDB
-- PHP Version: 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `db_peminjaman_barang`
--

DELIMITER $$
--
-- Procedures
--
CREATE DEFINER=`root`@`localhost` PROCEDURE `sp_ajukan_peminjaman` (IN `p_id_user` INT, IN `p_id_barang` INT, IN `p_jumlah` INT, IN `p_tgl_pinjam` DATE, IN `p_tgl_kembali` DATE)   BEGIN
    DECLARE v_id INT;

    IF fn_pinjam_aktif(p_id_user) >= 3 THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Batas peminjaman aktif tercapai: maksimal 3 peminjaman (menunggu/disetujui) per peminjam';
    END IF;

    INSERT INTO peminjaman (id_user, id_barang, jumlah, tgl_pinjam, tgl_kembali_rencana)
    VALUES (p_id_user, p_id_barang, p_jumlah, p_tgl_pinjam, p_tgl_kembali);

    SET v_id = LAST_INSERT_ID();
    SELECT v_id AS id_peminjaman;
END$$

CREATE DEFINER=`root`@`localhost` PROCEDURE `sp_proses_pengembalian` (IN `p_id_peminjaman` INT, IN `p_id_petugas` INT, IN `p_tgl_kembali` DATE, IN `p_kondisi` VARCHAR(20))   proc: BEGIN
    DECLARE v_status VARCHAR(20);
    DECLARE v_rencana DATE;
    DECLARE v_jumlah INT;
    DECLARE v_hari INT;
    DECLARE v_denda DECIMAL(10,2);

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        SELECT 'GAGAL: terjadi kesalahan database, transaksi dibatalkan' AS hasil;
    END;

    START TRANSACTION;

    SELECT status, tgl_kembali_rencana, jumlah INTO v_status, v_rencana, v_jumlah
    FROM peminjaman WHERE id_peminjaman = p_id_peminjaman FOR UPDATE;

    IF v_status IS NULL THEN
        ROLLBACK;
        SELECT 'GAGAL: peminjaman tidak ditemukan' AS hasil;
        LEAVE proc;
    END IF;

    IF v_status <> 'disetujui' THEN
        ROLLBACK;
        SELECT CONCAT('GAGAL: hanya peminjaman berstatus disetujui yang bisa dikembalikan (status saat ini: ', v_status, ')') AS hasil;
        LEAVE proc;
    END IF;

    SET v_hari  = GREATEST(DATEDIFF(p_tgl_kembali, v_rencana), 0);
    SET v_denda = fn_hitung_denda(v_rencana, p_tgl_kembali, v_jumlah);

    INSERT INTO pengembalian (id_peminjaman, id_petugas, tgl_kembali, kondisi_kembali, hari_terlambat, denda)
    VALUES (p_id_peminjaman, p_id_petugas, p_tgl_kembali, p_kondisi, v_hari, v_denda);

    COMMIT;
    SELECT 'BERHASIL: pengembalian diproses' AS hasil, v_hari AS hari_terlambat, v_denda AS denda;
END$$

CREATE DEFINER=`root`@`localhost` PROCEDURE `sp_setujui_peminjaman` (IN `p_id_peminjaman` INT, IN `p_id_petugas` INT)   proc: BEGIN
    DECLARE v_status VARCHAR(20);
    DECLARE v_id_barang INT;
    DECLARE v_jumlah INT;
    DECLARE v_stok INT;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        SELECT 'GAGAL: terjadi kesalahan database, transaksi dibatalkan' AS hasil;
    END;

    START TRANSACTION;

    SELECT status, id_barang, jumlah INTO v_status, v_id_barang, v_jumlah
    FROM peminjaman WHERE id_peminjaman = p_id_peminjaman FOR UPDATE;

    IF v_status IS NULL THEN
        ROLLBACK;
        SELECT 'GAGAL: peminjaman tidak ditemukan' AS hasil;
        LEAVE proc;
    END IF;

    IF v_status <> 'menunggu' THEN
        ROLLBACK;
        SELECT CONCAT('GAGAL: status peminjaman bukan menunggu (status saat ini: ', v_status, ')') AS hasil;
        LEAVE proc;
    END IF;

    SELECT stok INTO v_stok FROM barang WHERE id_barang = v_id_barang FOR UPDATE;

    IF v_stok < v_jumlah THEN
        ROLLBACK;
        SELECT CONCAT('GAGAL: stok tidak mencukupi (tersedia ', v_stok, ', diminta ', v_jumlah, ')') AS hasil;
        LEAVE proc;
    END IF;

    UPDATE barang SET stok = stok - v_jumlah WHERE id_barang = v_id_barang;
    UPDATE peminjaman SET status = 'disetujui', id_petugas = p_id_petugas
    WHERE id_peminjaman = p_id_peminjaman;

    COMMIT;
    SELECT 'BERHASIL: peminjaman disetujui, stok dikurangi' AS hasil;
END$$

CREATE DEFINER=`root`@`localhost` PROCEDURE `sp_tolak_peminjaman` (IN `p_id_peminjaman` INT, IN `p_id_petugas` INT, IN `p_catatan` VARCHAR(255))   proc: BEGIN
    DECLARE v_status VARCHAR(20);

    SELECT status INTO v_status FROM peminjaman WHERE id_peminjaman = p_id_peminjaman;

    IF v_status IS NULL THEN
        SELECT 'GAGAL: peminjaman tidak ditemukan' AS hasil;
        LEAVE proc;
    END IF;

    IF v_status <> 'menunggu' THEN
        SELECT CONCAT('GAGAL: hanya peminjaman berstatus menunggu yang bisa ditolak (status saat ini: ', v_status, ')') AS hasil;
        LEAVE proc;
    END IF;

    UPDATE peminjaman
    SET status = 'ditolak', id_petugas = p_id_petugas, catatan = p_catatan
    WHERE id_peminjaman = p_id_peminjaman AND status = 'menunggu';

    SELECT 'BERHASIL: peminjaman ditolak' AS hasil;
END$$

--
-- Functions
--
CREATE DEFINER=`root`@`localhost` FUNCTION `fn_hitung_denda` (`p_rencana` DATE, `p_kembali` DATE, `p_jumlah` INT) RETURNS DECIMAL(10,2) DETERMINISTIC BEGIN
    DECLARE v_hari INT;
    SET v_hari = DATEDIFF(p_kembali, p_rencana);
    IF v_hari > 0 THEN
        RETURN v_hari * p_jumlah * 2000;
    END IF;
    RETURN 0;
END$$

CREATE DEFINER=`root`@`localhost` FUNCTION `fn_pinjam_aktif` (`p_id_user` INT) RETURNS INT(11) READS SQL DATA BEGIN
    DECLARE v_total INT;
    SELECT COUNT(*) INTO v_total
    FROM peminjaman
    WHERE id_user = p_id_user AND status IN ('menunggu', 'disetujui');
    RETURN v_total;
END$$

DELIMITER ;

-- --------------------------------------------------------

--
-- Table structure for table `barang`
--

CREATE TABLE `barang` (
  `id_barang` int(11) NOT NULL,
  `id_kategori` int(11) NOT NULL,
  `kode_barang` varchar(20) NOT NULL,
  `nama_barang` varchar(100) NOT NULL,
  `stok` int(11) NOT NULL DEFAULT 0,
  `kondisi` enum('baik','rusak ringan','rusak berat') NOT NULL DEFAULT 'baik',
  `keterangan` varchar(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `barang`
--

INSERT INTO `barang` (`id_barang`, `id_kategori`, `kode_barang`, `nama_barang`, `stok`, `kondisi`, `keterangan`) VALUES
(1, 1, 'BRG-001', 'Laptop Praktik', 10, 'baik', NULL),
(2, 1, 'BRG-002', 'Mouse USB', 15, 'baik', NULL),
(3, 2, 'BRG-003', 'Router MikroTik', 4, 'baik', NULL),
(4, 2, 'BRG-004', 'Switch 8 Port', 6, 'baik', NULL),
(5, 2, 'BRG-005', 'Crimping Tool', 5, 'baik', NULL),
(6, 3, 'BRG-006', 'Multimeter Digital', 7, 'baik', NULL),
(7, 3, 'BRG-007', 'Solder Set', 5, 'rusak ringan', NULL),
(8, 4, 'BRG-008', 'Proyektor', 1, 'baik', NULL),
(9, 3, 'BRG-009', 'Laptop coding', 23, 'rusak berat', 'Hati hati');

--
-- Triggers `barang`
--
DELIMITER $$
CREATE TRIGGER `trg_alat_bu_cek_stok` BEFORE UPDATE ON `barang` FOR EACH ROW BEGIN
    IF NEW.stok < 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Stok alat tidak boleh negatif';
    END IF;
END
$$
DELIMITER ;

-- --------------------------------------------------------

--
-- Table structure for table `kategori`
--

CREATE TABLE `kategori` (
  `id_kategori` int(11) NOT NULL,
  `nama_kategori` varchar(50) NOT NULL,
  `deskripsi` varchar(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `kategori`
--

INSERT INTO `kategori` (`id_kategori`, `nama_kategori`, `deskripsi`) VALUES
(1, 'Komputer', 'Peralatan komputer dan praktik'),
(2, 'Jaringan', 'Peralatan jaringan komputer'),
(3, 'Elektronika', 'Peralatan praktik elektronika'),
(4, 'Presentasi', 'Peralatan presentasi');

-- --------------------------------------------------------

--
-- Table structure for table `log_aktivitas`
--

CREATE TABLE `log_aktivitas` (
  `id_log` int(11) NOT NULL,
  `id_user` int(11) DEFAULT NULL,
  `aktivitas` varchar(100) NOT NULL,
  `keterangan` text DEFAULT NULL,
  `waktu` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `log_aktivitas`
--

INSERT INTO `log_aktivitas` (`id_log`, `id_user`, `aktivitas`, `keterangan`, `waktu`) VALUES
(1, 4, 'PENGAJUAN PEMINJAMAN', 'ID peminjaman: 1, id barang: 3, jumlah: 2', '2026-12-07 04:41:10'),
(2, 2, 'STATUS DISETUJUI', 'Peminjaman ID 1: status berubah dari menunggu menjadi disetujui', '2026-12-07 04:41:11'),
(3, 4, 'PENGAJUAN PEMINJAMAN', 'ID peminjaman: 2, id barang: 1, jumlah: 1', '2026-12-07 04:41:15'),
(4, 2, 'STATUS DITOLAK', 'Peminjaman ID 2: status berubah dari menunggu menjadi ditolak', '2026-12-07 04:41:16'),
(5, 4, 'PENGAJUAN PEMINJAMAN', 'ID peminjaman: 3, id barang: 1, jumlah: 1', '2026-12-07 04:41:19'),
(6, 2, 'STATUS DIKEMBALIKAN', 'Peminjaman ID 1: status berubah dari disetujui menjadi dikembalikan', '2026-12-07 04:43:48'),
(7, 3, 'PENGAJUAN PEMINJAMAN', 'ID peminjaman: 4, id barang: 3, jumlah: 1', '2026-12-07 04:49:08'),
(8, 2, 'STATUS DISETUJUI', 'Peminjaman ID 4: status berubah dari menunggu menjadi disetujui', '2026-12-07 04:49:08'),
(9, 4, 'PENGAJUAN PEMINJAMAN', 'ID peminjaman: 5, id barang: 8, jumlah: 1', '2026-12-07 04:49:14'),
(10, 2, 'STATUS DISETUJUI', 'Peminjaman ID 5: status berubah dari menunggu menjadi disetujui', '2026-12-07 04:49:15'),
(11, 3, 'PENGAJUAN PEMINJAMAN', 'ID peminjaman: 6, id barang: 5, jumlah: 1', '2026-12-07 06:21:42'),
(12, 4, 'PENGAJUAN PEMINJAMAN', 'ID peminjaman: 7, id barang: 6, jumlah: 1', '2026-12-07 06:24:57'),
(13, 5, 'STATUS DISETUJUI', 'Peminjaman ID 6: status berubah dari menunggu menjadi disetujui', '2026-12-09 01:33:42'),
(14, 6, 'PENGAJUAN PEMINJAMAN', 'ID peminjaman: 8, id barang: 8, jumlah: 1', '2026-12-09 02:36:00'),
(15, 6, 'PENGAJUAN PEMINJAMAN', 'ID peminjaman: 9, id barang: 2, jumlah: 1', '2026-12-09 02:36:25'),
(16, 6, 'PENGAJUAN PEMINJAMAN', 'ID peminjaman: 10, id barang: 5, jumlah: 4', '2026-12-09 03:38:24'),
(17, 2, 'STATUS DISETUJUI', 'Peminjaman ID 10: status berubah dari menunggu menjadi disetujui', '2026-12-09 03:39:38'),
(18, 2, 'STATUS DISETUJUI', 'Peminjaman ID 9: status berubah dari menunggu menjadi disetujui', '2026-12-09 03:39:45'),
(19, 6, 'PENGAJUAN PENGEMBALIAN', 'Peminjaman ID 10', '2026-12-09 03:40:22'),
(20, 2, 'STATUS DISETUJUI', 'Peminjaman ID 8: status berubah dari menunggu menjadi disetujui', '2026-12-09 03:54:03'),
(21, 2, 'STATUS DIKEMBALIKAN', 'Peminjaman ID 9: status berubah dari disetujui menjadi dikembalikan', '2026-12-09 03:54:46'),
(22, 2, 'STATUS DIKEMBALIKAN', 'Peminjaman ID 10: status berubah dari disetujui menjadi dikembalikan', '2026-12-09 04:01:33'),
(23, 2, 'STATUS DIKEMBALIKAN', 'Peminjaman ID 7: status berubah dari disetujui menjadi dikembalikan', '2026-12-09 04:08:06'),
(24, 1, 'BACKUP DATABASE', 'backup_20261209_112339.sql', '2026-12-09 04:23:39');

-- --------------------------------------------------------

--
-- Table structure for table `peminjaman`
--

CREATE TABLE `peminjaman` (
  `id_peminjaman` int(11) NOT NULL,
  `id_user` int(11) NOT NULL,
  `id_barang` int(11) NOT NULL,
  `id_petugas` int(11) DEFAULT NULL,
  `jumlah` int(11) NOT NULL DEFAULT 1,
  `tgl_pengajuan` datetime NOT NULL DEFAULT current_timestamp(),
  `tgl_pinjam` date NOT NULL,
  `tgl_kembali_rencana` date NOT NULL,
  `status` enum('menunggu','disetujui','ditolak','dikembalikan') NOT NULL DEFAULT 'menunggu',
  `catatan` varchar(255) DEFAULT NULL,
  `minta_kembali` tinyint(1) NOT NULL DEFAULT 0,
  `tgl_minta_kembali` datetime DEFAULT NULL,
  `catatan_kembali` varchar(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `peminjaman`
--

INSERT INTO `peminjaman` (`id_peminjaman`, `id_user`, `id_barang`, `id_petugas`, `jumlah`, `tgl_pengajuan`, `tgl_pinjam`, `tgl_kembali_rencana`, `status`, `catatan`, `minta_kembali`, `tgl_minta_kembali`, `catatan_kembali`) VALUES
(1, 4, 3, 2, 2, '2026-12-07 11:41:10', '2026-12-07', '2026-12-09', 'dikembalikan', NULL, 0, NULL, NULL),
(2, 4, 1, 2, 1, '2026-12-07 11:41:15', '2026-12-07', '2026-12-10', 'ditolak', 'Laptop sedang dipakai ujian', 0, NULL, NULL),
(3, 4, 1, NULL, 1, '2026-12-07 11:41:19', '2026-12-02', '2026-12-04', 'menunggu', NULL, 0, NULL, NULL),
(4, 3, 3, 2, 1, '2026-12-07 11:49:08', '2026-12-02', '2026-12-05', 'disetujui', NULL, 0, NULL, NULL),
(5, 4, 8, 2, 1, '2026-12-07 11:49:14', '2026-12-07', '2026-12-10', 'disetujui', NULL, 0, NULL, NULL),
(6, 3, 5, 5, 1, '2026-12-07 13:21:42', '2026-12-07', '2026-12-10', 'disetujui', NULL, 0, NULL, NULL),
(7, 4, 6, 2, 1, '2026-12-07 13:24:57', '2026-11-27', '2026-12-02', 'dikembalikan', NULL, 0, NULL, NULL),
(8, 6, 8, 2, 1, '2026-12-09 09:36:00', '2026-12-09', '2026-12-12', 'disetujui', NULL, 0, NULL, NULL),
(9, 6, 2, 2, 1, '2026-12-09 09:36:25', '2026-12-09', '2026-12-12', 'dikembalikan', NULL, 0, NULL, NULL),
(10, 6, 5, 2, 4, '2026-12-09 10:38:24', '2026-12-09', '2026-12-12', 'dikembalikan', NULL, 1, '2026-12-09 10:40:22', NULL);

--
-- Triggers `peminjaman`
--
DELIMITER $$
CREATE TRIGGER `trg_peminjaman_ai_log` AFTER INSERT ON `peminjaman` FOR EACH ROW BEGIN
    INSERT INTO log_aktivitas (id_user, aktivitas, keterangan)
    VALUES (NEW.id_user, 'PENGAJUAN PEMINJAMAN',
            CONCAT('ID peminjaman: ', NEW.id_peminjaman, ', id barang: ', NEW.id_barang, ', jumlah: ', NEW.jumlah));
END
$$
DELIMITER ;
DELIMITER $$
CREATE TRIGGER `trg_peminjaman_au_log` AFTER UPDATE ON `peminjaman` FOR EACH ROW BEGIN
    IF OLD.status <> NEW.status THEN
        INSERT INTO log_aktivitas (id_user, aktivitas, keterangan)
        VALUES (COALESCE(NEW.id_petugas, NEW.id_user),
                CONCAT('STATUS ', UPPER(NEW.status)),
                CONCAT('Peminjaman ID ', NEW.id_peminjaman, ': status berubah dari ', OLD.status, ' menjadi ', NEW.status));
    END IF;
END
$$
DELIMITER ;

-- --------------------------------------------------------

--
-- Table structure for table `pengembalian`
--

CREATE TABLE `pengembalian` (
  `id_pengembalian` int(11) NOT NULL,
  `id_peminjaman` int(11) NOT NULL,
  `id_petugas` int(11) NOT NULL,
  `tgl_kembali` date NOT NULL,
  `kondisi_kembali` enum('baik','rusak ringan','rusak berat') NOT NULL DEFAULT 'baik',
  `hari_terlambat` int(11) NOT NULL DEFAULT 0,
  `denda` decimal(10,2) NOT NULL DEFAULT 0.00,
  `catatan` varchar(255) DEFAULT NULL,
  `jml_baik` int(11) NOT NULL DEFAULT 0,
  `jml_rusak_ringan` int(11) NOT NULL DEFAULT 0,
  `jml_rusak_berat` int(11) NOT NULL DEFAULT 0,
  `denda_rusak_ringan` decimal(12,2) NOT NULL DEFAULT 0.00,
  `denda_rusak_berat` decimal(12,2) NOT NULL DEFAULT 0.00
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `pengembalian`
--

INSERT INTO `pengembalian` (`id_pengembalian`, `id_peminjaman`, `id_petugas`, `tgl_kembali`, `kondisi_kembali`, `hari_terlambat`, `denda`, `catatan`, `jml_baik`, `jml_rusak_ringan`, `jml_rusak_berat`, `denda_rusak_ringan`, `denda_rusak_berat`) VALUES
(1, 1, 2, '2026-12-07', 'baik', 0, 0.00, NULL, 2, 0, 0, 0.00, 0.00),
(2, 9, 2, '2026-12-09', 'rusak ringan', 0, 0.00, NULL, 0, 1, 0, 0.00, 0.00),
(3, 10, 2, '2026-12-09', 'rusak berat', 0, 0.00, NULL, 2, 1, 1, 10000.00, 50000.00),
(4, 7, 2, '2026-12-09', 'baik', 7, 14000.00, NULL, 1, 0, 0, 0.00, 0.00);

--
-- Triggers `pengembalian`
--
DELIMITER $$
CREATE TRIGGER `trg_pengembalian_ai` AFTER INSERT ON `pengembalian` FOR EACH ROW BEGIN
    DECLARE v_id_barang INT;
    DECLARE v_jumlah INT;

    SELECT id_barang, jumlah INTO v_id_barang, v_jumlah
    FROM peminjaman WHERE id_peminjaman = NEW.id_peminjaman;

    UPDATE barang SET stok = stok + v_jumlah WHERE id_barang = v_id_barang;
    UPDATE peminjaman SET status = 'dikembalikan' WHERE id_peminjaman = NEW.id_peminjaman;
END
$$
DELIMITER ;

-- --------------------------------------------------------

--
-- Table structure for table `unit_barang`
--

CREATE TABLE `unit_barang` (
  `id_unit` int(11) NOT NULL,
  `id_barang` int(11) NOT NULL,
  `nomor_unit` int(11) NOT NULL,
  `kode_unit` varchar(40) NOT NULL,
  `status` enum('tersedia','dipinjam','rusak') NOT NULL DEFAULT 'tersedia',
  `kondisi` enum('baik','rusak ringan','rusak berat') NOT NULL DEFAULT 'baik'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `unit_barang`
--

INSERT INTO `unit_barang` (`id_unit`, `id_barang`, `nomor_unit`, `kode_unit`, `status`, `kondisi`) VALUES
(1, 1, 1, 'BRG-001-001', 'tersedia', 'baik'),
(2, 2, 1, 'BRG-002-001', 'tersedia', 'baik'),
(3, 3, 1, 'BRG-003-001', 'tersedia', 'baik'),
(4, 4, 1, 'BRG-004-001', 'tersedia', 'baik'),
(5, 5, 1, 'BRG-005-001', 'tersedia', 'baik'),
(6, 6, 1, 'BRG-006-001', 'tersedia', 'baik'),
(7, 7, 1, 'BRG-007-001', 'tersedia', 'rusak ringan'),
(8, 8, 1, 'BRG-008-001', 'tersedia', 'baik'),
(9, 9, 1, 'BRG-009-001', 'tersedia', 'rusak berat'),
(10, 1, 2, 'BRG-001-002', 'tersedia', 'baik'),
(11, 2, 2, 'BRG-002-002', 'tersedia', 'baik'),
(12, 3, 2, 'BRG-003-002', 'tersedia', 'baik'),
(13, 4, 2, 'BRG-004-002', 'tersedia', 'baik'),
(14, 5, 2, 'BRG-005-002', 'tersedia', 'baik'),
(15, 6, 2, 'BRG-006-002', 'tersedia', 'baik'),
(16, 7, 2, 'BRG-007-002', 'tersedia', 'rusak ringan'),
(17, 8, 2, 'BRG-008-002', 'tersedia', 'baik'),
(18, 9, 2, 'BRG-009-002', 'tersedia', 'rusak berat'),
(19, 1, 3, 'BRG-001-003', 'tersedia', 'baik'),
(20, 2, 3, 'BRG-002-003', 'tersedia', 'baik'),
(21, 3, 3, 'BRG-003-003', 'tersedia', 'baik'),
(22, 4, 3, 'BRG-004-003', 'tersedia', 'baik'),
(23, 5, 3, 'BRG-005-003', 'tersedia', 'baik'),
(24, 6, 3, 'BRG-006-003', 'tersedia', 'baik'),
(25, 7, 3, 'BRG-007-003', 'tersedia', 'rusak ringan'),
(26, 9, 3, 'BRG-009-003', 'tersedia', 'rusak berat'),
(27, 1, 4, 'BRG-001-004', 'tersedia', 'baik'),
(28, 2, 4, 'BRG-002-004', 'tersedia', 'baik'),
(29, 3, 4, 'BRG-003-004', 'tersedia', 'baik'),
(30, 4, 4, 'BRG-004-004', 'tersedia', 'baik'),
(31, 5, 4, 'BRG-005-004', 'tersedia', 'baik'),
(32, 6, 4, 'BRG-006-004', 'tersedia', 'baik'),
(33, 7, 4, 'BRG-007-004', 'tersedia', 'rusak ringan'),
(34, 9, 4, 'BRG-009-004', 'tersedia', 'rusak berat'),
(35, 1, 5, 'BRG-001-005', 'tersedia', 'baik'),
(36, 2, 5, 'BRG-002-005', 'tersedia', 'baik'),
(37, 4, 5, 'BRG-004-005', 'tersedia', 'baik'),
(38, 5, 5, 'BRG-005-005', 'tersedia', 'baik'),
(39, 6, 5, 'BRG-006-005', 'tersedia', 'baik'),
(40, 7, 5, 'BRG-007-005', 'tersedia', 'rusak ringan'),
(41, 9, 5, 'BRG-009-005', 'tersedia', 'rusak berat'),
(42, 1, 6, 'BRG-001-006', 'tersedia', 'baik'),
(43, 2, 6, 'BRG-002-006', 'tersedia', 'baik'),
(44, 4, 6, 'BRG-004-006', 'tersedia', 'baik'),
(45, 5, 6, 'BRG-005-006', 'tersedia', 'baik'),
(46, 6, 6, 'BRG-006-006', 'tersedia', 'baik'),
(47, 9, 6, 'BRG-009-006', 'tersedia', 'rusak berat'),
(48, 1, 7, 'BRG-001-007', 'tersedia', 'baik'),
(49, 2, 7, 'BRG-002-007', 'tersedia', 'baik'),
(50, 5, 7, 'BRG-005-007', 'tersedia', 'baik'),
(51, 9, 7, 'BRG-009-007', 'tersedia', 'rusak berat'),
(52, 1, 8, 'BRG-001-008', 'tersedia', 'baik'),
(53, 2, 8, 'BRG-002-008', 'tersedia', 'baik'),
(54, 5, 8, 'BRG-005-008', 'tersedia', 'baik'),
(55, 9, 8, 'BRG-009-008', 'tersedia', 'rusak berat'),
(56, 1, 9, 'BRG-001-009', 'tersedia', 'baik'),
(57, 2, 9, 'BRG-002-009', 'tersedia', 'baik'),
(58, 9, 9, 'BRG-009-009', 'tersedia', 'rusak berat'),
(59, 1, 10, 'BRG-001-010', 'tersedia', 'baik'),
(60, 2, 10, 'BRG-002-010', 'tersedia', 'baik'),
(61, 9, 10, 'BRG-009-010', 'tersedia', 'rusak berat'),
(62, 2, 11, 'BRG-002-011', 'tersedia', 'baik'),
(63, 9, 11, 'BRG-009-011', 'tersedia', 'rusak berat'),
(64, 2, 12, 'BRG-002-012', 'tersedia', 'baik'),
(65, 9, 12, 'BRG-009-012', 'tersedia', 'rusak berat'),
(66, 2, 13, 'BRG-002-013', 'tersedia', 'baik'),
(67, 9, 13, 'BRG-009-013', 'tersedia', 'rusak berat'),
(68, 2, 14, 'BRG-002-014', 'tersedia', 'baik'),
(69, 9, 14, 'BRG-009-014', 'tersedia', 'rusak berat'),
(70, 2, 15, 'BRG-002-015', 'tersedia', 'baik'),
(71, 9, 15, 'BRG-009-015', 'tersedia', 'rusak berat'),
(72, 9, 16, 'BRG-009-016', 'tersedia', 'rusak berat'),
(73, 9, 17, 'BRG-009-017', 'tersedia', 'rusak berat'),
(74, 9, 18, 'BRG-009-018', 'tersedia', 'rusak berat'),
(75, 9, 19, 'BRG-009-019', 'tersedia', 'rusak berat'),
(76, 9, 20, 'BRG-009-020', 'tersedia', 'rusak berat'),
(77, 9, 21, 'BRG-009-021', 'tersedia', 'rusak berat'),
(78, 9, 22, 'BRG-009-022', 'tersedia', 'rusak berat'),
(79, 9, 23, 'BRG-009-023', 'tersedia', 'rusak berat');

-- --------------------------------------------------------

--
-- Table structure for table `users`
--

CREATE TABLE `users` (
  `id_user` int(11) NOT NULL,
  `nama_lengkap` varchar(100) NOT NULL,
  `username` varchar(50) NOT NULL,
  `password` varchar(255) NOT NULL,
  `role` enum('admin','petugas','peminjam') NOT NULL DEFAULT 'peminjam',
  `no_telp` varchar(15) DEFAULT NULL,
  `status` enum('aktif','nonaktif') NOT NULL DEFAULT 'aktif',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `users`
--

INSERT INTO `users` (`id_user`, `nama_lengkap`, `username`, `password`, `role`, `no_telp`, `status`, `created_at`) VALUES
(1, 'Administrator', 'admin', '$2y$10$KvYRRvIkUp1Ap2EKP2CjC.ZaVZ/T9H744qyV2JXAbXBcITPamdBGu', 'admin', '081200000001', 'aktif', '2026-12-07 03:37:30'),
(2, 'Budi Petugas', 'petugas1', '$2y$10$Ygkh4EYBBUyj19TOMMqlke53un20iNMMra2/H6sNPtjw7E.Z05QR.', 'petugas', '081200000002', 'aktif', '2026-12-07 03:37:30'),
(3, 'Siti Aminah', 'siswa1', 'ca82d8a67832679fdc39c9156f087e31236b833ee7371eb3d6e081aeb90016c9', 'peminjam', '081200000003', 'aktif', '2026-12-07 03:37:30'),
(4, 'Andi Pratama', 'siswa2', '$2y$10$Uh51VTF6Mzta.W8VAt8RwudZy45W5CcS1WWYblaPSwLk6.UyhhsMW', 'peminjam', '081200000004', 'aktif', '2026-12-07 03:37:30'),
(5, 'budi', 'Budi01', '$2y$10$dWfKRWOIlc39DpODjETzO...5fYgoBKDvkIBoU9YEWNsek9GtY43e', 'petugas', '0832143124', 'aktif', '2026-12-07 05:40:14'),
(6, 'neo', 'Danara', '$2y$10$x99iXA/rbi3PuQV1IlPlHeigo3kA0tk5mSqXocR8mFuWyYuq3Mzrq', 'peminjam', '0832143124324', 'aktif', '2026-12-09 02:35:16');

--
-- Indexes for dumped tables
--

--
-- Indexes for table `barang`
--
ALTER TABLE `barang`
  ADD PRIMARY KEY (`id_barang`),
  ADD UNIQUE KEY `kode_barang` (`kode_barang`),
  ADD KEY `fk_barang_kategori` (`id_kategori`),
  ADD KEY `idx_barang_nama_barang` (`nama_barang`);

--
-- Indexes for table `kategori`
--
ALTER TABLE `kategori`
  ADD PRIMARY KEY (`id_kategori`),
  ADD UNIQUE KEY `nama_kategori` (`nama_kategori`);

--
-- Indexes for table `log_aktivitas`
--
ALTER TABLE `log_aktivitas`
  ADD PRIMARY KEY (`id_log`),
  ADD KEY `fk_log_user` (`id_user`),
  ADD KEY `idx_log_waktu` (`waktu`);

--
-- Indexes for table `peminjaman`
--
ALTER TABLE `peminjaman`
  ADD PRIMARY KEY (`id_peminjaman`),
  ADD KEY `fk_peminjaman_user` (`id_user`),
  ADD KEY `fk_peminjaman_barang` (`id_barang`),
  ADD KEY `fk_peminjaman_petugas` (`id_petugas`),
  ADD KEY `idx_peminjaman_status` (`status`);

--
-- Indexes for table `pengembalian`
--
ALTER TABLE `pengembalian`
  ADD PRIMARY KEY (`id_pengembalian`),
  ADD UNIQUE KEY `id_peminjaman` (`id_peminjaman`),
  ADD KEY `fk_pengembalian_petugas` (`id_petugas`);

--
-- Indexes for table `unit_barang`
--
ALTER TABLE `unit_barang`
  ADD PRIMARY KEY (`id_unit`),
  ADD UNIQUE KEY `uq_unit_kode` (`kode_unit`),
  ADD UNIQUE KEY `uq_unit_nomor` (`id_barang`,`nomor_unit`);

--
-- Indexes for table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id_user`),
  ADD UNIQUE KEY `username` (`username`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `barang`
--
ALTER TABLE `barang`
  MODIFY `id_barang` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=10;

--
-- AUTO_INCREMENT for table `kategori`
--
ALTER TABLE `kategori`
  MODIFY `id_kategori` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- AUTO_INCREMENT for table `log_aktivitas`
--
ALTER TABLE `log_aktivitas`
  MODIFY `id_log` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=25;

--
-- AUTO_INCREMENT for table `peminjaman`
--
ALTER TABLE `peminjaman`
  MODIFY `id_peminjaman` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=11;

--
-- AUTO_INCREMENT for table `pengembalian`
--
ALTER TABLE `pengembalian`
  MODIFY `id_pengembalian` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- AUTO_INCREMENT for table `unit_barang`
--
ALTER TABLE `unit_barang`
  MODIFY `id_unit` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=80;

--
-- AUTO_INCREMENT for table `users`
--
ALTER TABLE `users`
  MODIFY `id_user` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=7;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `barang`
--
ALTER TABLE `barang`
  ADD CONSTRAINT `fk_barang_kategori` FOREIGN KEY (`id_kategori`) REFERENCES `kategori` (`id_kategori`) ON UPDATE CASCADE;

--
-- Constraints for table `log_aktivitas`
--
ALTER TABLE `log_aktivitas`
  ADD CONSTRAINT `fk_log_user` FOREIGN KEY (`id_user`) REFERENCES `users` (`id_user`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Constraints for table `peminjaman`
--
ALTER TABLE `peminjaman`
  ADD CONSTRAINT `fk_peminjaman_barang` FOREIGN KEY (`id_barang`) REFERENCES `barang` (`id_barang`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_peminjaman_petugas` FOREIGN KEY (`id_petugas`) REFERENCES `users` (`id_user`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_peminjaman_user` FOREIGN KEY (`id_user`) REFERENCES `users` (`id_user`) ON UPDATE CASCADE;

--
-- Constraints for table `pengembalian`
--
ALTER TABLE `pengembalian`
  ADD CONSTRAINT `fk_pengembalian_peminjaman` FOREIGN KEY (`id_peminjaman`) REFERENCES `peminjaman` (`id_peminjaman`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_pengembalian_petugas` FOREIGN KEY (`id_petugas`) REFERENCES `users` (`id_user`) ON UPDATE CASCADE;

--
-- Constraints for table `unit_barang`
--
ALTER TABLE `unit_barang`
  ADD CONSTRAINT `fk_unit_barang` FOREIGN KEY (`id_barang`) REFERENCES `barang` (`id_barang`) ON DELETE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
