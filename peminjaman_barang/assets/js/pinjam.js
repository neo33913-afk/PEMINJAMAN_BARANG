var barangDipilih = null;
var streamKamera = null;
var timerKamera = null;

function hari(n) {
  var d = new Date();
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function renderNavbarPeminjam(user) {
  var nav = document.getElementById('navbarP');
  var wrap = el('div', '', 'container-fluid');
  wrap.appendChild(el('span', 'Peminjaman Barang', 'navbar-brand'));
  var kanan = el('div', '', 'd-flex align-items-center');
  kanan.appendChild(el('span', user.nama_lengkap + ' (' + user.role + ')', 'navbar-text me-3'));
  var lo = el('button', 'Logout', 'btn btn-outline-light btn-sm');
  lo.type = 'button';
  lo.addEventListener('click', logout);
  kanan.appendChild(lo);
  wrap.appendChild(kanan);
  nav.replaceChildren(wrap);
}

function bisaDipinjam(b) {
  return b.stok > 0 && b.kondisi !== 'rusak berat';
}

async function muatKuota() {
  var r = await api('GET', 'dashboard.php');
  if (r.status === 200) setTeks('kuota', r.json.data.sisa_kuota_pinjam);
}

// ---------- Cari manual ----------
async function cari() {
  var q = new URLSearchParams({ per_page: '100' });
  if (nilai('cariQ').trim()) q.set('q', nilai('cariQ').trim());
  if (document.getElementById('cariTersedia').checked) q.set('tersedia', '1');
  var r = await api('GET', 'barang.php?' + q.toString());
  var tb = document.getElementById('tbBarang');
  tb.replaceChildren();
  if (r.status !== 200) { notif(pesanApi(r), false); return; }

  var d = r.json.data;
  if (d.items.length === 0) {
    var tr0 = el('tr');
    var td0 = el('td', 'Barang tidak ditemukan.', 'text-center text-muted');
    td0.colSpan = 6;
    tr0.appendChild(td0);
    tb.appendChild(tr0);
  }
  d.items.forEach(function (b) {
    var tr = el('tr');
    [b.kode_barang, b.nama_barang, b.nama_kategori].forEach(function (v) { tr.appendChild(el('td', v)); });
    var tdS = el('td');
    tdS.appendChild(el('span', b.stok, 'badge ' + (b.stok > 0 ? 'bg-success' : 'bg-danger')));
    tr.appendChild(tdS);
    tr.appendChild(el('td', b.kondisi));
    var aksi = el('td');
    var btn = tombol('Pinjam', 'btn-primary', function () { formPinjam(b); });
    btn.disabled = !bisaDipinjam(b);
    aksi.appendChild(btn);
    tr.appendChild(aksi);
    tb.appendChild(tr);
  });
  setTeks('info', 'Menampilkan ' + d.items.length + ' dari ' + d.paginasi.total + ' barang.');
}

// ---------- Form peminjaman ----------
function formPinjam(b) {
  if (!bisaDipinjam(b)) {
    notif(b.stok <= 0 ? 'Stok barang ini habis.' : 'Barang berkondisi rusak berat tidak dapat dipinjam.', false);
    return;
  }
  barangDipilih = b;
  setTeks('fNama', b.kode_barang + ' - ' + b.nama_barang);
  setTeks('fStokInfo', 'Stok tersedia: ' + b.stok + ' | Kondisi: ' + b.kondisi);
  document.getElementById('fJumlah').value = '1';
  document.getElementById('fJumlah').max = String(b.stok);
  document.getElementById('fTglPinjam').value = hari(0);
  document.getElementById('fTglKembali').value = hari(3);
  bukaModal('Ajukan peminjaman');
}

function ajukan() {
  var jumlah = parseInt(nilai('fJumlah'), 10);
  var body = {
    id_barang: barangDipilih.id_barang,
    jumlah: isNaN(jumlah) ? null : jumlah,
    tgl_pinjam: nilai('fTglPinjam'),
    tgl_kembali_rencana: nilai('fTglKembali')
  };
  simpanForm('POST', 'peminjaman.php', body, function () {
    muatRiwayat();
    muatKuota();
    cari();
  });
}

// ---------- Riwayat ----------
var WARNA = { menunggu: 'bg-warning text-dark', disetujui: 'bg-primary', ditolak: 'bg-secondary', dikembalikan: 'bg-success' };

async function muatRiwayat() {
  var r = await api('GET', 'peminjaman.php?per_page=20');
  var tb = document.getElementById('tbRiwayat');
  tb.replaceChildren();
  if (r.status !== 200) { notif(pesanApi(r), false); return; }
  var items = r.json.data.items;
  if (items.length === 0) {
    var tr0 = el('tr');
    var td0 = el('td', 'Belum ada peminjaman.', 'text-center text-muted');
    td0.colSpan = 8;
    tr0.appendChild(td0);
    tb.appendChild(tr0);
    return;
  }
  items.forEach(function (p) {
    var tr = el('tr');
    [p.id_peminjaman, p.nama_barang, p.jumlah, p.tgl_pinjam, p.tgl_kembali_rencana].forEach(function (v) { tr.appendChild(el('td', v)); });
    var tdS = el('td');
    tdS.appendChild(el('span', p.status, 'badge ' + (WARNA[p.status] || 'bg-secondary')));
    tr.appendChild(tdS);
    tr.appendChild(el('td', p.denda === null ? '-' : rupiah(p.denda)));
    tr.appendChild(el('td', p.catatan || '-'));
    tb.appendChild(tr);
  });
}

// ---------- Scan barcode ----------
function pesanScan(teks, kelas) {
  var h = document.getElementById('hasilScan');
  h.replaceChildren();
  h.appendChild(el('div', teks, 'alert ' + kelas + ' mb-0'));
}

async function cariKode(kode) {
  kode = kode.trim();
  if (kode === '') return;
  var u = await api('GET', 'unit.php?kode=' + encodeURIComponent(kode)); if (u.status === 200) kode = u.json.data.kode_barang; var r = await api('GET', 'barang.php?per_page=100&q=' + encodeURIComponent(kode));
  if (r.status !== 200) { notif(pesanApi(r), false); return; }
  var cocok = r.json.data.items.filter(function (b) {
    return b.kode_barang.toLowerCase() === kode.toLowerCase();
  })[0];
  if (!cocok) {
    pesanScan('Kode "' + kode + '" tidak ditemukan.', 'alert-warning');
    return;
  }
  pesanScan('Terbaca: ' + cocok.kode_barang + ' - ' + cocok.nama_barang, 'alert-success');
  formPinjam(cocok);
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
        document.getElementById('scanInput').value = '';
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
  var user = await wajibRole('peminjam');
  if (!user) return;
  renderNavbarPeminjam(user);

  document.getElementById('btnSimpan').addEventListener('click', ajukan);
  document.getElementById('btnCari').addEventListener('click', cari);
  document.getElementById('cariQ').addEventListener('keydown', function (e) { if (e.key === 'Enter') cari(); });
  document.getElementById('cariTersedia').addEventListener('change', cari);
  document.getElementById('scanInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      cariKode(e.target.value);
      e.target.value = '';
    }
  });
  document.getElementById('btnKamera').addEventListener('click', nyalakanKamera);
  document.getElementById('btnStopKamera').addEventListener('click', matikanKamera);
  // Setelah form peminjaman tertutup, kembalikan fokus ke kolom scan
  document.getElementById('modalForm').addEventListener('hidden.bs.modal', function () {
    document.getElementById('scanInput').focus();
  });

  await Promise.all([cari(), muatRiwayat(), muatKuota()]);
  document.getElementById('scanInput').focus();
})();