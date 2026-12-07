var editId = null;

function isiPilihanKategori(idSelect, items, semua) {
  var s = document.getElementById(idSelect);
  s.replaceChildren();
  if (semua) {
    var o0 = el('option', 'Semua kategori');
    o0.value = '';
    s.appendChild(o0);
  }
  items.forEach(function (k) {
    var o = el('option', k.nama_kategori);
    o.value = k.id_kategori;
    s.appendChild(o);
  });
}

async function muatKategori() {
  var r = await api('GET', 'kategori.php');
  if (r.status === 200) {
    isiPilihanKategori('cariKat', r.json.data, true);
    isiPilihanKategori('fKat', r.json.data, false);
  }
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

  var d = r.json.data;
  d.items.forEach(function (b) {
    var tr = el('tr');
    [b.id_barang, b.kode_barang, b.nama_barang, b.nama_kategori].forEach(function (v) { tr.appendChild(el('td', v)); });
    var tdStok = el('td');
    tdStok.appendChild(el('span', b.stok, 'badge ' + (b.stok > 0 ? 'bg-success' : 'bg-danger')));
    tr.appendChild(tdStok);
    tr.appendChild(el('td', b.kondisi));

    var aksi = el('td');
    aksi.appendChild(tombol('Edit', 'btn-outline-primary', function () { formUbah(b); }));
    aksi.appendChild(tombol('Hapus', 'btn-outline-danger', function () {
      if (confirm('Hapus barang ' + b.nama_barang + '?')) aksiApi('DELETE', 'barang.php?id=' + b.id_barang, null, muat);
    }));
    tr.appendChild(aksi);
    tb.appendChild(tr);
  });
  setTeks('info', 'Menampilkan ' + d.items.length + ' dari ' + d.paginasi.total + ' barang.');
}

function formTambah() {
  editId = null;
  ['fKode', 'fNama', 'fKet'].forEach(function (id) { document.getElementById(id).value = ''; });
  document.getElementById('fStok').value = '0';
  document.getElementById('fKondisi').value = 'baik';
  bukaModal('Tambah barang');
}

function formUbah(b) {
  editId = b.id_barang;
  document.getElementById('fKat').value = b.id_kategori;
  document.getElementById('fKode').value = b.kode_barang;
  document.getElementById('fNama').value = b.nama_barang;
  document.getElementById('fStok').value = b.stok;
  document.getElementById('fKondisi').value = b.kondisi;
  document.getElementById('fKet').value = b.keterangan || '';
  bukaModal('Ubah barang');
}

function simpan() {
  var stokTeks = nilai('fStok').trim();
  var body = {
    id_kategori: parseInt(nilai('fKat'), 10),
    kode_barang: nilai('fKode'),
    nama_barang: nilai('fNama'),
    stok: stokTeks === '' ? null : Number(stokTeks),
    kondisi: nilai('fKondisi'),
    keterangan: nilai('fKet')
  };
  if (editId === null) simpanForm('POST', 'barang.php', body, muat);
  else simpanForm('PUT', 'barang.php?id=' + editId, body, muat);
}

(async function () {
  var user = await wajibRole('admin');
  if (!user) return;
  setTeks('namaUser', user.nama_lengkap + ' (' + user.role + ')');
  document.getElementById('btnTambah').addEventListener('click', formTambah);
  document.getElementById('btnSimpan').addEventListener('click', simpan);
  document.getElementById('btnCari').addEventListener('click', muat);
  document.getElementById('cariQ').addEventListener('keydown', function (e) { if (e.key === 'Enter') muat(); });
  await muatKategori();
  muat();
})();