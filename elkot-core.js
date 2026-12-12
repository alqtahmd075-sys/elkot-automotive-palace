/* ============================================================
   EL KOT — Core (API client + router + catalog/vehicle)
   محرك الواجهة: يربط index.html بـ REST API
   ============================================================ */
(function () {
  const API = (localStorage.getItem('elkot_api_base') ||
    (location.protocol.startsWith('http') ? '' : 'http://localhost:3002')) + '/api';

  const token = () => localStorage.getItem('elkot_token');
  const FALLBACK_IMG = '/images/cars/placeholder.jpg';

  async function api(path, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    if (token()) headers['Authorization'] = 'Bearer ' + token();
    const r = await fetch(API + path, { ...opts, headers, body: opts.body === '{}' ? '{}' : opts.body });
    let d = {};
    try { d = await r.json(); } catch (_) {}
    if (!r.ok) throw new Error(d.message || 'خطأ ' + r.status);
    return d;
  }

  const AR_COND = { NEW: 'جديدة', USED: 'مستعملة' };
  const AR_CAR_STATUS = { AVAILABLE: 'متاح', SOLD: 'مباع', RESERVED: 'محجوز', PENDING: 'قيد المراجعة' };
  const AR_CAT = { SEDAN: 'سيدان', SUV: 'SUV', SPORT: 'رياضية', COUPE: 'كوبيه', HATCHBACK: 'هاتشباك', CONVERTIBLE: 'كشف', PICKUP: 'بيك أب', WAGON: 'ستيشن' };
  const ar = (map, v) => map[v] || v || '-';
  const fmt = (n) => Number(n || 0).toLocaleString('en-US') + ' ج.م';
  const finalPrice = (c) => (c && c.salePrice != null ? c.salePrice : (c ? c.price : 0));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const img = (c) => {
    if (!c) return FALLBACK_IMG;
    if (c.mainImage) return c.mainImage;
    const i = (c.images || [])[0];
    return (i && (i.imageUrl || i)) || FALLBACK_IMG;
  };
  // كروت الكتالوج بتعرض الصورة في مساحة ~390px، فمش محتاجة نسخة 1280px.
  // هوست ويكيميديا بيدي مقاسات جاهزة بس (960 و1280...)؛ 800px بيرجع 400، فبنستخدم 960.
  const CARD_IMG_W = 960;
  const cardImg = (c) => {
    const u = String(img(c) || '');
    if (u.indexOf('/wikipedia/commons/thumb/') === -1) return u;
    return u.replace(/\/\d+px-/, '/' + CARD_IMG_W + 'px-');
  };

  window.ElKot = { API_BASE: API, api, fmt, finalPrice, esc, img, views: {}, SPA: true };

  /* ---------------- Router ---------------- */
  const VIEWS = ['home', 'catalog', 'vehicle', 'login', 'account', 'admin'];
  function go(route) {
    // البوابة: الزائر لازم يعمل حساب الأول، وبعدها يشوف الكتالوج.
    // صفحة الدخول/التسجيل وحدها مفتوحة قبل الحساب.
    const GATED = ['home', 'catalog', 'vehicle', 'account', 'admin'];
    if (GATED.includes((route || 'home').split('/')[0]) && !window.EK_AUTHED) {
      route = 'login';
      try { history.replaceState(null, '', location.pathname + location.search + '#/login'); } catch (e) {}
    }
    let name = (route || 'home').split('/')[0] || 'home';
    let anchor = '';
    if (!VIEWS.includes(name)) { anchor = name; name = 'home'; } // #contact / #owner ... = section inside home
    if (name === 'vehicle') { renderVehicle(route.split('/')[1]); }
    if (name === 'catalog') { loadCatalog(); }
    VIEWS.forEach((v) => {
      const el = document.getElementById('ek-view-' + v);
      if (el) el.hidden = v !== name;
    });
    window.scrollTo({ top: 0 });
    if (anchor) {
      const target = document.getElementById(anchor);
      if (target) setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
    }
    if (ElKot.views[name]) try { ElKot.views[name](); } catch (e) { console.error(e); }
  }
  window.ElKotRouter = { go };
  window.addEventListener('hashchange', () => go(location.hash.replace('#/', '')));

  /* ---------------- Home: featured from API ---------------- */
  const money = (n) => '<bdi dir="ltr">' + Number(n || 0).toLocaleString('en-US') + ' ج.م</bdi>';
  function fillFeatured(list) {
    const sec = document.getElementById('featured');
    if (!sec || !list || !list.length) return;
    const feat = list.find((c) => /maybach/i.test(String(c.brand) + ' ' + String(c.name))) || list.find((c) => c.featured) || null;
    const oldEl = sec.querySelector('.featured-price-old');
    const newEl = sec.querySelector('.featured-price-new');
    const discEl = sec.querySelector('.featured-discount');
    if (!feat) {
      if (oldEl) oldEl.hidden = true;
      if (newEl) newEl.hidden = true;
      if (discEl) discEl.hidden = true;
      return;
    }
    const nameEl = sec.querySelector('.featured-name');
    if (nameEl) nameEl.textContent = (feat.brand + ' ' + feat.name + (feat.year ? ' ' + feat.year : '')).trim();
    const pill = sec.querySelector('.spec-row .spec-pill');
    if (pill && feat.engine) pill.innerHTML = '<i class="fas fa-tachometer-alt"></i> ' + esc(feat.engine);
    if (oldEl) {
      if (feat.salePrice != null) { oldEl.innerHTML = money(feat.price); oldEl.hidden = false; } else { oldEl.hidden = true; }
    }
    if (newEl) { newEl.innerHTML = money(feat.salePrice != null ? feat.salePrice : feat.price); newEl.hidden = false; }
    if (discEl) {
      if (feat.discountPercentage) {
        discEl.textContent = '🔥 خصم ' + Math.round(feat.discountPercentage) + '% — عرض محدود';
        discEl.hidden = false;
      } else { discEl.hidden = true; }
    }
    const wa = sec.querySelector('a.btn-primary');
    if (wa) wa.href = 'https://wa.me/201202022003?text=' + encodeURIComponent('أريد تفاصيل ' + feat.brand + ' ' + feat.name + ' المعروضة على موقع El Kot');
  }
  /* ---------------- Home: discount claims come from the catalogue ---------------- */
  // The page used to promise a discount ceiling the catalogue never reached. The number
  // written on the page is now the biggest real discount in the live data, and when there
  // is no discount at all the sentence carries no number.
  function applyDiscountClaims(rows) {
    const pct = (n) => Math.floor(Number(n) || 0);
    const maxOff = (list) => list.reduce((m, c) => Math.max(m, Number(c.discountPercentage) || 0), 0);
    const all = pct(maxOff(rows));
    const nw = pct(maxOff(rows.filter((c) => c.condition === 'NEW')));
    const us = pct(maxOff(rows.filter((c) => c.condition === 'USED')));
    const hero = document.getElementById('heroClaim');
    if (hero) {
      hero.innerHTML = all >= 1
        ? 'خصومات تصل إلى <strong style="color:var(--gold-light)">' + all + '%</strong>'
        : 'خصومات على أسعار مختارة';
    }
    const ns = document.getElementById('newCarsSub');
    if (ns) {
      ns.textContent = nw >= 1
        ? 'خصومات استثنائية تصل إلى ' + nw + '% على أحدث الموديلات'
        : 'أحدث الموديلات بأسعار السوق المصري';
    }
    const uel = document.getElementById('usedCarsSub');
    if (uel) {
      uel.textContent = 'فحص 200 نقطة | ضمان كامل' + (us >= 1 ? ' | خصومات تصل إلى ' + us + '%' : '');
    }
  }

  async function loadHome() {
    try {
      const r = await api('/cars?limit=100');
      if (r.data && r.data.length) applyDiscountClaims(r.data);
      if (r.data && r.data.length) fillFeatured(r.data);
      if (r.data && r.data.length && typeof window.renderGrid === 'function') {
        const map = (c) => ({
          brand: c.brand, name: c.name, year: String(c.year), price: c.price,
          discount: c.discountPercentage || 0, engine: c.engine || '', trans: c.transmission || '',
          fuel: c.fuelType || '', km: c.condition === 'USED' ? 'مستعمل' : '0 كم',
          color: ((c.colors || [])[0] || {}).name || '', img: img(c),
          features: (c.features || []).slice(0, 4), _id: c.id,
        });
        const nw = r.data.filter((c) => c.condition === 'NEW');
        const us = r.data.filter((c) => c.condition === 'USED');
        if (nw.length) renderGrid('newGrid', nw.map(map), true);
        if (us.length) renderGrid('usedGrid', us.map(map), false);
      }
    } catch (_) { /* offline: script.js hardcoded arrays still render */ }
  }

  /* ---------------- Catalog ---------------- */
  let page = 1, lastTotal = 0;
  const PER = 9;
  function readFilters() {
    return {
      search: (document.getElementById('f_search') || {}).value || '',
      brand: (document.getElementById('f_brand') || {}).value || '',
      condition: (document.getElementById('f_cond') || {}).value || '',
      sort: (document.getElementById('f_sort') || {}).value || 'newest',
      min: (document.getElementById('f_min') || {}).value || '',
      max: (document.getElementById('f_max') || {}).value || '',
    };
  }
  async function loadCatalog() {
    const grid = document.getElementById('grid');
    if (!grid) return;
    const f = readFilters();
    const qs = new URLSearchParams({ limit: 100 });
    if (f.search) qs.set('search', f.search);
    if (f.brand) qs.set('brand', f.brand);
    if (f.condition) qs.set('condition', f.condition);
    try {
      const r = await api('/cars?' + qs);
      let data = r.data || [];
      if (f.min) data = data.filter((c) => finalPrice(c) >= +f.min);
      if (f.max) data = data.filter((c) => finalPrice(c) <= +f.max);
      if (f.sort === 'price_asc') data.sort((a, b) => finalPrice(a) - finalPrice(b));
      if (f.sort === 'price_desc') data.sort((a, b) => finalPrice(b) - finalPrice(a));
      if (f.sort === 'discount') data.sort((a, b) => (b.discountPercentage || 0) - (a.discountPercentage || 0));
      if (f.sort === 'oldest') data.sort((a, b) => (a.year || 0) - (b.year || 0));
      lastTotal = data.length;
      const pages = Math.max(1, Math.ceil(data.length / PER));
      if (page > pages) page = pages;
      const slice = data.slice((page - 1) * PER, page * PER);
      document.getElementById('count').textContent = `(${lastTotal} سيارة)`;
      document.getElementById('pageNo').textContent = `${page} / ${pages}`;
      const pv = document.getElementById('prevP'), nx = document.getElementById('nextP');
      if (pv) pv.disabled = page <= 1;
      if (nx) nx.disabled = page >= pages;
      grid.innerHTML = slice.length ? slice.map(card).join('') : '<p>لا توجد نتائج مطابقة.</p>';
    } catch (e) {
      grid.innerHTML = '<p style="color:var(--danger)">تعذر تحميل السيارات: ' + esc(e.message) + ' — تأكد أن السيرفر يعمل.</p>';
    }
  }
  function card(c) {
    const disc = c.discountPercentage ? `<span class="badge-off">-${Math.round(c.discountPercentage)}%</span>` : '';
    const cTitle = (c.brand + ' ' + (c.name || c.model) + (c.year ? ' ' + c.year : '')).trim();
    const cAsk = 'السلام عليكم، أنا مهتم بـ ' + cTitle + ' المعروضة على موقع El Kot بسعر ' + fmt(finalPrice(c)) + '. ممكن تفاصيل أكتر؟ ' + (location.origin + '/#/vehicle/' + c.id);
    const listPrice = Number(c.price) || 0;
    const salePrice = Number(finalPrice(c) || 0);
    const money = (n) => esc(n.toLocaleString('en-US')) + ' ج.م';
    const oldPrice = (Number(c.discountPercentage) > 0 && listPrice > salePrice)
      ? `<div class="price-old"><bdi dir="ltr">${money(listPrice)}</bdi></div>` : '';
    return `<article class="card car-card" onclick="location.hash='#/vehicle/${c.id}'" style="cursor:pointer">
      <div class="car-media">
        <img class="zoomable" src="${esc(cardImg(c))}" alt="${esc(c.brand + ' ' + c.model)}" onclick="event.stopPropagation();openLightbox(this.getAttribute('src'))" onerror="this.parentElement.classList.add('no-img')">
        <span class="no-img-label">الصورة غير متاحة لهذه العربية</span>
      </div>
      <div class="car-body">
        <h3>${esc(c.brand)} ${esc(c.name || c.model)} <small>${esc(String(c.year || ''))}</small></h3>
        <div class="price-section"><div class="price-new"><b style="white-space:nowrap"><bdi dir="ltr">${money(salePrice)}</bdi></b></div>${oldPrice}</div>
        <div class="card-actions">
          <button class="btn" onclick="event.stopPropagation();location.hash='#/vehicle/${c.id}'">التفاصيل</button>
          <a class="wa-icon" href="https://wa.me/201202022003?text=${encodeURIComponent(cAsk)}" target="_blank" rel="noopener" aria-label="تواصل واتساب" title="واتساب" onclick="event.stopPropagation()"><i class="fab fa-whatsapp"></i></a>
        </div>
      </div></article>`;
  }

  /* ---------------- Vehicle detail ---------------- */
  async function renderVehicle(id) {
    const box = document.getElementById('content');
    if (!box) return;
    box.innerHTML = '<p>جاري التحميل...</p>';
    try {
      const r = await api('/cars/' + id);
      const c = r.data;
      const galAll = (c.images || []).map((i) => i.imageUrl || i).filter(Boolean);
      if (c.mainImage) galAll.unshift(c.mainImage);
      const norm = (u) => String(u).replace(/^https?:\/\/[^/]+/, '');
      const seen = new Set(); const gal = [];
      galAll.forEach((u) => { const k = norm(u); if (!seen.has(k)) { seen.add(k); gal.push(u); } });
      const colors = c.colors || [];
      box.innerHTML = `
        <div class="v-grid">
          <div class="v-media"><img id="vMain" src="${esc(gal[0] || FALLBACK_IMG)}" onerror="this.src='${FALLBACK_IMG}'" alt="${esc(c.brand)}"></div>
          ${gal.length > 1 ? `<div class="v-thumbs">${gal.map((g, i) => `<img src="${esc(g)}" data-u="${esc(g)}" class="${i === 0 ? 'on' : ''}" onclick="document.getElementById('vMain').src=this.getAttribute('data-u')">`).join('')}</div>` : ''}
          <div class="v-info">
            <h2>${esc(c.brand)} ${esc(c.name || c.model)} <span class="muted">${esc(String(c.year || ''))}</span></h2>
            ${c.code ? `<div class="car-code">كود العربية: <b>${esc(c.code)}</b></div>` : ''}
            <div class="price-row"><b style="font-size:1.6rem">${fmt(finalPrice(c))}</b>${c.salePrice != null ? `<s>${fmt(c.price)}</s>` : ''}${c.discountPercentage ? `<span class="badge-off">-${Math.round(c.discountPercentage)}%</span>` : ''}</div>
            <ul class="specs">
              <li><i class="fas fa-gauge"></i> المحرك: ${esc(c.engine || '-')}</li>
              <li><i class="fas fa-cogs"></i> ناقل الحركة: ${esc(c.transmission || '-')}</li>
              <li><i class="fas fa-gas-pump"></i> الوقود: ${esc(c.fuelType || '-')}</li>
              <li><i class="fas fa-layer-group"></i> الفئة: ${esc(ar(AR_CAT, c.category))}</li>
              <li><i class="fas fa-tag"></i> الحالة: ${esc(ar(AR_COND, c.condition))}</li>
              <li><i class="fas fa-circle-check"></i> التوفر: ${esc(ar(AR_CAR_STATUS, c.status))}</li>
              ${c.mileage ? `<li><i class="fas fa-road"></i> الممشى: ${esc(Number(c.mileage).toLocaleString('en-US'))} كم</li>` : ''}
              ${c.branch ? `<li><i class="fas fa-location-dot"></i> الفرع: ${esc(c.branch)}</li>` : ''}
              ${(c.colors || []).length ? `<li><i class="fas fa-palette"></i> الألوان: ${esc((c.colors || []).map(x => x.name || x).filter(Boolean).join('، '))}</li>` : ''}
            </ul>
            <p>${esc(c.description || '')}</p>
            ${(c.features || []).length ? `<ul class="feats">${c.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
            <div class="v-cta">
              <a class="wa-icon wa-icon-lg" id="askWa" target="_blank" rel="noopener" aria-label="تواصل واتساب" title="واتساب"><i class="fab fa-whatsapp"></i></a>
            </div>
          </div>
        </div>`;
      const carTitle = (c.brand + ' ' + (c.name || c.model) + (c.year ? ' ' + c.year : '')).trim();
      const carUrl = location.origin + '/#/vehicle/' + c.id;
      const askText = 'السلام عليكم، أنا مهتم بـ ' + carTitle + ' المعروضة على موقع El Kot بسعر ' + fmt(finalPrice(c)) + '. ممكن تفاصيل أكتر؟ ' + carUrl;
      document.getElementById('askWa').href = 'https://wa.me/201202022003?text=' + encodeURIComponent(askText);
    } catch (e) {
      box.innerHTML = '<p style="color:var(--danger)">تعذر تحميل السيارة: ' + esc(e.message) + '</p>';
    }
  }

  /* ---------------- Boot ---------------- */
  // يتحقق من الجلسة على السيرفر: توكن مزيف أو منتهي لا يفتح البوابة
  async function verifySession() {
    const t = token();
    if (!t) return false;
    try {
      const r = await fetch(API + '/me', { headers: { Authorization: 'Bearer ' + t } });
      return r.ok;
    } catch (_) { return false; }
  }
  function openGate() {
    window.EK_GATE = false;
    window.EK_AUTHED = true;
    document.documentElement.classList.remove('ek-gate');
    // شاشة "جارٍ التحقق من جلستك" في صفحة الحساب كانت بتفضل فوق الصفحة للأبد
    const g = document.getElementById('gate');
    if (g) g.classList.add('hide');
  }
  function closeGate() {
    window.EK_GATE = true;
    window.EK_AUTHED = false;
    document.documentElement.classList.add('ek-gate');
    try { localStorage.removeItem('elkot_token'); localStorage.removeItem('token'); localStorage.removeItem('elkot_name'); localStorage.removeItem('userName'); } catch (e) {}
  }
  window.EK_OPEN_GATE = openGate;
  window.EK_CLOSE_GATE = closeGate;

  document.addEventListener('DOMContentLoaded', async () => {
    const authed = await verifySession();
    if (authed) openGate(); else closeGate();
    const gateEl = document.getElementById('gate');
    if (gateEl) gateEl.classList.add('hide');
    if (!location.hash || location.hash === '#/') {
      const start = window.EK_AUTHED ? '#/home' : '#/login';
      try { history.replaceState(null, '', location.pathname + location.search + start); } catch (e) { location.hash = start; }
    }
    go(location.hash.replace('#/', '') || 'home');
    loadHome();
    document.documentElement.classList.remove('ek-boot');
    const ab = document.getElementById('applyBtn');
    if (ab) ab.onclick = () => { page = 1; loadCatalog(); };
    // ترقيم صفحات الكتالوج (كان الزرّين بدون أي وظيفة)
    const pv = document.getElementById('prevP'), nx = document.getElementById('nextP');
    if (pv) pv.onclick = () => { if (page > 1) { page--; loadCatalog(); } };
    if (nx) nx.onclick = () => { const pages = Math.max(1, Math.ceil(lastTotal / PER)); if (page < pages) { page++; loadCatalog(); } };
  });

  // expose admin activation hook used by admin.js
  ElKot.views.admin = ElKot.views.admin || null;
})();
