// Petugas/admin meminjamkan barang langsung. Halaman memakai wajibRole('petugas');
// window.ROLE_HALAMAN pada HTML menggantinya menjadi 'admin' di folder admin.
var peminjam = null;
var keranjang = [];      // { id_barang, kode_barang, nama_barang, stok, jumlah, units: [] }
var streamKamera = null;
var timerKamera = null;

function hari(n) {
  var d = new Date();
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// ---------- Peminjam ----------
async function cariPeminjam() {
  var q = nilai('qPeminjam').trim();
  var r = await api('GET', 'peminjam.php' + (q ? '?q=' + encodeURIComponent(q) : ''));
  var box = document.getElementById('daftarPeminjam');
  box.replaceChildren();
  if (r.status !== 200) { notif(pesanApi(r), false); return []; }
  var items = r.json.data.items;
  if (items.length === 0) box.appendChild(el('div', 'Peminjam tidak ditemukan.', 'list-group-item text-muted'));
  items.forEach(function (u) {
    var b = el('button', '', 'list-group-item list-group-item-action d-flex justify-content-between');
    b.type = 'button';
    b.appendChild(el('span', u.nama_lengkap + ' (' + u.username + ')'));
    b.appendChild(el('span', u.pinjam_aktif + '/3 aktif', 'badge ' + (u.pinjam_aktif >= 3 ? 'bg-danger' : 'bg-secondary')));
    b.addEventListener('click', function () { pilihPeminjam(u); });
    box.appendChild(b);
  });
  return items;
}

function pilihPeminjam(u) {
  peminjam = u;
  var t = document.getElementById('peminjamTerpilih');
  t.replaceChildren();
  t.className = u.pinjam_aktif >= 3 ? 'text-danger' : '';
  t.appendChild(el('strong', u.nama_lengkap));
  t.appendChild(document.createTextNode(' (' + u.username + ') - peminjaman aktif: ' + u.pinjam_aktif + ' dari 3'
    + (u.pinjam_aktif >= 3 ? '. Kuota penuh.' : '.')));
  document.getElementById('daftarPeminjam').replaceChildren();
  document.getElementById('scanInput').focus();
}

// ---------- Keranjang ----------
function tambah(info, kodeUnit) {
  if (info.stok <= 0) { notif(info.nama_barang + ' stoknya habis.', false); return; }
  var item = keranjang.filter(function (k) { return k.id_barang === info.id_barang; })[0];
  if (item) {
    if (item.jumlah + 1 > item.stok) { notif('Jumlah melebihi stok ' + item.nama_barang + ' (' + item.stok + ').', false); return; }
    item.jumlah++;
  } else {
    item = { id_barang: info.id_barang, kode_barang: info.kode_barang, nama_barang: info.nama_barang, stok: info.stok, jumlah: 1, units: [] };
    keranjang.push(item);
  }
  if (kodeUnit) item.units.push(kodeUnit);
  document.getElementById('pesan').className = 'alert d-none';
  render();
}

function render() {
  var tb = document.getElementById('tbKeranjang');
  tb.replaceChildren();
  if (keranjang.length === 0) {
    var tr0 = el('tr'), td0 = el('td', 'Belum ada barang. Scan barcode untuk menambah.', 'text-center text-muted py-4');
    td0.colSpan = 6;
    tr0.appendChild(td0); tb.appendChild(tr0);
    return;
  }
  keranjang.forEach(function (k, i) {
    var tr = el('tr');
    tr.appendChild(el('td', k.kode_barang));
    tr.appendChild(el('td', k.nama_barang));
    var tdJ = el('td');
    var inp = document.createElement('input');
    inp.type = 'number'; inp.min = '1'; inp.max = String(k.stok); inp.value = String(k.jumlah);
    inp.className = 'form-control form-control-sm';
    inp.addEventListener('change', function () {
      var v = parseInt(inp.value, 10);
      k.jumlah = isNaN(v) ? 1 : Math.max(1, Math.min(v, k.stok));
      inp.value = String(k.jumlah);
    });
    tdJ.appendChild(inp);
    tr.appendChild(tdJ);
    tr.appendChild(el('td', k.stok));
    tr.appendChild(el('td', k.units.length ? k.units.join(', ') : '-', 'small text-muted'));
    var tdA = el('td');
    tdA.appendChild(tombol('Hapus', 'btn-outline-danger', function () { keranjang.splice(i, 1); render(); }));
    tr.appendChild(tdA);
    tb.appendChild(tr);
  });
}

// ---------- Scan ----------
async function proses(kode) {
  kode = kode.trim();
  if (kode === '') return;
  var dupe = keranjang.some(function (k) { return k.units.indexOf(kode) !== -1; });
  if (dupe) { notif('Unit ' + kode + ' sudah dipindai.', false); return; }

  var u = await api('GET', 'unit.php?kode=' + encodeURIComponent(kode));
  if (u.status === 200) {
    var d = u.json.data;
    tambah({ id_barang: d.id_barang, kode_barang: d.kode_barang, nama_barang: d.nama_barang, stok: d.stok }, d.kode_unit);
    return;
  }
  if (u.status !== 404) { notif(pesanApi(u), false); return; }

  // Bukan kode unit: coba kode jenis barang
  var r = await api('GET', 'barang.php?per_page=100&q=' + encodeURIComponent(kode));
  if (r.status !== 200) { notif(pesanApi(r), false); return; }
  var b = r.json.data.items.filter(function (x) { return x.kode_barang.toLowerCase() === kode.toLowerCase(); })[0];
  if (!b) { notif('Kode "' + kode + '" tidak ditemukan.', false); return; }
  tambah({ id_barang: b.id_barang, kode_barang: b.kode_barang, nama_barang: b.nama_barang, stok: b.stok }, null);
}

async function nyalakanKamera() {
  if (!('BarcodeDetector' in window)) { notif('Browser ini tidak mendukung scan kamera. Pakai scanner USB atau ketik kodenya.', false); return; }
  try { streamKamera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); }
  catch (e) { notif('Kamera tidak bisa dibuka (izin ditolak atau tidak ada kamera).', false); return; }
  var v = document.getElementById('kamera');
  v.srcObject = streamKamera;
  await v.play();
  v.classList.remove('d-none');
  document.getElementById('btnStopKamera').classList.remove('d-none');
  var det = new BarcodeDetector({ formats: ['code_128'] });
  var terakhir = '', waktu = 0;
  timerKamera = setInterval(async function () {
    try {
      var h = await det.detect(v);
      if (h.length > 0 && (h[0].rawValue !== terakhir || Date.now() - waktu > 2500)) {
        terakhir = h[0].rawValue; waktu = Date.now();
        proses(terakhir);          // kamera tetap menyala untuk scan berikutnya
      }
    } catch (e) { /* frame belum siap */ }
  }, 300);
}

function matikanKamera() {
  if (timerKamera) { clearInterval(timerKamera); timerKamera = null; }
  if (streamKamera) { streamKamera.getTracks().forEach(function (t) { t.stop(); }); streamKamera = null; }
  document.getElementById('kamera').classList.add('d-none');
  document.getElementById('btnStopKamera').classList.add('d-none');
}

// ---------- Kirim ----------
async function kirim() {
  if (!peminjam) { notif('Pilih peminjam dulu.', false); return; }
  if (keranjang.length === 0) { notif('Scan minimal satu barang.', false); return; }
  var btn = document.getElementById('btnKirim');
  btn.disabled = true;
  var berhasil = [], gagal = [], hasil = [];
  for (var i = 0; i < keranjang.length; i++) {
    var k = keranjang[i];
    var r = await api('POST', 'peminjaman.php?langsung=1', {
      id_user: peminjam.id_user, id_barang: k.id_barang, jumlah: k.jumlah,
      tgl_pinjam: nilai('tglPinjam'), tgl_kembali_rencana: nilai('tglKembali')
    });
    if (r.status === 201 || r.status === 200) { berhasil.push(k); hasil.push({ k: k, data: r.json.data }); }
    else gagal.push(k.nama_barang + ': ' + pesanApi(r));
  }
  keranjang = keranjang.filter(function (k) { return berhasil.indexOf(k) === -1; });
  render();
  if (gagal.length === 0) notif(berhasil.length + ' jenis barang dipinjamkan ke ' + peminjam.nama_lengkap + '.', true);
  else notif((berhasil.length ? berhasil.length + ' berhasil. ' : '') + 'Gagal: ' + gagal.join(' | '), false);

  // Satu struk untuk semua barang yang berhasil dipinjamkan
  if (hasil.length > 0) {
    var ids = hasil.map(function (h) { return h.data && h.data.id_peminjaman; }).filter(Boolean);
    cetakStruk({
      jenis: 'PEMINJAMAN',
      nomor: ids.length === 1 ? noStruk(ids[0]) : (ids.length ? noStruk(ids[0]) + ' s/d ' + noStruk(ids[ids.length - 1]) : ''),
      peminjam: peminjam.nama_lengkap,
      petugas: (hasil[0].data && hasil[0].data.petugas) || '',
      tgl_pinjam: nilai('tglPinjam'),
      tgl_kembali_rencana: nilai('tglKembali'),
      status: 'Sedang dipinjam',
      items: hasil.map(function (h) {
        return { nama: h.k.nama_barang, kode_unit: h.k.units.length ? h.k.units.join(', ') : h.k.kode_barang, jumlah: h.k.jumlah };
      })
    });
  }

  // Muat ulang jumlah peminjaman aktif peminjam ini
  var items = await cariPeminjam();
  var baru = items.filter(function (u) { return u.id_user === peminjam.id_user; })[0];
  if (baru) pilihPeminjam(baru);
  document.getElementById('daftarPeminjam').replaceChildren();
  btn.disabled = false;
  document.getElementById('scanInput').focus();
}

(async function () {
  var user = await wajibRole('petugas');
  if (!user) return;
  setTeks('namaUser', user.nama_lengkap + ' (' + user.role + ')');
  document.getElementById('tglPinjam').value = hari(0);
  document.getElementById('tglKembali').value = hari(3);
  document.getElementById('btnCariPeminjam').addEventListener('click', cariPeminjam);
  document.getElementById('qPeminjam').addEventListener('keydown', function (e) { if (e.key === 'Enter') cariPeminjam(); });
  document.getElementById('scanInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); proses(e.target.value); e.target.value = ''; }
  });
  document.getElementById('btnKamera').addEventListener('click', nyalakanKamera);
  document.getElementById('btnStopKamera').addEventListener('click', matikanKamera);
  document.getElementById('btnKirim').addEventListener('click', kirim);
  render();
  cariPeminjam();
})();