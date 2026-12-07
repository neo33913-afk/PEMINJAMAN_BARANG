var editId = null;

async function muat() {
  var r = await api('GET', 'kategori.php');
  var tb = document.getElementById('tbody');
  tb.replaceChildren();
  if (r.status !== 200) { notif(pesanApi(r), false); return; }

  var items = r.json.data;
  items.forEach(function (k) {
    var tr = el('tr');
    [k.id_kategori, k.nama_kategori, k.deskripsi || '-', k.jumlah_barang].forEach(function (v) { tr.appendChild(el('td', v)); });
    var aksi = el('td');
    aksi.appendChild(tombol('Edit', 'btn-outline-primary', function () { formUbah(k); }));
    aksi.appendChild(tombol('Hapus', 'btn-outline-danger', function () {
      if (confirm('Hapus kategori ' + k.nama_kategori + '?')) aksiApi('DELETE', 'kategori.php?id=' + k.id_kategori, null, muat);
    }));
    tr.appendChild(aksi);
    tb.appendChild(tr);
  });
  setTeks('info', items.length + ' kategori.');
}

function formTambah() {
  editId = null;
  document.getElementById('fNama').value = '';
  document.getElementById('fDesk').value = '';
  bukaModal('Tambah kategori');
}

function formUbah(k) {
  editId = k.id_kategori;
  document.getElementById('fNama').value = k.nama_kategori;
  document.getElementById('fDesk').value = k.deskripsi || '';
  bukaModal('Ubah kategori');
}

function simpan() {
  var body = { nama_kategori: nilai('fNama'), deskripsi: nilai('fDesk') };
  if (editId === null) simpanForm('POST', 'kategori.php', body, muat);
  else simpanForm('PUT', 'kategori.php?id=' + editId, body, muat);
}

(async function () {
  var user = await wajibRole('admin');
  if (!user) return;
  setTeks('namaUser', user.nama_lengkap + ' (' + user.role + ')');
  document.getElementById('btnTambah').addEventListener('click', formTambah);
  document.getElementById('btnSimpan').addEventListener('click', simpan);
  muat();
})();