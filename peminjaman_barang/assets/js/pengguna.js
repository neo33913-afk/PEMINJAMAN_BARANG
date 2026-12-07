var editId = null;

async function muat() {
  var q = new URLSearchParams({ per_page: '100' });
  if (nilai('cariQ').trim()) q.set('q', nilai('cariQ').trim());
  if (nilai('cariRole')) q.set('role', nilai('cariRole'));
  var r = await api('GET', 'users.php?' + q.toString());
  var tb = document.getElementById('tbody');
  tb.replaceChildren();
  if (r.status !== 200) { notif(pesanApi(r), false); return; }

  var d = r.json.data;
  d.items.forEach(function (u) {
    var tr = el('tr');
    [u.id_user, u.nama_lengkap, u.username, u.role, u.no_telp || '-'].forEach(function (v) { tr.appendChild(el('td', v)); });
    var tdS = el('td');
    tdS.appendChild(el('span', u.status, 'badge ' + (u.status === 'aktif' ? 'bg-success' : 'bg-secondary')));
    tr.appendChild(tdS);

    var aksi = el('td');
    aksi.appendChild(tombol('Edit', 'btn-outline-primary', function () { formUbah(u); }));
    aksi.appendChild(tombol(u.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan', 'btn-outline-warning', function () {
      aksiApi('PATCH', 'users.php?id=' + u.id_user + '&aksi=status', { status: u.status === 'aktif' ? 'nonaktif' : 'aktif' }, muat);
    }));
    aksi.appendChild(tombol('Reset PW', 'btn-outline-secondary', function () {
      var pw = prompt('Password baru untuk ' + u.username + ' (minimal 6 karakter):');
      if (pw) aksiApi('PATCH', 'users.php?id=' + u.id_user + '&aksi=password', { password_baru: pw }, muat);
    }));
    aksi.appendChild(tombol('Hapus', 'btn-outline-danger', function () {
      if (confirm('Hapus pengguna ' + u.username + '?')) aksiApi('DELETE', 'users.php?id=' + u.id_user, null, muat);
    }));
    tr.appendChild(aksi);
    tb.appendChild(tr);
  });
  setTeks('info', 'Menampilkan ' + d.items.length + ' dari ' + d.paginasi.total + ' pengguna.');
}

function formTambah() {
  editId = null;
  ['fNama', 'fUser', 'fPass', 'fTelp'].forEach(function (id) { document.getElementById(id).value = ''; });
  document.getElementById('fRole').value = 'peminjam';
  document.getElementById('fStatus').value = 'aktif';
  document.getElementById('gPass').classList.remove('d-none');
  document.getElementById('gStatus').classList.remove('d-none');
  bukaModal('Tambah pengguna');
}

function formUbah(u) {
  editId = u.id_user;
  document.getElementById('fNama').value = u.nama_lengkap;
  document.getElementById('fUser').value = u.username;
  document.getElementById('fRole').value = u.role;
  document.getElementById('fTelp').value = u.no_telp || '';
  document.getElementById('gPass').classList.add('d-none');     // password diubah lewat Reset PW
  document.getElementById('gStatus').classList.add('d-none');   // status diubah lewat tombol
  bukaModal('Ubah pengguna');
}

function simpan() {
  var body = {
    nama_lengkap: nilai('fNama'), username: nilai('fUser'),
    role: nilai('fRole'), no_telp: nilai('fTelp')
  };
  if (editId === null) {
    body.password = nilai('fPass');
    body.status = nilai('fStatus');
    simpanForm('POST', 'users.php', body, muat);
  } else {
    simpanForm('PUT', 'users.php?id=' + editId, body, muat);
  }
}

(async function () {
  var user = await wajibRole('admin');
  if (!user) return;
  setTeks('namaUser', user.nama_lengkap + ' (' + user.role + ')');
  document.getElementById('btnTambah').addEventListener('click', formTambah);
  document.getElementById('btnSimpan').addEventListener('click', simpan);
  document.getElementById('btnCari').addEventListener('click', muat);
  document.getElementById('cariQ').addEventListener('keydown', function (e) { if (e.key === 'Enter') muat(); });
  muat();
})();