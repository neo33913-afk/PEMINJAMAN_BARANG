var semuaUnit = [];
var daftarBarang = [];
var streamKamera = null;
var timerKamera = null;

async function muatBarang() {
  var r = await api('GET', 'barang.php?per_page=100');
  if (r.status !== 200) { notif(pesanApi(r), false); return; }
  daftarBarang = r.json.data.items;
  var s = document.getElementById('fBarang');
  daftarBarang.forEach(function (b) {
    var o = el('option', b.kode_barang + ' - ' + b.nama_barang);
    o.value = b.id_barang;
    s.appendChild(o);
  });
}

async function muat() {
  var id = nilai('fBarang');
  var r = await api('GET', 'unit.php' + (id ? '?id_barang=' + encodeURIComponent(id) : ''));
  var tb = document.getElementById('tbody');
  tb.replaceChildren();
  document.getElementById('pilihSemua').checked = false;
  if (r.status !== 200) { notif(pesanApi(r), false); return; }
  semuaUnit = r.json.data.items;
  semuaUnit.forEach(function (u, i) {
    var tr = el('tr');
    var td0 = el('td');
    var cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'pilih';
    cb.value = String(i);
    td0.appendChild(cb);
    tr.appendChild(td0);
    tr.appendChild(el('td', u.kode_unit));
    tr.appendChild(el('td', u.nama_barang));
    tr.appendChild(el('td', u.status));
    tr.appendChild(el('td', u.kondisi));
    tb.appendChild(tr);
  });
  setTeks('info', semuaUnit.length + ' unit.');
}

async function sinkron() {
  var id = nilai('fBarang');
  var target = id ? [parseInt(id, 10)] : daftarBarang.map(function (b) { return b.id_barang; });
  var total = 0;
  for (var i = 0; i < target.length; i++) {
    var r = await api('POST', 'unit.php?id_barang=' + target[i], {});
    if (r.status !== 200) { notif(pesanApi(r), false); return; }
    total += r.json.data.unit_baru;
  }
  notif(total > 0 ? total + ' unit baru dibuat.' : 'Unit sudah sesuai stok.', true);
  muat();
}

function terpilih() {
  var hasil = [];
  document.querySelectorAll('.pilih:checked').forEach(function (c) { hasil.push(semuaUnit[parseInt(c.value, 10)]); });
  return hasil;
}

function buatLabel() {
  var daftar = terpilih();
  var area = document.getElementById('areaCetak');
  area.replaceChildren();
  document.getElementById('btnCetak').disabled = true;
  if (daftar.length === 0) { notif('Pilih minimal satu unit.', false); return; }
  if (typeof JsBarcode === 'undefined') { notif('Library JsBarcode belum termuat. Cek assets/vendor/JsBarcode.all.min.js.', false); return; }
  document.getElementById('pesan').className = 'alert d-none';
  var ukuran = nilai('ukuran');

  daftar.forEach(function (u) {
    var box = el('div', '', 'label-bc u-' + ukuran);
    box.appendChild(el('div', u.nama_barang, 'nm'));
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    box.appendChild(svg);
    area.appendChild(box);
    // Garis lebih tebal dan quiet zone (margin kiri-kanan) lebih lebar agar mudah dipindai
    JsBarcode(svg, u.kode_unit, {
      format: 'CODE128',
      width: 3,
      height: 70,
      displayValue: true,
      fontSize: 14,
      marginLeft: 30,
      marginRight: 30,
      marginTop: 10,
      marginBottom: 10,
      background: '#ffffff',
      lineColor: '#000000'
    });
  });
  document.getElementById('btnCetak').disabled = false;
}

// ---------- Scan ----------
function tampilHasil(u, kode) {
  var h = document.getElementById('hasilScan');
  h.replaceChildren();
  if (!u) {
    h.appendChild(el('div', 'Kode "' + kode + '" tidak ditemukan.', 'alert alert-warning mb-0'));
    return;
  }
  var kartu = el('div', '', 'card border-success');
  var isi = el('div', '', 'card-body');
  isi.appendChild(el('div', u.kode_unit, 'kartu-label'));
  isi.appendChild(el('h5', u.nama_barang, 'mb-2'));
  isi.appendChild(el('div', 'Kategori: ' + u.nama_kategori));
  isi.appendChild(el('div', 'Jenis barang: ' + u.kode_barang));
  isi.appendChild(el('div', 'Status unit: ' + u.status));
  isi.appendChild(el('div', 'Kondisi unit: ' + u.kondisi));
  isi.appendChild(el('div', 'Stok jenis ini: ' + u.stok, 'text-muted small'));
  kartu.appendChild(isi);
  h.appendChild(kartu);
}

async function cariKode(kode) {
  kode = kode.trim();
  if (kode === '') return;
  var r = await api('GET', 'unit.php?kode=' + encodeURIComponent(kode));
  if (r.status === 200) tampilHasil(r.json.data, kode);
  else if (r.status === 404) tampilHasil(null, kode);
  else notif(pesanApi(r), false);
}

async function nyalakanKamera() {
  if (!('BarcodeDetector' in window)) {
    notif('Browser ini tidak mendukung scan kamera. Pakai scanner USB atau ketik kodenya.', false);
    return;
  }
  try {
    streamKamera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch (e) {
    notif('Kamera tidak bisa dibuka (izin ditolak atau tidak ada kamera).', false);
    return;
  }
  var v = document.getElementById('kamera');
  v.srcObject = streamKamera;
  await v.play();
  v.classList.remove('d-none');
  document.getElementById('btnStopKamera').classList.remove('d-none');
  var det = new BarcodeDetector({ formats: ['code_128'] });
  timerKamera = setInterval(async function () {
    try {
      var hasil = await det.detect(v);
      if (hasil.length > 0) {
        var kode = hasil[0].rawValue;
        matikanKamera();
        cariKode(kode);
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

(async function () {
  var user = await wajibRole('admin');
  if (!user) return;
  setTeks('namaUser', user.nama_lengkap + ' (' + user.role + ')');

  document.getElementById('btnBuat').addEventListener('click', buatLabel);
  document.getElementById('btnCetak').addEventListener('click', function () { window.print(); });
  document.getElementById('btnSinkron').addEventListener('click', sinkron);
  document.getElementById('fBarang').addEventListener('change', muat);
  document.getElementById('pilihSemua').addEventListener('change', function (e) {
    document.querySelectorAll('.pilih').forEach(function (c) { c.checked = e.target.checked; });
  });
  document.getElementById('scanInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      cariKode(e.target.value);
      e.target.value = '';
    }
  });
  document.getElementById('btnKamera').addEventListener('click', nyalakanKamera);
  document.getElementById('btnStopKamera').addEventListener('click', matikanKamera);
  await muatBarang();
  await muat();
  document.getElementById('scanInput').focus();
})();