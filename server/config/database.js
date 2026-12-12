// ============================================================
// EL KOT — Database layer
//   remote: Turso / libSQL over HTTPS  (persistent across serverless instances)
//   local : node:sqlite file           (dev, or when no remote URL is configured)
// Same async interface in both modes: db.prepare(sql).get/all/run, db.execute, db.batch
// ============================================================
const path = require('path');
const bcrypt = require('bcryptjs');

const RAW_URL = process.env.LIBSQL_URL || process.env.TURSO_DATABASE_URL || '';
const TOKEN = process.env.LIBSQL_TOKEN || process.env.TURSO_AUTH_TOKEN || '';
const REMOTE = !!RAW_URL;
const HTTP_URL = RAW_URL
  ? RAW_URL.replace(/^libsql:\/\//, 'https://').replace(/^wss:\/\//, 'https://').replace(/\/+$/, '')
  : '';
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', '..', 'elkot_database.db');

function encArg(v) {
  if (v === null || v === undefined) return { type: 'null' };
  if (typeof v === 'number') {
    return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v };
  }
  if (typeof v === 'boolean') return { type: 'integer', value: v ? '1' : '0' };
  if (v instanceof Date) return { type: 'text', value: v.toISOString() };
  return { type: 'text', value: String(v) };
}

function decCell(c) {
  if (!c || c.type === 'null') return null;
  if (c.type === 'integer' || c.type === 'float') return Number(c.value);
  return c.value;
}

function shapeResult(res) {
  const cols = (res.cols || []).map((c) => c.name);
  const rows = (res.rows || []).map((cells) => {
    const o = {};
    cells.forEach((c, i) => { o[cols[i]] = decCell(c); });
    return o;
  });
  return {
    rows,
    rowsAffected: res.affected_row_count || 0,
    lastInsertRowid: res.last_insert_rowid == null ? null : Number(res.last_insert_rowid),
  };
}

async function remoteCall(requests) {
  if (!TOKEN) throw new Error('LIBSQL_TOKEN is not set');
  const body = JSON.stringify({ requests: requests.concat([{ type: 'close' }]) });
  const r = await fetch(HTTP_URL + '/v2/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body,
  });
  const text = await r.text();
  if (!r.ok) throw new Error('DB HTTP ' + r.status + ': ' + text.slice(0, 200));
  let j;
  try { j = JSON.parse(text); } catch (_) { throw new Error('DB returned non-JSON: ' + text.slice(0, 200)); }
  const results = j.results || [];
  const out = [];
  for (const item of results) {
    if (item.type === 'ok' && item.response && item.response.type === 'execute') out.push(shapeResult(item.response.result || {}));
    else if (item.type === 'ok') continue; // close
    else throw new Error('DB error: ' + JSON.stringify(item.error || item).slice(0, 300));
  }
  return out;
}

let _local = null;
function localDB() {
  if (_local) return _local;
  const { DatabaseSync } = require('node:sqlite');
  try {
    _local = new DatabaseSync(DB_PATH);
    _local.exec('PRAGMA journal_mode = WAL;');
    _local.exec('SELECT 1');
  } catch (e) {
    console.error('⚠️ local sqlite unusable, recreating:', e.message);
    const fs = require('fs');
    try { fs.rmSync(DB_PATH, { force: true }); } catch (_) {}
    _local = new DatabaseSync(DB_PATH);
  }
  return _local;
}

function localCall(sql, args) {
  const d = localDB();
  const stmt = d.prepare(sql);
  const isRead = /^\s*(select|with|pragma|explain)/i.test(sql);
  if (isRead) return { rows: stmt.all(...args), rowsAffected: 0, lastInsertRowid: null };
  const r = stmt.run(...args);
  return { rows: [], rowsAffected: Number(r.changes || 0), lastInsertRowid: r.lastInsertRowid == null ? null : Number(r.lastInsertRowid) };
}

const db = {
  remote: REMOTE,
  async execute(sql, args = []) {
    if (!REMOTE) return localCall(sql, args);
    const [res] = await remoteCall([{ type: 'execute', stmt: { sql, args: args.map(encArg) } }]);
    return res;
  },
  async batch(stmts) {
    if (!stmts.length) return [];
    if (!REMOTE) return stmts.map((s) => localCall(s.sql, s.args || []));
    return remoteCall(stmts.map((s) => ({ type: 'execute', stmt: { sql: s.sql, args: (s.args || []).map(encArg) } })));
  },
  prepare(sql) {
    return {
      async get(...args) { const r = await db.execute(sql, args); return r.rows[0]; },
      async all(...args) { const r = await db.execute(sql, args); return r.rows; },
      async run(...args) { const r = await db.execute(sql, args); return { lastInsertRowid: r.lastInsertRowid, changes: r.rowsAffected }; },
    };
  },
  async exec(sql) {
    const stmts = sql.split(';').map((s) => s.trim()).filter(Boolean);
    return db.batch(stmts.map((s) => ({ sql: s })));
  },
};

const DDL = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    email TEXT UNIQUE,
    password TEXT,
    role TEXT DEFAULT 'USER',
    provider TEXT DEFAULT 'local',
    token_version INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS cars (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    brand TEXT NOT NULL,
    name TEXT,
    model TEXT,
    year INTEGER,
    price REAL NOT NULL,
    salePrice REAL,
    discountPercentage REAL DEFAULT 0,
    engine TEXT,
    transmission TEXT,
    fuelType TEXT,
    category TEXT DEFAULT 'SEDAN',
    condition TEXT DEFAULT 'NEW',
    status TEXT DEFAULT 'AVAILABLE',
    featured INTEGER DEFAULT 0,
    description TEXT,
    mainImage TEXT,
    images TEXT DEFAULT '[]',
    colors TEXT DEFAULT '[]',
    features TEXT DEFAULT '[]',
    code TEXT,
    mileage INTEGER DEFAULT 0,
    branch TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    email TEXT,
    phone TEXT,
    subject TEXT,
    message TEXT,
    status TEXT DEFAULT 'NEW',
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    sess TEXT NOT NULL,
    expires INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS uploads (
    name TEXT PRIMARY KEY,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS revoked_tokens (
    jti TEXT PRIMARY KEY,
    user_id INTEGER,
    expires_at TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS login_attempts (
    email TEXT PRIMARY KEY,
    count INTEGER DEFAULT 0,
    first_at TEXT,
    blocked_until TEXT
  )`,
];

async function initDB() {
  await db.batch(DDL.map((sql) => ({ sql })));
  // phone sign-in: add the column to databases created before it existed
  try { await db.execute('ALTER TABLE users ADD COLUMN phone TEXT'); } catch (_) {}
  // email verification: columns for databases created before it existed
  try {
    await db.execute('ALTER TABLE users ADD COLUMN email_verified INTEGER DEFAULT 0');
    await db.execute('UPDATE users SET email_verified = 1'); // accounts that predate the feature
  } catch (_) {}
  try { await db.execute('ALTER TABLE users ADD COLUMN verify_code TEXT'); } catch (_) {}
  try { await db.execute('ALTER TABLE users ADD COLUMN verify_expires INTEGER'); } catch (_) {}
  try { await db.execute('ALTER TABLE users ADD COLUMN verify_attempts INTEGER DEFAULT 0'); } catch (_) {}
  // session version: bumped by "log out everywhere", so old tokens stop working
  try { await db.execute('ALTER TABLE users ADD COLUMN token_version INTEGER DEFAULT 0'); } catch (_) {}
  // cars: columns that arrived with the expanded catalogue (older databases lack them)
  for (const sql of [
    'ALTER TABLE cars ADD COLUMN code TEXT',
    'ALTER TABLE cars ADD COLUMN mileage INTEGER DEFAULT 0',
    'ALTER TABLE cars ADD COLUMN branch TEXT',
  ]) { try { await db.execute(sql); } catch (_) {} }
  await seedAdmin();
  await seedCars();
  // A database that already has cars keeps them: only the missing catalogue rows are added,
  // so a redeploy never duplicates or overwrites what the showroom changed by hand.
  const added = await ensureCatalogue();
  if (added) console.log(`🚗 catalogue topped up with ${added} cars`);
  try { await db.execute('DELETE FROM sessions WHERE expires IS NOT NULL AND expires < ?', [Date.now()]); } catch (_) {}
  try { await db.execute('DELETE FROM idempotency_keys WHERE created_at < ?', [new Date(Date.now() - 7 * 864e5).toISOString()]); } catch (_) {}
  try { await db.execute('DELETE FROM revoked_tokens WHERE expires_at IS NOT NULL AND expires_at < ?', [new Date().toISOString()]); } catch (_) {}
}

async function seedAdmin() {
  const row = await db.prepare('SELECT id FROM users WHERE email = ?').get('admin@elkot.com');
  if (row) return;
  const initial = process.env.ADMIN_PASSWORD || require('crypto').randomBytes(12).toString('base64url');
  const hash = bcrypt.hashSync(initial, 10);
  try {
    // الأدمن بيتعمل من صاحب المعرض مش من تسجيل عام، فالحساب بيتفعّل من الأول
    await db.prepare(`INSERT INTO users (name, email, password, role, email_verified) VALUES (?, ?, ?, 'ADMIN', 1)`)
      .run('أحمد القط', 'admin@elkot.com', hash);
    console.log('👑 Admin account created: admin@elkot.com (password from ADMIN_PASSWORD)');
  } catch (e) {
    // another instance created it at the same moment — fine
    console.log('admin seed skipped:', e.message);
  }
}

const U = (id, w = 800) => `https://images.unsplash.com/photo-${id}?w=${w}&q=80`;

const SEED_CARS = [
  { brand:'Mercedes', name:'Maybach S680', model:'S680', year:2025, price:18500000, discountPercentage:10, engine:'V12 621HP', transmission:'9G-Tronic', fuelType:'بنزين', category:'SEDAN', condition:'NEW', featured:1, mainImage:'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e0/Mercedes-Maybach_S680_%28Z223%29_Washington_DC_Metro_Area%2C_USA.jpg/1280px-Mercedes-Maybach_S680_%28Z223%29_Washington_DC_Metro_Area%2C_USA.jpg', colors:[{name:'أسود لؤلؤي',available:true}], features:['شاشة بانورامية','مقاعد مساج','نظام صوتي 4D'], description:'Mercedes Maybach S680 موديل 2025 — محرك V12 621HP، ناقل حركة 9G-Tronic، وقود بنزين. سعرها 18,500,000 ج.م.' },
  { brand:'Mercedes', name:'S580 AMG-Line', model:'S580', year:2025, price:5200000, discountPercentage:25, engine:'V8 503HP', transmission:'9G-Tronic', fuelType:'بنزين', category:'SEDAN', condition:'NEW', featured:1, mainImage:'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/77/Mercedes-Benz_W223_IAA_2021_1X7A0206.jpg/1280px-Mercedes-Benz_W223_IAA_2021_1X7A0206.jpg', colors:[{name:'أسود',available:true}], features:['فتحة سقف','كاميرا 360','مقاعد مدفأة'], description:'Mercedes S580 AMG-Line موديل 2025 — محرك V8 503HP، ناقل حركة 9G-Tronic، وقود بنزين. سعرها 5,200,000 ج.م.' },
  { brand:'BMW', name:'X7 M60i xDrive', model:'X7', year:2025, price:6100000, discountPercentage:20, engine:'V8 523HP', transmission:'Steptronic 8', fuelType:'بنزين', category:'SUV', condition:'NEW', featured:1, mainImage:'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/BMW_G07_1X7A1696.jpg/1280px-BMW_G07_1X7A1696.jpg', colors:[{name:'أبيض ألبايني',available:true}], features:['شاشة بانورامية','هارمان كاردون','7 مقاعد'], description:'BMW X7 M60i xDrive موديل 2025 — محرك V8 523HP، ناقل حركة Steptronic 8، وقود بنزين. سعرها 6,100,000 ج.م.' },
  { brand:'Range Rover', name:'Autobiography LWB', model:'Autobiography', year:2025, price:7800000, discountPercentage:30, engine:'V8 575HP', transmission:'ZF 8', fuelType:'بنزين', category:'SUV', condition:'NEW', featured:1, mainImage:'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/17/2022_Land_Rover_Range_Rover_SE_P440e_AWD_Automatic_3.0_Front.jpg/1280px-2022_Land_Rover_Range_Rover_SE_P440e_AWD_Automatic_3.0_Front.jpg', colors:[{name:'بروتيك أسود',available:true}], features:['شاشات خلفية','مقاعد أصلية','وضع Off-Road'], description:'Range Rover Autobiography LWB موديل 2025 — محرك V8 575HP، ناقل حركة ZF 8، وقود بنزين. سعرها 7,800,000 ج.م.' },
  { brand:'Porsche', name:'911 Carrera', model:'992', year:2025, price:6900000, discountPercentage:22, engine:'Flat-6 385HP', transmission:'PDK 8', fuelType:'بنزين', category:'SPORT', condition:'NEW', featured:1, mainImage:'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5f/Porsche_911_Carrera_S_%28992%29_-_2025-11-21.jpg/1280px-Porsche_911_Carrera_S_%28992%29_-_2025-11-21.jpg', colors:[{name:'أسود مانتيس',available:true}], features:['Sport Chrono','PASM','سقف كربون'], description:'Porsche 911 Carrera موديل 2025 — محرك Flat-6 385HP، ناقل حركة PDK 8، وقود بنزين. سعرها 6,900,000 ج.م.' },
  { brand:'Porsche', name:'Panamera Turbo S E-Hybrid', model:'Panamera', year:2025, price:7100000, discountPercentage:24, engine:'V8 Hybrid 700HP', transmission:'PDK 8', fuelType:'هجين', category:'SEDAN', condition:'NEW', featured:0, mainImage:'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/Porsche_972_Turbo_E-Hybrid_IMG_0445.jpg/1280px-Porsche_972_Turbo_E-Hybrid_IMG_0445.jpg', colors:[{name:'فيردي فوريستا',available:true}], features:['Sport Turismo','Air Suspension','بطارية 14kWh'], description:'Porsche Panamera Turbo S E-Hybrid موديل 2025 — محرك V8 Hybrid 700HP، ناقل حركة PDK 8، وقود هجين. سعرها 7,100,000 ج.م.' },
  { brand:'Lamborghini', name:'Urus SE', model:'Urus', year:2025, price:8900000, discountPercentage:18, engine:'V8 Hybrid 820HP', transmission:'8 سرعات', fuelType:'هجين', category:'SUV', condition:'NEW', featured:1, mainImage:'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f1/Lamborghini_Urus_SE_DSC_8524.jpg/1280px-Lamborghini_Urus_SE_DSC_8524.jpg', colors:[{name:'أحمر Giallo',available:true}], features:['Anima Mode','Carbon Pack','HiFi Lamborghini'], description:'Lamborghini Urus SE موديل 2025 — محرك V8 Hybrid 820HP، ناقل حركة 8 سرعات، وقود هجين. سعرها 8,900,000 ج.م.' },
  { brand:'Ferrari', name:'Purosangue', model:'Purosangue', year:2024, price:12500000, discountPercentage:15, engine:'V12 725HP', transmission:'8 DCT', fuelType:'بنزين', category:'SUV', condition:'NEW', featured:0, mainImage:'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cb/Ferrari_Purosangue_DSC_7008.jpg/1280px-Ferrari_Purosangue_DSC_7008.jpg', colors:[{name:'روسو كورسا',available:true}], features:['4 مقاعد','Carbon Fibre','Manettino'], description:'Ferrari Purosangue موديل 2024 — محرك V12 725HP، ناقل حركة 8 DCT، وقود بنزين. سعرها 12,500,000 ج.م.' },
  { brand:'Rolls-Royce', name:'Black Badge Ghost', model:'Ghost', year:2024, price:18500000, discountPercentage:10, engine:'V12 600HP+', transmission:'ZF 8', fuelType:'بنزين', category:'SEDAN', condition:'NEW', featured:0, mainImage:'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/2022_Rolls-Royce_Ghost_Black_Badge_in_Arctic_White%2C_front_left.jpg/1280px-2022_Rolls-Royce_Ghost_Black_Badge_in_Arctic_White%2C_front_left.jpg', colors:[{name:'أسود داكن',available:true}], features:['Starlight Headliner','Bespoke Interior','Spirit of Ecstasy'], description:'Rolls-Royce Black Badge Ghost موديل 2024 — محرك V12 600HP+، ناقل حركة ZF 8، وقود بنزين. سعرها 18,500,000 ج.م.' },
  { brand:'Aston Martin', name:'DBX707', model:'DBX', year:2025, price:9200000, discountPercentage:16, engine:'V8 Biturbo 707HP', transmission:'9G Automatic', fuelType:'بنزين', category:'SUV', condition:'NEW', featured:0, mainImage:'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e0/2021_Aston_Martin_DBX_in_Midnight_Blue%2C_front_left.jpg/1280px-2021_Aston_Martin_DBX_in_Midnight_Blue%2C_front_left.jpg', colors:[{name:'أخضر رَيسينج',available:true}], features:['Carbon Exterior','Bang & Olufsen','AMG Power'], description:'Aston Martin DBX707 موديل 2025 — محرك V8 Biturbo 707HP، ناقل حركة 9G Automatic، وقود بنزين. سعرها 9,200,000 ج.م.' },
  { brand:'BMW', name:'M5 Competition', model:'M5', year:2021, price:2900000, discountPercentage:18, engine:'V8 617HP', transmission:'M Steptronic', fuelType:'بنزين', category:'SEDAN', condition:'USED', featured:0, mainImage:'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9d/BMW_M5_%28G90%29_IMG_3266.jpg/1280px-BMW_M5_%28G90%29_IMG_3266.jpg', colors:[{name:'نيل بلو',available:true}], features:['M xDrive','Carbon Brakes','حالة ممتازة'], description:'BMW M5 Competition موديل 2021 — محرك V8 617HP، ناقل حركة M Steptronic، وقود بنزين. سيارة مستعملة بعدد كيلومترات 45,000 كم. سعرها 2,900,000 ج.م.', mileage:45000 },
  { brand:'Audi', name:'RS7 Sportback', model:'RS7', year:2022, price:3100000, discountPercentage:22, engine:'V8 600HP', transmission:'Tiptronic 8', fuelType:'بنزين', category:'SEDAN', condition:'USED', featured:0, mainImage:'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1d/Audi_RS7_C8_DSC_7842.jpg/1280px-Audi_RS7_C8_DSC_7842.jpg', colors:[{name:'دايتونا جراي',available:true}], features:['Sport Diff','Ceramic Brakes','Matrix LED'], description:'Audi RS7 Sportback موديل 2022 — محرك V8 600HP، ناقل حركة Tiptronic 8، وقود بنزين. سيارة مستعملة بعدد كيلومترات 28,000 كم. سعرها 3,100,000 ج.م.', mileage:28000 },
];

// ------------------------------------------------------------
// الكتالوج الموسّع: 52 عربية إضافية بمواصفات كاملة وأسعار السوق المصري.
// الصور من Wikimedia Commons (الترخيص والاسم في ATTRIBUTION.md).
// ------------------------------------------------------------
const EXTRA_CARS = [
  { brand:"Mercedes", name:"C180 Avantgarde", model:"C180", year:2025, price:3350000, discountPercentage:0, engine:"1.5T 170HP Mild-Hybrid", transmission:"9G-Tronic", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:1, mileage:0, branch:"التجمع الخامس — القاهرة", code:"EK-0100", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/4/49/2024_Mercedes-Benz_W206_C180_Avantgarde_in_Mojave_Silver%2C_front_right%2C_07-10-2024.jpg/1280px-2024_Mercedes-Benz_W206_C180_Avantgarde_in_Mojave_Silver%2C_front_right%2C_07-10-2024.jpg", colors:[{"name": "أسود أوبسيديان", "available": true}], features:["شاشة MBUX 11.9 بوصة", "مقاعد جلد", "كاميرا 360", "باقة إضاءة داخلية 64 لون"], description:"Mercedes C180 Avantgarde موديل 2025 — سيدان بلون أسود أوبسيديان، محرك 1.5T 170HP Mild-Hybrid، ناقل حركة 9G-Tronic، وقود بنزين. سعرها 3,350,000 ج.م. متوفرة في فرع التجمع الخامس — القاهرة." },
  { brand:"Mercedes", name:"C200 Sport", model:"C200", year:2025, price:4390000, discountPercentage:0, engine:"2.0T 204HP Mild-Hybrid", transmission:"9G-Tronic", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:1, mileage:0, branch:"مدينة نصر — القاهرة", code:"EK-0101", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bc/Mercedes-Benz_C200_4MATIC_AVANTGARDE_%28W206%29_front.jpg/1280px-Mercedes-Benz_C200_4MATIC_AVANTGARDE_%28W206%29_front.jpg", colors:[{"name": "فضي هاي تك", "available": true}], features:["باقة AMG Line", "فتحة سقف بانورامية", "نظام صوتي Burmester", "مقاعد رياضية"], description:"Mercedes C200 Sport موديل 2025 — سيدان بلون فضي هاي تك، محرك 2.0T 204HP Mild-Hybrid، ناقل حركة 9G-Tronic، وقود بنزين. سعرها 4,390,000 ج.م. متوفرة في فرع مدينة نصر — القاهرة." },
  { brand:"Mercedes", name:"CLA 180 Progressive", model:"CLA 180", year:2025, price:2890000, discountPercentage:0, engine:"1.3T 136HP", transmission:"7G-DCT", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:0, mileage:0, branch:"المهندسين — الجيزة", code:"EK-0102", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f9/MERCEDES-BENZ_CLA_%28C118%29_China.jpg/1280px-MERCEDES-BENZ_CLA_%28C118%29_China.jpg", colors:[{"name": "أبيض قطبي", "available": true}], features:["شاشة مزدوجة 10.25", "Apple CarPlay", "جنوط 18", "حساسات ركن أمامية وخلفية"], description:"Mercedes CLA 180 Progressive موديل 2025 — سيدان بلون أبيض قطبي، محرك 1.3T 136HP، ناقل حركة 7G-DCT، وقود بنزين. سعرها 2,890,000 ج.م. متوفرة في فرع المهندسين — الجيزة." },
  { brand:"Mercedes", name:"EQA 250 Sport", model:"EQA", year:2024, price:2500000, discountPercentage:0, engine:"كهربائي 190HP", transmission:"أحادي السرعة", fuelType:"كهرباء", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"سموحة — الإسكندرية", code:"EK-0103", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/Mercedes-Benz_EQA_250_%28H243%29_front.jpg/1280px-Mercedes-Benz_EQA_250_%28H243%29_front.jpg", colors:[{"name": "رمادي مونتن", "available": true}], features:["مدى 486 كم", "شحن سريع DC 100 كيلوواط", "شاشة MBUX", "سقف بانورامي"], description:"Mercedes EQA 250 Sport موديل 2024 — SUV بلون رمادي مونتن، محرك كهربائي 190HP، ناقل حركة أحادي السرعة، وقود كهرباء. سعرها 2,500,000 ج.م. متوفرة في فرع سموحة — الإسكندرية." },
  { brand:"Mercedes", name:"EQE 350 Sport", model:"EQE", year:2024, price:4500000, discountPercentage:0, engine:"كهربائي 292HP", transmission:"أحادي السرعة", fuelType:"كهرباء", category:"SEDAN", condition:"NEW", featured:1, mileage:0, branch:"الحي المتميز — 6 أكتوبر", code:"EK-0104", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2b/Mercedes-AMG_EQE_43_%28V295%29_1X7A5781.jpg/1280px-Mercedes-AMG_EQE_43_%28V295%29_1X7A5781.jpg", colors:[{"name": "أسود أوبسيديان", "available": true}], features:["مدى 639 كم", "Hyperscreen اختياري", "تعليق هوائي Airmatic", "باقة إضاءة متقدمة"], description:"Mercedes EQE 350 Sport موديل 2024 — سيدان بلون أسود أوبسيديان، محرك كهربائي 292HP، ناقل حركة أحادي السرعة، وقود كهرباء. سعرها 4,500,000 ج.م. متوفرة في فرع الحي المتميز — 6 أكتوبر." },
  { brand:"Mercedes", name:"G 500 AMG Night Edition", model:"G 500", year:2025, price:13390000, discountPercentage:0, engine:"V8 Biturbo 421HP", transmission:"9G-Tronic", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:1, mileage:0, branch:"التجمع الخامس — القاهرة", code:"EK-0105", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/3/33/Mercedes-Benz_G500_%28W463%29_front.jpg/1280px-Mercedes-Benz_G500_%28W463%29_front.jpg", colors:[{"name": "أسود نايت باكيج", "available": true}], features:["باقة AMG Night", "ثلاثة أقفال تفاضلية", "نظام صوتي Burmester", "مقاعد مدفأة ومساج"], description:"Mercedes G 500 AMG Night Edition موديل 2025 — SUV بلون أسود نايت باكيج، محرك V8 Biturbo 421HP، ناقل حركة 9G-Tronic، وقود بنزين. سعرها 13,390,000 ج.م. متوفرة في فرع التجمع الخامس — القاهرة." },
  { brand:"BMW", name:"320i Luxury", model:"320i", year:2024, price:3100000, discountPercentage:0, engine:"2.0T 184HP", transmission:"Steptronic 8", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:1, mileage:0, branch:"مدينة نصر — القاهرة", code:"EK-0106", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/5/59/BMW_320i_M_Sport_%28G20%29_front.jpg/1280px-BMW_320i_M_Sport_%28G20%29_front.jpg", colors:[{"name": "أبيض ألبايني", "available": true}], features:["باقة Luxury Line", "شاشة منحنية Curved Display", "فتحة سقف", "كاميرا خلفية"], description:"BMW 320i Luxury موديل 2024 — سيدان بلون أبيض ألبايني، محرك 2.0T 184HP، ناقل حركة Steptronic 8، وقود بنزين. سعرها 3,100,000 ج.م. متوفرة في فرع مدينة نصر — القاهرة." },
  { brand:"BMW", name:"520i M Sport", model:"520i", year:2025, price:4250000, discountPercentage:0, engine:"2.0T 190HP Mild-Hybrid", transmission:"Steptronic 8", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:1, mileage:0, branch:"المهندسين — الجيزة", code:"EK-0107", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/0/06/BMW_G60_520i_1X7A1689.jpg/1280px-BMW_G60_520i_1X7A1689.jpg", colors:[{"name": "أسود سافير", "available": true}], features:["باقة M Sport", "شاشة منحنية 12.3+14.9", "Harman Kardon", "مقاعد رياضية كهربائية"], description:"BMW 520i M Sport موديل 2025 — سيدان بلون أسود سافير، محرك 2.0T 190HP Mild-Hybrid، ناقل حركة Steptronic 8، وقود بنزين. سعرها 4,250,000 ج.م. متوفرة في فرع المهندسين — الجيزة." },
  { brand:"BMW", name:"X1 sDrive18i X Line", model:"X1", year:2025, price:2950000, discountPercentage:0, engine:"1.5T 156HP", transmission:"7 DCT", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"سموحة — الإسكندرية", code:"EK-0108", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/2/28/2023-02_BMW_U11-X1_s18d_blue-green.jpg/1280px-2023-02_BMW_U11-X1_s18d_blue-green.jpg", colors:[{"name": "رمادي سكاي", "available": true}], features:["باقة X Line", "فتحة سقف بانورامية", "شاشة iDrive 10.7", "حساسات ركن 360"], description:"BMW X1 sDrive18i X Line موديل 2025 — SUV بلون رمادي سكاي، محرك 1.5T 156HP، ناقل حركة 7 DCT، وقود بنزين. سعرها 2,950,000 ج.م. متوفرة في فرع سموحة — الإسكندرية." },
  { brand:"BMW", name:"X3 xDrive30i xLine", model:"X3", year:2024, price:4600000, discountPercentage:0, engine:"2.0T 248HP", transmission:"Steptronic 8", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"الحي المتميز — 6 أكتوبر", code:"EK-0109", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c2/2018_BMW_X3_xDrive30d_M_Sport_Automatic_3.0_Front.jpg/1280px-2018_BMW_X3_xDrive30d_M_Sport_Automatic_3.0_Front.jpg", colors:[{"name": "أزرق فيمون", "available": true}], features:["دفع رباعي xDrive", "باقة xLine", "Live Cockpit Pro", "باب خلفي كهربائي"], description:"BMW X3 xDrive30i xLine موديل 2024 — SUV بلون أزرق فيمون، محرك 2.0T 248HP، ناقل حركة Steptronic 8، وقود بنزين. سعرها 4,600,000 ج.م. متوفرة في فرع الحي المتميز — 6 أكتوبر." },
  { brand:"BMW", name:"X5 xDrive40i xLine", model:"X5", year:2025, price:7100000, discountPercentage:0, engine:"3.0T 381HP Mild-Hybrid", transmission:"Steptronic 8", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:1, mileage:0, branch:"التجمع الخامس — القاهرة", code:"EK-0110", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/9/96/BMW_X5_%28G05%29_China.jpg/1280px-BMW_X5_%28G05%29_China.jpg", colors:[{"name": "أسود كربون", "available": true}], features:["تعليق هوائي", "باقة xLine", "Harman Kardon", "شاشة Curved Display"], description:"BMW X5 xDrive40i xLine موديل 2025 — SUV بلون أسود كربون، محرك 3.0T 381HP Mild-Hybrid، ناقل حركة Steptronic 8، وقود بنزين. سعرها 7,100,000 ج.م. متوفرة في فرع التجمع الخامس — القاهرة." },
  { brand:"BMW", name:"740i M Sport", model:"740i", year:2025, price:11200000, discountPercentage:0, engine:"3.0T 381HP Mild-Hybrid", transmission:"Steptronic 8", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:1, mileage:0, branch:"مدينة نصر — القاهرة", code:"EK-0111", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/9/98/BMW_7-Series_%28G70%29_750e_1X7A1893.jpg/1280px-BMW_7-Series_%28G70%29_750e_1X7A1893.jpg", colors:[{"name": "أسود أوكسيد", "available": true}], features:["شاشة خلفية Theatre Screen", "أبواب كهربائية", "Bowers & Wilkins", "تعليق هوائي محور خلفي"], description:"BMW 740i M Sport موديل 2025 — سيدان بلون أسود أوكسيد، محرك 3.0T 381HP Mild-Hybrid، ناقل حركة Steptronic 8، وقود بنزين. سعرها 11,200,000 ج.م. متوفرة في فرع مدينة نصر — القاهرة." },
  { brand:"Audi", name:"A3 35 TFSI S-Line", model:"A3", year:2025, price:2350000, discountPercentage:0, engine:"1.5T 150HP", transmission:"S-Tronic 7", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:0, mileage:0, branch:"المهندسين — الجيزة", code:"EK-0112", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4c/2024_Audi_A3_8Y_Sedan_Automesse_Ludwigsburg_2024_IMG_1469.jpg/1280px-2024_Audi_A3_8Y_Sedan_Automesse_Ludwigsburg_2024_IMG_1469.jpg", colors:[{"name": "أبيض جلاسيال", "available": true}], features:["باقة S-Line", "Virtual Cockpit", "جنوط 18", "مقاعد رياضية"], description:"Audi A3 35 TFSI S-Line موديل 2025 — سيدان بلون أبيض جلاسيال، محرك 1.5T 150HP، ناقل حركة S-Tronic 7، وقود بنزين. سعرها 2,350,000 ج.م. متوفرة في فرع المهندسين — الجيزة." },
  { brand:"Audi", name:"A4 40 TFSI S-Line", model:"A4", year:2025, price:2750000, discountPercentage:0, engine:"2.0T 204HP", transmission:"S-Tronic 7", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:0, mileage:0, branch:"سموحة — الإسكندرية", code:"EK-0113", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/Audi_A4_%28B9%29.jpg/1280px-Audi_A4_%28B9%29.jpg", colors:[{"name": "أزرق نافارا", "available": true}], features:["باقة S-Line", "Virtual Cockpit", "Matrix LED", "فتحة سقف"], description:"Audi A4 40 TFSI S-Line موديل 2025 — سيدان بلون أزرق نافارا، محرك 2.0T 204HP، ناقل حركة S-Tronic 7، وقود بنزين. سعرها 2,750,000 ج.م. متوفرة في فرع سموحة — الإسكندرية." },
  { brand:"Audi", name:"Q3 35 TFSI Advanced", model:"Q3", year:2025, price:2450000, discountPercentage:0, engine:"1.5T 150HP", transmission:"S-Tronic 7", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"الحي المتميز — 6 أكتوبر", code:"EK-0114", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/6/67/AUDI_Q3_F3_China.jpg/1280px-AUDI_Q3_F3_China.jpg", colors:[{"name": "رمادي كرونوس", "available": true}], features:["باقة Advanced", "Virtual Cockpit Plus", "كاميرا خلفية", "باب خلفي كهربائي"], description:"Audi Q3 35 TFSI Advanced موديل 2025 — SUV بلون رمادي كرونوس، محرك 1.5T 150HP، ناقل حركة S-Tronic 7، وقود بنزين. سعرها 2,450,000 ج.م. متوفرة في فرع الحي المتميز — 6 أكتوبر." },
  { brand:"Audi", name:"Q7 55 TFSI S-Line", model:"Q7", year:2025, price:5500000, discountPercentage:0, engine:"3.0T 340HP Mild-Hybrid", transmission:"Tiptronic 8", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:1, mileage:0, branch:"التجمع الخامس — القاهرة", code:"EK-0115", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e7/Audi_Q7_S_line_%284M%2C_Facelift%29_%E2%80%93_f_05072025.jpg/1280px-Audi_Q7_S_line_%284M%2C_Facelift%29_%E2%80%93_f_05072025.jpg", colors:[{"name": "أسود ميثوس", "available": true}], features:["7 مقاعد", "تعليق هوائي", "Bang & Olufsen", "باقة S-Line"], description:"Audi Q7 55 TFSI S-Line موديل 2025 — SUV بلون أسود ميثوس، محرك 3.0T 340HP Mild-Hybrid، ناقل حركة Tiptronic 8، وقود بنزين. سعرها 5,500,000 ج.م. متوفرة في فرع التجمع الخامس — القاهرة." },
  { brand:"Audi", name:"Q8 55 e-tron", model:"Q8 e-tron", year:2024, price:4990000, discountPercentage:0, engine:"كهربائي 408HP", transmission:"أحادي السرعة", fuelType:"كهرباء", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"مدينة نصر — القاهرة", code:"EK-0116", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/1/18/Audi_Q8_e-tron_55_quattro_1X7A6950.jpg/1280px-Audi_Q8_e-tron_55_quattro_1X7A6950.jpg", colors:[{"name": "رمادي بلاتينيوم", "available": true}], features:["مدى 582 كم", "شحن سريع 170 كيلوواط", "Matrix LED", "تعليق هوائي"], description:"Audi Q8 55 e-tron موديل 2024 — SUV بلون رمادي بلاتينيوم، محرك كهربائي 408HP، ناقل حركة أحادي السرعة، وقود كهرباء. سعرها 4,990,000 ج.م. متوفرة في فرع مدينة نصر — القاهرة." },
  { brand:"Porsche", name:"Macan", model:"Macan", year:2025, price:4498200, discountPercentage:0, engine:"2.0T 265HP", transmission:"PDK 7", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"المهندسين — الجيزة", code:"EK-0117", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9c/2022_Porsche_Macan_1X7A6048.jpg/1280px-2022_Porsche_Macan_1X7A6048.jpg", colors:[{"name": "أبيض كرارا", "available": true}], features:["PASM", "مقاعد رياضية", "Porsche Communication Management", "جنوط 20"], description:"Porsche Macan موديل 2025 — SUV بلون أبيض كرارا، محرك 2.0T 265HP، ناقل حركة PDK 7، وقود بنزين. سعرها 4,498,200 ج.م. متوفرة في فرع المهندسين — الجيزة." },
  { brand:"Porsche", name:"Cayenne", model:"Cayenne", year:2025, price:7786100, discountPercentage:0, engine:"3.0T 353HP", transmission:"Tiptronic 8", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:1, mileage:0, branch:"سموحة — الإسكندرية", code:"EK-0118", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/1/16/2024_Porsche_Cayenne_Coup%C3%A9_GTS_DSC_7903.jpg/1280px-2024_Porsche_Cayenne_Coup%C3%A9_GTS_DSC_7903.jpg", colors:[{"name": "أسود كروميت", "available": true}], features:["تعليق هوائي", "Sport Chrono", "Bose Surround", "كاميرا محيطية"], description:"Porsche Cayenne موديل 2025 — SUV بلون أسود كروميت، محرك 3.0T 353HP، ناقل حركة Tiptronic 8، وقود بنزين. سعرها 7,786,100 ج.م. متوفرة في فرع سموحة — الإسكندرية." },
  { brand:"Porsche", name:"718 Cayman", model:"718", year:2025, price:4944100, discountPercentage:0, engine:"2.0T 300HP", transmission:"PDK 7", fuelType:"بنزين", category:"COUPE", condition:"NEW", featured:0, mileage:0, branch:"الحي المتميز — 6 أكتوبر", code:"EK-0119", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/5/54/2018_Porsche_718_Cayman.jpg/1280px-2018_Porsche_718_Cayman.jpg", colors:[{"name": "أصفر ريسينج", "available": true}], features:["Sport Chrono", "PASM", "فرامل رياضية", "مقاعد رياضية Plus"], description:"Porsche 718 Cayman موديل 2025 — كوبيه بلون أصفر ريسينج، محرك 2.0T 300HP، ناقل حركة PDK 7، وقود بنزين. سعرها 4,944,100 ج.م. متوفرة في فرع الحي المتميز — 6 أكتوبر." },
  { brand:"Porsche", name:"Taycan", model:"Taycan", year:2025, price:6433700, discountPercentage:0, engine:"كهربائي 408HP", transmission:"ثنائي السرعة", fuelType:"كهرباء", category:"SEDAN", condition:"NEW", featured:1, mileage:0, branch:"التجمع الخامس — القاهرة", code:"EK-0120", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1d/2024_Porsche_Taycan%2C_06-02-2024.jpg/1280px-2024_Porsche_Taycan%2C_06-02-2024.jpg", colors:[{"name": "أزرق نبتون", "available": true}], features:["معمارية 800 فولت", "شحن سريع 270 كيلوواط", "تعليق هوائي", "Porsche Electric Sport Sound"], description:"Porsche Taycan موديل 2025 — سيدان بلون أزرق نبتون، محرك كهربائي 408HP، ناقل حركة ثنائي السرعة، وقود كهرباء. سعرها 6,433,700 ج.م. متوفرة في فرع التجمع الخامس — القاهرة." },
  { brand:"Range Rover", name:"Sport P400 Dynamic", model:"Sport", year:2026, price:8260000, discountPercentage:0, engine:"3.0 I6 400HP Mild-Hybrid", transmission:"ZF 8", fuelType:"هجين", category:"SUV", condition:"NEW", featured:1, mileage:0, branch:"مدينة نصر — القاهرة", code:"EK-0121", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5a/Land_Rover_Range_Rover_Sport_L461_Carpathian_Grey_%281%29.jpg/1280px-Land_Rover_Range_Rover_Sport_L461_Carpathian_Grey_%281%29.jpg", colors:[{"name": "رمادي شاريوت", "available": true}], features:["تعليق هوائي", "Meridian 3D", "نظام Terrain Response 2", "مقاعد أمامية مساج"], description:"Range Rover Sport P400 Dynamic موديل 2026 — SUV بلون رمادي شاريوت، محرك 3.0 I6 400HP Mild-Hybrid، ناقل حركة ZF 8، وقود هجين. سعرها 8,260,000 ج.م. متوفرة في فرع مدينة نصر — القاهرة." },
  { brand:"Toyota", name:"Corolla 1.5 Active", model:"Corolla", year:2025, price:1300000, discountPercentage:0, engine:"1.5L 120HP", transmission:"CVT", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:0, mileage:0, branch:"المهندسين — الجيزة", code:"EK-0122", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1c/TOYOTA_COROLLA_SEDAN_%28E210%29_China.jpg/1280px-TOYOTA_COROLLA_SEDAN_%28E210%29_China.jpg", colors:[{"name": "أبيض بلاتينيوم", "available": true}], features:["شاشة 9 بوصة", "Apple CarPlay و Android Auto", "كاميرا خلفية", "6 وسائد هوائية"], description:"Toyota Corolla 1.5 Active موديل 2025 — سيدان بلون أبيض بلاتينيوم، محرك 1.5L 120HP، ناقل حركة CVT، وقود بنزين. سعرها 1,300,000 ج.م. متوفرة في فرع المهندسين — الجيزة." },
  { brand:"Toyota", name:"Camry Highline", model:"Camry", year:2024, price:7400000, discountPercentage:0, engine:"2.5L 181HP", transmission:"8 سرعات", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:0, mileage:0, branch:"سموحة — الإسكندرية", code:"EK-0123", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e1/TOYOTA_CAMRY_%28XV70%29_China.jpg/1280px-TOYOTA_CAMRY_%28XV70%29_China.jpg", colors:[{"name": "رمادي ميكا", "available": true}], features:["باقة Highline", "مقاعد جلد مدفأة", "نظام صوتي JBL", "حساسات ركن أمامية وخلفية"], description:"Toyota Camry Highline موديل 2024 — سيدان بلون رمادي ميكا، محرك 2.5L 181HP، ناقل حركة 8 سرعات، وقود بنزين. سعرها 7,400,000 ج.م. متوفرة في فرع سموحة — الإسكندرية." },
  { brand:"Toyota", name:"RAV4 Hybrid", model:"RAV4", year:2024, price:6550000, discountPercentage:0, engine:"2.5L Hybrid 218HP", transmission:"e-CVT", fuelType:"هجين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"الحي المتميز — 6 أكتوبر", code:"EK-0124", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b6/TOYOTA_RAV4_PHEV_RAV4_PRIME_%28XA50%29_China_%282%29.jpg/1280px-TOYOTA_RAV4_PHEV_RAV4_PRIME_%28XA50%29_China_%282%29.jpg", colors:[{"name": "أزرق داكن", "available": true}], features:["دفع رباعي كهربائي E-Four", "باقة كاملة الكماليات", "فتحة سقف", "Toyota Safety Sense"], description:"Toyota RAV4 Hybrid موديل 2024 — SUV بلون أزرق داكن، محرك 2.5L Hybrid 218HP، ناقل حركة e-CVT، وقود هجين. سعرها 6,550,000 ج.م. متوفرة في فرع الحي المتميز — 6 أكتوبر." },
  { brand:"Toyota", name:"Fortuner Smart", model:"Fortuner", year:2025, price:3400000, discountPercentage:0, engine:"2.7L 166HP", transmission:"6 سرعات", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"التجمع الخامس — القاهرة", code:"EK-0125", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/6/60/Toyota_Fortuner_%28AN160%29_Front.jpg/1280px-Toyota_Fortuner_%28AN160%29_Front.jpg", colors:[{"name": "أبيض بيرلي", "available": true}], features:["7 مقاعد", "دفع خلفي", "شاشة 8 بوصة", "كاميرا خلفية"], description:"Toyota Fortuner Smart موديل 2025 — SUV بلون أبيض بيرلي، محرك 2.7L 166HP، ناقل حركة 6 سرعات، وقود بنزين. سعرها 3,400,000 ج.م. متوفرة في فرع التجمع الخامس — القاهرة." },
  { brand:"Hyundai", name:"Elantra Top Line", model:"Elantra", year:2026, price:1135000, discountPercentage:0, engine:"1.6L 128HP", transmission:"CVT", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:0, mileage:0, branch:"مدينة نصر — القاهرة", code:"EK-0126", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/2/25/HYUNDAI_ELANTRA_CN7_China.jpg/1280px-HYUNDAI_ELANTRA_CN7_China.jpg", colors:[{"name": "فضي شيمر", "available": true}], features:["باقة Top Line", "شاشة 10.25", "مقاعد جلد", "فتحة سقف"], description:"Hyundai Elantra Top Line موديل 2026 — سيدان بلون فضي شيمر، محرك 1.6L 128HP، ناقل حركة CVT، وقود بنزين. سعرها 1,135,000 ج.م. متوفرة في فرع مدينة نصر — القاهرة." },
  { brand:"Hyundai", name:"i30 Redline", model:"i30", year:2026, price:1349000, discountPercentage:0, engine:"1.5L 115HP", transmission:"CVT", fuelType:"بنزين", category:"HATCHBACK", condition:"NEW", featured:0, mileage:0, branch:"المهندسين — الجيزة", code:"EK-0127", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/2018_Hyundai_i30_SE_Nav_T-GDi_1.3_Front.jpg/1280px-2018_Hyundai_i30_SE_Nav_T-GDi_1.3_Front.jpg", colors:[{"name": "أحمر فيوري", "available": true}], features:["باقة Redline", "جنوط 17", "شاشة 8 بوصة", "كاميرا خلفية"], description:"Hyundai i30 Redline موديل 2026 — هاتشباك بلون أحمر فيوري، محرك 1.5L 115HP، ناقل حركة CVT، وقود بنزين. سعرها 1,349,000 ج.م. متوفرة في فرع المهندسين — الجيزة." },
  { brand:"Hyundai", name:"Accent RB Highline", model:"Accent RB", year:2026, price:930000, discountPercentage:0, engine:"1.4L 107HP", transmission:"4 سرعات", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:0, mileage:0, branch:"سموحة — الإسكندرية", code:"EK-0128", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/7/79/0_Hyundai_Accent_%28RB%29_1.jpg/1280px-0_Hyundai_Accent_%28RB%29_1.jpg", colors:[{"name": "أبيض بولار", "available": true}], features:["باقة Highline", "شاشة لمس", "حساسات ركن خلفية", "مرايات كهربائية"], description:"Hyundai Accent RB Highline موديل 2026 — سيدان بلون أبيض بولار، محرك 1.4L 107HP، ناقل حركة 4 سرعات، وقود بنزين. سعرها 930,000 ج.م. متوفرة في فرع سموحة — الإسكندرية." },
  { brand:"Kia", name:"Sportage EX", model:"Sportage", year:2026, price:1799900, discountPercentage:0, engine:"1.6T 180HP", transmission:"7 DCT", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:1, mileage:0, branch:"الحي المتميز — 6 أكتوبر", code:"EK-0129", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/2023_Kia_Sportage_%28NQ5%29_in_White%2C_front_left.jpg/1280px-2023_Kia_Sportage_%28NQ5%29_in_White%2C_front_left.jpg", colors:[{"name": "أخضر Experium", "available": true}], features:["شاشة مزدوجة 12.3", "مقاعد جلد", "كاميرا 360", "فتحة سقف بانورامية"], description:"Kia Sportage EX موديل 2026 — SUV بلون أخضر Experium، محرك 1.6T 180HP، ناقل حركة 7 DCT، وقود بنزين. سعرها 1,799,900 ج.م. متوفرة في فرع الحي المتميز — 6 أكتوبر." },
  { brand:"Kia", name:"Sorento Topline", model:"Sorento", year:2025, price:3499900, discountPercentage:0, engine:"2.5L 191HP", transmission:"8 سرعات", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"التجمع الخامس — القاهرة", code:"EK-0130", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/8/84/2024_Kia_Sorento_X-Line_SX_Prestige_%28facelift%29%2C_front_12.20.24.jpg/1280px-2024_Kia_Sorento_X-Line_SX_Prestige_%28facelift%29%2C_front_12.20.24.jpg", colors:[{"name": "رمادي جرافيت", "available": true}], features:["7 مقاعد", "باقة Topline", "Bose", "باب خلفي كهربائي"], description:"Kia Sorento Topline موديل 2025 — SUV بلون رمادي جرافيت، محرك 2.5L 191HP، ناقل حركة 8 سرعات، وقود بنزين. سعرها 3,499,900 ج.م. متوفرة في فرع التجمع الخامس — القاهرة." },
  { brand:"Kia", name:"K4 Highline", model:"K4", year:2026, price:1399900, discountPercentage:0, engine:"2.0L 147HP", transmission:"CVT", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:0, mileage:0, branch:"مدينة نصر — القاهرة", code:"EK-0131", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/c/ca/Kia_K4_%28CL4%29_Washington_DC_Metro_Area%2C_USA_%281%29.jpg/1280px-Kia_K4_%28CL4%29_Washington_DC_Metro_Area%2C_USA_%281%29.jpg", colors:[{"name": "أزرق أوليفين", "available": true}], features:["باقة Highline", "شاشة 12.3", "مقاعد مدفأة", "حساسات ركن"], description:"Kia K4 Highline موديل 2026 — سيدان بلون أزرق أوليفين، محرك 2.0L 147HP، ناقل حركة CVT، وقود بنزين. سعرها 1,399,900 ج.م. متوفرة في فرع مدينة نصر — القاهرة." },
  { brand:"Nissan", name:"X-Trail Acenta 2WD", model:"X-Trail", year:2026, price:2050000, discountPercentage:0, engine:"2.5L 181HP", transmission:"CVT", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"المهندسين — الجيزة", code:"EK-0132", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/4/48/NISSAN_X-TRAIL_T33_China_%281%29.jpg/1280px-NISSAN_X-TRAIL_T33_China_%281%29.jpg", colors:[{"name": "أبيض بيرل", "available": true}], features:["باقة Acenta", "شاشة 12.3", "كاميرا 360", "7 مقاعد اختياري"], description:"Nissan X-Trail Acenta 2WD موديل 2026 — SUV بلون أبيض بيرل، محرك 2.5L 181HP، ناقل حركة CVT، وقود بنزين. سعرها 2,050,000 ج.م. متوفرة في فرع المهندسين — الجيزة." },
  { brand:"Nissan", name:"Patrol SE T2", model:"Patrol", year:2025, price:9600000, discountPercentage:0, engine:"3.5 V6 Twin-Turbo 425HP", transmission:"9 سرعات", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:1, mileage:0, branch:"سموحة — الإسكندرية", code:"EK-0133", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/4/42/Nissan_Patrol_Y63_3.5_V6T_LE_Granite_Black_-_front.jpg/1280px-Nissan_Patrol_Y63_3.5_V6T_LE_Granite_Black_-_front.jpg", colors:[{"name": "أسود دايموند", "available": true}], features:["8 مقاعد", "تعليق هوائي", "شاشة 14.3", "نظام صوتي Bose"], description:"Nissan Patrol SE T2 موديل 2025 — SUV بلون أسود دايموند، محرك 3.5 V6 Twin-Turbo 425HP، ناقل حركة 9 سرعات، وقود بنزين. سعرها 9,600,000 ج.م. متوفرة في فرع سموحة — الإسكندرية." },
  { brand:"Nissan", name:"Juke N-Design", model:"Juke", year:2025, price:1218000, discountPercentage:0, engine:"1.0T 117HP", transmission:"7 DCT", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"الحي المتميز — 6 أكتوبر", code:"EK-0134", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/2024_Nissan_Juke_%28F16%29_IMG_0165.jpg/1280px-2024_Nissan_Juke_%28F16%29_IMG_0165.jpg", colors:[{"name": "أصفر سترايك", "available": true}], features:["باقة N-Design", "شاشة 8 بوصة", "كاميرا خلفية", "جنوط 19"], description:"Nissan Juke N-Design موديل 2025 — SUV بلون أصفر سترايك، محرك 1.0T 117HP، ناقل حركة 7 DCT، وقود بنزين. سعرها 1,218,000 ج.م. متوفرة في فرع الحي المتميز — 6 أكتوبر." },
  { brand:"Skoda", name:"Octavia A8 Lounge", model:"Octavia", year:2025, price:1900000, discountPercentage:0, engine:"1.4T 150HP", transmission:"DSG 7", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:0, mileage:0, branch:"التجمع الخامس — القاهرة", code:"EK-0135", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8a/2024_Skoda_Octavia_110TSI_Select_front.jpg/1280px-2024_Skoda_Octavia_110TSI_Select_front.jpg", colors:[{"name": "رمادي جرافيت", "available": true}], features:["باقة Lounge", "شاشة 10 بوصة", "Virtual Cockpit", "مقاعد جلد"], description:"Skoda Octavia A8 Lounge موديل 2025 — سيدان بلون رمادي جرافيت، محرك 1.4T 150HP، ناقل حركة DSG 7، وقود بنزين. سعرها 1,900,000 ج.م. متوفرة في فرع التجمع الخامس — القاهرة." },
  { brand:"Skoda", name:"Kodiaq Sportline", model:"Kodiaq", year:2025, price:3200000, discountPercentage:0, engine:"2.0T 190HP", transmission:"DSG 7", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"مدينة نصر — القاهرة", code:"EK-0136", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c6/White_%C5%A0koda_Kodiaq_front_view.jpg/1280px-White_%C5%A0koda_Kodiaq_front_view.jpg", colors:[{"name": "أزرق ريس بلو", "available": true}], features:["7 مقاعد", "باقة Sportline", "دفع رباعي", "Canton Sound"], description:"Skoda Kodiaq Sportline موديل 2025 — SUV بلون أزرق ريس بلو، محرك 2.0T 190HP، ناقل حركة DSG 7، وقود بنزين. سعرها 3,200,000 ج.م. متوفرة في فرع مدينة نصر — القاهرة." },
  { brand:"Volkswagen", name:"Tiguan R-Line", model:"Tiguan", year:2025, price:2550000, discountPercentage:0, engine:"2.0T 220HP", transmission:"DSG 7", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"المهندسين — الجيزة", code:"EK-0137", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e9/Volkswagen_Tiguan_III_1X7A2497.jpg/1280px-Volkswagen_Tiguan_III_1X7A2497.jpg", colors:[{"name": "أبيض أوريكس", "available": true}], features:["باقة R-Line", "شاشة 15 بوصة", "فتحة سقف بانورامية", "Harman Kardon"], description:"Volkswagen Tiguan R-Line موديل 2025 — SUV بلون أبيض أوريكس، محرك 2.0T 220HP، ناقل حركة DSG 7، وقود بنزين. سعرها 2,550,000 ج.م. متوفرة في فرع المهندسين — الجيزة." },
  { brand:"Volkswagen", name:"Touareg R-Line", model:"Touareg", year:2025, price:4450000, discountPercentage:0, engine:"3.0 V6 340HP", transmission:"Tiptronic 8", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"سموحة — الإسكندرية", code:"EK-0138", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f3/VOLKSWAGEN_TOUAREG_%28CR%29_China.jpg/1280px-VOLKSWAGEN_TOUAREG_%28CR%29_China.jpg", colors:[{"name": "أسود سيليكون", "available": true}], features:["تعليق هوائي", "باقة R-Line", "Dynaudio", "Innovision Cockpit"], description:"Volkswagen Touareg R-Line موديل 2025 — SUV بلون أسود سيليكون، محرك 3.0 V6 340HP، ناقل حركة Tiptronic 8، وقود بنزين. سعرها 4,450,000 ج.م. متوفرة في فرع سموحة — الإسكندرية." },
  { brand:"Honda", name:"Accord", model:"Accord", year:2024, price:3200000, discountPercentage:0, engine:"1.5T 190HP", transmission:"CVT", fuelType:"بنزين", category:"SEDAN", condition:"NEW", featured:0, mileage:0, branch:"الحي المتميز — 6 أكتوبر", code:"EK-0139", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8d/HONDA_ACCORD_%28CV1%2CCV2%2CCV3%29_China.jpg/1280px-HONDA_ACCORD_%28CV1%2CCV2%2CCV3%29_China.jpg", colors:[{"name": "رمادي مودرن ستيل", "available": true}], features:["Honda Sensing", "شاشة 12.3", "مقاعد جلد", "فتحة سقف"], description:"Honda Accord موديل 2024 — سيدان بلون رمادي مودرن ستيل، محرك 1.5T 190HP، ناقل حركة CVT، وقود بنزين. سعرها 3,200,000 ج.م. متوفرة في فرع الحي المتميز — 6 أكتوبر." },
  { brand:"Honda", name:"CR-V", model:"CR-V", year:2024, price:3595000, discountPercentage:0, engine:"1.5T 190HP", transmission:"CVT", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"التجمع الخامس — القاهرة", code:"EK-0140", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c3/2018_Honda_CR-V_%28RW_MY18%29_%2BSport_2WD_wagon_%282018-10-22%29_01.jpg/1280px-2018_Honda_CR-V_%28RW_MY18%29_%2BSport_2WD_wagon_%282018-10-22%29_01.jpg", colors:[{"name": "أبيض بلاتينيوم", "available": true}], features:["7 مقاعد", "Honda Sensing", "باب خلفي كهربائي", "فتحة سقف بانورامية"], description:"Honda CR-V موديل 2024 — SUV بلون أبيض بلاتينيوم، محرك 1.5T 190HP، ناقل حركة CVT، وقود بنزين. سعرها 3,595,000 ج.م. متوفرة في فرع التجمع الخامس — القاهرة." },
  { brand:"Volvo", name:"XC60 Ultimate Dark", model:"XC60", year:2024, price:3950000, discountPercentage:0, engine:"2.0T 250HP Mild-Hybrid", transmission:"8 سرعات", fuelType:"هجين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"مدينة نصر — القاهرة", code:"EK-0141", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9c/2023_Volvo_XC60_T8_R-Line_front.jpg/1280px-2023_Volvo_XC60_T8_R-Line_front.jpg", colors:[{"name": "أسود أونيكس", "available": true}], features:["باقة Ultimate Dark", "Bowers & Wilkins", "فتحة سقف بانورامية", "Pilot Assist"], description:"Volvo XC60 Ultimate Dark موديل 2024 — SUV بلون أسود أونيكس، محرك 2.0T 250HP Mild-Hybrid، ناقل حركة 8 سرعات، وقود هجين. سعرها 3,950,000 ج.م. متوفرة في فرع مدينة نصر — القاهرة." },
  { brand:"Volvo", name:"XC90 Ultimate", model:"XC90", year:2025, price:5290000, discountPercentage:0, engine:"2.0T 300HP Mild-Hybrid", transmission:"8 سرعات", fuelType:"هجين", category:"SUV", condition:"NEW", featured:1, mileage:0, branch:"المهندسين — الجيزة", code:"EK-0142", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/9/95/2018_Volvo_XC90_2.0.jpg/1280px-2018_Volvo_XC90_2.0.jpg", colors:[{"name": "فضي برايت", "available": true}], features:["7 مقاعد", "Bowers & Wilkins", "تعليق هوائي", "Pilot Assist"], description:"Volvo XC90 Ultimate موديل 2025 — SUV بلون فضي برايت، محرك 2.0T 300HP Mild-Hybrid، ناقل حركة 8 سرعات، وقود هجين. سعرها 5,290,000 ج.م. متوفرة في فرع المهندسين — الجيزة." },
  { brand:"Jeep", name:"Grand Cherokee L", model:"Grand Cherokee", year:2025, price:5600000, discountPercentage:0, engine:"3.6 V6 293HP", transmission:"8 سرعات", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"سموحة — الإسكندرية", code:"EK-0143", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/3/35/Jeep_Grand_Cherokee_%28WL%29_4xe_IMG_7801.jpg/1280px-Jeep_Grand_Cherokee_%28WL%29_4xe_IMG_7801.jpg", colors:[{"name": "رمادي بالاديوم", "available": true}], features:["6 مقاعد", "Quadra-Trac", "شاشة 10.1", "McIntosh Audio"], description:"Jeep Grand Cherokee L موديل 2025 — SUV بلون رمادي بالاديوم، محرك 3.6 V6 293HP، ناقل حركة 8 سرعات، وقود بنزين. سعرها 5,600,000 ج.م. متوفرة في فرع سموحة — الإسكندرية." },
  { brand:"Maserati", name:"Grecale GT", model:"Grecale", year:2023, price:3850000, discountPercentage:0, engine:"2.0T 300HP Mild-Hybrid", transmission:"ZF 8", fuelType:"هجين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"الحي المتميز — 6 أكتوبر", code:"EK-0144", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/a/af/2023_Maserati_Grecale_Trofeo.jpg/1280px-2023_Maserati_Grecale_Trofeo.jpg", colors:[{"name": "أبيض بيانكو", "available": true}], features:["باقة GT", "Sonus Faber", "تعليق هوائي", "مقاعد جلد نابا"], description:"Maserati Grecale GT موديل 2023 — SUV بلون أبيض بيانكو، محرك 2.0T 300HP Mild-Hybrid، ناقل حركة ZF 8، وقود هجين. سعرها 3,850,000 ج.م. متوفرة في فرع الحي المتميز — 6 أكتوبر." },
  { brand:"Mini", name:"Countryman C", model:"Countryman", year:2025, price:2480000, discountPercentage:0, engine:"1.5T 170HP", transmission:"7 DCT", fuelType:"بنزين", category:"SUV", condition:"NEW", featured:0, mileage:0, branch:"التجمع الخامس — القاهرة", code:"EK-0145", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8d/Mini_Countryman_%28U25%29_1X7A1818.jpg/1280px-Mini_Countryman_%28U25%29_1X7A1818.jpg", colors:[{"name": "أزرق بريتيش ريسينج", "available": true}], features:["باقة C", "شاشة دائرية OLED", "فتحة سقف بانورامية", "حساسات ركن"], description:"Mini Countryman C موديل 2025 — SUV بلون أزرق بريتيش ريسينج، محرك 1.5T 170HP، ناقل حركة 7 DCT، وقود بنزين. سعرها 2,480,000 ج.م. متوفرة في فرع التجمع الخامس — القاهرة." },
  { brand:"BMW", name:"320i", model:"320i", year:2021, price:1850000, discountPercentage:0, engine:"2.0T 184HP", transmission:"Steptronic 8", fuelType:"بنزين", category:"SEDAN", condition:"USED", featured:0, mileage:62000, branch:"مدينة نصر — القاهرة", code:"EK-0146", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/5/59/BMW_320i_M_Sport_%28G20%29_front.jpg/1280px-BMW_320i_M_Sport_%28G20%29_front.jpg", colors:[{"name": "رمادي مينيرال", "available": true}], features:["حالة ممتازة", "صيانة دورية بالتوكيل", "فتحة سقف", "كاميرا خلفية"], description:"BMW 320i موديل 2021 — سيدان بلون رمادي مينيرال، محرك 2.0T 184HP، ناقل حركة Steptronic 8، وقود بنزين. سيارة مستعملة بعدد كيلومترات 62,000 كم. سعرها 1,850,000 ج.م. متوفرة في فرع مدينة نصر — القاهرة." },
  { brand:"Mercedes", name:"C180", model:"C180", year:2020, price:1950000, discountPercentage:0, engine:"1.5T 156HP", transmission:"9G-Tronic", fuelType:"بنزين", category:"SEDAN", condition:"USED", featured:0, mileage:78000, branch:"المهندسين — الجيزة", code:"EK-0147", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3f/MERCEDES-BENZ_C-CLASS_LWB_SEDAN_%28W205%29_China.jpg/1280px-MERCEDES-BENZ_C-CLASS_LWB_SEDAN_%28W205%29_China.jpg", colors:[{"name": "أبيض بولار", "available": true}], features:["حالة ممتازة", "صيانة بالتوكيل", "مقاعد جلد", "كاميرا خلفية"], description:"Mercedes C180 موديل 2020 — سيدان بلون أبيض بولار، محرك 1.5T 156HP، ناقل حركة 9G-Tronic، وقود بنزين. سيارة مستعملة بعدد كيلومترات 78,000 كم. سعرها 1,950,000 ج.م. متوفرة في فرع المهندسين — الجيزة." },
  { brand:"Toyota", name:"Corolla 1.6", model:"Corolla", year:2020, price:780000, discountPercentage:0, engine:"1.6L 122HP", transmission:"CVT", fuelType:"بنزين", category:"SEDAN", condition:"USED", featured:0, mileage:95000, branch:"سموحة — الإسكندرية", code:"EK-0148", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e6/Toyota_Corolla_%28E170%29_Washington_DC_Metro_Area%2C_USA.jpg/1280px-Toyota_Corolla_%28E170%29_Washington_DC_Metro_Area%2C_USA.jpg", colors:[{"name": "فضي", "available": true}], features:["حالة جيدة جداً", "فاتورة صيانة", "شاشة لمس", "حساسات ركن"], description:"Toyota Corolla 1.6 موديل 2020 — سيدان بلون فضي، محرك 1.6L 122HP، ناقل حركة CVT، وقود بنزين. سيارة مستعملة بعدد كيلومترات 95,000 كم. سعرها 780,000 ج.م. متوفرة في فرع سموحة — الإسكندرية." },
  { brand:"Kia", name:"Sportage", model:"Sportage", year:2019, price:950000, discountPercentage:0, engine:"2.0L 155HP", transmission:"6 سرعات", fuelType:"بنزين", category:"SUV", condition:"USED", featured:0, mileage:110000, branch:"الحي المتميز — 6 أكتوبر", code:"EK-0149", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/b/ba/00_Kia_Sportage_%28QL%29_1.jpg/1280px-00_Kia_Sportage_%28QL%29_1.jpg", colors:[{"name": "أبيض كليار", "available": true}], features:["حالة جيدة جداً", "دفع أمامي", "شاشة لمس", "كاميرا خلفية"], description:"Kia Sportage موديل 2019 — SUV بلون أبيض كليار، محرك 2.0L 155HP، ناقل حركة 6 سرعات، وقود بنزين. سيارة مستعملة بعدد كيلومترات 110,000 كم. سعرها 950,000 ج.م. متوفرة في فرع الحي المتميز — 6 أكتوبر." },
  { brand:"Nissan", name:"Sunny", model:"Sunny", year:2021, price:550000, discountPercentage:0, engine:"1.5L 102HP", transmission:"CVT", fuelType:"بنزين", category:"SEDAN", condition:"USED", featured:0, mileage:88000, branch:"التجمع الخامس — القاهرة", code:"EK-0150", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d5/NISSAN_SUNNY_%28N17%29_China.jpg/1280px-NISSAN_SUNNY_%28N17%29_China.jpg", colors:[{"name": "فضي", "available": true}], features:["حالة جيدة جداً", "صيانة دورية", "شاشة لمس", "حساسات ركن خلفية"], description:"Nissan Sunny موديل 2021 — سيدان بلون فضي، محرك 1.5L 102HP، ناقل حركة CVT، وقود بنزين. سيارة مستعملة بعدد كيلومترات 88,000 كم. سعرها 550,000 ج.م. متوفرة في فرع التجمع الخامس — القاهرة." },
  { brand:"Porsche", name:"Macan", model:"Macan", year:2019, price:2900000, discountPercentage:0, engine:"2.0T 252HP", transmission:"PDK 7", fuelType:"بنزين", category:"SUV", condition:"USED", featured:0, mileage:54000, branch:"مدينة نصر — القاهرة", code:"EK-0151", mainImage:"https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a5/2019_Porsche_Macan_S-A_facelift_2.0_Front.jpg/1280px-2019_Porsche_Macan_S-A_facelift_2.0_Front.jpg", colors:[{"name": "أسود جيت", "available": true}], features:["حالة ممتازة", "صيانة بالتوكيل", "Sport Chrono", "Bose"], description:"Porsche Macan موديل 2019 — SUV بلون أسود جيت، محرك 2.0T 252HP، ناقل حركة PDK 7، وقود بنزين. سيارة مستعملة بعدد كيلومترات 54,000 كم. سعرها 2,900,000 ج.م. متوفرة في فرع مدينة نصر — القاهرة." },
];

// كل العربيات اللي المعرض بيبدأ بيها. الـ12 الأصلية بتحتفظ بكودها القديم
// (EK-0001…) عشان أي قاعدة بيانات قديمة ما تتكررش.
const CATALOGUE = SEED_CARS.map((c, i) => Object.assign({ code: 'EK-' + String(i + 1).padStart(4, '0') }, c))
  .concat(EXTRA_CARS);

const CARS_INSERT = `INSERT INTO cars
  (brand, name, model, year, price, salePrice, discountPercentage, engine, transmission, fuelType, category, condition, status, featured, description, mainImage, images, colors, features, code, mileage, branch)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

function carRow(c) {
  const sale = c.discountPercentage ? +(c.price * (1 - c.discountPercentage / 100)).toFixed(0) : null;
  const images = c.images || [c.mainImage].filter(Boolean);
  return {
    sql: CARS_INSERT,
    args: [c.brand, c.name || c.model, c.model, c.year, c.price, sale, c.discountPercentage || 0,
      c.engine || '', c.transmission || '', c.fuelType || '', c.category || 'SEDAN', c.condition || 'NEW',
      c.status || 'AVAILABLE', c.featured ? 1 : 0, c.description || '', c.mainImage || '',
      JSON.stringify(images), JSON.stringify(c.colors || []), JSON.stringify(c.features || []),
      c.code || null, c.mileage || 0, c.branch || ''],
  };
}

async function seedCars() {
  const existing = await db.prepare('SELECT COUNT(*) AS c FROM cars').get();
  if (existing && Number(existing.c) > 0) return;
  // claim the seed so two cold instances cannot double-insert
  const claim = await db.prepare(`INSERT INTO meta (key, value) VALUES ('cars_seeded', datetime('now')) ON CONFLICT(key) DO NOTHING`).run();
  if (!claim.changes) return;
  await db.batch(CATALOGUE.map(carRow));
  console.log(`🚗 seeded ${CATALOGUE.length} cars`);
}

// بيضيف بس العربيات الناقصة من الكتالوج، ويدّي كود للعربيات القديمة اللي من غير كود.
// أي عربية المعرض ضافها أو عدّلها بإيده ما بتتلمسش.
async function ensureCatalogue() {
  const rows = await db.prepare('SELECT id, code, brand, model, year FROM cars').all();
  const codes = new Set();
  const keys = new Set();
  const noCode = [];
  for (const r of rows) {
    if (r.code) codes.add(String(r.code)); else noCode.push(r);
    keys.add(String(r.brand || '').toLowerCase() + '|' + String(r.model || '').toLowerCase() + '|' + String(r.year || ''));
  }
  const missing = CATALOGUE.filter((c) => {
    if (codes.has(c.code)) return false;
    const key = String(c.brand).toLowerCase() + '|' + String(c.model || '').toLowerCase() + '|' + String(c.year || '');
    return !keys.has(key);
  });
  if (missing.length) await db.batch(missing.map(carRow));
  for (const r of noCode) {
    try { await db.prepare('UPDATE cars SET code = ? WHERE id = ? AND (code IS NULL OR code = \'\')').run('EK-' + String(r.id).padStart(4, '0'), r.id); } catch (_) {}
  }
  return missing.length;
}

module.exports = { db, initDB, mapCar, ensureCatalogue, CATALOGUE, DB_PATH, REMOTE };

function mapCar(row) {
  if (!row) return null;
  return {
    ...row,
    price: Number(row.price),
    salePrice: row.salePrice == null ? null : Number(row.salePrice),
    featured: !!row.featured,
    images: safeJSON(row.images, [row.mainImage].filter(Boolean).map(u => ({ imageUrl: u, isPrimary: true }))),
    colors: safeJSON(row.colors, []),
    features: safeJSON(row.features, []),
  };
}
function safeJSON(s, fb) { try { const v = JSON.parse(s); return v ?? fb; } catch (_) { return fb; } }
