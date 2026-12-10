/* ============================================================
   1. تحديث زرار تسجيل الدخول (الاسم أو الزرار)
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  // استلام التوكن لو المستخدم رجع من جوجل/فيسبوك
  const hashParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
  const urlParams = new URLSearchParams(window.location.search);
  const token = hashParams.get('token') || urlParams.get('token');
  const name = hashParams.get('name') || urlParams.get('name');

  if (token && name) {
    localStorage.setItem('token', token);
    localStorage.setItem('elkot_token', token);
    localStorage.setItem('userName', name);
    localStorage.setItem('elkot_name', name);
    // نظف الرابط عشان ميبقاش شكله وحش
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  // تغيير شكل الزرار لو الاسم موجود
  const savedName = localStorage.getItem('userName');
  const navUserName = document.getElementById('navUserName');
  
  if (savedName && navUserName) {
    navUserName.textContent = savedName;
    // لو حبيت يروح لصفحة الحساب بدل صفحة الدخول
    navUserName.parentElement.href = "#/account"; 
  }
});

/* ============================================================
   2. DATA (البيانات)
   ============================================================ */
const newCars = [
  {brand:"Lamborghini",name:"Urus SE",year:"2025",price:8900000,discount:18,engine:"V8 Hybrid 820HP",trans:"8 سرعات",fuel:"هجين",km:"0 كم",color:"أحمر Giallo",img:"/images/cars/7-urus-se.jpg",features:["Anima Mode", "Carbon Pack", "HiFi Lamborghini"]},
  {brand:"Porsche",name:"911 Carrera",year:"2025",price:6900000,discount:22,engine:"Flat-6 385HP",trans:"PDK 8",fuel:"بنزين",km:"0 كم",color:"أسود مانتيس",img:"/images/cars/5-porsche-911-carrera.jpg",features:["Sport Chrono", "PASM", "سقف كربون"]},
  {brand:"Range Rover",name:"Autobiography LWB",year:"2025",price:7800000,discount:30,engine:"V8 575HP",trans:"ZF 8",fuel:"بنزين",km:"0 كم",color:"بروتيك أسود",img:"/images/cars/4-range-rover-autobiography.jpg",features:["شاشات خلفية", "مقاعد أصلية", "وضع Off-Road"]},
  {brand:"BMW",name:"X7 M60i xDrive",year:"2025",price:6100000,discount:20,engine:"V8 523HP",trans:"Steptronic 8",fuel:"بنزين",km:"0 كم",color:"أبيض ألبايني",img:"/images/cars/3-bmw-x7.jpg",features:["شاشة بانورامية", "هارمان كاردون", "7 مقاعد"]},
  {brand:"Mercedes",name:"S580 AMG-Line",year:"2025",price:5200000,discount:25,engine:"V8 503HP",trans:"9G-Tronic",fuel:"بنزين",km:"0 كم",color:"أسود",img:"/images/cars/2-mercedes-s580.jpg",features:["فتحة سقف", "كاميرا 360", "مقاعد مدفأة"]},
  {brand:"Mercedes",name:"Maybach S680",year:"2025",price:18500000,discount:10,engine:"V12 621HP",trans:"9G-Tronic",fuel:"بنزين",km:"0 كم",color:"أسود لؤلؤي",img:"/images/cars/1-mercedes-maybach-s680.jpg",features:["شاشة بانورامية", "مقاعد مساج", "نظام صوتي 4D"]},
  {brand:"Audi",name:"RS7 Sportback",year:"2022",price:3100000,discount:22,engine:"V8 600HP",trans:"Tiptronic 8",fuel:"بنزين",km:"0 كم",color:"دايتونا جراي",img:"/images/cars/12-audi-rs7.jpg",features:["Sport Diff", "Ceramic Brakes", "Matrix LED"]},
  {brand:"BMW",name:"M5 Competition",year:"2021",price:2900000,discount:18,engine:"V8 617HP",trans:"M Steptronic",fuel:"بنزين",km:"0 كم",color:"نيل بلو",img:"/images/cars/11-bmw-m5.jpg",features:["M xDrive", "Carbon Brakes", "حالة ممتازة"]},
  {brand:"Aston Martin",name:"DBX707",year:"2025",price:9200000,discount:16,engine:"V8 Biturbo 707HP",trans:"9G Automatic",fuel:"بنزين",km:"0 كم",color:"أخضر رَيسينج",img:"/images/cars/10-aston-martin-dbx.jpg",features:["Carbon Exterior", "Bang & Olufsen", "AMG Power"]},
  {brand:"Rolls-Royce",name:"Black Badge Ghost",year:"2024",price:18500000,discount:10,engine:"V12 600HP+",trans:"ZF 8",fuel:"بنزين",km:"0 كم",color:"أسود داكن",img:"/images/cars/9-rolls-royce-ghost.jpg",features:["Starlight Headliner", "Bespoke Interior", "Spirit of Ecstasy"]},
  {brand:"Ferrari",name:"Purosangue",year:"2024",price:12500000,discount:15,engine:"V12 725HP",trans:"8 DCT",fuel:"بنزين",km:"0 كم",color:"روسو كورسا",img:"/images/cars/8-ferrari-purosangue.jpg",features:["4 مقاعد", "Carbon Fibre", "Manettino"]},
  {brand:"Porsche",name:"Panamera Turbo S E-Hybrid",year:"2025",price:7100000,discount:24,engine:"V8 Hybrid 700HP",trans:"PDK 8",fuel:"هجين",km:"0 كم",color:"فيردي فوريستا",img:"/images/cars/6-porsche-panamera.jpg",features:["Sport Turismo", "Air Suspension", "بطارية 14kWh"]},
];

const usedCars = [];

const galleryData = [
  {img:"/images/gallery/aston-martin-vantage.jpg", span:'g-h-280', label:"Aston Martin Vantage Roadster"},
  {img:"/images/gallery/audi-r8.jpg", span:'g-h-280', label:"Audi R8 Spyder"},
  {img:"/images/gallery/bentley-continental-gt.jpg", span:'g-h-280', label:"Bentley Continental GT"},
  {img:"/images/gallery/bmw-i8.jpg", span:'g-h-280', label:"BMW i8 Coupé"},
  {img:"/images/gallery/ferrari-812.jpg", span:'g-h-280', label:"Ferrari 812 Superfast"},
  {img:"/images/gallery/lamborghini-huracan.jpg", span:'g-h-280', label:"Lamborghini Huracán"},
  {img:"/images/gallery/maserati-mc20.jpg", span:'g-h-280', label:"Maserati MC20"},
  {img:"/images/gallery/mclaren-720s.jpg", span:'g-h-280', label:"McLaren 720S"},
  {img:"/images/gallery/mercedes-amg-gt.jpg", span:'g-h-280', label:"Mercedes-AMG GT"},
  {img:"/images/gallery/porsche-taycan.jpg", span:'g-h-280', label:"Porsche Taycan"},
  {img:"/images/gallery/range-rover-svr.jpg", span:'g-h-280', label:"Range Rover Sport SVR"},
  {img:"/images/gallery/rolls-royce-cullinan.jpg", span:'g-h-280', label:"Rolls-Royce Cullinan"},
];

const FALLBACK_IMG = '/images/cars/placeholder.jpg';

/* ============================================================
   3. HELPERS
   ============================================================ */
const $  = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
function formatPrice(n){ return new Intl.NumberFormat('en-US').format(n); }

/* ============================================================
   4. CAR CARD RENDER
   ============================================================ */
function carCard(car, isNew, idx, list) {
  const saved = Math.round(car.price * car.discount / 100);
  const finalP = car.price - saved;
  const badge = isNew
    ? `<span class="car-badge new-badge">جديد 2025</span>`
    : `<span class="car-badge">-${car.discount}% خصم</span>`;
  const kmBadge = isNew ? '' : `<span class="car-km-badge"><i class="fas fa-road"></i> ${car.km}</span>`;
  const waMsg = encodeURIComponent(`مرحباً، أريد معرفة تفاصيل سيارة ${car.brand} ${car.name} ${car.year}.`);
  return `
<div class="car-card reveal" data-brand="${car.brand}">
  <div class="car-img-wrap">
    <img src="${car.img}" alt="${car.brand} ${car.name}" width="800" height="450" class="zoomable"
         loading="lazy" onclick="openLightbox(this.getAttribute('src'))"
         onerror="this.onerror=null;this.src='${FALLBACK_IMG}'">
    ${badge}
    ${kmBadge}
  </div>
  <div class="car-body">
    <div class="car-brand-row">${car.brand}</div>
    <div class="car-name">${car.name}</div>
    <div class="car-year">${car.year} — ${car.color}</div>
    <div class="price-section">
      <div class="price-old">${formatPrice(car.price)} ج.م</div>
      <div class="price-new">${formatPrice(finalP)} ج.م</div>
      <div class="price-save">💰 وفر ${formatPrice(saved)} ج.م (-${car.discount}%)</div>
    </div>
    <div class="specs-mini">
      <span class="spec-mini-pill"><i class="fas fa-tachometer-alt"></i> ${car.engine}</span>
      <span class="spec-mini-pill"><i class="fas fa-cogs"></i> ${car.trans}</span>
      <span class="spec-mini-pill"><i class="fas fa-gas-pump"></i> ${car.fuel}</span>
      ${isNew ? '' : `<span class="spec-mini-pill"><i class="fas fa-road"></i> ${car.km}</span>`}
    </div>
    <div class="specs-mini">
      ${car.features.map(f=>`<span class="spec-mini-pill"><i class="fas fa-check"></i> ${f}</span>`).join('')}
    </div>
    <div class="car-actions">
      <a href="https://wa.me/201202022003?text=${waMsg}" target="_blank" class="action-wa">
        <i class="fab fa-whatsapp"></i> واتساب
      </a>
      <button type="button" class="action-details" data-details="${list}:${idx}">
        <i class="fas fa-eye"></i> التفاصيل
      </button>
      <a href="tel:01202022003" class="action-tel"><i class="fas fa-phone-alt"></i></a>
    </div>
  </div>
</div>`;
}

/* keeps whatever is actually rendered, so card details always open the right car */
const GRID_DATA = { new: [], used: [] };
const GRID_FULL = { new: [], used: [] };

function renderGrid(id, data, isNew, isFiltered) {
  const el = document.getElementById(id);
  const list = isNew ? 'new' : 'used';
  const rows = data || [];
  GRID_DATA[list] = rows;
  if (!isFiltered) GRID_FULL[list] = rows;
  if (el) el.innerHTML = rows.map((c, i) => carCard(c, isNew, i, list)).join('');
  const section = document.getElementById(list === 'new' ? 'new-cars' : 'used-cars');
  if (section) section.style.display = rows.length ? '' : 'none';
  observeReveal();
  attachDetailsHandlers();
}

function renderGallery() {
  const el = document.getElementById('galleryGrid');
  if(!el) return;
  el.innerHTML = galleryData.map(g=>`
    <div class="g-item ${g.span}" onclick="openLightbox('${g.img}')">
      <img src="${g.img}" alt="${g.label}" loading="lazy"
           onerror="this.onerror=null;this.src='${FALLBACK_IMG}'">
      <div class="g-overlay"><i class="fas fa-search-plus"></i></div>
    </div>
  `).join('');
}

/* ============================================================
   5. FILTERS
   ============================================================ */
let currentBrandNew = 'all';
let currentSearch = '';

function filterCars(type) {
  currentSearch = document.getElementById('searchNew').value.trim().toLowerCase();
  applyFilters();
}

function filterByBrand(type, brand, btn) {
  currentBrandNew = brand;
  const sel = document.getElementById('fBrand');
  if (sel) sel.value = '';
  document.querySelectorAll('#filterNew .filter-tab').forEach(b=>b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  applyFilters();
}

/* final price after the discount, used by the price filter */
function rowPrice(c) {
  const p = Number(c.price) || 0;
  const d = Number(c.discount) || 0;
  return Math.round(p - (p * d / 100));
}

function rowMatches(c, brand, search, band) {
  const matchBrand = !brand || c.brand === brand ||
    (brand === 'Other' && !['Mercedes','BMW','Porsche','Range Rover'].includes(c.brand));
  const hay = ((c.name || '') + ' ' + (c.brand || '')).toLowerCase();
  const matchSearch = !search || hay.includes(search);
  let matchPrice = true;
  if (band) {
    const parts = band.split('-');
    const lo = Number(parts[0]) || 0;
    const hi = Number(parts[1]) || Number.MAX_SAFE_INTEGER;
    const p = rowPrice(c);
    matchPrice = p >= lo && p <= hi;
  }
  return matchBrand && matchSearch && matchPrice;
}

/* يخفي شرائح السعر التي لا تحتوي أي سيارة حتى لا يختار المستخدم فلتراً فارغاً */
function syncPriceOptions() {
  const sel = document.getElementById('fPrice');
  if (!sel) return;
  const baseNew = GRID_FULL.new.length ? GRID_FULL.new : newCars;
  const baseUsed = GRID_FULL.used.length ? GRID_FULL.used : usedCars;
  const all = baseNew.concat(baseUsed);
  if (!all.length) return;
  [...sel.options].forEach(o => {
    if (!o.value) return;
    const parts = o.value.split('-');
    const lo = Number(parts[0]) || 0;
    const hi = Number(parts[1]) || Number.MAX_SAFE_INTEGER;
    const n = all.filter(c => { const p = rowPrice(c); return p >= lo && p <= hi; }).length;
    o.hidden = n === 0;
    o.disabled = n === 0;
    if (n === 0 && sel.value === o.value) sel.value = '';
  });
}
window.syncPriceOptions = syncPriceOptions;
document.addEventListener('DOMContentLoaded', () => setTimeout(syncPriceOptions, 2500));

/* filters both grids: brand (chip or select), condition, price band, search */
function applyFilters() {
  syncPriceOptions();
  const selBrand = (document.getElementById('fBrand') || {}).value || '';
  if (selBrand) currentBrandNew = selBrand;
  const brand = currentBrandNew === 'all' ? '' : currentBrandNew;
  const type = (document.getElementById('fType') || {}).value || '';
  const band = (document.getElementById('fPrice') || {}).value || '';
  const search = ((document.getElementById('searchNew') || {}).value || '').trim().toLowerCase();
  currentSearch = search;

  const baseNew = GRID_FULL.new.length ? GRID_FULL.new : newCars;
  const baseUsed = GRID_FULL.used.length ? GRID_FULL.used : usedCars;
  const newRows = type === 'used' ? [] : baseNew.filter(c => rowMatches(c, brand, search, band));
  const usedRows = type === 'new' ? [] : baseUsed.filter(c => rowMatches(c, brand, search, band));

  renderGrid('newGrid', newRows, true, true);
  renderGrid('usedGrid', usedRows, false, true);

  if (!newRows.length && !usedRows.length) {
    const grid = document.getElementById('newGrid');
    if (grid) {
      grid.innerHTML = '<div class="no-results" style="grid-column:1/-1;text-align:center;padding:40px 10px;">' +
        '<i class="fas fa-car-side"></i><p style="color:var(--muted);margin-top:12px;">لا توجد سيارات مطابقة لهذا الفلتر.</p></div>';
    }
    const sec = document.getElementById('new-cars');
    if (sec) sec.style.display = '';
  }
}

/* ============================================================
   6. MODAL (Car Details)
   ============================================================ */
const overlay = document.getElementById('modalOverlay');
const modalInner = document.getElementById('modalInner');

function openModal(list, idx) {
  const src = (GRID_DATA[list] && GRID_DATA[list].length) ? GRID_DATA[list] : (list === 'new' ? newCars : usedCars);
  const car = src[idx];
  if(!car) return;
  const saved = Math.round(car.price * car.discount / 100);
  const finalP = car.price - saved;
  const waMsg = encodeURIComponent(`مرحباً، أريد الاستفسار عن ${car.brand} ${car.name} ${car.year}`);
  modalInner.innerHTML = `
    <img class="modal-img" src="${car.img}" alt="${car.brand} ${car.name}"
         onerror="this.onerror=null;this.src='${FALLBACK_IMG}'">
    <div class="modal-body">
      <h2>${car.brand} ${car.name}</h2>
      <div class="modal-sub">موديل ${car.year} • ${car.color} • ${list === 'new' ? 'جديدة' : 'مستعملة'}</div>
      <div class="modal-specs">
        <div class="modal-spec"><span>الممشى</span><b>${car.km}</b></div>
        <div class="modal-spec"><span>الوقود</span><b>${car.fuel}</b></div>
        <div class="modal-spec"><span>ناقل الحركة</span><b>${car.trans}</b></div>
        <div class="modal-spec"><span>المحرك</span><b>${car.engine}</b></div>
        <div class="modal-spec"><span>الماركة</span><b>${car.brand}</b></div>
        <div class="modal-spec"><span>الحالة</span><b>${list === 'new' ? 'جديدة' : 'مستعملة'}</b></div>
      </div>
      <div class="modal-price-row">
        <div class="modal-price">
          ${formatPrice(finalP)} <small>ج.م — بدلاً من ${formatPrice(car.price)}</small>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <a href="https://wa.me/201202022003?text=${waMsg}" target="_blank" class="btn btn-gold">
            <i class="fa-brands fa-whatsapp"></i> احجز معاينة
          </a>
          <a href="tel:01202022003" class="btn btn-outline">
            <i class="fa-solid fa-phone"></i> اتصل
          </a>
        </div>
      </div>
    </div>`;
  overlay.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  overlay.classList.remove('open');
  document.body.style.overflow = '';
}

document.getElementById('modalClose').addEventListener('click', closeModal);
overlay.addEventListener('click', e => { if(e.target === overlay) closeModal(); });
document.addEventListener('keydown', e => { if(e.key === 'Escape') closeModal(); });

function attachDetailsHandlers() {
  $$('[data-details]').forEach(btn => {
    if(btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', e => {
      e.preventDefault();
      const [list, idx] = btn.dataset.details.split(':');
      openModal(list, Number(idx));
    });
  });
}

/* ============================================================
   7. LIGHTBOX
   ============================================================ */
function openLightbox(src) {
  document.getElementById('lbImg').src = src;
  document.getElementById('lightbox').classList.add('active');
}
function closeLightbox() {
  document.getElementById('lightbox').classList.remove('active');
}
document.addEventListener('keydown', e => { if(e.key==='Escape') closeLightbox(); });
const lb = document.getElementById('lightbox');
if(lb) lb.addEventListener('click', e => { if(e.target === lb) closeLightbox(); });

/* ============================================================
   8. REVEAL
   ============================================================ */
function observeReveal() {
  const obs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if(e.isIntersecting){ e.target.classList.add('visible'); obs.unobserve(e.target); }
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
  document.querySelectorAll('.reveal:not(.visible)').forEach(el => obs.observe(el));
}

/* ============================================================
   9. NAV ACTIVE + SMOOTH
   ============================================================ */
const navLinks = document.querySelectorAll('.nav-links a');
window.addEventListener('scroll', () => {
  let pos = window.scrollY + 130;
  document.querySelectorAll('section[id]').forEach(sec => {
    if(sec.offsetTop <= pos && sec.offsetTop + sec.offsetHeight > pos) {
      navLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === `#${sec.id}`));
    }
  });
});
navLinks.forEach(a => {
  a.addEventListener('click', e => {
    const t = a.getAttribute('href');
    if(t && t.startsWith('#') && !t.startsWith('#/')) {
      e.preventDefault();
      const el = document.querySelector(t);
      if(el) el.scrollIntoView({behavior:'smooth',block:'start'});
      document.querySelector('.nav-links')?.classList.remove('open');
    }
  });
});
const menuToggle = document.getElementById('menuToggle');
if(menuToggle){
  menuToggle.addEventListener('click', () => {
    document.querySelector('.nav-links')?.classList.toggle('open');
  });
}
const header = document.getElementById('header');
if(header){
  window.addEventListener('scroll', () => {
    header.classList.toggle('scrolled', window.scrollY > 40);
  });
}

/* ============================================================
   10. FILTER EVENTS
   ============================================================ */
const fBrandEl = document.getElementById('fBrand');
const fTypeEl = document.getElementById('fType');
const fPriceEl = document.getElementById('fPrice');
const applyFilterEl = document.getElementById('applyFilter');
if(applyFilterEl){
  applyFilterEl.addEventListener('click', () => {
    const brand = fBrandEl.value;
    const type = fTypeEl.value;
    const price = fPriceEl.value;
    if(brand) currentBrandNew = brand;
    else currentBrandNew = 'all';
    applyFilters();
    document.getElementById('new-cars')?.scrollIntoView({behavior:'smooth'});
  });
}

/* ============================================================
   11. TOAST
   ============================================================ */
let toastTimer;
function showToast(msg, icon = 'fa-circle-check'){
  const toast = document.getElementById('toast');
  if(!toast) return;
  document.getElementById('toastMsg').textContent = msg;
  toast.querySelector('i').className = `fa-solid ${icon}`;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}

/* ============================================================
   12. CONTACT FORM
   ============================================================ */
(function(){
  const btn = document.getElementById('cfBtn');
  if(!btn) return;
  let sending = false;
  btn.addEventListener('click', async () => {
    if(sending) return;
    const err = document.getElementById('cfErr'), ok = document.getElementById('cfOk');
    err.style.display='none'; ok.style.display='none';
    const body = {
      name:    document.getElementById('cf_name').value.trim(),
      email:   document.getElementById('cf_email').value.trim(),
      phone:   document.getElementById('cf_phone').value.trim(),
      subject: document.getElementById('cf_subject').value.trim(),
      message: document.getElementById('cf_msg').value.trim()
    };
    if(!body.name || !body.email || (body.message||'').length < 5){
      err.style.display='block';
      err.textContent='يرجى إدخال الاسم والبريد ورسالة لا تقل عن 5 أحرف.';
      return;
    }
    sending = true; btn.disabled = true;
    btn.innerHTML = 'جاري الإرسال...';
    try {
      const base = window.__API_BASE__ || '/api'; // تم التعديل ليعمل مع السيرفر
      const r = await fetch(base + '/contact', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify(body)
      });
      const d = await r.json();
      if(!r.ok) throw new Error(d.message || 'فشل الإرسال');
      ok.style.display='block';
      ok.textContent='تم استلام رسالتك بنجاح ✅ سنتواصل معك قريباً.';
      ['cf_name','cf_email','cf_phone','cf_subject','cf_msg'].forEach(id => {
        document.getElementById(id).value='';
      });
    } catch(e){
      err.style.display='block';
      err.textContent = e.message + ' (تأكد أن السيرفر يعمل)';
    }
    sending = false; btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-paper-plane"></i> إرسال الرسالة';
  });
})();

/* ============================================================
   13. INIT
   ============================================================ */
renderGrid('newGrid', newCars, true);
renderGrid('usedGrid', usedCars, false);
renderGallery();
observeReveal();

const yearEl = document.getElementById('year');
if(yearEl) yearEl.textContent = new Date().getFullYear();

/* ============================================================
   14. ROUTER
   ============================================================ */
(function () {
  var VIEWS = ['home','catalog','vehicle','login','account','admin'];
  function parse() {
    var h = location.hash || '';
    if (h.indexOf('#/') !== 0) {
      return { name: 'home', params: new URLSearchParams(), anchor: h.length > 1 ? h.slice(1) : '' };
    }
    var rest = h.slice(2);
    var qi = rest.indexOf('?');
    var name = (qi === -1 ? rest : rest.slice(0, qi)).split('/')[0] || 'home';
    var params = new URLSearchParams(qi === -1 ? '' : rest.slice(qi + 1));
    if (VIEWS.indexOf(name) === -1) name = 'home';
    return { name: name, params: params, anchor: '' };
  }
  function show(name) {
    VIEWS.forEach(function (v) {
      var el = document.getElementById('ek-view-' + v);
      if (!el) return;
      if (v === name) el.removeAttribute('hidden');
      else el.setAttribute('hidden', '');
    });
  }
  function navigate(name, params) {
    var qs = params ? (typeof params === 'string' ? params : new URLSearchParams(params).toString()) : '';
    var target = '#/' + name + (qs ? '?' + qs : '');
    if (location.hash === target) render();
    else location.hash = target;
  }
  function scrollToId(id) {
    var el = document.getElementById(id);
    if (el) setTimeout(function () { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
  }
  function render() {
    var r = parse();
    show(r.name);
    if (r.name !== 'home') window.scrollTo(0, 0);
    if (r.name === 'home') {
      if (typeof observeReveal === 'function') { try { observeReveal(); } catch (e) { /* ignore */ } }
      var to = r.params.get('to');
      if (to) scrollToId(to); else if (r.anchor) scrollToId(r.anchor);
    }
  }
  window.addEventListener('hashchange', render);
  window.ElKotRouter = { render: render, go: navigate, navigate: navigate };
  render();
})();

/* ============================================================
   15. فتح قسم محدد تلقائياً عند فتح تاب جديد (?section=)
   ============================================================ */
window.addEventListener('load', () => {
  // 1) معالجة الروابط التي تحتوي على ?section=...
  const params = new URLSearchParams(window.location.search);
  const section = params.get('section');
  if (section) {
    const el = document.getElementById(section);
    if (el) {
      setTimeout(() => {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 300);
    }
  }

  // 2) معالجة الروابط القديمة التي تحتوي على #home / #contact ... (احتياطي)
  const hash = window.location.hash;
  if (hash && !hash.startsWith('#/')) {
    const id = hash.slice(1);
    const el = document.getElementById(id);
    if (el) {
      setTimeout(() => {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 300);
    }
  }
});

/* ============================================================
   16. CHROME FIT — header sits under the real top-bar height and the
   demo note starts below both (mobile top-bar wraps to several rows)
   ============================================================ */
function fitChrome(){
  const tb = document.querySelector('.topbar');
  const hd = document.getElementById('header');
  const topH = tb ? tb.offsetHeight : 0;
  if (hd) hd.style.top = topH + 'px';
  const chromeH = topH + (hd ? hd.offsetHeight : 0);
  const hero = document.querySelector('#ek-view-home .hero');
  if (hero && !hero.closest('[hidden]')) hero.style.paddingTop = (chromeH + 40) + 'px';
}
window.addEventListener('resize', fitChrome);
window.addEventListener('load', () => { fitChrome(); setTimeout(fitChrome, 400); });
setTimeout(fitChrome, 200);
