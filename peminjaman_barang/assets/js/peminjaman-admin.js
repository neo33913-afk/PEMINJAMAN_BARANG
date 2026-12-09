var semua = [];
var dipilih = null;
var tarif = { rusak_ringan: 0, rusak_berat: 0 };
var WARNA = { menunggu: 'bg-warning text-dark', disetujui: 'bg-primary', ditolak: 'bg-secondary', dikembalikan: 'bg-success' };

function hariIni() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

async function muat() {
  var s = nilai('fStatus');
  if (s === 'minta_kembali') s = 'disetujui';   // disaring di sisi klien
  var r = await api('GET', 'peminjaman.php?per_page=100' + (s ? '&status=' + encodeURIComponent(s) : ''));
  if (r.status !== 200) { notif(pesanApi(r), false); return; }
  semua = r.json.data.items;
  render();
}

function tersaring() {
  var kata = nilai('cari').trim().toLowerCase();
  var dasar = nilai('fStatus') === 'minta_kembali'
    ? semua.filter(function (p) { return p.minta_kembali === 1; }) : semua;
  if (kata === '') return dasar;
  return dasar.filter(function (p) {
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
    if (p.status === 'disetujui' && p.minta_kembali === 1) tdS.appendChild(el('span', 'minta dikembalikan', 'badge bg-info text-dark ms-1'));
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
      if (p.minta_kembali === 1) {
        aksi.appendChild(tombol('Setujui pengembalian', 'btn-success', function () { formKembali(p); }));
        aksi.appendChild(tombol('Tolak', 'btn-outline-danger', function () {
          var c = prompt('Alasan menolak pengajuan pengembalian #' + p.id_peminjaman + ':');
          if (c && c.trim()) aksiApi('PATCH', 'peminjaman.php?id=' + p.id_peminjaman + '&aksi=tolak_kembali', { catatan: c.trim() }, muat);
        }));
      } else {
        aksi.appendChild(tombol('Terima pengembalian', 'btn-primary', function () { formKembali(p); }));
      }
    } else if (p.status === 'ditolak' && p.catatan) {
      aksi.appendChild(el('span', 'Catatan: ' + p.catatan, 'small text-muted'));
    }

    // Cetak ulang struk (tersedia di semua baris)
    aksi.appendChild(tombol('Struk', 'btn-outline-secondary ms-1', function () {
      if (p.status === 'dikembalikan') cetakPengembalian(p.id_peminjaman);
      else cetakStruk(strukDariPeminjaman(p, p.status === 'menunggu' ? 'PENGAJUAN' : 'PEMINJAMAN'));
    }));

    tr.appendChild(aksi);
    tb.appendChild(tr);
  });
  setTeks('info', 'Menampilkan ' + daftar.length + ' dari ' + semua.length + ' data.');
}

// ---------- Form pengembalian: jumlah per kondisi ----------
function angkaInput(id) {
  var v = parseInt(document.getElementById(id).value, 10);
  return isNaN(v) || v < 0 ? 0 : v;
}

function buatBlokUnit() {
  if (document.getElementById('blokUnit')) return;
  // Pilihan kondisi tunggal yang lama disembunyikan, diganti isian jumlah per kondisi
  var lama = document.getElementById('fKondisi');
  var wadah = lama.closest('.mb-3') || lama.parentNode;
  wadah.classList.add('d-none');

  var blok = el('div', '', 'mb-3');
  blok.id = 'blokUnit';
  blok.appendChild(el('label', 'Kondisi unit saat dikembalikan', 'form-label'));
  var baris = el('div', '', 'row g-2');
  [['fBaik', 'Baik'], ['fRingan', 'Rusak ringan'], ['fBerat', 'Rusak berat']].forEach(function (x) {
    var kol = el('div', '', 'col-4');
    kol.appendChild(el('div', x[1], 'small text-muted'));
    var inp = document.createElement('input');
    inp.type = 'number'; inp.min = '0'; inp.id = x[0]; inp.value = '0';
    inp.className = 'form-control';
    inp.addEventListener('input', pratinjauDenda);
    kol.appendChild(inp);
    baris.appendChild(kol);
  });
  blok.appendChild(baris);
  var info = el('div', '', 'small mt-2');
  info.id = 'infoUnit';
  blok.appendChild(info);
  wadah.parentNode.insertBefore(blok, wadah.nextSibling);
}

function pratinjauDenda() {
  var jml = dipilih ? dipilih.jumlah : 0;
  var b = angkaInput('fBaik'), r = angkaInput('fRingan'), h = angkaInput('fBerat');
  var sisa = jml - (b + r + h);
  var dR = r * tarif.rusak_ringan, dB = h * tarif.rusak_berat;
  var box = document.getElementById('infoUnit');
  box.replaceChildren();
  box.className = 'small mt-2 ' + (sisa === 0 ? 'text-muted' : 'text-danger');
  box.appendChild(el('div', sisa === 0 ? 'Total unit: ' + jml + ' (sesuai).' : 'Total harus ' + jml + ' unit, selisih ' + sisa + '.'));
  box.appendChild(el('div', 'Denda rusak ringan: ' + r + ' x ' + rupiah(tarif.rusak_ringan) + ' = ' + rupiah(dR)));
  box.appendChild(el('div', 'Denda rusak berat: ' + h + ' x ' + rupiah(tarif.rusak_berat) + ' = ' + rupiah(dB)));
  box.appendChild(el('div', 'Denda kerusakan: ' + rupiah(dR + dB) + ' (denda keterlambatan dihitung terpisah oleh sistem).', 'fw-semibold'));
}

function formKembali(p) {
  dipilih = p;
  buatBlokUnit();
  setTeks('fInfo', '#' + p.id_peminjaman + ' - ' + p.kode_barang + ' ' + p.nama_barang + ' x' + p.jumlah);
  setTeks('fInfo2', 'Peminjam: ' + p.peminjam + ' | Rencana kembali: ' + p.tgl_kembali_rencana);
  document.getElementById('fBaik').value = String(p.jumlah);
  document.getElementById('fRingan').value = '0';
  document.getElementById('fBerat').value = '0';
  ['fBaik', 'fRingan', 'fBerat'].forEach(function (id) { document.getElementById(id).max = String(p.jumlah); });
  var t = document.getElementById('fTgl');
  t.value = hariIni();
  t.max = hariIni();
  pratinjauDenda();
  bukaModal('Terima pengembalian');
}

function simpanKembali() {
  var idPinjam = dipilih.id_peminjaman;
  var b = angkaInput('fBaik'), r = angkaInput('fRingan'), h = angkaInput('fBerat');
  if (b + r + h !== dipilih.jumlah) {
    notif('Total unit harus sama dengan jumlah dipinjam (' + dipilih.jumlah + ').', false);
    return;
  }
  simpanForm('POST', 'pengembalian.php?id_peminjaman=' + idPinjam,
    { jumlah_baik: b, jumlah_rusak_ringan: r, jumlah_rusak_berat: h, tgl_kembali: nilai('fTgl') },
    function () { muat(); cetakPengembalian(idPinjam); });
}

// Scan barcode (scanner USB mengetik kode lalu Enter): tampilkan yang sedang dipinjam, buka form jika tepat satu
async function prosesScan() {
  var uk = await api('GET', 'unit.php?kode=' + encodeURIComponent(nilai('cari').trim()));
  if (uk.status === 200) document.getElementById('cari').value = uk.json.data.kode_barang;
  document.getElementById('fStatus').value = 'disetujui';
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

  var tr = await api('GET', 'pengembalian.php?tarif=1');
  if (tr.status === 200) tarif = tr.json.data;

  var s = new URLSearchParams(location.search).get('status');
  if (s && ['menunggu', 'disetujui', 'minta_kembali', 'dikembalikan', 'ditolak'].indexOf(s) !== -1) document.getElementById('fStatus').value = s;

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