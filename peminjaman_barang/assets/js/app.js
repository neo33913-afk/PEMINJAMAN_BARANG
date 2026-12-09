// Fungsi bersama untuk semua halaman. Ubah API jika nama folder proyek berbeda.
var API = '/peminjaman_barang/api/';
var HALAMAN_LOGIN = '/peminjaman_barang/index.html';
var csrfToken = '';

// Buat elemen dengan teks aman (textContent, bukan innerHTML)
function el(tag, teks, kelas) {
  var e = document.createElement(tag);
  if (teks !== undefined && teks !== null) e.textContent = String(teks);
  if (kelas) e.className = kelas;
  return e;
}

function setTeks(id, nilai) {
  document.getElementById(id).textContent = String(nilai);
}

function rupiah(n) {
  return 'Rp ' + new Intl.NumberFormat('id-ID').format(Number(n) || 0);
}

async function ambilToken() {
  var r = await fetch(API + 'csrf.php', { credentials: 'same-origin' });
  csrfToken = (await r.json()).data.csrf_token;
}

// Panggil API. Mengembalikan { status, json }.
async function api(method, url, body) {
  var headers = { 'Content-Type': 'application/json' };
  if (method !== 'GET') {
    if (!csrfToken) await ambilToken();
    headers['X-CSRF-Token'] = csrfToken;
  }
  var r = await fetch(API + url, {
    method: method,
    headers: headers,
    credentials: 'same-origin',
    body: body ? JSON.stringify(body) : undefined
  });
  var j;
  try { j = await r.json(); }
  catch (e) { j = { success: false, message: 'Respons server tidak valid.' }; }
  if (j.data && j.data.csrf_token) csrfToken = j.data.csrf_token;
  return { status: r.status, json: j };
}

// Pastikan sudah login dan role sesuai. Mengembalikan data user, atau null (sudah diarahkan).
async function wajibRole(role) {
  if (window.ROLE_HALAMAN) role = window.ROLE_HALAMAN;   // halaman petugas menimpa role admin
  var r = await api('GET', 'me.php');
  if (r.status !== 200) {
    location.href = HALAMAN_LOGIN;
    return null;
  }
  var user = r.json.data;
  if (user.role !== role) {
    alert('Halaman ini khusus ' + role + '.');
    location.href = HALAMAN_LOGIN;
    return null;
  }
  return user;
}

async function logout() {
  await api('POST', 'logout.php', {});
  location.href = HALAMAN_LOGIN;
}
// ===== Tambahan Fase 9b: navbar bersama dan helper halaman CRUD =====
function renderNavbar() {
  var nav = document.getElementById('navbar');
  if (!nav) return;
  var aktif = nav.getAttribute('data-aktif');
  var peran = nav.getAttribute('data-role') || 'admin';
  document.body.classList.add('tema-' + peran);
  var dasar = '/peminjaman_barang/' + peran + '/';
  var menu = peran === 'petugas'
    ? [['dashboard', 'Dashboard', true], ['peminjaman', 'Peminjaman', true], ['pinjamkan', 'Pinjamkan', true], ['barang', 'Barang', true], ['laporan', 'Laporan', true]]
    : [['dashboard', 'Dashboard', true], ['pengguna', 'Pengguna', true], ['kategori', 'Kategori', true], ['barang', 'Barang', true],
       ['barcode', 'Barcode', true], ['peminjaman', 'Peminjaman', true], ['pinjamkan', 'Pinjamkan', true], ['laporan', 'Laporan', true], ['log', 'Log', true],
       ['backup', 'Backup', true]];
  var wrap = el('div', '', 'container-fluid');
  wrap.appendChild(el('span', 'Peminjaman Barang', 'navbar-brand'));
  var tg = el('button', '', 'navbar-toggler');
  tg.type = 'button';
  tg.setAttribute('data-bs-toggle', 'collapse');
  tg.setAttribute('data-bs-target', '#menu');
  tg.appendChild(el('span', '', 'navbar-toggler-icon'));
  wrap.appendChild(tg);
  var col = el('div', '', 'collapse navbar-collapse');
  col.id = 'menu';
  var ul = el('ul', '', 'navbar-nav me-auto');
  menu.forEach(function (m) {
    var li = el('li', '', 'nav-item');
    var a = el('a', m[1], 'nav-link' + (m[0] === aktif ? ' active' : '') + (m[2] ? '' : ' disabled'));
    a.href = m[2] ? dasar + m[0] + '.html' : '#';
    li.appendChild(a);
    ul.appendChild(li);
  });
  col.appendChild(ul);
  var nm = el('span', '', 'navbar-text me-3');
  nm.id = 'namaUser';
  col.appendChild(nm);
  var lo = el('button', 'Logout', 'btn btn-outline-light btn-sm');
  lo.type = 'button';
  lo.addEventListener('click', logout);
  col.appendChild(lo);
  wrap.appendChild(col);
  nav.replaceChildren(wrap);
}
renderNavbar();

function nilai(id) { return document.getElementById(id).value; }

function pesanApi(r) {
  var e = r.json.errors || {};
  var d = Object.keys(e).map(function (k) { return e[k]; }).join(' ');
  return (r.json.message || 'Gagal.') + (d ? ' ' + d : '');
}

function notif(teks, ok) {
  var p = document.getElementById('pesan');
  p.className = 'alert ' + (ok ? 'alert-success' : 'alert-danger');
  p.textContent = teks;
  window.scrollTo(0, 0);
}

function tombol(teks, kelas, fn) {
  var b = el('button', teks, 'btn btn-sm ' + kelas + ' me-1');
  b.type = 'button';
  b.addEventListener('click', fn);
  return b;
}

function bukaModal(judul) {
  document.getElementById('modalJudul').textContent = judul;
  document.getElementById('modalPesan').classList.add('d-none');
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalForm')).show();
}

function tutupModal() {
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalForm')).hide();
}

// Kirim isi modal. Berhasil: tutup modal dan muat ulang. Gagal: pesan tampil di dalam modal.
async function simpanForm(method, url, body, muatUlang) {
  var r = await api(method, url, body);
  var m = document.getElementById('modalPesan');
  if (r.status === 200 || r.status === 201) {
    tutupModal();
    notif(r.json.message, true);
    muatUlang();
  } else {
    m.textContent = pesanApi(r);
    m.classList.remove('d-none');
  }
}

// Aksi langsung tanpa modal (hapus, ubah status, reset password)
async function aksiApi(method, url, body, muatUlang) {
  var r = await api(method, url, body);
  var ok = r.status >= 200 && r.status < 300;
  notif(ok ? r.json.message : pesanApi(r), ok);
  if (ok) muatUlang();
}