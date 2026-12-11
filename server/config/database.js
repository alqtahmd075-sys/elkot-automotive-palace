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
  try { await db.execute('ALTER TABLE users ADD COLUMN token_version INTEGER DEFAULT 0'); } catch (_) {}
  await seedAdmin();
  await seedCars();
}

async function seedAdmin() {
  const row = await db.prepare('SELECT id FROM users WHERE email = ?').get('admin@elkot.com');
  if (row) return;
  const initial = process.env.ADMIN_PASSWORD || require('crypto').randomBytes(12).toString('base64url');
  const hash = bcrypt.hashSync(initial, 10);
  try {
    await db.prepare(`INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, 'ADMIN')`)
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

async function seedCars() {
  const existing = await db.prepare('SELECT COUNT(*) AS c FROM cars').get();
  if (existing && Number(existing.c) > 0) return;
  // claim the seed so two cold instances cannot double-insert
  const claim = await db.prepare(`INSERT INTO meta (key, value) VALUES ('cars_seeded', datetime('now')) ON CONFLICT(key) DO NOTHING`).run();
  if (!claim.changes) return;
  const ins = `INSERT INTO cars
    (brand, name, model, year, price, salePrice, discountPercentage, engine, transmission, fuelType, category, condition, status, featured, description, mainImage, images, colors, features)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
  const stmts = SEED_CARS.map((c) => {
    const sale = c.discountPercentage ? +(c.price * (1 - c.discountPercentage / 100)).toFixed(0) : null;
    return {
      sql: ins,
      args: [c.brand, c.name, c.model, c.year, c.price, sale, c.discountPercentage || 0,
        c.engine, c.transmission, c.fuelType, c.category, c.condition, 'AVAILABLE', c.featured ? 1 : 0,
        c.description, c.mainImage, JSON.stringify([c.mainImage]), JSON.stringify(c.colors), JSON.stringify(c.features)],
    };
  });
  await db.batch(stmts);
  console.log(`🚗 seeded ${SEED_CARS.length} cars`);
}

module.exports = { db, initDB, mapCar, DB_PATH, REMOTE };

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
