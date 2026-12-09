// Efek tampilan: donat SVG, cincin kuota, angka naik, dan muncul bertahap. Tanpa library luar.
var HEMAT_GERAK = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
var NS_SVG = 'http://www.w3.org/2000/svg';
document.documentElement.classList.add('js-anim');

function elSvg(tag, atribut) {
  var e = document.createElementNS(NS_SVG, tag);
  Object.keys(atribut || {}).forEach(function (k) { e.setAttribute(k, atribut[k]); });
  return e;
}

// data: [{ label, nilai, warna }]  opsi: { judul, labelTotal }
function buatDonat(idWadah, data, opsi) {
  opsi = opsi || {};
  var wadah = document.getElementById(idWadah);
  if (!wadah) return;
  wadah.replaceChildren();
  wadah.className = 'donat-wadah';
  var total = data.reduce(function (a, d) { return a + d.nilai; }, 0);
  var R = 44, K = 2 * Math.PI * R;

  var kotak = el('div', '', 'donat-kotak');
  var s = elSvg('svg', { viewBox: '0 0 120 120', 'class': 'donat-svg', role: 'img', 'aria-label': opsi.judul || 'Grafik donat' });
  s.appendChild(elSvg('circle', { cx: 60, cy: 60, r: R, fill: 'none', stroke: '#e6ecee', 'stroke-width': 14 }));

  var pusat = el('div', '', 'donat-pusat');
  var angka = el('div', total, 'donat-angka');
  var label = el('div', total === 0 ? 'Belum ada data' : (opsi.labelTotal || 'total'), 'donat-label');
  pusat.appendChild(angka); pusat.appendChild(label);

  var mulai = 0, ruas = [];
  data.forEach(function (d, i) {
    if (d.nilai <= 0 || total === 0) return;
    var panjang = d.nilai / total * K;
    var isi = data.filter(function (x) { return x.nilai > 0; }).length > 1 ? Math.max(panjang - 2.5, 0.5) : panjang;
    var c = elSvg('circle', { cx: 60, cy: 60, r: R, fill: 'none', stroke: d.warna, 'stroke-width': 14,
      transform: 'rotate(-90 60 60)', 'class': 'donat-seg' });
    c.style.strokeDashoffset = String(-mulai);
    c.style.strokeDasharray = HEMAT_GERAK ? isi + ' ' + K : '0 ' + K;
    c.style.transitionDelay = (HEMAT_GERAK ? 0 : i * 160) + 'ms';
    c.addEventListener('mouseenter', function () { angka.textContent = d.nilai; label.textContent = d.label; });
    c.addEventListener('mouseleave', function () { angka.textContent = total; label.textContent = opsi.labelTotal || 'total'; });
    s.appendChild(c);
    ruas.push([c, isi]);
    mulai += panjang;
  });
  kotak.appendChild(s); kotak.appendChild(pusat);
  wadah.appendChild(kotak);

  var ul = el('ul', '', 'donat-legenda');
  data.forEach(function (d) {
    var li = el('li');
    var t = el('span', '', 'donat-titik'); t.style.background = d.warna;
    li.appendChild(t);
    li.appendChild(el('span', d.label));
    li.appendChild(el('span', d.nilai, 'nilai'));
    li.appendChild(el('span', total ? Math.round(d.nilai / total * 100) + '%' : '0%', 'persen'));
    ul.appendChild(li);
  });
  wadah.appendChild(ul);

  if (!HEMAT_GERAK) {
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      ruas.forEach(function (r) { r[0].style.strokeDasharray = r[1] + ' ' + K; });
    }); });
  }
}

// Cincin progres untuk kuota: nilai dari maks
function buatCincin(idWadah, nilai, maks, warna) {
  var wadah = document.getElementById(idWadah);
  if (!wadah) return;
  wadah.replaceChildren();
  wadah.className = 'cincin-kotak';
  var R = 50, K = 2 * Math.PI * R;
  var s = elSvg('svg', { viewBox: '0 0 130 130', role: 'img', 'aria-label': nilai + ' dari ' + maks });
  s.appendChild(elSvg('circle', { cx: 65, cy: 65, r: R, fill: 'none', stroke: '#dbe9f3', 'stroke-width': 12 }));
  var panjang = Math.max(0, Math.min(nilai / maks, 1)) * K;
  var arc = elSvg('circle', { cx: 65, cy: 65, r: R, fill: 'none', stroke: warna || '#0284c7', 'stroke-width': 12,
    'stroke-linecap': 'round', transform: 'rotate(-90 65 65)', 'class': 'cincin-arc' });
  arc.style.strokeDasharray = HEMAT_GERAK ? panjang + ' ' + K : '0 ' + K;
  s.appendChild(arc);
  var pusat = el('div', '', 'donat-pusat');
  pusat.appendChild(el('div', nilai, 'donat-angka'));
  pusat.appendChild(el('div', 'dari ' + maks, 'donat-label'));
  wadah.appendChild(s); wadah.appendChild(pusat);
  if (!HEMAT_GERAK) requestAnimationFrame(function () { requestAnimationFrame(function () { arc.style.strokeDasharray = panjang + ' ' + K; }); });
}

// Angka di elemen naik dari 0. Mengenali format "Rp 1.000".
function naikkanAngka(id, durasi) {
  var e = document.getElementById(id);
  if (!e || HEMAT_GERAK) return;
  var teks = e.textContent, rp = teks.indexOf('Rp') === 0;
  var n = parseInt(teks.replace(/\D/g, ''), 10);
  if (isNaN(n) || n === 0) return;
  var t0 = null; durasi = durasi || 900;
  function langkah(ts) {
    if (t0 === null) t0 = ts;
    var p = Math.min((ts - t0) / durasi, 1), v = Math.round(n * (1 - Math.pow(1 - p, 3)));
    e.textContent = rp ? rupiah(v) : String(v);
    if (p < 1) requestAnimationFrame(langkah);
  }
  requestAnimationFrame(langkah);
}

function munculBertahap() {
  document.querySelectorAll('.reveal').forEach(function (e, i) {
    setTimeout(function () { e.classList.add('tampil'); }, HEMAT_GERAK ? 0 : 60 + i * 80);
  });
}
document.addEventListener('DOMContentLoaded', munculBertahap);