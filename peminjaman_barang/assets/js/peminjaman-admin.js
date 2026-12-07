var semua = [];
var dipilih = null;
var WARNA = { menunggu: 'bg-warning text-dark', disetujui: 'bg-primary', ditolak: 'bg-secondary', dikembalikan: 'bg-success' };

function hariIni() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

async function muat() {
  var s = nilai('fStatus');
  var r = await api('GET', 'peminjaman.php?per_page=100' + (s ? '&status=' + encodeURIComponent(s) : ''));
  if (r.status !== 200) { notif(pesanApi(r), false); return; }
  semua = r.json.data.items;
  render();
}

function tersaring() {
  var kata = nilai('cari').trim().toLowerCase();
  if (kata === '') return semua;
  return semua.filter(function (p) {
    return [p.peminjam, p.nama_barang, p.kode_barang].some(function (v) {
      return String(v).toLowerCase().indexOf(kata) !== -1;
    });
  });
}

function ketTerlambat(p) {
  if (p.status === 'dikembalikan') {
    return p.hari_terlambat > 0 ? p.hari_terlambat + ' hari, denda ' + rupiah(p.denda) : 'Tepat waktu';
  }
  if (p.status === 'disetujui' && p.terlambat_hari_ini > 0) return 'Terlambat ' + p.terlambat_hari_ini + ' hari (belum kembali)';
  return '-';
}

function render() {
  var tb = document.getElementById('tbody');
  tb.replaceChildren();
  var daftar = tersaring();
  if (daftar.length === 0) {
    var tr0 = el('tr');
    var td0 = el('td', 'Tidak ada data.', 'text-center text-muted');
    td0.colSpan = 9;
    tr0.appendChild(td0);
    tb.appendChild(tr0);
  }
  daftar.forEach(function (p) {
    var tr = el('tr');
    [p.id_peminjaman, p.peminjam, p.kode_barang + ' - ' + p.nama_barang, p.jumlah, p.tgl_pinjam, p.tgl_kembali_rencana]
      .forEach(function (v) { tr.appendChild(el('td', v)); });
    var tdS = el('td');
    tdS.appendChild(el('span', p.status, 'badge ' + (WARNA[p.status] || 'bg-secondary')));
    tr.appendChild(tdS);
    tr.appendChild(el('td', ketTerlambat(p)));

    var aksi = el('td');
    if (p.status === 'menunggu') {
      aksi.appendChild(tombol('Setujui', 'btn-success', function () {
        if (confirm('Setujui peminjaman #' + p.id_peminjaman + '? Stok akan dikurangi.')) {
          aksiApi('PATCH', 'peminjaman.php?id=' + p.id_peminjaman + '&aksi=setujui', {}, muat);
        }
      }));
      aksi.appendChild(tombol('Tolak', 'btn-outline-danger', function () {
        var c = prompt('Alasan menolak peminjaman #' + p.id_peminjaman + ':');
        if (c && c.trim()) aksiApi('PATCH', 'peminjaman.php?id=' + p.id_peminjaman + '&aksi=tolak', { catatan: c.trim() }, muat);
      }));
    } else if (p.status === 'disetujui') {
      aksi.appendChild(tombol('Terima pengembalian', 'btn-primary', function () { formKembali(p); }));
    } else if (p.status === 'ditolak' && p.catatan) {
      aksi.appendChild(el('span', 'Catatan: ' + p.catatan, 'small text-muted'));
    }
    tr.appendChild(aksi);
    tb.appendChild(tr);
  });
  setTeks('info', 'Menampilkan ' + daftar.length + ' dari ' + semua.length + ' data.');
}

function formKembali(p) {
  dipilih = p;
  setTeks('fInfo', '#' + p.id_peminjaman + ' - ' + p.kode_barang + ' ' + p.nama_barang + ' x' + p.jumlah);
  setTeks('fInfo2', 'Peminjam: ' + p.peminjam + ' | Rencana kembali: ' + p.tgl_kembali_rencana);
  document.getElementById('fKondisi').value = 'baik';
  var t = document.getElementById('fTgl');
  t.value = hariIni();
  t.max = hariIni();
  bukaModal('Terima pengembalian');
}

function simpanKembali() {
  simpanForm('POST', 'pengembalian.php?id_peminjaman=' + dipilih.id_peminjaman,
    { kondisi_kembali: nilai('fKondisi'), tgl_kembali: nilai('fTgl') }, muat);
}

// Scan barcode (scanner USB mengetik kode lalu Enter): tampilkan yang sedang dipinjam, buka form jika tepat satu
async function prosesScan() {
  var uk = await api('GET', 'unit.php?kode=' + encodeURIComponent(nilai('cari').trim())); if (uk.status === 200) document.getElementById('cari').value = uk.json.data.kode_barang; document.getElementById('fStatus').value = 'disetujui';
  await muat();
  var t = tersaring();
  if (t.length === 1) formKembali(t[0]);
  else if (t.length === 0) notif('Tidak ada peminjaman aktif untuk "' + nilai('cari').trim() + '".', false);
  else notif('Ada ' + t.length + ' peminjaman aktif untuk kode ini. Pilih salah satu dari daftar.', true);
}

(async function () {
  var user = await wajibRole('admin');
  if (!user) return;
  setTeks('namaUser', user.nama_lengkap + ' (' + user.role + ')');

  var s = new URLSearchParams(location.search).get('status');
  if (s && ['menunggu', 'disetujui', 'dikembalikan', 'ditolak'].indexOf(s) !== -1) document.getElementById('fStatus').value = s;

  document.getElementById('fStatus').addEventListener('change', muat);
  document.getElementById('btnMuat').addEventListener('click', muat);
  document.getElementById('btnSimpan').addEventListener('click', simpanKembali);
  document.getElementById('cari').addEventListener('input', render);
  document.getElementById('cari').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); prosesScan(); }
  });
  await muat();
  document.getElementById('cari').focus();
})();