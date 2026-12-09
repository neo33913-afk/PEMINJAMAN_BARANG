// Petugas hanya boleh melihat barang (tambah, ubah, hapus khusus admin).
async function muatKategori() {
  var r = await api('GET', 'kategori.php');
  if (r.status !== 200) return;
  var s = document.getElementById('cariKat');
  r.json.data.forEach(function (k) {
    var o = el('option', k.nama_kategori);
    o.value = k.id_kategori;
    s.appendChild(o);
  });
}

async function muat() {
  var q = new URLSearchParams({ per_page: '100' });
  if (nilai('cariQ').trim()) q.set('q', nilai('cariQ').trim());
  if (nilai('cariKat')) q.set('id_kategori', nilai('cariKat'));
  if (nilai('cariKondisi')) q.set('kondisi', nilai('cariKondisi'));
  var r = await api('GET', 'barang.php?' + q.toString());
  var tb = document.getElementById('tbody');
  tb.replaceChildren();
  if (r.status !== 200) { notif(pesanApi(r), false); return; }
  document.getElementById('pesan').className = 'alert d-none';

  var d = r.json.data;
  if (d.items.length === 0) {
    var tr0 = el('tr'), td0 = el('td', 'Barang tidak ditemukan.', 'text-center text-muted py-4');
    td0.colSpan = 6;
    tr0.appendChild(td0); tb.appendChild(tr0);
  }
  d.items.forEach(function (b) {
    var tr = el('tr');
    [b.kode_barang, b.nama_barang, b.nama_kategori].forEach(function (v) { tr.appendChild(el('td', v)); });
    var ts = el('td');
    ts.appendChild(el('span', b.stok, 'badge ' + (b.stok > 0 ? 'bg-success' : 'bg-danger')));
    tr.appendChild(ts);
    tr.appendChild(el('td', b.kondisi));
    tr.appendChild(el('td', b.keterangan || '-', 'text-muted'));
    tb.appendChild(tr);
  });
  setTeks('info', 'Menampilkan ' + d.items.length + ' dari ' + d.paginasi.total + ' barang.');
}

(async function () {
  var user = await wajibRole('petugas');
  if (!user) return;
  setTeks('namaUser', user.nama_lengkap + ' (' + user.role + ')');
  document.getElementById('btnCari').addEventListener('click', muat);
  document.getElementById('cariQ').addEventListener('keydown', function (e) { if (e.key === 'Enter') muat(); });
  await muatKategori();
  muat();
})();