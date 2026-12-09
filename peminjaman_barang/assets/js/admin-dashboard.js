function tampilError(teks) {
  var p = document.getElementById('pesan');
  p.textContent = teks;
  p.classList.remove('d-none');
}

function isiTabel(idTbody, baris, jumlahKolom, pesanKosong) {
  var tb = document.getElementById(idTbody);
  tb.replaceChildren();
  if (baris.length === 0) {
    var tr = el('tr');
    var td = el('td', pesanKosong, 'text-center text-muted');
    td.colSpan = jumlahKolom;
    tr.appendChild(td);
    tb.appendChild(tr);
    return;
  }
  baris.forEach(function (kolom) {
    var tr = el('tr');
    kolom.forEach(function (isi) { tr.appendChild(el('td', isi)); });
    tb.appendChild(tr);
  });
}

(async function () {
  var user = await wajibRole('admin');
  if (!user) return;
  setTeks('namaUser', user.nama_lengkap + ' (' + user.role + ')');
  setTeks('heroSub', 'Halo, ' + user.nama_lengkap + '. Ini ringkasan peminjaman, stok, dan akun.');

  var hasil = await Promise.all([
    api('GET', 'dashboard.php'),
    api('GET', 'laporan.php?jenis=keterlambatan'),
    api('GET', 'log_aktivitas.php?per_page=8')
  ]);
  var dash = hasil[0], telat = hasil[1], log = hasil[2];

  if (dash.status === 200) {
    var d = dash.json.data;
    setTeks('kMenunggu', d.peminjaman.menunggu);
    setTeks('kDisetujui', d.peminjaman.disetujui);
    setTeks('kTerlambat', d.sedang_terlambat);
    setTeks('kMinta', d.minta_kembali);
    setTeks('kDenda', rupiah(d.total_denda));
    setTeks('bJenis', d.barang.jenis_barang);
    setTeks('bStok', d.barang.total_stok);
    setTeks('bHabis', d.barang.stok_habis);
    ['kMenunggu', 'kMinta', 'kDisetujui', 'kTerlambat', 'kDenda', 'bJenis', 'bStok', 'bHabis'].forEach(function (id) { naikkanAngka(id); });
    buatDonat('donatStatus', [
      { label: 'Menunggu', nilai: d.peminjaman.menunggu, warna: '#f59e0b' },
      { label: 'Sedang dipinjam', nilai: d.peminjaman.disetujui, warna: '#0e7c86' },
      { label: 'Dikembalikan', nilai: d.peminjaman.dikembalikan, warna: '#22c55e' },
      { label: 'Ditolak', nilai: d.peminjaman.ditolak, warna: '#94a3b8' }
    ], { judul: 'Status peminjaman', labelTotal: 'peminjaman' });
    buatDonat('donatAkun', [
      { label: 'Admin', nilai: d.akun_aktif.admin, warna: '#0e7c86' },
      { label: 'Petugas', nilai: d.akun_aktif.petugas, warna: '#6366f1' },
      { label: 'Peminjam', nilai: d.akun_aktif.peminjam, warna: '#38bdf8' }
    ], { judul: 'Akun aktif', labelTotal: 'akun aktif' });  } else {
    tampilError(dash.json.message || 'Gagal memuat ringkasan.');
  }

  if (telat.status === 200) {
    isiTabel('tbTerlambat', telat.json.data.items.map(function (r) {
      return [r.id_peminjaman, r.peminjam, r.nama_barang, r.jumlah, r.hari_terlambat + ' hari', rupiah(r.denda_sementara)];
    }), 6, 'Tidak ada yang terlambat.');
  } else {
    tampilError(telat.json.message || 'Gagal memuat laporan keterlambatan.');
  }

  if (log.status === 200) {
    isiTabel('tbLog', log.json.data.items.map(function (r) {
      return [r.waktu, r.nama_lengkap || '-', r.aktivitas, r.keterangan || ''];
    }), 4, 'Belum ada aktivitas.');
  } else {
    tampilError(log.json.message || 'Gagal memuat log aktivitas.');
  }
})();