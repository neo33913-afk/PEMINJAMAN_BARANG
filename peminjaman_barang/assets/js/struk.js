// Struk cetak (thermal 80 mm, tetap rapi di A4/PDF). Semua teks lewat textContent (aman dari XSS).
function noStruk(id) { return 'PJM-' + String(id).padStart(5, '0'); }
function fmtRp(n) { return 'Rp ' + Number(n || 0).toLocaleString('id-ID'); }

// Data baris peminjaman (dari peminjaman.php) menjadi data struk
function strukDariPeminjaman(p, jenis) {
  var status = p.status === 'disetujui' ? (p.minta_kembali === 1 ? 'Menunggu persetujuan kembali' : 'Sedang dipinjam') : p.status;
  var d = {
    jenis: jenis,
    nomor: noStruk(p.id_peminjaman),
    peminjam: p.peminjam,
    petugas: p.petugas,
    tgl_pinjam: p.tgl_pinjam,
    tgl_kembali_rencana: p.tgl_kembali_rencana,
    status: status,
    items: [{ nama: p.nama_barang, kode_unit: p.kode_barang, jumlah: p.jumlah }]
  };
  if (p.status === 'dikembalikan') {
    d.tgl_kembali = p.tgl_kembali;
    d.terlambat = p.hari_terlambat;
    d.denda = p.denda;
  }
  if (p.status === 'ditolak' && p.catatan) d.catatan = 'Ditolak: ' + p.catatan;
  return d;
}

// Data baris pengembalian (dari pengembalian.php) menjadi data struk, dengan rincian per kondisi
function strukDariPengembalian(g) {
  var items = [];
  [['Baik', g.jml_baik], ['Rusak ringan', g.jml_rusak_ringan], ['Rusak berat', g.jml_rusak_berat]].forEach(function (x) {
    if (x[1] > 0) items.push({ nama: g.nama_barang, kode_unit: g.kode_barang, jumlah: x[1], kondisi: x[0] });
  });
  if (items.length === 0) items.push({ nama: g.nama_barang, kode_unit: g.kode_barang, jumlah: g.jumlah, kondisi: g.kondisi_kembali });
  var tarifRingan = g.jml_rusak_ringan > 0 ? g.denda_rusak_ringan / g.jml_rusak_ringan : 0;
  var tarifBerat = g.jml_rusak_berat > 0 ? g.denda_rusak_berat / g.jml_rusak_berat : 0;
  var total = (g.denda_total !== undefined) ? g.denda_total : g.denda;
  return {
    jenis: 'PENGEMBALIAN',
    nomor: noStruk(g.id_peminjaman),
    peminjam: g.peminjam,
    petugas: g.petugas_penerima,
    tgl_pinjam: g.tgl_pinjam,
    tgl_kembali_rencana: g.tgl_kembali_rencana,
    tgl_kembali: g.tgl_kembali,
    status: 'Dikembalikan',
    terlambat: g.hari_terlambat,
    catatan: g.catatan || '',
    items: items,
    denda_rinci: [
      { label: 'Denda terlambat' + (g.hari_terlambat > 0 ? ' (' + g.hari_terlambat + ' hr)' : ''), nilai: g.denda },
      { label: 'Rusak ringan' + (g.jml_rusak_ringan > 0 ? ' (' + g.jml_rusak_ringan + 'x' + Number(tarifRingan).toLocaleString('id-ID') + ')' : ''), nilai: g.denda_rusak_ringan || 0 },
      { label: 'Rusak berat' + (g.jml_rusak_berat > 0 ? ' (' + g.jml_rusak_berat + 'x' + Number(tarifBerat).toLocaleString('id-ID') + ')' : ''), nilai: g.denda_rusak_berat || 0 }
    ],
    denda: total
  };
}

// Ambil data pengembalian lalu cetak strukkanya
async function cetakPengembalian(idPinjam) {
  var r = await api('GET', 'pengembalian.php?id_peminjaman=' + idPinjam + '&per_page=1');
  if (r.status === 200 && r.json.data.items.length > 0) {
    cetakStruk(strukDariPengembalian(r.json.data.items[0]));
  } else {
    notif('Data pengembalian untuk struk tidak ditemukan.', false);
  }
}

function cetakStruk(d) {
  var f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(f);
  var doc = f.contentDocument;

  doc.open();
  doc.write('<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Struk</title><style>'
    + '@page{size:80mm auto;margin:4mm}'
    + '*{box-sizing:border-box}'
    + 'body{margin:0;width:72mm;font-family:"Courier New",monospace;font-size:12px;color:#000}'
    + '.c{text-align:center}.b{font-weight:bold}'
    + '.judul{font-size:15px;font-weight:bold}'
    + '.garis{border-top:1px dashed #000;margin:6px 0}'
    + '.baris{display:flex;justify-content:space-between;gap:8px}'
    + '.baris span:last-child{text-align:right}'
    + '.total{font-weight:bold;font-size:13px}'
    + '.item{margin:3px 0}.item .sub{padding-left:8px}'
    + '.ttd{display:flex;justify-content:space-between;margin-top:10px;text-align:center}'
    + '.ttd div{width:48%}.ttd .spasi{height:38px}'
    + 'svg{max-width:100%;height:auto}'
    + '</style></head><body><div id="isi"></div></body></html>');
  doc.close();

  var isi = doc.getElementById('isi');
  function tambah(kelas, teks) {
    var e = doc.createElement('div');
    if (kelas) e.className = kelas;
    e.textContent = teks;
    isi.appendChild(e);
    return e;
  }
  function garis() { tambah('garis', ''); }
  function baris(kiri, kanan, kelas) {
    if (kanan === undefined || kanan === null || kanan === '') return;
    var b = doc.createElement('div');
    b.className = 'baris' + (kelas ? ' ' + kelas : '');
    var a = doc.createElement('span'); a.textContent = kiri;
    var c = doc.createElement('span'); c.textContent = String(kanan);
    b.appendChild(a); b.appendChild(c);
    isi.appendChild(b);
  }

  tambah('c judul', 'PEMINJAMAN BARANG');
  tambah('c b', 'STRUK ' + (d.jenis || '').toUpperCase());
  garis();
  baris('No', d.nomor);
  baris('Dicetak', new Date().toLocaleString('id-ID'));
  baris('Peminjam', d.peminjam);
  baris('Petugas', d.petugas);
  baris('Tgl pinjam', d.tgl_pinjam);
  baris('Rencana kembali', d.tgl_kembali_rencana);
  baris('Tgl kembali', d.tgl_kembali);
  baris('Status', d.status);
  if (d.terlambat !== undefined && d.terlambat !== null) {
    baris('Keterlambatan', d.terlambat > 0 ? d.terlambat + ' hari' : 'Tepat waktu');
  }
  garis();

  tambah('b', 'Barang');
  (d.items || []).forEach(function (it, i) {
    var w = doc.createElement('div');
    w.className = 'item';
    var n = doc.createElement('div');
    n.textContent = (i + 1) + '. ' + (it.nama || '-') + (it.jumlah ? '  x' + it.jumlah : '');
    w.appendChild(n);
    if (it.kode_unit) {
      var k = doc.createElement('div'); k.className = 'sub'; k.textContent = 'Kode: ' + it.kode_unit; w.appendChild(k);
    }
    if (it.kondisi) {
      var o = doc.createElement('div'); o.className = 'sub'; o.textContent = 'Kondisi: ' + it.kondisi; w.appendChild(o);
    }
    isi.appendChild(w);
  });

  // Denda: dirinci per jenis bila ada, kalau tidak satu baris saja
  if (d.denda_rinci && d.denda_rinci.length) {
    garis();
    tambah('b', 'Rincian denda');
    d.denda_rinci.forEach(function (x) { baris(x.label, fmtRp(x.nilai)); });
    garis();
    baris('TOTAL DENDA', fmtRp(d.denda), 'total');
  } else if (d.denda !== undefined && d.denda !== null && d.denda !== '') {
    garis();
    baris('Denda', fmtRp(d.denda));
  }
  if (d.catatan) { garis(); tambah('', 'Catatan: ' + d.catatan); }

  // Barcode nomor transaksi (hanya jika JsBarcode dimuat di halaman)
  if (d.nomor && typeof JsBarcode !== 'undefined') {
    try {
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      JsBarcode(svg, String(d.nomor), { format: 'CODE128', width: 2, height: 40, fontSize: 12, margin: 6 });
      var w2 = doc.createElement('div');
      w2.className = 'c';
      w2.appendChild(doc.importNode(svg, true));
      garis();
      isi.appendChild(w2);
    } catch (e) { /* lewati */ }
  }

  garis();
  var t = doc.createElement('div');
  t.className = 'ttd';
  ['Peminjam', 'Petugas'].forEach(function (peran) {
    var kolom = doc.createElement('div');
    var a = doc.createElement('div'); a.textContent = peran;
    var s = doc.createElement('div'); s.className = 'spasi';
    var n = doc.createElement('div');
    n.textContent = '(' + ((peran === 'Peminjam' ? d.peminjam : d.petugas) || '........') + ')';
    kolom.appendChild(a); kolom.appendChild(s); kolom.appendChild(n);
    t.appendChild(kolom);
  });
  isi.appendChild(t);
  tambah('c', '');
  tambah('c', 'Simpan struk ini sebagai bukti.');

  setTimeout(function () {
    f.contentWindow.focus();
    f.contentWindow.print();
    setTimeout(function () { document.body.removeChild(f); }, 1500);
  }, 250);
}