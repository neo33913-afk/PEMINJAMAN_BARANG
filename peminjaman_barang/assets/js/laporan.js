var JENIS = {
  aktif: {
    judul: 'LAPORAN PEMINJAMAN BARANG (SEDANG DIPINJAM)',
    kolom: [
      ['No.', function (_r, i) { return i + 1; }],
      ['ID', function (r) { return r.id_peminjaman; }],
      ['Peminjam', function (r) { return r.peminjam; }],
      ['Barang', function (r) { return r.kode_barang + ' - ' + r.nama_barang; }],
      ['Jml', function (r) { return r.jumlah; }],
      ['Tgl. Pinjam', function (r) { return r.tgl_pinjam; }],
      ['Rencana Kembali', function (r) { return r.tgl_kembali_rencana; }],
      ['Terlambat', function (r) { return r.terlambat_hari > 0 ? r.terlambat_hari + ' hari' : 'Tidak'; }]
    ],
    kosong: 'Tidak ada peminjaman yang sedang berjalan.'
  },
  keterlambatan: {
    judul: 'LAPORAN KETERLAMBATAN PENGEMBALIAN',
    kolom: [
      ['No.', function (_r, i) { return i + 1; }],
      ['ID', function (r) { return r.id_peminjaman; }],
      ['Peminjam', function (r) { return r.peminjam; }],
      ['Telepon', function (r) { return r.no_telp || '-'; }],
      ['Barang', function (r) { return r.kode_barang + ' - ' + r.nama_barang; }],
      ['Jml', function (r) { return r.jumlah; }],
      ['Rencana Kembali', function (r) { return r.tgl_kembali_rencana; }],
      ['Telat', function (r) { return r.hari_terlambat + ' hari'; }],
      ['Denda Sementara', function (r) { return rupiah(r.denda_sementara); }]
    ],
    kosong: 'Tidak ada keterlambatan. Semua peminjaman masih dalam tenggat.',
    ringkas: function (d) { return 'Total denda sementara: <b>' + rupiah(d.total_denda_sementara) + '</b>'; }
  },
  denda: {
    judul: 'LAPORAN DENDA PER PEMINJAM',
    kolom: [
      ['No.', function (_r, i) { return i + 1; }],
      ['Peminjam', function (r) { return r.peminjam; }],
      ['Pengembalian Terlambat', function (r) { return r.jumlah_pengembalian_terlambat; }],
      ['Total Hari Terlambat', function (r) { return r.total_hari_terlambat; }],
      ['Total Denda', function (r) { return rupiah(r.total_denda); }]
    ],
    kosong: 'Belum ada denda tercatat.',
    ringkas: function (d) { return 'Total denda tercatat: <b>' + rupiah(d.total_denda_semua) + '</b>'; }
  },
  inventaris: {
    judul: 'LAPORAN INVENTARIS BARANG',
    kolom: [
      ['No.', function (_r, i) { return i + 1; }],
      ['Kode', function (r) { return r.kode_barang; }],
      ['Nama Barang', function (r) { return r.nama_barang; }],
      ['Kategori', function (r) { return r.nama_kategori; }],
      ['Kondisi', function (r) { return r.kondisi; }],
      ['Stok', function (r) { return r.stok; }],
      ['Sedang Dipinjam', function (r) { return r.sedang_dipinjam; }],
      ['Total Unit', function (r) { return r.total_unit; }]
    ],
    kosong: 'Belum ada barang.'
  }
};

var jenisAktif = 'aktif';
var dataAktif = [];

function formatWaktuCetak() {
  var now = new Date();
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var tgl = pad(now.getDate()) + '/' + pad(now.getMonth() + 1) + '/' + now.getFullYear();
  var jam = pad(now.getHours()) + ':' + pad(now.getMinutes());
  setTeks('tanggalCetak', tgl + ' ' + jam + ' WIB');
  setTeks('tglTtd', tgl);
}

function renderRingkasCetak(items, d) {
  var wadah = document.getElementById('ringkasCetak');
  if (!wadah) return;
  wadah.replaceChildren();

  var kartu = [
    ['Total Data', items.length + ' data'],
    ['Jenis Laporan', jenisAktif.toUpperCase()],
    ['Baris Ditampilkan', items.length],
    ['Ringkasan', d && typeof d.total_denda_sementara === 'number' ? rupiah(d.total_denda_sementara) : (d && typeof d.total_denda_semua === 'number' ? rupiah(d.total_denda_semua) : '-')],
    ['Status', 'Aktif']
  ];

  kartu.forEach(function (k) {
    var box = el('div', '', 'kotak-ringkas');
    box.appendChild(el('span', k[0], 'label'));
    box.appendChild(el('span', String(k[1]), 'nilai'));
    wadah.appendChild(box);
  });
}

async function muat() {
  var j = JENIS[jenisAktif];
  setTeks('judulLaporanCetak', j.judul);
  var r = await api('GET', 'laporan.php?jenis=' + jenisAktif);
  var th = document.getElementById('thead'), tb = document.getElementById('tbody'), rg = document.getElementById('ringkas');
  th.replaceChildren(); tb.replaceChildren(); rg.classList.add('d-none');
  if (r.status !== 200) { notif(pesanApi(r), false); return; }
  document.getElementById('pesan').className = 'alert d-none';

  var d = r.json.data;
  dataAktif = d.items || [];
  var trh = el('tr');
  j.kolom.forEach(function (k) { trh.appendChild(el('th', k[0])); });
  th.appendChild(trh);

  if (dataAktif.length === 0) {
    var tr0 = el('tr'), td0 = el('td', j.kosong, 'text-center text-muted py-4');
    td0.colSpan = j.kolom.length;
    tr0.appendChild(td0); tb.appendChild(tr0);
  }
  dataAktif.forEach(function (row, idx) {
    var tr = el('tr');
    j.kolom.forEach(function (k) { tr.appendChild(el('td', String(k[1](row, idx)))); });
    tb.appendChild(tr);
  });
  if (j.ringkas) {
    rg.replaceChildren();
    var t = j.ringkas(d).replace(/<\/?b>/g, '');
    var idx = t.indexOf(': ');
    rg.appendChild(document.createTextNode(t.slice(0, idx + 2)));
    rg.appendChild(el('strong', t.slice(idx + 2)));
    rg.classList.remove('d-none');
  }
  renderRingkasCetak(dataAktif, d);
  setTeks('info', dataAktif.length + ' baris.');
  setTeks('jumlahCetak', 'Jumlah: ' + dataAktif.length + ' data');
}

function unduhCsv() {
  var j = JENIS[jenisAktif];
  function sel(v) { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  var baris = [j.kolom.map(function (k) { return sel(k[0]); }).join(',')];
  dataAktif.forEach(function (row, idx) { baris.push(j.kolom.map(function (k) { return sel(k[1](row, idx)); }).join(',')); });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + baris.join('\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = 'laporan-' + jenisAktif + '.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

(async function () {
  var peranWajib = window.ROLE_HALAMAN || 'admin';
  var user = await wajibRole(peranWajib);
  if (!user) return;
  setTeks('namaUser', user.nama_lengkap + ' (' + user.role + ')');
  document.querySelectorAll('#tab .nav-link').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('#tab .nav-link').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      jenisAktif = b.getAttribute('data-jenis');
      muat();
    });
  });
  document.getElementById('btnCsv').addEventListener('click', unduhCsv);
  document.getElementById('btnCetak').addEventListener('click', function () {
    formatWaktuCetak();
    window.print();
  });
  muat();
})();