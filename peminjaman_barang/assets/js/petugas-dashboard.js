function tampilError(teks) {
  var p = document.getElementById('pesan');
  p.textContent = teks;
  p.classList.remove('d-none');
}

function isiTabel(idTbody, baris, jumlahKolom, pesanKosong) {
  var tb = document.getElementById(idTbody);
  tb.replaceChildren();
  if (baris.length === 0) {
    var tr = el('tr'), td = el('td', pesanKosong, 'text-center text-muted py-3');
    td.colSpan = jumlahKolom;
    tr.appendChild(td); tb.appendChild(tr);
    return;
  }
  baris.forEach(function (kolom) {
    var tr = el('tr');
    kolom.forEach(function (isi) { tr.appendChild(el('td', isi)); });
    tb.appendChild(tr);
  });
}

(async function () {
  var user = await wajibRole('petugas');
  if (!user) return;
  setTeks('namaUser', user.nama_lengkap + ' (' + user.role + ')');
  setTeks('heroSub', 'Halo, ' + user.nama_lengkap + '. Ini yang perlu kamu tangani hari ini.');

  var h = await Promise.all([
    api('GET', 'dashboard.php'),
    api('GET', 'peminjaman.php?status=menunggu&per_page=8'),
    api('GET', 'laporan.php?jenis=keterlambatan')
  ]);

  if (h[0].status === 200) {
    var d = h[0].json.data;
    setTeks('kMenunggu', d.peminjaman.menunggu);
    setTeks('kDisetujui', d.peminjaman.disetujui);
    setTeks('kTerlambat', d.sedang_terlambat);
    setTeks('kMinta', d.minta_kembali);
    setTeks('bHabis', d.barang.stok_habis);
    setTeks('bJenis', d.barang.jenis_barang);
    ['kMenunggu', 'kMinta', 'kDisetujui', 'kTerlambat', 'bHabis'].forEach(function (id) { naikkanAngka(id); });
    // Kartu yang butuh tindakan berdenyut supaya cepat terlihat
    if (d.peminjaman.menunggu > 0) document.getElementById('kartuMenunggu').classList.add('kpi-denyut');
    if (d.minta_kembali > 0) document.getElementById('kartuMinta').classList.add('kpi-denyut');
    buatDonat('donatStatus', [
      { label: 'Menunggu', nilai: d.peminjaman.menunggu, warna: '#f59e0b' },
      { label: 'Sedang dipinjam', nilai: d.peminjaman.disetujui, warna: '#4f46e5' },
      { label: 'Dikembalikan', nilai: d.peminjaman.dikembalikan, warna: '#22c55e' },
      { label: 'Ditolak', nilai: d.peminjaman.ditolak, warna: '#94a3b8' }
    ], { judul: 'Status peminjaman', labelTotal: 'peminjaman' });
    buatDonat('donatWaktu', [
      { label: 'Masih dalam tenggat', nilai: Math.max(d.peminjaman.disetujui - d.sedang_terlambat, 0), warna: '#22c55e' },
      { label: 'Terlambat', nilai: d.sedang_terlambat, warna: '#ef4444' }
    ], { judul: 'Ketepatan waktu', labelTotal: 'sedang dipinjam' });
  } else tampilError(h[0].json.message || 'Gagal memuat ringkasan.');

  if (h[1].status === 200) {
    isiTabel('tbMenunggu', h[1].json.data.items.map(function (r) {
      return [r.id_peminjaman, r.peminjam, r.kode_barang + ' - ' + r.nama_barang, r.jumlah, r.tgl_pinjam];
    }), 5, 'Tidak ada pengajuan yang menunggu.');
  } else tampilError(h[1].json.message || 'Gagal memuat pengajuan.');

  if (h[2].status === 200) {
    isiTabel('tbTerlambat', h[2].json.data.items.map(function (r) {
      return [r.id_peminjaman, r.peminjam, r.no_telp || '-', r.nama_barang, r.hari_terlambat + ' hari', rupiah(r.denda_sementara)];
    }), 6, 'Tidak ada yang terlambat.');
  } else tampilError(h[2].json.message || 'Gagal memuat keterlambatan.');
})();