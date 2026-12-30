const API_URL = 'https://script.google.com/macros/s/AKfycbxax7MKpJ6Q82NQ7J60IwQlusEyiUqx9X1KlPa_AzQZrL61JsR91aBRPFpEwJwVybvyrA/exec';

// Semua permintaan (termasuk membaca data) lewat GAS Web App,
// sehingga alamat spreadsheet tidak pernah dikirim ke browser.
async function server(action, payload = null) {
  const baseUrl = API_URL
    .trim()
    .split('?')[0]
    .replace(/\/macros\/u\/\d+\/s\//, '/macros/s/')
    .replace(/\/+$/, '');

  const response = await fetch(baseUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, ...(payload || {}) })
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`HTTP error ${response.status}`);
  }

  let result;
  try {
    result = JSON.parse(text);
  } catch (_) {
    throw new Error('Respons server bukan JSON. Cek izin "Anyone" pada deployment GAS atau matikan ad-blocker.');
  }

  if (result && typeof result === 'object' && 'ok' in result) {
    if (!result.ok) {
      throw new Error(result.error || 'Terjadi kesalahan pada server.');
    }
    return result.data;
  }

  if (Array.isArray(result)) return result;

  throw new Error('Format JSON tidak dikenali oleh frontend.');
}
  
const passwordOverlay = document.getElementById('password-overlay');
const passwordForm = document.getElementById('password-form');
const passwordInput = document.getElementById('password-input');
const passwordError = document.getElementById('password-error');
const passwordCancel = document.getElementById('password-cancel');

function openPasswordModal(){
  passwordError.style.display = 'none';
  passwordInput.value = '';
  passwordOverlay.style.display = 'flex';
  setTimeout(() => passwordInput.focus(), 50);
}
function closePasswordModal(){
  passwordOverlay.style.display = 'none';
}

function checkSheetPassword(event){
  event.preventDefault();
  openPasswordModal();
}
 
passwordForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const password = passwordInput.value;
  const submit = passwordForm.querySelector('.modal-submit');
  submit.disabled = true;
  passwordError.style.display = 'none';
  try{
    if(await server('checkPassword', { password })){
      closePasswordModal();
      runUpdateData(password);
    }else{
      passwordError.textContent = 'Password salah, coba lagi.';
      passwordError.style.display = 'block';
      passwordInput.select();
    }
  }catch(err){
    passwordError.textContent = 'Gagal memeriksa password: ' + err.message;
    passwordError.style.display = 'block';
  }finally{
    submit.disabled = false;
  }
});

// Menjalankan sinkronisasi di server, lalu memuat ulang tabel.
let updating = false;
async function runUpdateData(password){
  if(updating) return;
  updating = true;
  const btn = document.getElementById('sheet-link');
  const label = document.getElementById('update-label');
  btn.disabled = true;
  btn.classList.add('loading');
  btn.setAttribute('aria-busy', 'true');
  btn.title = '';
  label.textContent = 'Memproses…';
  try{
    await server('updateData', { password });
    label.textContent = 'Memuat ulang…';
    await loadData();
    label.textContent = 'Data diperbarui ✓';
  }catch(err){
    btn.classList.remove('loading');
    label.textContent = 'Gagal, coba lagi';
    btn.title = err.message;
    alert('Gagal memperbarui data: ' + err.message);
  }
  btn.classList.remove('loading');
  btn.removeAttribute('aria-busy');
  setTimeout(() => {
    label.textContent = 'Update Data';
    btn.disabled = false;
    updating = false;
  }, 2500);
}

passwordCancel.addEventListener('click', closePasswordModal);
passwordOverlay.addEventListener('click', (e) => { if(e.target === passwordOverlay) closePasswordModal(); });

// ====== PENGHITUNG PENGUNJUNG REAL-TIME (Firebase Realtime Database) ======
const firebaseConfig = {
  apiKey: "AIzaSyCIlfaUzpz8R2tuqPsCQ8dDeTrkHj2DSwU",
  authDomain: "caribarang-4040b.firebaseapp.com",
  databaseURL: "https://caribarang-4040b-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "caribarang-4040b",
  appId: "1:741467795273:web:5d7cb2676bef7f66ae7498"
};

function initVisitorCounter(){
  const badge = document.getElementById('visitor-badge');
  try{
    firebase.initializeApp(firebaseConfig);
    const db = firebase.database();
    const sessionId = 'v_' + Math.random().toString(36).slice(2) + '_' + Date.now();
    const myPresenceRef = db.ref('presence/' + sessionId);
    const presenceListRef = db.ref('presence');
    const connectedRef = db.ref('.info/connected');

    connectedRef.on('value', (snap) => {
      if(snap.val() === true){
        myPresenceRef.onDisconnect().remove().then(() => {
          myPresenceRef.set(true);
        });
      }
    }, (err) => {
      badge.classList.add('error');
      badge.title = 'Gagal konek: ' + err.message;
      document.getElementById('visitor-count').textContent = '!';
    });

    presenceListRef.on('value', (snap) => {
      badge.classList.remove('error');
      badge.title = '';
      const count = snap.exists() ? Object.keys(snap.val()).length : 0;
      document.getElementById('visitor-count').textContent = count;
    }, (err) => {
      badge.classList.add('error');
      badge.title = 'Gagal konek: ' + err.message;
      document.getElementById('visitor-count').textContent = '!';
    });
  }catch(err){
    badge.classList.add('error');
    badge.title = err.message;
    document.getElementById('visitor-count').textContent = '!';
    console.warn('Penghitung pengunjung belum aktif — periksa firebaseConfig.', err);
  }
}
initVisitorCounter();

const PAGE_SIZE = 50;

let allItems = [];
let filteredItems = [];
let currentPage = 1;
let sortKey = null;
let sortDir = 1; // 1 = asc, -1 = desc

const tableBody = document.getElementById('table-body');
const itemCountEl = document.getElementById('item-count');
const searchInput = document.getElementById('search');
const kategoriFilter = document.getElementById('kategori-filter');
const pager = document.getElementById('pager');
const pagerInfo = document.getElementById('pager-info');
const pageIndicator = document.getElementById('page-indicator');
const prevBtn = document.getElementById('prev-btn');
const nextBtn = document.getElementById('next-btn');
const tableHead = document.querySelector('thead');

function showState(html){
  tableBody.innerHTML = `<tr class="state-row"><td colspan="5">${html}</td></tr>`;
  pager.style.display = 'none';
}

async function loadData(){
  showState(`<div class="spinner"></div><div>Mengambil data dari spreadsheet…</div>`);
  try{
    const rows = await server('getItems');
    if(!rows.length) throw new Error('Data kosong');
    allItems = rows.map(([no, kode, nama, satuan, kategori]) => ({ no, kode, nama, satuan, kategori }));
    populateKategoriFilter(allItems);
    applyFilters();
  }catch(err){
    itemCountEl.textContent = '0 barang';
    showState(`
      <div style="font-weight:600;color:var(--ink);margin-bottom:4px;">Tidak dapat memuat data</div>
      <div style="font-size:13px;">${escapeHtml(err.message)}</div>
      <button class="retry-btn" onclick="loadData()">Coba lagi</button>
    `);
  }
}

function populateKategoriFilter(items){
  const selected = kategoriFilter.value;
  const cats = Array.from(new Set(items.map(i => i.kategori).filter(Boolean))).sort();
  kategoriFilter.innerHTML = '<option value="">Semua Kelompok Barang</option>' +
    cats.map(c => `<option value="${escapeAttr(c)}">${escapeHtml(c)}</option>`).join('');
  if(cats.includes(selected)) kategoriFilter.value = selected;
}

function applyFilters(){
  const q = searchInput.value.trim().toLowerCase();
  const cat = kategoriFilter.value;
  filteredItems = allItems.filter(i => {
    const matchesCat = !cat || i.kategori === cat;
    if(!matchesCat) return false;
    if(!q) return true;
    return (
      i.kode.toLowerCase().includes(q) ||
      i.nama.toLowerCase().includes(q)
    );
  });
  currentPage = 1;
  applySort();
}

function applySort(){
  if(sortKey){
    const collator = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });
    filteredItems = [...filteredItems].sort((a, b) => sortDir * collator.compare(a[sortKey], b[sortKey]));
  }
  render();
}

tableHead.addEventListener('click', (e) => {
  const th = e.target.closest('th.sortable');
  if(!th) return;
  const key = th.dataset.key;
  if(sortKey === key){
    sortDir *= -1;
  }else{
    sortKey = key;
    sortDir = 1;
  }
  tableHead.querySelectorAll('th.sortable').forEach(el => {
    el.classList.remove('sort-active');
    el.querySelector('.sort-indicator').textContent = '↕';
  });
  th.classList.add('sort-active');
  th.querySelector('.sort-indicator').textContent = sortDir === 1 ? '↑' : '↓';
  currentPage = 1;
  applySort();
});

function render(){
  itemCountEl.textContent = `${filteredItems.length.toLocaleString('id-ID')} barang`;

  if(filteredItems.length === 0){
    showState(`
      <div style="font-weight:600;margin-bottom:4px;">Tidak ditemukan</div>
      <div style="font-size:13px;">Coba kata kunci atau kelompok barang lain.</div>
    `);
    return;
  }

  const totalPages = Math.ceil(filteredItems.length / PAGE_SIZE);
  currentPage = Math.min(currentPage, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filteredItems.slice(start, start + PAGE_SIZE);

  tableBody.innerHTML = pageItems.map(i => `
    <tr>
      <td class="no-col">${escapeHtml(i.no)}</td>
      <td class="kode">${escapeHtml(i.kode)}</td>
      <td class="nama">${escapeHtml(i.nama)}</td>
      <td>${escapeHtml(i.satuan)}</td>
      <td class="kategori">${escapeHtml(i.kategori)}</td>
    </tr>
  `).join('');

  pager.style.display = 'flex';
  pagerInfo.textContent = `Menampilkan ${start + 1}–${Math.min(start + PAGE_SIZE, filteredItems.length)} dari ${filteredItems.length}`;
  pageIndicator.textContent = `${currentPage} / ${totalPages}`;
  prevBtn.disabled = currentPage <= 1;
  nextBtn.disabled = currentPage >= totalPages;
}

function escapeHtml(str){
  return String(str).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}
function escapeAttr(str){ return escapeHtml(str); }

searchInput.addEventListener('input', debounce(applyFilters, 150));
kategoriFilter.addEventListener('change', applyFilters);
prevBtn.addEventListener('click', () => { currentPage--; render(); document.querySelector('.table-scroll').scrollTo({top:0,behavior:'smooth'}); });
nextBtn.addEventListener('click', () => { currentPage++; render(); document.querySelector('.table-scroll').scrollTo({top:0,behavior:'smooth'}); });

function debounce(fn, ms){
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

loadData();