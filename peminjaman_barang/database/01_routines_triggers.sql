USE `db_peminjaman_barang`;

DROP TRIGGER IF EXISTS trg_alat_bu_cek_stok;
DROP TRIGGER IF EXISTS trg_peminjaman_ai_log;
DROP TRIGGER IF EXISTS trg_peminjaman_au_log;
DROP TRIGGER IF EXISTS trg_pengembalian_ai;
DROP PROCEDURE IF EXISTS sp_ajukan_peminjaman;
DROP PROCEDURE IF EXISTS sp_setujui_peminjaman;
DROP PROCEDURE IF EXISTS sp_tolak_peminjaman;
DROP PROCEDURE IF EXISTS sp_proses_pengembalian;
DROP FUNCTION IF EXISTS fn_hitung_denda;
DROP FUNCTION IF EXISTS fn_pinjam_aktif;

DELIMITER $$

-- ===================== FUNCTION =====================

CREATE FUNCTION fn_hitung_denda(p_rencana DATE, p_kembali DATE, p_jumlah INT)
RETURNS DECIMAL(10,2)
DETERMINISTIC
BEGIN
    DECLARE v_hari INT;
    SET v_hari = DATEDIFF(p_kembali, p_rencana);
    IF v_hari > 0 THEN
        RETURN v_hari * p_jumlah * 2000;
    END IF;
    RETURN 0;
END$$

CREATE FUNCTION fn_pinjam_aktif(p_id_user INT)
RETURNS INT
READS SQL DATA
BEGIN
    DECLARE v_total INT;
    SELECT COUNT(*) INTO v_total
    FROM peminjaman
    WHERE id_user = p_id_user AND status IN ('menunggu', 'disetujui');
    RETURN v_total;
END$$

-- ===================== TRIGGER =====================

CREATE TRIGGER trg_alat_bu_cek_stok
BEFORE UPDATE ON barang
FOR EACH ROW
BEGIN
    IF NEW.stok < 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Stok alat tidak boleh negatif';
    END IF;
END$$

CREATE TRIGGER trg_peminjaman_ai_log
AFTER INSERT ON peminjaman
FOR EACH ROW
BEGIN
    INSERT INTO log_aktivitas (id_user, aktivitas, keterangan)
    VALUES (NEW.id_user, 'PENGAJUAN PEMINJAMAN',
            CONCAT('ID peminjaman: ', NEW.id_peminjaman, ', id barang: ', NEW.id_barang, ', jumlah: ', NEW.jumlah));
END$$

CREATE TRIGGER trg_peminjaman_au_log
AFTER UPDATE ON peminjaman
FOR EACH ROW
BEGIN
    IF OLD.status <> NEW.status THEN
        INSERT INTO log_aktivitas (id_user, aktivitas, keterangan)
        VALUES (COALESCE(NEW.id_petugas, NEW.id_user),
                CONCAT('STATUS ', UPPER(NEW.status)),
                CONCAT('Peminjaman ID ', NEW.id_peminjaman, ': status berubah dari ', OLD.status, ' menjadi ', NEW.status));
    END IF;
END$$

CREATE TRIGGER trg_pengembalian_ai
AFTER INSERT ON pengembalian
FOR EACH ROW
BEGIN
    DECLARE v_id_barang INT;
    DECLARE v_jumlah INT;

    SELECT id_barang, jumlah INTO v_id_barang, v_jumlah
    FROM peminjaman WHERE id_peminjaman = NEW.id_peminjaman;

    UPDATE barang SET stok = stok + v_jumlah WHERE id_barang = v_id_barang;
    UPDATE peminjaman SET status = 'dikembalikan' WHERE id_peminjaman = NEW.id_peminjaman;
END$$

-- ===================== PROCEDURE =====================

CREATE PROCEDURE sp_ajukan_peminjaman(
    IN p_id_user INT, IN p_id_barang INT, IN p_jumlah INT,
    IN p_tgl_pinjam DATE, IN p_tgl_kembali DATE)
BEGIN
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

CREATE PROCEDURE sp_setujui_peminjaman(IN p_id_peminjaman INT, IN p_id_petugas INT)
proc: BEGIN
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

CREATE PROCEDURE sp_tolak_peminjaman(
    IN p_id_peminjaman INT, IN p_id_petugas INT, IN p_catatan VARCHAR(255))
proc: BEGIN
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

CREATE PROCEDURE sp_proses_pengembalian(
    IN p_id_peminjaman INT, IN p_id_petugas INT, IN p_tgl_kembali DATE, IN p_kondisi VARCHAR(20))
proc: BEGIN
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

DELIMITER ;