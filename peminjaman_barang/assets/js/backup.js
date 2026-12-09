function fmtUkuran(b) {
  if (b < 1024) return b + ' B';
  if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
  return (b / 1048576).toFixed(2) + ' MB';
}

function setSibuk(v) {
  document.querySelectorAll('.aksi-backup').forEach(function (b) { b.disabled = v; });
}

async function muat() {
  var r = await api('GET', 'backup.php');
  var tb = document.getElementById('tbody');
  tb.replaceChildren();
  if (r.status !== 200) { notif(pesanApi(r), false); return; }
  var items = r.json.data.items;
  if (items.length === 0) {
    var tr0 = el('tr');
    var td0 = el('td', 'Belum ada backup.', 'text-center text-muted');
    td0.colSpan = 4;
    tr0.appendChild(td0);
    tb.appendChild(tr0);
  }
  items.forEach(function (b) {
    var tr = el('tr');
    tr.appendChild(el('td', b.file));
    tr.appendChild(el('td', b.dibuat));
    tr.appendChild(el('td', fmtUkuran(b.ukuran)));

    var aksi = el('td');
    var un = el('a', 'Unduh', 'btn btn-sm btn-outline-primary');
    un.href = '../api/backup.php?aksi=unduh&file=' + encodeURIComponent(b.file);
    aksi.appendChild(un);

    var rs = tombol('Restore', 'btn-warning ms-1', function () {
      kirimRestore('backup.php?aksi=restore', { file: b.file }, 'backup ' + b.file);
    });
    rs.classList.add('aksi-backup');
    aksi.appendChild(rs);

    var hp = tombol('Hapus', 'btn-outline-danger ms-1', function () {
      if (!confirm('Hapus file backup ' + b.file + '?')) return;
      hapus(b.file);
    });
    hp.classList.add('aksi-backup');
    aksi.appendChild(hp);

    tr.appendChild(aksi);
    tb.appendChild(tr);
  });
  setTeks('info', items.length + ' file backup.');
}

async function buat() {
  setSibuk(true);
  var r = await api('POST', 'backup.php?aksi=buat', {});
  setSibuk(false);
  if (r.status === 201 || r.status === 200) notif('Backup dibuat: ' + r.json.data.file, true);
  else notif(pesanApi(r), false);
  muat();
}

async function hapus(nama) {
  var r = await api('POST', 'backup.php?aksi=hapus', { file: nama });
  if (r.status === 200) notif('Backup dihapus.', true);
  else notif(pesanApi(r), false);
  muat();
}

async function kirimRestore(url, body, label) {
  var k = prompt('PERINGATAN: seluruh data saat ini akan DIGANTI dengan isi ' + label + '.\n'
    + 'Cadangan otomatis dibuat dulu sebelum restore.\n\nKetik RESTORE untuk melanjutkan:');
  if (k === null) return false;
  if (k.trim() !== 'RESTORE') { notif('Dibatalkan: kata konfirmasi tidak cocok.', false); return false; }

  body.konfirmasi = 'RESTORE';
  setSibuk(true);
  notif('Restore berjalan, jangan tutup halaman ini...', true);
  var r = await api('POST', url, body);
  setSibuk(false);
  if (r.status === 200) {
    notif('Restore berhasil. Cadangan data sebelumnya: ' + r.json.data.pre_backup
      + '. Jika diminta login, masuk ulang (akun bisa berubah mengikuti isi backup).', true);
  } else {
    notif(pesanApi(r), false);
  }
  muat();
  return true;
}

(async function () {
  var user = await wajibRole('admin');
  if (!user) return;
  setTeks('namaUser', user.nama_lengkap + ' (' + user.role + ')');

  document.getElementById('btnBuat').addEventListener('click', buat);

  document.getElementById('fileRestore').addEventListener('change', function (e) {
    var input = e.target;
    var f = input.files[0];
    if (!f) return;
    if (!/\.sql$/i.test(f.name)) { notif('File harus berformat .sql.', false); input.value = ''; return; }
    if (f.size > 8 * 1024 * 1024) { notif('Ukuran file maksimal 8 MB untuk unggahan. Letakkan file di storage/backup untuk file lebih besar.', false); input.value = ''; return; }
    var fr = new FileReader();
    fr.onload = async function () {
      await kirimRestore('backup.php?aksi=restore_unggah', { isi: fr.result }, 'file "' + f.name + '"');
      input.value = '';
    };
    fr.readAsText(f);
  });

  await muat();
})();