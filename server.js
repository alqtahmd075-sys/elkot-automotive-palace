// ============================================================
// EL KOT LUXURY MOTORS — Main Server (Node >= 22, node:sqlite)
// ============================================================
const express = require('express');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const session = require('express-session');
const { OAuth2Client } = require('google-auth-library');
const axios = require('axios');

require('dotenv').config();
const { db, initDB, mapCar } = require('./server/config/database');

const app = express();
const PORT = process.env.PORT || 3002;

// ⚠️ Put real secrets in .env — never hardcode them
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const JWT_SECRET = process.env.JWT_SECRET || 'elkot_jwt_secret';
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET);

// ------------------------------------------------------------
// Middlewares
// ------------------------------------------------------------
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],   // the SPA uses inline onclick handlers
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'"],
      fontSrc: ["'self'", 'data:', 'https:'],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: [],
    },
  },
  crossOriginEmbedderPolicy: false,
}));
// CORS: only this site's own origin (plus anything explicitly listed in ALLOWED_ORIGINS)
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',').map((x) => x.trim()).filter(Boolean)
  .concat(['https://elkot-automotive-palace.vercel.app']);
app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true);                      // same-origin / curl
    if (ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
    try {
      const host = new URL(origin).host;
      if (host === process.env.VERCEL_URL || host.endsWith('.vercel.app')) return cb(null, true);
    } catch (_) {}
    return cb(null, false);
  },
  credentials: true,
}));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'elkot_secret_key_2026',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: !!process.env.VERCEL },
}));

// uploads dir (multipart kept minimal — base64/URL flow supported by admin)
const UPLOAD_DIR = process.env.UPLOAD_DIR || (process.env.VERCEL ? '/tmp/uploads' : path.join(__dirname, 'uploads'));
try { fs.mkdirSync(UPLOAD_DIR, { recursive: true }); } catch (_) { /* read-only fs on serverless hosts */ }
app.use('/uploads', express.static(UPLOAD_DIR));

// never serve private/server-side files from the static root
const PRIVATE_FILE = /\.(db|db-wal|db-shm|sqlite|sqlite3|env|log|json|lock|md|map|ts|js)$/i;
const PRIVATE_PATH = /^\/(\.|server\/|node_modules\/|seed\.js$|package\.json$)/;
const API_SOURCE = /^\/api\/.*\.(js|ts|map|json)$/i;
const PUBLIC_JS = /^\/(elkot-core|script|admin)\.js$/;
app.use((req, res, next) => {
  const p = decodeURIComponent(req.path);
  if (PUBLIC_JS.test(p)) return next();
  if (PRIVATE_FILE.test(p) || PRIVATE_PATH.test(p) || API_SOURCE.test(p)) return res.status(404).type('text/plain').send('Not found');
  next();
});

// static frontend
app.use(express.static(__dirname, { extensions: ['html'] }));

// ------------------------------------------------------------
// Init DB (tables + seed admin & demo cars)
// ------------------------------------------------------------
let dbReady = null;
const dbInit = () => (dbReady || (dbReady = initDB().catch((e) => { dbReady = null; throw e; })));

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------
const sign = (user) => jwt.sign({ id: user.id, role: user.role || 'USER' }, JWT_SECRET, { expiresIn: '7d', algorithm: 'HS256' });
const pubUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role || 'USER' });

function authOptional(req, _res, next) {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) {
    try { req.user = jwt.verify(h.slice(7), JWT_SECRET, { algorithms: ['HS256'] }); } catch (_) {}
  }
  next();
}
function authRequired(req, res, next) {
  if (!req.user) return res.status(401).json({ success: false, message: 'غير مصرح — سجل دخول أولاً' });
  next();
}
async function adminRequired(req, res, next) {
  if (!req.user) return res.status(401).json({ success: false, message: 'غير مصرح' });
  let row;
  try { row = await db.prepare('SELECT role FROM users WHERE id = ?').get(req.user.id); }
  catch (e) { return res.status(500).json({ success: false, message: 'خطأ في قاعدة البيانات' }); }
  if (!row || row.role !== 'ADMIN') return res.status(403).json({ success: false, message: 'صلاحيات أدمن مطلوبة' });
  next();
}
// every API call waits for the (cached) schema/seed step
app.use('/api', async (_req, res, next) => {
  try { await dbInit(); next(); }
  catch (e) { console.error('DB init error:', e.message); res.status(500).json({ success: false, message: 'قاعدة البيانات غير متاحة حالياً' }); }
});
app.use('/api', authOptional);

const finalPrice = (c) => (c.salePrice != null ? c.salePrice : c.price);

// ------------------------------------------------------------
// Abuse protection
//   * per-IP fixed-window throttle (in memory, per instance)
//   * login throttle in the database so it holds across instances
// ------------------------------------------------------------
const clientIp = (req) =>
  (String(req.headers['x-forwarded-for'] || '').split(',')[0] || '').trim() || req.ip || 'unknown';

const buckets = new Map();
function rateLimit(req, name, max, windowMs) {
  const key = name + ':' + clientIp(req);
  const now = Date.now();
  let rec = buckets.get(key);
  if (!rec || now > rec.reset) rec = { count: 0, reset: now + windowMs };
  rec.count += 1;
  buckets.set(key, rec);
  if (buckets.size > 5000) for (const [k, v] of buckets) if (now > v.reset) buckets.delete(k);
  return rec.count <= max;
}
const limiter = (name, max, windowMs) => (req, res, next) => {
  if (rateLimit(req, name, max, windowMs)) return next();
  res.status(429).json({ success: false, message: 'محاولات كثيرة جداً — استنى شوية وجرب تاني' });
};

const LOGIN_MAX = 8;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const ts = (v) => {
  if (!v) return 0;
  const str = String(v);
  const t = Date.parse(str.includes('T') ? str : str.replace(' ', 'T') + 'Z');
  return Number.isFinite(t) ? t : 0;
};
async function loginBlocked(email) {
  const row = await db.prepare('SELECT count, first_at, blocked_until FROM login_attempts WHERE email = ?').get(String(email || '').toLowerCase());
  if (!row) return false;
  return ts(row.blocked_until) > Date.now();
}
async function bumpLoginFailure(email) {
  const key = String(email || '').toLowerCase();
  const now = Date.now();
  const row = await db.prepare('SELECT count, first_at FROM login_attempts WHERE email = ?').get(key);
  let count = 1;
  let firstAt = now;
  if (row) {
    const first = ts(row.first_at);
    if (first && now - first < LOGIN_WINDOW_MS) { count = Number(row.count || 0) + 1; firstAt = first; }
  }
  const blockedUntil = count >= LOGIN_MAX ? new Date(now + LOGIN_WINDOW_MS).toISOString() : null;
  await db.prepare(`INSERT INTO login_attempts (email, count, first_at, blocked_until) VALUES (?,?,?,?)
    ON CONFLICT(email) DO UPDATE SET count = excluded.count, first_at = excluded.first_at, blocked_until = excluded.blocked_until`)
    .run(key, count, new Date(firstAt).toISOString(), blockedUntil);
}
async function clearLoginFailures(email) {
  await db.prepare('DELETE FROM login_attempts WHERE email = ?').run(String(email || '').toLowerCase());
}

// ------------------------------------------------------------
// AUTH
// ------------------------------------------------------------
app.post('/api/register', limiter('register', 10, 60 * 60 * 1000), async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ success: false, message: 'يرجى إدخال جميع البيانات' });
  try {
    const hash = await bcrypt.hash(password, 10);
    const r = await db.prepare(`INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, 'USER')`).run(name, email, hash);
    const user = { id: r.lastInsertRowid, name, email, role: 'USER' };
    res.status(201).json({ success: true, token: sign(user), user: pubUser(user) });
  } catch (e) {
    res.status(400).json({ success: false, message: 'هذا البريد مسجل بالفعل' });
  }
});

app.post('/api/auth/login', limiter('login', 20, 10 * 60 * 1000), async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ success: false, message: 'أدخل البريد وكلمة المرور' });
  try {
    if (await loginBlocked(email)) {
      return res.status(429).json({ success: false, message: 'محاولات دخول كثيرة — استنى ربع ساعة وجرب تاني' });
    }
    const user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !user.password) { await bumpLoginFailure(email); return res.status(401).json({ success: false, message: 'البريد أو كلمة المرور غير صحيحة' }); }
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) { await bumpLoginFailure(email); return res.status(401).json({ success: false, message: 'البريد أو كلمة المرور غير صحيحة' }); }
    await clearLoginFailures(email);
    res.json({ success: true, token: sign(user), user: pubUser(user) });
  } catch (e) {
    console.error('login error:', e.message);
    res.status(500).json({ success: false, message: 'تعذر تسجيل الدخول دلوقتي' });
  }
});

app.post('/api/login', limiter('login', 20, 10 * 60 * 1000), async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ success: false, message: 'أدخل البريد وكلمة المرور' });
  try {
    if (await loginBlocked(email)) {
      return res.status(429).json({ success: false, message: 'محاولات دخول كثيرة — استنى ربع ساعة وجرب تاني' });
    }
    const user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !user.password) { await bumpLoginFailure(email); return res.status(401).json({ success: false, message: 'البريد أو كلمة المرور غير صحيحة' }); }
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) { await bumpLoginFailure(email); return res.status(401).json({ success: false, message: 'البريد أو كلمة المرور غير صحيحة' }); }
    await clearLoginFailures(email);
    res.json({ success: true, token: sign(user), user: pubUser(user) });
  } catch (e) {
    console.error('login error:', e.message);
    res.status(500).json({ success: false, message: 'تعذر تسجيل الدخول دلوقتي' });
  }
});

app.get('/api/me', authRequired, async (req, res) => {
  const u = await db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!u) return res.status(404).json({ success: false, message: 'المستخدم غير موجود' });
  res.json({ success: true, user: pubUser(u) });
});

// ------------------------------------------------------------
// Google / Facebook OAuth (تعمل عند توفر المفاتيح في .env)
// ------------------------------------------------------------
app.get('/api/auth/google', (req, res) => {
  const base = process.env.BASE_URL || `http://localhost:${PORT}`;
  const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${GOOGLE_CLIENT_ID}&redirect_uri=${encodeURIComponent(base + '/api/auth/google/callback')}&response_type=code&scope=profile email&access_type=offline`;
  res.redirect(url);
});

app.get('/api/auth/google/callback', async (req, res) => {
  const { code } = req.query;
  if (!code) return res.redirect('/?error=google_auth_failed');
  try {
    const base = process.env.BASE_URL || `http://localhost:${PORT}`;
    const { tokens } = await googleClient.getToken({ code, redirect_uri: base + '/api/auth/google/callback' });
    googleClient.setCredentials(tokens);
    const ticket = await googleClient.verifyIdToken({ idToken: tokens.id_token, audience: GOOGLE_CLIENT_ID });
    const { email, name } = ticket.getPayload();
    let user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user) {
      const r = await db.prepare(`INSERT INTO users (name, email, provider, role) VALUES (?, ?, 'google', 'USER')`).run(name, email);
      user = { id: r.lastInsertRowid, name, email, role: 'USER' };
    }
    res.redirect(`/#token=${sign(user)}&name=${encodeURIComponent(user.name)}`);
  } catch (e) {
    console.error('Google Auth Error:', e.message);
    res.redirect('/?error=google_auth_failed');
  }
});

app.get('/api/auth/facebook', (req, res) => {
  const app_id = process.env.FACEBOOK_APP_ID;
  if (!app_id) return res.redirect('/?error=facebook_not_configured');
  const base = process.env.BASE_URL || `http://localhost:${PORT}`;
  res.redirect(`https://www.facebook.com/v18.0/dialog/oauth?client_id=${app_id}&redirect_uri=${encodeURIComponent(base + '/api/auth/facebook/callback')}&scope=email,public_profile`);
});

app.get('/api/auth/facebook/callback', async (req, res) => {
  const { code } = req.query;
  if (!code) return res.redirect('/?error=facebook_auth_failed');
  try {
    const base = process.env.BASE_URL || `http://localhost:${PORT}`;
    const t = await axios.get('https://graph.facebook.com/v18.0/oauth/access_token', {
      params: { client_id: process.env.FACEBOOK_APP_ID, redirect_uri: base + '/api/auth/facebook/callback', client_secret: process.env.FACEBOOK_APP_SECRET, code },
    });
    const u = await axios.get('https://graph.facebook.com/me', {
      params: { fields: 'id,name,email', access_token: t.data.access_token },
    });
    const name = u.data.name;
    const email = u.data.email || `${u.data.id}@facebook.com`;
    let user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user) {
      const r = await db.prepare(`INSERT INTO users (name, email, provider, role) VALUES (?, ?, 'facebook', 'USER')`).run(name, email);
      user = { id: r.lastInsertRowid, name, email, role: 'USER' };
    }
    res.redirect(`/#token=${sign(user)}&name=${encodeURIComponent(user.name)}`);
  } catch (e) {
    console.error('Facebook Auth Error:', e.response ? e.response.data : e.message);
    res.redirect('/?error=facebook_auth_failed');
  }
});

// ------------------------------------------------------------
// CARS (public)
// ------------------------------------------------------------
app.get('/api/cars', async (req, res) => {
  const { search = '', status = '', condition = '', brand = '', featured = '', limit = 60, offset = 0 } = req.query;
  let sql = 'SELECT * FROM cars WHERE 1=1';
  const p = [];
  if (search) { sql += ' AND (brand LIKE ? OR name LIKE ? OR model LIKE ?)'; p.push(`%${search}%`, `%${search}%`, `%${search}%`); }
  if (status) { sql += ' AND status = ?'; p.push(status); }
  if (condition) { sql += ' AND condition = ?'; p.push(condition); }
  if (brand) { sql += ' AND brand = ?'; p.push(brand); }
  if (featured) { sql += ' AND featured = 1'; }
  sql += ' ORDER BY featured DESC, id DESC LIMIT ? OFFSET ?';
  p.push(Number(limit) || 60, Number(offset) || 0);
  const rows = await db.prepare(sql).all(...p);
  res.json({ success: true, data: rows.map(mapCar) });
});

app.get('/api/cars/:id', async (req, res) => {
  const row = await db.prepare('SELECT * FROM cars WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ success: false, message: 'السيارة غير موجودة' });
  res.json({ success: true, data: mapCar(row) });
});

// ------------------------------------------------------------
// ORDERS
// ------------------------------------------------------------
const orderNumber = () => 'EK-' + Math.random().toString(36).slice(2, 6).toUpperCase() + Date.now().toString().slice(-4);

app.post('/api/orders', limiter('order', 15, 10 * 60 * 1000), async (req, res) => {
  const { customer = {}, carId, color, paymentMethod, notes } = req.body || {};
  if (!carId || !customer.name || !customer.phone) {
    return res.status(400).json({ success: false, message: 'الاسم والهاتف والسيارة مطلوبة' });
  }
  const car = await db.prepare('SELECT * FROM cars WHERE id = ?').get(carId);
  if (!car) return res.status(404).json({ success: false, message: 'السيارة غير موجودة' });
  const total = finalPrice(car);
  const num = orderNumber();
  const r = await db.prepare(`INSERT INTO orders (orderNumber, user_id, customerName, phone, email, address, notes, carId, color, paymentMethod, totalAmount, orderStatus, paymentStatus)
    VALUES (?,?,?,?,?,?,?,?,?,?,?, 'PENDING','PENDING')`)
    .run(num, req.user ? req.user.id : null, customer.name, customer.phone, customer.email || '', customer.address || '', notes || '', car.id, color || '', paymentMethod || 'CASH_ON_DELIVERY', total);
  const order = await db.prepare('SELECT * FROM orders WHERE id = ?').get(r.lastInsertRowid);
  res.status(201).json({ success: true, data: { ...order, vehicle: mapCar(car) } });
});

app.get('/api/orders/track/:num', limiter('track', 40, 60 * 1000), async (req, res) => {
  const o = await db.prepare('SELECT orderNumber, orderStatus, paymentStatus, totalAmount, created_at FROM orders WHERE orderNumber = ?').get(req.params.num);
  if (!o) return res.status(404).json({ success: false, message: 'لا يوجد طلب بهذا الرقم' });
  res.json({ success: true, data: o });
});

// ------------------------------------------------------------
// CONTACT (public post + admin list/update)
// ------------------------------------------------------------
app.post('/api/contact', limiter('contact', 8, 10 * 60 * 1000), async (req, res) => {
  const { name, email, phone, subject, message } = req.body || {};
  if (!name || !email || !message || message.length < 5) {
    return res.status(400).json({ success: false, message: 'يرجى إدخال الاسم والبريد ورسالة لا تقل عن 5 أحرف' });
  }
  await db.prepare('INSERT INTO messages (name, email, phone, subject, message) VALUES (?,?,?,?,?)')
    .run(name, email, phone || '', subject || '', message);
  res.json({ success: true, message: 'تم استلام رسالتك بنجاح ✅' });
});

// ------------------------------------------------------------
// ADMIN (Bearer ADMIN token)
// ------------------------------------------------------------
app.get('/api/admin/dashboard', adminRequired, async (_req, res) => {
  const q = async (s) => (await db.prepare(s).get()).c;
  try {
    res.json({
      success: true,
      data: {
        totalVehicles: await q('SELECT COUNT(*) c FROM cars'),
        available: await q(`SELECT COUNT(*) c FROM cars WHERE status='AVAILABLE'`),
        reserved: await q(`SELECT COUNT(*) c FROM cars WHERE status='RESERVED'`),
        sold: await q(`SELECT COUNT(*) c FROM cars WHERE status='SOLD'`),
        totalOrders: await q('SELECT COUNT(*) c FROM orders'),
        pendingOrders: await q(`SELECT COUNT(*) c FROM orders WHERE orderStatus='PENDING'`),
        completedOrders: await q(`SELECT COUNT(*) c FROM orders WHERE orderStatus='COMPLETED'`),
        newMessages: await q(`SELECT COUNT(*) c FROM messages WHERE status='NEW'`),
      },
    });
  } catch (e) {
    console.error('db error:', e.message);
    res.status(500).json({ success: false, message: 'تعذر تنفيذ الطلب دلوقتي' });
  }
});

app.get('/api/admin/customers', adminRequired, async (_req, res) => {
  try {
    const rows = await db.prepare(`SELECT id, name, email, provider FROM users`).all();
    const data = await Promise.all(rows.map(async (u) => ({
      ...u,
      phone: '-',
      orders: await db.prepare('SELECT id FROM orders WHERE email = ? OR user_id = ?').all(u.email || '', u.id),
    })));
    res.json({ success: true, data });
  } catch (e) {
    console.error('db error:', e.message);
    res.status(500).json({ success: false, message: 'تعذر تنفيذ الطلب دلوقتي' });
  }
});

// admin cars CRUD
app.post('/api/cars', adminRequired, async (req, res) => {
  const b = req.body || {};
  if (!b.brand || !b.model || !b.price) return res.status(400).json({ success: false, message: 'الماركة والموديل والسعر مطلوبة' });
  const main = (b.images && b.images[0] && b.images[0].imageUrl) || '';
  const r = await db.prepare(`INSERT INTO cars (brand, name, model, year, price, salePrice, discountPercentage, engine, transmission, fuelType, category, condition, status, featured, description, mainImage, images, colors, features)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(b.brand, b.name || b.model, b.model, b.year || new Date().getFullYear(), b.price, b.salePrice ?? null, b.discountPercentage || 0,
      b.engine || '', b.transmission || '', b.fuelType || '', b.category || 'SEDAN', b.condition || 'NEW', b.status || 'AVAILABLE',
      b.featured ? 1 : 0, b.description || '', main, JSON.stringify(b.images || []), JSON.stringify(b.colors || []), JSON.stringify(b.features || []));
  res.status(201).json({ success: true, data: mapCar(await db.prepare('SELECT * FROM cars WHERE id = ?').get(r.lastInsertRowid)) });
});

app.put('/api/cars/:id', adminRequired, async (req, res) => {
  const b = req.body || {};
  const old = await db.prepare('SELECT * FROM cars WHERE id = ?').get(req.params.id);
  if (!old) return res.status(404).json({ success: false, message: 'غير موجودة' });
  await db.prepare(`UPDATE cars SET brand=?, name=?, model=?, year=?, price=?, salePrice=?, discountPercentage=?, engine=?, transmission=?, fuelType=?, category=?, condition=?, status=?, featured=?, description=?, images=?, colors=?, features=? WHERE id=?`)
    .run(b.brand ?? old.brand, b.name ?? old.name, b.model ?? old.model, b.year ?? old.year, b.price ?? old.price,
      b.salePrice !== undefined ? b.salePrice : old.salePrice, b.discountPercentage ?? old.discountPercentage,
      b.engine ?? old.engine, b.transmission ?? old.transmission, b.fuelType ?? old.fuelType,
      b.category ?? old.category, b.condition ?? old.condition, b.status ?? old.status,
      b.featured === undefined ? old.featured : (b.featured ? 1 : 0), b.description ?? old.description,
      b.images ? JSON.stringify(b.images) : old.images, b.colors ? JSON.stringify(b.colors) : old.colors,
      b.features ? JSON.stringify(b.features) : old.features, req.params.id);
  res.json({ success: true, data: mapCar(await db.prepare('SELECT * FROM cars WHERE id = ?').get(req.params.id)) });
});

app.delete('/api/cars/:id', adminRequired, async (req, res) => {
  await db.prepare('DELETE FROM cars WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

app.post('/api/cars/:id/duplicate', adminRequired, async (req, res) => {
  const c = await db.prepare('SELECT * FROM cars WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ success: false, message: 'غير موجودة' });
  const r = await db.prepare(`INSERT INTO cars (brand, name, model, year, price, salePrice, discountPercentage, engine, transmission, fuelType, category, condition, status, featured, description, mainImage, images, colors, features)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(c.brand, c.name + ' (نسخة)', c.model, c.year, c.price, c.salePrice, c.discountPercentage, c.engine, c.transmission, c.fuelType, c.category, c.condition, 'AVAILABLE', c.featured, c.description, c.mainImage, c.images, c.colors, c.features);
  res.status(201).json({ success: true, data: mapCar(await db.prepare('SELECT * FROM cars WHERE id = ?').get(r.lastInsertRowid)) });
});

// admin orders
app.get('/api/orders', adminRequired, async (_req, res) => {
  try {
    const rows = await db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 100').all();
    const data = await Promise.all(rows.map(async (o) => ({
      ...o,
      customer: { name: o.customerName, phone: o.phone, email: o.email },
      vehicle: mapCar(await db.prepare('SELECT * FROM cars WHERE id = ?').get(o.carId)) || { brand: '-', model: '-' },
    })));
    res.json({ success: true, data });
  } catch (e) {
    console.error('db error:', e.message);
    res.status(500).json({ success: false, message: 'تعذر تنفيذ الطلب دلوقتي' });
  }
});

app.put('/api/orders/:id/status', adminRequired, async (req, res) => {
  const { orderStatus } = req.body || {};
  if (!orderStatus) return res.status(400).json({ success: false, message: 'orderStatus مطلوب' });
  await db.prepare('UPDATE orders SET orderStatus = ? WHERE id = ?').run(orderStatus, req.params.id);
  res.json({ success: true });
});

// admin messages
app.get('/api/contact', adminRequired, async (_req, res) => {
  try {
    res.json({ success: true, data: await db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT 100').all() });
  } catch (e) {
    console.error('db error:', e.message);
    res.status(500).json({ success: false, message: 'تعذر تنفيذ الطلب دلوقتي' });
  }
});

app.put('/api/contact/:id', adminRequired, async (req, res) => {
  await db.prepare('UPDATE messages SET status = ? WHERE id = ?').run((req.body || {}).status || 'READ', req.params.id);
  res.json({ success: true });
});

// upload (admin) — accepts multipart via multer if installed, else 501
app.post('/api/upload/multiple', adminRequired, (req, res) => {
  try {
    const multer = require('multer');
    const ALLOWED_MIME = /^image\/(jpeg|png|webp|gif|avif)$/i;
    const ALLOWED_EXT = /\.(jpe?g|png|webp|gif|avif)$/i;
    const storage = multer.diskStorage({
      destination: UPLOAD_DIR,
      filename: (_r, file, cb) => {
        const ext = (String(file.originalname).match(/\.[A-Za-z0-9]+$/) || [''])[0].toLowerCase();
        const safeExt = ALLOWED_EXT.test(ext) ? ext : '.jpg';
        cb(null, Date.now() + '-' + require('crypto').randomBytes(8).toString('hex') + safeExt);
      },
    });
    const up = multer({
      storage,
      limits: { fileSize: 5 * 1024 * 1024, files: 10 },
      fileFilter: (_r, file, cb) => {
        const okMime = ALLOWED_MIME.test(file.mimetype || '');
        const okExt = ALLOWED_EXT.test(String(file.originalname || ''));
        cb(null, okMime && okExt);
      },
    }).array('images', 10);
    up(req, res, (err) => {
      if (err) return res.status(400).json({ success: false, message: err.message });
      res.json({ success: true, urls: (req.files || []).map((f) => '/uploads/' + f.filename) });
    });
  } catch (_) {
    res.status(501).json({ success: false, message: 'ثبّت حزمة multer لرفع الملفات، أو استخدم روابط صور مباشرة' });
  }
});

// SPA fallback for extension-less routes
app.get(/^\/(?!api|uploads).*/, (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));

if (require.main === module) app.listen(PORT, () => {
  console.log('=================================');
  console.log(`🚀 السيرفر شغال على: http://localhost:${PORT}`);
  console.log('👑 Admin: admin@elkot.com (password set by ADMIN_PASSWORD)');
  console.log('=================================');
});

module.exports = app;
