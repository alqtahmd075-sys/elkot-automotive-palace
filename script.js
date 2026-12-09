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
    localStorage.setItem('userName', name);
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
  {brand:'Mercedes',name:'S580 AMG-Line',year:'2025',price:5200000,discount:25,engine:'V8 503HP',trans:'9G-Tronic',fuel:'بنزين',km:'0 كم',color:'أسود لؤلؤي',img:'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRksOvE15CmIrN6Z48E5avsQ8kmkRKmpnosJK_L1ym0FuXXmtNBLo5ADOg&s=10',features:['فتحة سقف','كاميرا 360','مقاعد مدفأة']},
  {brand:'BMW',name:'X7 M60i xDrive',year:'2025',price:6100000,discount:20,engine:'V8 523HP',trans:'Steptronic 8',fuel:'بنزين',km:'0 كم',color:'أبيض ألبايني',img:'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQF5TacwON0Uv3IVpbHL7O4S-MYs7jp-kNm5bK4BaM_LZ34t7JDPz0S_UA&s=10',features:['شاشة بانورامية','هارمان كاردون','7 مقاعد']},
  {brand:'Range Rover',name:'Autobiography LWB',year:'2025',price:7800000,discount:30,engine:'V8 575HP',trans:'8 سرعات ZF',fuel:'بنزين',km:'0 كم',color:'بروتيك اسود',img:'https://images-v1.saudisale.com/p/2025/02/listings/224708/705d37cb69a9b09.webp',features:['شاشات خلفية','مقاعد أصلية','وضع Off-Road']},
  {brand:'Porsche',name:'Cayenne Turbo GT',year:'2025',price:6900000,discount:22,engine:'V8 631HP',trans:'PDK 8',fuel:'بنزين',km:'0 كم',color:'اسود مانتيس',img:'https://vipcar.international/sites/default/files/styles/custompan/public/pi/30887/2025-porsche-cayenne-turbo-e-hybrid-techart-magnum-dpo-1007896-pi-30887563054.jpeg?itok=VtjeDJuE',features:['Sport Chrono','PASM','سقف كربون']},
  {brand:'Mercedes',name:'GLE 63 S AMG',year:'2025',price:4850000,discount:18,engine:'V8 612HP',trans:'AMG Speedshift 9',fuel:'بنزين+هجين',km:'0 كم',color:'جرافيت رمادي',img:'https://www.lus.so/images/vehicles/2025-mercedes-amg-gle-63-s-rl0385-05.webp',features:['4MATIC+','E-Active Body','AMG Night Pack']},
  {brand:'Other',name:'Lamborghini Urus SE',year:'2025',price:8900000,discount:18,engine:'V8 Hybrid 820HP',trans:'8 سرعات',fuel:'هجين',km:'0 كم',color:'احمر Giallo Inti',img:'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQBrtci1tefOlhRcOlUUem22AQuO0ztyP9h2v62KsvkWlt-kGD2ut-slF2g&s=10',features:['Anima Mode','Carbon Pack','HiFi Lamborghini']},
  {brand:'Other',name:'Ferrari Purosangue',year:'2024',price:12500000,discount:15,engine:'V12 725HP',trans:'8 DCT',fuel:'بنزين',km:'0 كم',color:'روسو كورسا',img:'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcT6BKmzMPJtMgzzkkzSBB8t3J2maL9cwWyJMCJwrJ4oxDtI41Y3MtxMGsXY&s=10',features:['4 مقاعد','Carbon Fibre','Manettino']},
  {brand:'BMW',name:'M8 Competition Gran Coupé',year:'2025',price:5400000,discount:20,engine:'V8 625HP',trans:'M Steptronic 8',fuel:'بنزين',km:'0 كم',color:'اسود سان مارينو',img:'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ5m06yn9LhlqSgNZCT04SsD96RHct4NZCDHlJOT7ejhMLQnoZVo4XNPYc&s=10',features:['M xDrive','Bowers & Wilkins','هيد أب ديسبلاي']},
  {brand:'Porsche',name:'Panamera Turbo S E-Hybrid',year:'2025',price:7100000,discount:24,engine:'V8 Hybrid 700HP',trans:'PDK 8',fuel:'هجين قابل للشحن',km:'0 كم',color:'فيردي فوريستا',img:'https://images.unsplash.com/https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/Porsche_972_Turbo_E-Hybrid_IMG_0445.jpg/1280px-Porsche_972_Turbo_E-Hybrid_IMG_0445.jpg-dc4b892acf16?w=800&q=80',features:['Sport Turismo','Air Suspension','14kWh بطارية']},
  {brand:'Range Rover',name:'Sport SVR Carbon',year:'2025',price:5800000,discount:22,engine:'V8 575HP',trans:'ZF 8',fuel:'بنزين',km:'0 كم',color:'سانتوريني بلاك',img:'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRJYSe47URRAt_c7bEkYmRzgitZcSTW_KRJzn6X1_lEVB2qV_0CZX3bD-en&s=10',features:['Carbon Pack','Meridian Sound','SVR Throttle']},
  {brand:'Mercedes',name:'EQS 580 AMG',year:'2025',price:4200000,discount:20,engine:'Electric 523HP',trans:'1-Speed',fuel:'كهرباء',km:'0 كم',color:'أبيض Hyacinth',img:'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTIG97Tj_5FhrITMWz1j635v_Kf9AciL5PrZDfBTO32qDpM_cEepztkWeM&s=10',features:['MBUX Hyperscreen','مدى 770كم','شحن 200kW']},
  {brand:'Other',name:'Aston Martin DBX707',year:'2025',price:9200000,discount:16,engine:'V8 Biturbo 707HP',trans:'9G Automatic',fuel:'بنزين',km:'0 كم',color:'چامبل برقلي',img:'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSh59tK9tQ8a2_Znfwxi1IQ6qSZ0jYbJEXnhNbE-CG6XCvoyRrEbAHbKavD&s=10',features:['Carbon Exterior','Bang & Olufsen','AMG Power']},
  {brand:'BMW',name:'iX M60',year:'2025',price:4600000,discount:22,engine:'Electric 619HP',trans:'2-Speed',fuel:'كهرباء',km:'0 كم',color:'فرديت ليلكي',img:'https://cdn.bmwblog.com/wp-content/uploads/2024/05/2024-bmw-ix-m60-37-830x553.jpg',features:['Bowers & Wilkins','مدى 530كم','شحن 200kW']},
  {brand:'Other',name:'Rolls-Royce Black Badge Ghost',year:'2024',price:18500000,discount:10,engine:'V12 600HP+',trans:'8-Speed ZF',fuel:'بنزين',km:'0 كم',color:'أسود داكن خاص',img:'https://dbz-images.dubizzle.com/images/2026/10/07/d6e209a610664fb2a8faa612bf8a862a-.jpg?impolicy=dpv',features:['Starlight Headliner','Bespoke Interior','Spirit of Ecstasy']},
  {brand:'Porsche',name:'911 GT3 RS',year:'2024',price:9800000,discount:12,engine:'Flat-6 525HP NA',trans:'PDK 7',fuel:'بنزين',km:'0 كم',color:'ليختجيلب ازرق',img:'https://www.lus.so/images/vehicles/2024-porsche-911-gt3-rs-aq0177-01.webp',features:['Weissach Package','DRS','Carbon بالكامل']},
];

const usedCars = [
  {brand:'Mercedes',name:'GLE 63 AMG S',year:'2022',price:3250000,discount:20,engine:'V8 603HP',trans:'AMG Speedshift',fuel:'بنزين',km:'38,000 كم',color:'أسود أوبسيديان',img:'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcR-wQUDEvB8Xi1qzvdmmuwuppA_FOfjy73r5EeV0TZsvYv9XK13-9MLWgU&s=10',features:['فحص كامل','ضمان سنة','تشطيب ممتاز']},
  {brand:'BMW',name:'M5 Competition',year:'2021',price:2900000,discount:18,engine:'V8 617HP',trans:'M Steptronic',fuel:'بنزين',km:'45,000 كم',color:'نيل بلو',img:'https://images.unsplash.com/https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9d/BMW_M5_%28G90%29_IMG_3266.jpg/1280px-BMW_M5_%28G90%29_IMG_3266.jpg-72ba954cfc2b?w=800&q=80',features:['M xDrive','Carbon Brakes','حالة ممتازة']},
  {brand:'Porsche',name:'911 Turbo S',year:'2022',price:5300000,discount:15,engine:'Flat-6 650HP',trans:'PDK',fuel:'بنزين',km:'18,500 كم',color:'أبيض كاريرا',img:'https://prs.porsche.com/iod/image/SA/9921S2/1/N4Igxg9gdgZglgcxALlAQynAtmgLnaAZxQG0BdAGnDSwFMAnNFUOAExRFoA9cBaAGwgB3XjHrQ+-WjFwgqEAA74izEADc09OBlnIQWCACM4UkAF8zVWlDVxxUOlF0t2egPJpCcYvKUEoxKgWVPyIABb4UEioIGwcACIAggCaciCKygHMwSAK4qwArmDOsa4gAJzlAEwAjADKVWkZ-oGgkLCIpCAADACSjVTdAIppNQDiAByjAHIAzKMAKgAsaVUAaitUswBC81sAYvFpS-sDIEtjAAppAGyJAOxp94kA0k-JU1QTAFo3aeW9ACy-zWABk0gBhCYLNIAUUBZzGNX2aV6AHUamlQWMFvEAErgqiXAASaSGAFZEmS1n9KOAIAUnPQAJ4cOpUqgGVi0fjJWiaFBVbpVe4WSwgQi0XCRBCtEAwCD0HC6EAAKwUtCQVFwjACCk01l0MDQ-ElFiAA?clientId=icc',features:['Sport Exhaust','PCCB','حالة مثالية']},
  {brand:'Other',name:'Lamborghini Huracán EVO',year:'2021',price:6800000,discount:20,engine:'V10 640HP',trans:'7-DCT',fuel:'بنزين',km:'22,000 كم',color:'أخضر Verde Mantis',img:'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRL5GPIOPTYXW7ADar4m6wsCqk-BB270PcnKNsp8I4GwLo6-GdJc64Mw5M&s=10',features:['LDVI','ALA 2.0','كاميرا خلفية']},
  {brand:'Range Rover',name:'Autobiography 2021',year:'2021',price:4200000,discount:25,engine:'P525 V8',trans:'ZF 8',fuel:'بنزين',km:'55,000 كم',color:'سيلفر ميست',img:'https://cdn.motor1.com/images/mgl/3o8nK/s3/land-rover-range-rover-2021.jpg',features:['كراسي مدلكة','فيلتر هواء','صيانة كاملة']},
  {brand:'Mercedes',name:'S500 4MATIC AMG-Line',year:'2021',price:2750000,discount:22,engine:'I6 Turbo 435HP',trans:'9G-Tronic',fuel:'بنزين+هجين',km:'49,000 كم',color:'موشا برونزي',img:'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRzA0swvsnWyrmz98ieYBGIP_cTnq7dFiQrMf6LrDY1TniaDLis67soRRNP&s=10',features:['MBUX 3D','ديجيتال لايت','مدلك كامل']},
  {brand:'BMW',name:'X6 M Competition',year:'2022',price:3600000,discount:18,engine:'V8 625HP',trans:'Steptronic',fuel:'بنزين',km:'31,000 كم',color:'أسود Carbon Black',img:'https://www.dubicars.com/images/77359d/w_1300x760/al-jana-motors/f13314d3-3d6c-480d-a8cf-bb61f581ec76.jpeg',features:['M xDrive','HUD','Harman Kardon']},
  {brand:'Porsche',name:'Cayenne GTS Coupé',year:'2021',price:3900000,discount:20,engine:'V8 462HP',trans:'8-Speed Tiptronic',fuel:'بنزين',km:'42,000 كم',color:'رمادي آرزي',img:'https://www.freep.com/gcdn/presto/2020/06/29/PDTF/ad974aab-572b-4168-af21-736ced21aacd-IMG_2127.JPG?crop=3504,1971,x0,y0&width=1600&height=800&format=pjpg&auto=webp',features:['Sport Exhaust','PDCC','Air Suspension']},
  {brand:'Other',name:'Audi RS7 Sportback',year:'2022',price:3100000,discount:22,engine:'V8 600HP',trans:'8-Speed Tiptronic',fuel:'بنزين',km:'28,000 كم',color:'دايتونا جراي',img:'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTnnxrRB4i6E2P6Lh6YMGCSTO0A3n2sHPWURtBB-0CwkrgOS_0mEz2kH_uM&s=10',features:['Sport Diff','Ceramic Brakes','Matrix LED']},
  {brand:'Mercedes',name:'AMG GT 63 S 4-Door',year:'2020',price:4100000,discount:25,engine:'V8 639HP',trans:'AMG Speedshift DCT',fuel:'بنزين',km:'35,000 كم',color:'أبيض Designo',img:'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRXSql7q_miSXA1ZHneP_VDejPlkT1i2-cOI1NV-4um2cI4iNLcg1Kolru4&s=10',features:['AMG Track Pace','Burnout Mode','Nappa Leather']},
  {brand:'Porsche',name:'911 (Red Edition)',year:'2021',price:4800000,discount:15,engine:'Flat-6 450HP',trans:'PDK',fuel:'بنزين',km:'25,000 كم',color:'أحمر',img:'https://cdn.motor1.com/images/mgl/kvjPR/s1/2022-porsche-911-carrera-gts-front-3-4.webp',features:['Sport Chrono','حالة ممتازة','فحص كامل']},
  {brand:'BMW',name:'M2 (Blue Edition)',year:'2022',price:3300000,discount:18,engine:'I6 Turbo 460HP',trans:'8-Speed',fuel:'بنزين',km:'19,000 كم',color:'أزرق',img:'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSoRBFuzLns51zc1ykx0XDAgYlwbohUVZ73jDLacDfp8dLme4B9gkKEchw&s=10',features:['M xDrive','Carbon Pack','ضمان سنة']},
];

const galleryData = [
  {img:'https://images.unsplash.com/https://thumb.wikimedia.org/wikipedia/commons/thumb/7/77/Mercedes-Benz_W223_IAA_2021_1X7A0206.jpg/1280px-Mercedes-Benz_W223_IAA_2021_1X7A0206.jpg-e26879cd4d9b?w=600&q=80', span:'g-h-280', label:'Mercedes S-Class'},
  {img:'https://images.unsplash.com/https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/BMW_G07_1X7A1696.jpg/1280px-BMW_G07_1X7A1696.jpg-3004980ad54e?w=600&q=80', span:'g-h-280', label:'BMW X7'},
  {img:'https://images.unsplash.com/https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f1/Lamborghini_Urus_SE_DSC_8524.jpg/1280px-Lamborghini_Urus_SE_DSC_8524.jpg-7e3f8b79c341?w=600&q=80', span:'g-h-280', label:'Lamborghini Urus'},
  {img:'https://images.unsplash.com/https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5f/Porsche_911_Carrera_S_%28992%29_-_2025-11-21.jpg/1280px-Porsche_911_Carrera_S_%28992%29_-_2025-11-21.jpg-7e6692767b70?w=600&q=80', span:'g-h-280', label:'Porsche 911'},
  {img:'https://images.unsplash.com/https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cb/Ferrari_Purosangue_DSC_7008.jpg/1280px-Ferrari_Purosangue_DSC_7008.jpg-aade902d1aae?w=600&q=80', span:'g-h-280', label:'Ferrari Purosangue'},
  {img:'https://images.unsplash.com/https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/2022_Rolls-Royce_Ghost_Black_Badge_in_Arctic_White%2C_front_left.jpg/1280px-2022_Rolls-Royce_Ghost_Black_Badge_in_Arctic_White%2C_front_left.jpg-11003d516935?w=600&q=80', span:'g-h-280', label:'Rolls-Royce Ghost'},
  {img:'https://images.unsplash.com/https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/Porsche_972_Turbo_E-Hybrid_IMG_0445.jpg/1280px-Porsche_972_Turbo_E-Hybrid_IMG_0445.jpg-dc4b892acf16?w=600&q=80', span:'g-h-280', label:'Porsche Panamera'},
  {img:'https://images.unsplash.com/https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e0/2021_Aston_Martin_DBX_in_Midnight_Blue%2C_front_left.jpg/1280px-2021_Aston_Martin_DBX_in_Midnight_Blue%2C_front_left.jpg-3e2820c69888?w=600&q=80', span:'g-h-280', label:'Aston Martin DBX'},
  {img:'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?w=600&q=80', span:'g-h-280', label:'Porsche GT3 RS'},
  {img:'https://images.unsplash.com/https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1d/Audi_RS7_C8_DSC_7842.jpg/1280px-Audi_RS7_C8_DSC_7842.jpg-e323be2ae537?w=600&q=80', span:'g-h-280', label:'Range Rover SVR'},
  {img:'https://images.unsplash.com/https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e0/Mercedes-Maybach_S680_%28Z223%29_Washington_DC_Metro_Area%2C_USA.jpg/1280px-Mercedes-Maybach_S680_%28Z223%29_Washington_DC_Metro_Area%2C_USA.jpg-40f8afb4b4d8?w=600&q=80', span:'g-h-280', label:'Mercedes-Benz AMG'},
  {img:'https://images.unsplash.com/photo-1503736334956-4c8f8e92946d?w=600&q=80', span:'g-h-280', label:'Porsche 718 Cayman'},
];

const FALLBACK_IMG = 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=800&q=80';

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
    <img src="${car.img}" alt="${car.brand} ${car.name}" width="800" height="450"
         loading="lazy" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'">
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

function renderGrid(id, data, isNew) {
  const el = document.getElementById(id);
  const src = isNew ? newCars : usedCars;
  const list = isNew ? 'new' : 'used';
  if(el) el.innerHTML = data.map((c)=>carCard(c, isNew, src.indexOf(c), list)).join('');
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
  document.querySelectorAll('#filterNew .filter-tab').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  applyFilters();
}

function applyFilters() {
  let filtered = newCars.filter(c=>{
    const matchBrand = currentBrandNew === 'all' || c.brand === currentBrandNew ||
      (currentBrandNew === 'Other' && !['Mercedes','BMW','Porsche','Range Rover'].includes(c.brand));
    const matchSearch = !currentSearch || c.name.toLowerCase().includes(currentSearch) || c.brand.toLowerCase().includes(currentSearch);
    return matchBrand && matchSearch;
  });
  renderGrid('newGrid', filtered, true);
}

/* ============================================================
   6. MODAL (Car Details)
   ============================================================ */
const overlay = document.getElementById('modalOverlay');
const modalInner = document.getElementById('modalInner');

function openModal(list, idx) {
  const src = list === 'new' ? newCars : usedCars;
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
  var VIEWS = ['home','catalog','vehicle','cart','checkout','login','account','admin'];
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