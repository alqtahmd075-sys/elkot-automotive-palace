(function () {
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const token = () => localStorage.getItem('elkot_token');
let booted = false;
document.getElementById('loginBtn').onclick = async () => {
try {
const r = await ElKot.api('/auth/login', { method: 'POST', body: JSON.stringify({ email: l_email.value, password: l_pass.value }) });
if (r.user.role !== 'ADMIN') throw new Error('Not an admin account');
localStorage.setItem('elkot_token', r.token); showDash();
} catch (e) { document.getElementById('l_err').textContent = e.message; }
};
document.getElementById('logoutBtn').onclick = () => {
localStorage.removeItem('elkot_token');
if (window.ElKotRouter) ElKotRouter.go('home'); else location.reload();
};
function showDash() { loginBox.classList.add('hidden'); dash.classList.remove('hidden'); loadStats(); loadCars(); loadOrders(); loadMsgs(); loadCusts(); }
document.querySelectorAll('#ek-view-admin .side a[data-tab]').forEach(a => a.onclick = (e) => {
e.preventDefault(); document.querySelectorAll('#ek-view-admin .side a').forEach(x => x.classList.remove('active')); a.classList.add('active');
['overview','cars','orders','messages','customers'].forEach(t => document.getElementById('tab-'+t).classList.add('hidden'));
document.getElementById('tab-'+a.dataset.tab).classList.remove('hidden');
document.getElementById('tabTitle').textContent = a.textContent;
});
async function loadStats() {
try { const r = await ElKot.api('/admin/dashboard'); const d = r.data;
stats.innerHTML = [['سيارات',d.totalVehicles],['متاح',d.available],['محجوز',d.reserved],['مباع',d.sold],['طلبات',d.totalOrders],['معلقة',d.pendingOrders],['مكتملة',d.completedOrders],['رسائل',d.newMessages]].map(([l,v])=>`<div class="stat"><div>${l}</div><b>${v}</b></div>`).join('');
} catch (e) { stats.innerHTML = 'خطأ: ' + esc(e.message); }
}

let editingId = null;
async function loadCars() {
const s = carSearch.value || ''; const st = carStatus.value || '';
const r = await ElKot.api(`/cars?search=${encodeURIComponent(s)}${st ? '&status='+st : ''}&limit=50`);
carsBody.innerHTML = r.data.map(v => `<tr><td>${esc(v.brand)} ${esc(v.model)} ${esc(v.year)}</td><td>${ElKot.fmt(ElKot.finalPrice(v))}</td><td>${esc(v.status)}</td><td><button class="btn" onclick="editCar('${v.id}')">تعديل</button> <button class="danger" onclick="delCar('${v.id}')">حذف</button> <button class="btn" onclick="dupCar('${v.id}')">نسخ</button></td></tr>`).join('');
window._cars = Object.fromEntries(r.data.map(v => [v.id, v]));
}
carSearchBtn.onclick = loadCars;
addCarBtn.onclick = () => { editingId = null; window._imgItems = []; window._primaryIdx = 0; imgList.innerHTML = ''; carFormTitle.textContent = 'إضافة سيارة'; carForm.classList.toggle('hidden'); };
window.editCar = (id) => { const v = window._cars[id]; editingId = id; carForm.classList.remove('hidden');
c_brand.value=v.brand;c_model.value=v.model;c_year.value=v.year;c_price.value=v.price;c_sale.value=v.salePrice||'';c_disc.value=v.discountPercentage||0;
c_engine.value=v.engine||'';c_trans.value=v.transmission||'';c_fuel.value=v.fuelType||'';
c_img.value=(v.images.find(i=>i.isPrimary)||v.images[0]||{}).imageUrl||'';
c_imgs.value=(v.images||[]).slice(1).map(i=>i.imageUrl).join(', ');
c_color.value=(v.colors[0]||{}).name||'';
c_cat.value=v.category;c_cond.value=v.condition;c_status.value=v.status;c_feat.checked=!!v.featured;
paintImgList((v.images||[]).map(i=>({url:i.imageUrl,primary:!!i.isPrimary}))); };
window._primaryIdx = 0;
function paintImgList(items) {
  window._imgItems = items.slice();
  window._primaryIdx = Math.max(0, items.findIndex(i => i.primary));
  imgList.innerHTML = items.map((it, i) => `<div style="position:relative"><img src="${esc(it.url)}" style="width:90px;height:64px;object-fit:cover;border-radius:8px;border:${i === window._primaryIdx ? '3px solid var(--gold)' : '1px solid var(--border)'}" onerror="this.style.opacity=.3"><button onclick="setPrimary(${i})" style="position:absolute;bottom:2px;right:2px;font-size:.65rem">${i === window._primaryIdx ? '★' : '☆'}</button><button onclick="delImg(${i})" style="position:absolute;top:2px;left:2px;font-size:.65rem">✕</button></div>`).join('');
}
window.setPrimary = (i) => { window._primaryIdx = i; syncImgInputs(); paintImgList(window._imgItems); };
window.delImg = (i) => { window._imgItems.splice(i, 1); if (window._primaryIdx >= window._imgItems.length) window._primaryIdx = 0; syncImgInputs(); paintImgList(window._imgItems); };
window._imgItems = [];
function syncImgInputs() {
  c_img.value = (window._imgItems[window._primaryIdx] || {}).url || c_img.value;
  c_imgs.value = window._imgItems.filter((_, i) => i !== window._primaryIdx).map(i => i.url).join(', ');
}
window.delCar = async (id) => { if(!confirm('حذف السيارة؟'))return; await ElKot.api('/cars/'+id,{method:'DELETE'}); loadCars(); loadStats(); };
window.dupCar = async (id) => { await ElKot.api('/cars/'+id+'/duplicate',{method:'POST',body:'{}'}); loadCars(); };
saveCarBtn.onclick = async () => {
const urls = [];
if (c_img.value.trim()) urls.push(c_img.value.trim());
c_imgs.value.split(',').map(s=>s.trim()).filter(Boolean).forEach(u=>urls.push(u));
const files = document.getElementById('c_files').files;
if (files && files.length) {
  const fd = new FormData();
  [...files].slice(0, 10).forEach(f => fd.append('images', f));
  const token = localStorage.getItem('elkot_token');
  const up = await fetch(ElKot.API_BASE + '/upload/multiple', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: fd }).then(r => r.json());
  (up.urls || []).forEach(u => urls.push(u));
}
const body = { brand:c_brand.value, model:c_model.value, year:Number(c_year.value), price:Number(c_price.value), salePrice:c_sale.value?Number(c_sale.value):null, discountPercentage:Number(c_disc.value||0), engine:c_engine.value, transmission:c_trans.value, fuelType:c_fuel.value, category:c_cat.value, condition:c_cond.value, status:c_status.value, featured:c_feat.checked };
if(urls.length) body.images = urls.map((u, i) => ({ imageUrl: u, altText: body.brand + ' ' + body.model, isPrimary: i === (window._primaryIdx || 0), sortOrder: i }));
if(c_color.value) body.colors=[{name:c_color.value,available:true}];
if(!body.brand||!body.model||!body.year||!body.price) return alert('أكمل الحقول المطلوبة');
if(editingId) await ElKot.api('/cars/'+editingId,{method:'PUT',body:JSON.stringify(body)});
else await ElKot.api('/cars',{method:'POST',body:JSON.stringify(body)});
carForm.classList.add('hidden'); loadCars(); loadStats();
};
async function loadOrders() {
const r = await ElKot.api('/orders?limit=50');
ordersBody.innerHTML = r.data.map(o => `<tr><td>${esc(o.orderNumber)}</td><td>${esc(o.customer.name)}<br>${esc(o.customer.phone)}</td><td>${esc(o.vehicle.brand)} ${esc(o.vehicle.model)}</td><td>${ElKot.fmt(o.totalAmount)}</td><td>${esc(o.paymentMethod)}/${esc(o.paymentStatus)}</td><td>${esc(o.orderStatus)}</td><td><select onchange="setOrder('${o.id}',this.value)"><option value="">--</option><option>PENDING</option><option>CONFIRMED</option><option>RESERVED</option><option>PROCESSING</option><option>COMPLETED</option><option>CANCELLED</option></select></td></tr>`).join('');
}
window.setOrder = async (id,s) => { if(!s)return; await ElKot.api('/orders/'+id+'/status',{method:'PUT',body:JSON.stringify({orderStatus:s})}); loadOrders(); loadStats(); };
async function loadMsgs() {
const r = await ElKot.api('/contact');
msgBody.innerHTML = r.data.map(m => `<tr><td>${esc(m.name)}</td><td>${esc(m.email)}<br>${esc(m.phone||'')}</td><td>${esc((m.message||'').slice(0,120))}</td><td><select onchange="setMsg('${m.id}',this.value)"><option>${esc(m.status)}</option><option>NEW</option><option>READ</option><option>REPLIED</option><option>CLOSED</option></select></td></tr>`).join('');
}
window.setMsg = async (id,s) => { await ElKot.api('/contact/'+id,{method:'PUT',body:JSON.stringify({status:s})}); loadMsgs(); loadStats(); };
async function loadCusts() {
const r = await ElKot.api('/admin/customers');
custBody.innerHTML = r.data.map(c => `<tr><td>${esc(c.name)}</td><td>${esc(c.phone)}</td><td>${esc(c.email||'-')}</td><td>${c.orders.length}</td></tr>`).join('');
}

// --- activation (router hook for the merged index.html) ---------------
function enter() {
  if (!booted) booted = true;
  if (!token()) { loginBox.classList.remove('hidden'); dash.classList.add('hidden'); return; }
  showDash();
}
ElKot.views.admin = enter;
if (!ElKot.SPA) enter();
})();
