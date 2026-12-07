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
    setTeks('kDitolak', d.peminjaman.ditolak);
    setTeks('kDikembalikan', d.peminjaman.dikembalikan);
    setTeks('kTerlambat', d.sedang_terlambat);
    setTeks('kDenda', rupiah(d.total_denda));
    setTeks('bJenis', d.barang.jenis_barang);
    setTeks('bStok', d.barang.total_stok);
    setTeks('bHabis', d.barang.stok_habis);
    setTeks('aAdmin', d.akun_aktif.admin);
    setTeks('aPetugas', d.akun_aktif.petugas);
    setTeks('aPeminjam', d.akun_aktif.peminjam);
  } else {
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