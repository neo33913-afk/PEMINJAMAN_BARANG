var halaman = 1;
var PER = 25;
var totalData = 0;

async function muat() {
  var q = new URLSearchParams({ per_page: String(PER), page: String(halaman) });
  if (nilai('cariAkt').trim()) q.set('aktivitas', nilai('cariAkt').trim());
  if (nilai('cariDari')) q.set('dari', nilai('cariDari'));
  if (nilai('cariSampai')) q.set('sampai', nilai('cariSampai'));
  var r = await api('GET', 'log_aktivitas.php?' + q.toString());
  var tb = document.getElementById('tbody');
  tb.replaceChildren();
  if (r.status !== 200) { notif(pesanApi(r), false); return; }
  document.getElementById('pesan').className = 'alert d-none';

  var d = r.json.data;
  totalData = d.paginasi.total;
  if (d.items.length === 0) {
    var tr0 = el('tr'), td0 = el('td', 'Tidak ada aktivitas untuk filter ini.', 'text-center text-muted py-4');
    td0.colSpan = 4;
    tr0.appendChild(td0); tb.appendChild(tr0);
  }
  d.items.forEach(function (l) {
    var tr = el('tr');
    tr.appendChild(el('td', l.waktu, 'text-nowrap'));
    tr.appendChild(el('td', l.nama_lengkap || '-'));
    var ta = el('td');
    ta.appendChild(el('span', l.aktivitas, 'badge bg-light text-dark border'));
    tr.appendChild(ta);
    tr.appendChild(el('td', l.keterangan || ''));
    tb.appendChild(tr);
  });
  var mulai = totalData === 0 ? 0 : (halaman - 1) * PER + 1;
  setTeks('info', 'Menampilkan ' + mulai + '-' + ((halaman - 1) * PER + d.items.length) + ' dari ' + totalData + ' aktivitas.');
  document.getElementById('btnPrev').disabled = halaman <= 1;
  document.getElementById('btnNext').disabled = halaman * PER >= totalData;
}

function cariBaru() { halaman = 1; muat(); }

(async function () {
  var user = await wajibRole('admin');
  if (!user) return;
  setTeks('namaUser', user.nama_lengkap + ' (' + user.role + ')');
  document.getElementById('btnCari').addEventListener('click', cariBaru);
  document.getElementById('cariAkt').addEventListener('keydown', function (e) { if (e.key === 'Enter') cariBaru(); });
  document.getElementById('btnPrev').addEventListener('click', function () { halaman--; muat(); });
  document.getElementById('btnNext').addEventListener('click', function () { halaman++; muat(); });
  muat();
})();