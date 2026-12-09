# Mengembalikan database ke kondisi bersih: drop, buat ulang, import dump soal, lalu pasang routine dan trigger.
$mysql = 'c:\neo123\xampp\mysql\bin\mysql.exe'
$dump  = Join-Path $PSScriptRoot 'db_peminjaman_barang.sql'
$rutin = Join-Path $PSScriptRoot '01_routines_triggers.sql'

if (-not (Test-Path $dump))  { Write-Host "File tidak ada: $dump"  -ForegroundColor Red; exit 1 }
if (-not (Test-Path $rutin)) { Write-Host "File tidak ada: $rutin" -ForegroundColor Red; exit 1 }

& $mysql -u root -e "DROP DATABASE IF EXISTS db_peminjaman_barang; CREATE DATABASE db_peminjaman_barang CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;"
if ($LASTEXITCODE -ne 0) { Write-Host 'Gagal membuat database (MySQL sudah Start?)' -ForegroundColor Red; exit 1 }

cmd /c "$mysql -u root --default-character-set=utf8mb4 db_peminjaman_barang < $dump"
if ($LASTEXITCODE -ne 0) { Write-Host 'Gagal import dump' -ForegroundColor Red; exit 1 }

cmd /c "$mysql -u root --default-character-set=utf8mb4 db_peminjaman_barang < $rutin"
if ($LASTEXITCODE -ne 0) { Write-Host 'Gagal import routine/trigger' -ForegroundColor Red; exit 1 }

Write-Host "`n=== VERIFIKASI ===" -ForegroundColor Cyan
& $mysql -u root db_peminjaman_barang -e "SELECT ROUTINE_TYPE, ROUTINE_NAME FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA='db_peminjaman_barang' ORDER BY 1,2; SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA='db_peminjaman_barang' ORDER BY 1; SELECT fn_hitung_denda('2026-03-10','2026-03-15',3) AS denda_telat, fn_hitung_denda('2026-03-10','2026-03-08',3) AS denda_tepat;"