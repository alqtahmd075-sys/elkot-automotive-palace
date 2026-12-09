/* ============================================================
   EL KOT — Core (API client + router + catalog/cart/checkout)
   محرك الواجهة: يربط index.html بـ REST API
   ============================================================ */
(function () {
  const API = (localStorage.getItem('elkot_api_base') ||
    (location.protocol.startsWith('http') ? '' : 'http://localhost:3002')) + '/api';

  const token = () => localStorage.getItem('elkot_token');
  const FALLBACK_IMG = 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=800&q=80';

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

  const fmt = (n) => Number(n || 0).toLocaleString('en-US') + ' ج.م';
  const finalPrice = (c) => (c && c.salePrice != null ? c.salePrice : (c ? c.price : 0));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const img = (c) => {
    if (!c) return FALLBACK_IMG;
    if (c.mainImage) return c.mainImage;
    const i = (c.images || [])[0];
    return (i && (i.imageUrl || i)) || FALLBACK_IMG;
  };

  window.ElKot = { API_BASE: API, api, fmt, finalPrice, esc, img, views: {}, SPA: true };

  /* ---------------- Router ---------------- */
  const VIEWS = ['home', 'catalog', 'vehicle', 'cart', 'checkout', 'login', 'account', 'admin'];
  function go(route) {
    let name = (route || 'home').split('/')[0] || 'home';
    let anchor = '';
    if (!VIEWS.includes(name)) { anchor = name; name = 'home'; } // #contact / #owner ... = section inside home
    if (name === 'vehicle') { renderVehicle(route.split('/')[1]); }
    if (name === 'checkout') { renderCheckout(); }
    if (name === 'cart') { renderCart(); }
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
  async function loadHome() {
    try {
      const r = await api('/cars?featured=1&limit=8');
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
      grid.innerHTML = slice.length ? slice.map(card).join('') : '<p>لا توجد نتائج مطابقة.</p>';
    } catch (e) {
      grid.innerHTML = '<p style="color:var(--danger)">تعذر تحميل السيارات: ' + esc(e.message) + ' — تأكد أن السيرفر يعمل.</p>';
    }
  }
  function card(c) {
    const disc = c.discountPercentage ? `<span class="badge-off">-${Math.round(c.discountPercentage)}%</span>` : '';
    return `<article class="card car-card" onclick="location.hash='#/vehicle/${c.id}'" style="cursor:pointer">
      <div class="car-media"><img loading="lazy" src="${esc(img(c))}" alt="${esc(c.brand + ' ' + c.model)}" onerror="this.src='${FALLBACK_IMG}'">${disc}</div>
      <div class="car-body">
        <h3>${esc(c.brand)} ${esc(c.name || c.model)} <small>${esc(String(c.year || ''))}</small></h3>
        <p class="muted">${esc(c.engine || '')} • ${esc(c.transmission || '')} • ${esc(c.fuelType || '')}</p>
        <div class="price-row">
          <b>${fmt(finalPrice(c))}</b>
          ${c.salePrice != null ? `<s>${fmt(c.price)}</s>` : ''}
        </div>
        <button class="btn">عرض التفاصيل</button>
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
      const gal = (c.images || []).map((i) => i.imageUrl || i);
      if (!gal.includes(c.mainImage) && c.mainImage) gal.unshift(c.mainImage);
      const colors = c.colors || [];
      box.innerHTML = `
        <div class="v-grid">
          <div class="v-media"><img id="vMain" src="${esc(gal[0] || FALLBACK_IMG)}" onerror="this.src='${FALLBACK_IMG}'" alt="${esc(c.brand)}"></div>
          <div class="v-thumbs">${gal.map((g, i) => `<img src="${esc(g)}" data-u="${esc(g)}" class="${i === 0 ? 'on' : ''}" onclick="document.getElementById('vMain').src=this.getAttribute('data-u')">`).join('')}</div>
          <div class="v-info">
            <h2>${esc(c.brand)} ${esc(c.name || c.model)} <span class="muted">${esc(String(c.year || ''))}</span></h2>
            <div class="price-row"><b style="font-size:1.6rem">${fmt(finalPrice(c))}</b>${c.salePrice != null ? `<s>${fmt(c.price)}</s>` : ''}${c.discountPercentage ? `<span class="badge-off">-${Math.round(c.discountPercentage)}%</span>` : ''}</div>
            <ul class="specs">
              <li><i class="fas fa-gauge"></i> المحرك: ${esc(c.engine || '-')}</li>
              <li><i class="fas fa-cogs"></i> ناقل الحركة: ${esc(c.transmission || '-')}</li>
              <li><i class="fas fa-gas-pump"></i> الوقود: ${esc(c.fuelType || '-')}</li>
              <li><i class="fas fa-tag"></i> الحالة: ${esc(c.condition || '-')}</li>
              <li><i class="fas fa-circle-check"></i> متاح: ${esc(c.status || '-')}</li>
            </ul>
            <p>${esc(c.description || '')}</p>
            ${(c.features || []).length ? `<ul class="feats">${c.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
            <div style="display:flex;gap:10px;flex-wrap:wrap">
              <button class="btn-buy" id="buyNow">اشترِ الآن</button>
              <a class="btn-ghost" href="https://wa.me/201202022003" target="_blank">واتساب</a>
            </div>
          </div>
        </div>`;
      document.getElementById('buyNow').onclick = () => {
        localStorage.setItem('elkot_buy', JSON.stringify({ carId: c.id, color: ((colors[0] || {}).name || '') }));
        location.hash = '#/checkout';
      };
    } catch (e) {
      box.innerHTML = '<p style="color:var(--danger)">تعذر تحميل السيارة: ' + esc(e.message) + '</p>';
    }
  }

  /* ---------------- Cart ---------------- */
  const cart = {
    get: () => JSON.parse(localStorage.getItem('elkot_cart') || '[]'),
    set: (v) => localStorage.setItem('elkot_cart', JSON.stringify(v)),
    add: (id, color) => { const a = cart.get(); a.push({ carId: id, color: color || '' }); cart.set(a); },
    clear: () => cart.set([]),
  };
  window.ElKotCart = cart;

  async function renderCart() {
    const items = cart.get();
    const box = document.getElementById('cartItems');
    const totalEl = document.getElementById('cartTotal');
    const cntEl = document.getElementById('cartCount');
    if (!box) return;
    let total = 0;
    box.innerHTML = '';
    for (const it of items) {
      try {
        const r = await api('/cars/' + it.carId);
        const c = r.data; total += finalPrice(c);
        box.insertAdjacentHTML('beforeend', `<div class="cart-item">
          <img src="${esc(img(c))}" onerror="this.src='${FALLBACK_IMG}'" alt="">
          <div><b>${esc(c.brand)} ${esc(c.name || c.model)}</b><span class="muted">${it.color || ''}</span>
          <div class="price-row"><b>${fmt(finalPrice(c))}</b></div></div>
          <button class="btn-ghost" onclick="ElKotCartRemove(${c.id})">إزالة</button></div>`);
      } catch (_) {}
    }
    if (!items.length) box.innerHTML = '<p>سلتك فارغة — <a href="#/catalog" style="color:var(--gold)">تصفح السيارات</a></p>';
    cntEl.textContent = items.length;
    totalEl.textContent = fmt(total);
  }
  window.ElKotCartRemove = (id) => { cart.set(cart.get().filter((i) => i.carId !== id)); renderCart(); };

  /* ---------------- Checkout ---------------- */
  const PAY_METHODS = [
    { id: 'CASH_ON_DELIVERY', label: 'دفع عند الاستلام', icon: 'fa-money-bill-wave', info: 'ادفع نقداً عند استلام السيارة بالمعرض.' },
    { id: 'INSTAPAY', label: 'InstaPay', icon: 'fa-bolt', info: 'حوّل المبلغ على رقم InstaPay 01202022003 وأرسل صورة التحويل واتساب.' },
    { id: 'VODAFONE_CASH', label: 'فودافون كاش', icon: 'fa-mobile-screen', info: 'حوّل على 01021496722 وأرسل إثبات التحويل واتساب.' },
    { id: 'BANK_TRANSFER', label: 'تحويل بنكي', icon: 'fa-building-columns', info: 'سترسل لك خدمة العملاء تفاصيل الحساب البنكي بعد تأكيد الطلب.' },
  ];

  async function renderCheckout() {
    const pays = document.getElementById('pays');
    if (!pays) return;
    const buy = JSON.parse(localStorage.getItem('elkot_buy') || 'null') || { carId: (cart.get()[0] || {}).carId };
    const box = document.getElementById('carBox');
    const colorBox = document.getElementById('colorBox');
    const colorName = document.getElementById('colorName');
    let car = null;
    try {
      if (buy.carId) car = (await api('/cars/' + buy.carId)).data;
    } catch (_) {}
    document.getElementById('trackBtn').onclick = async () => {
      const res = document.getElementById('trackRes');
      const num = document.getElementById('trackNo').value.trim();
      if (!num) return;
      try {
        const r = await api('/orders/track/' + encodeURIComponent(num));
        const o = r.data;
        res.innerHTML = `<div class="row"><span>رقم الطلب</span><b>${esc(o.orderNumber)}</b></div>
          <div class="row"><span>حالة الطلب</span><b>${esc(o.orderStatus)}</b></div>
          <div class="row"><span>حالة الدفع</span><b>${esc(o.paymentStatus)}</b></div>
          <div class="row"><span>الإجمالي</span><b>${fmt(o.totalAmount)}</b></div>`;
      } catch (e) { res.innerHTML = `<p style="color:var(--danger)">${esc(e.message)}</p>`; }
    };
    if (!car) { box.innerHTML = '<p>لا توجد سيارة محددة — <a href="#/catalog" style="color:var(--gold)">اختر سيارة أولاً</a></p>'; return; }
    box.innerHTML = `<div style="display:flex;gap:12px;align-items:center"><img src="${esc(img(car))}" style="width:140px;height:90px;object-fit:cover;border-radius:10px" onerror="this.src='${FALLBACK_IMG}'"><div><b>${esc(car.brand)} ${esc(car.name || car.model)}</b><div class="muted">${esc(String(car.year || ''))}</div><div class="price-row"><b>${fmt(finalPrice(car))}</b></div></div></div>`;
    const colors = (car.colors || []).length ? car.colors : [{ name: 'قياسي', available: true }];
    let picked = buy.color || colors[0].name;
    colorBox.innerHTML = colors.map((c) => `<button class="swatch ${c.name === picked ? 'on' : ''}" data-c="${esc(c.name)}">${esc(c.name)}</button>`).join('');
    colorName.textContent = 'اللون: ' + picked;
    colorBox.querySelectorAll('.swatch').forEach((s) => s.onclick = () => {
      picked = s.getAttribute('data-c'); colorName.textContent = 'اللون: ' + picked;
      colorBox.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('on', x === s));
      paintSummary();
    });
    let pay = PAY_METHODS[0].id;
    pays.innerHTML = PAY_METHODS.map((p) => `<button class="pay ${p.id === pay ? 'on' : ''}" data-p="${p.id}"><i class="fas ${p.icon}"></i> ${p.label}</button>`).join('');
    const payInfo = document.getElementById('payInfo');
    const setInfo = () => { const p = PAY_METHODS.find((x) => x.id === pay); payInfo.textContent = p ? p.info : ''; };
    pays.querySelectorAll('.pay').forEach((b) => b.onclick = () => {
      pay = b.getAttribute('data-p'); pays.querySelectorAll('.pay').forEach((x) => x.classList.toggle('on', x === b)); setInfo();
    });
    setInfo();
    const summary = document.getElementById('summary');
    function paintSummary() {
      summary.innerHTML = `<div class="row"><span>السيارة</span><b>${esc(car.brand)} ${esc(car.name || car.model)}</b></div>
        <div class="row"><span>اللون</span><b>${esc(picked)}</b></div>
        <div class="row"><span>الدفع</span><b>${esc((PAY_METHODS.find((x) => x.id === pay) || {}).label || pay)}</b></div>
        <div class="row"><span>الإجمالي</span><b style="color:var(--gold-light)">${fmt(finalPrice(car))}</b></div>`;
    }
    paintSummary();
    document.getElementById('submitBtn').onclick = async () => {
      const err = document.getElementById('err');
      err.style.display = 'none';
      const name = document.getElementById('f_name').value.trim();
      const phone = document.getElementById('f_phone').value.trim();
      if (!name || !phone) { err.textContent = 'أدخل الاسم ورقم الهاتف'; err.style.display = 'block'; return; }
      try {
        const r = await api('/orders', { method: 'POST', body: JSON.stringify({
          customer: { name, phone, email: document.getElementById('f_email').value.trim(), address: document.getElementById('f_address').value.trim() },
          carId: car.id, color: picked, paymentMethod: pay, notes: document.getElementById('f_notes').value.trim(),
        }) });
        const o = r.data;
        cart.set(cart.get().filter((i) => i.carId !== car.id));
        localStorage.removeItem('elkot_buy');
        document.getElementById('flowWrap').style.display = 'none';
        document.getElementById('successWrap').style.display = 'block';
        document.getElementById('successBox').innerHTML = `<div class="row"><span>رقم الطلب</span><b>${esc(o.orderNumber)}</b></div>
          <div class="row"><span>السيارة</span><b>${esc(car.brand)} ${esc(car.name || car.model)}</b></div>
          <div class="row"><span>الإجمالي</span><b>${fmt(o.totalAmount)}</b></div>`;
        document.getElementById('sWa').href = `https://wa.me/201202022003?text=${encodeURIComponent('طلبي رقم ' + o.orderNumber + ' — ' + car.brand + ' ' + (car.name || car.model))}`;
      } catch (e) {
        err.textContent = e.message; err.style.display = 'block';
      }
    };
  }

  /* ---------------- Boot ---------------- */
  document.addEventListener('DOMContentLoaded', () => {
    if (!location.hash) location.hash = '#/home';
    go(location.hash.replace('#/', '') || 'home');
    loadHome();
    const ab = document.getElementById('applyBtn');
    if (ab) ab.onclick = () => { page = 1; loadCatalog(); };
  });

  // expose admin activation hook used by admin.js
  ElKot.views.admin = ElKot.views.admin || null;
})();
