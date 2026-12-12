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
const http = require('./lib/http');

// ------------------------------------------------------------
// Owner notifications (email + WhatsApp). Optional: a channel with no
// env vars configured is skipped. RESEND_API_KEY -> Resend; without it the
// free FormSubmit relay is tried. WHATSAPP_PHONE/WHATSAPP_APIKEY -> CallMeBot.
// ------------------------------------------------------------
// ============================================================
// Owner notifications (email + WhatsApp)
// Every channel is optional: if its env vars are missing it is skipped.
//   RESEND_API_KEY  -> sends through Resend (preferred)
//   NOTIFY_EMAIL    -> where alerts go; without a Resend key the free
//                      FormSubmit relay is used (one-time confirm click)
//   WHATSAPP_PHONE / WHATSAPP_APIKEY -> CallMeBot free WhatsApp API
// ============================================================
const NOTIFY_EMAIL = process.env.NOTIFY_EMAIL || '';
const BREVO_KEY = process.env.BREVO_API_KEY || '';
const BREVO_FROM_EMAIL = process.env.BREVO_FROM_EMAIL || 'alqtahmd070@gmail.com';
const BREVO_FROM_NAME = process.env.BREVO_FROM_NAME || 'El Kot Automotive Palace';
const RESEND_KEY = process.env.RESEND_API_KEY || '';
const RESEND_FROM = process.env.NOTIFY_FROM || 'El Kot <onboarding@resend.dev>';
const WA_PHONE = process.env.WHATSAPP_PHONE || '';
const WA_KEY = process.env.WHATSAPP_APIKEY || '';
const TIMEOUT_MS = 4500;

async function call(url, opts) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });
    const body = await r.text();
    return { ok: r.ok, status: r.status, body: body.slice(0, 400) };
  } catch (e) {
    return { ok: false, error: e.name === 'AbortError' ? 'timeout' : e.message };
  } finally {
    clearTimeout(timer);
  }
}


/* Brevo (transactional email) - one sender for the whole site */
async function brevoSend(to, subject, text) {
  if (!BREVO_KEY) return { ok: false, error: 'BREVO_API_KEY not set' };
  return call('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': BREVO_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: BREVO_FROM_NAME, email: BREVO_FROM_EMAIL },
      to: [{ email: to }],
      subject,
      textContent: text,
    }),
  });
}

async function sendEmail(subject, text) {
  if (!NOTIFY_EMAIL) return { skipped: 'NOTIFY_EMAIL not set' };
  if (BREVO_KEY) return brevoSend(NOTIFY_EMAIL, subject, text);
  if (RESEND_KEY) {
    return call('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + RESEND_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: RESEND_FROM, to: [NOTIFY_EMAIL], subject, text }),
    });
  }
  // No key yet: FormSubmit's free relay (first send triggers a one-time confirm email)
  return call('https://formsubmit.co/ajax/' + encodeURIComponent(NOTIFY_EMAIL), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ _subject: subject, name: 'El Kot website', message: text, _template: 'table' }),
  });
}

/* بريد يذهب إلى مستخدم الموقع نفسه (رموز التفعيل) — يحتاج مفتاح Resend ونطاقاً مُوثَّقاً */
async function sendToUser(to, subject, text) {
  if (!to) return { ok: false, error: 'no recipient' };
  if (BREVO_KEY) return brevoSend(to, subject, text);
  if (!RESEND_KEY) return { ok: false, error: 'email sending is not configured' };
  return call('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + RESEND_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: RESEND_FROM, to: [to], subject, text }),
  });
}

const VERIFY_TTL_MS = 15 * 60 * 1000;
const newCode = () => String(Math.floor(100000 + Math.random() * 900000));
const hashCode = (c) => require('crypto').createHash('sha256').update(String(c)).digest('hex');

async function issueVerification(user) {
  const code = newCode();
  await db.prepare('UPDATE users SET verify_code = ?, verify_expires = ?, verify_attempts = 0 WHERE id = ?')
    .run(hashCode(code), Date.now() + VERIFY_TTL_MS, user.id);
  const sent = await sendToUser(user.email, 'رمز تفعيل حسابك — El Kot Automotive Palace',
    'أهلاً ' + (user.name || '') + '،\n\n' +
    'رمز تفعيل حسابك هو: ' + code + '\n\n' +
    'الرمز صالح 15 دقيقة ولمرة واحدة. لو ما طلبتش الحساب، تجاهل الرسالة.\n\n' +
    'El Kot Automotive Palace');
  return { code, sent };
}

async function sendWhatsApp(text) {
  if (!WA_PHONE || !WA_KEY) return { skipped: 'WHATSAPP_PHONE/WHATSAPP_APIKEY not set' };
  const url = 'https://api.callmebot.com/whatsapp.php?phone=' + encodeURIComponent(WA_PHONE) +
    '&text=' + encodeURIComponent(text) + '&apikey=' + encodeURIComponent(WA_KEY);
  return call(url, { method: 'GET' });
}

async function notifyOwner(subject, lines) {
  const text = (lines || []).filter(Boolean).join('\n');
  const [email, whatsapp] = await Promise.allSettled([
    sendEmail(subject, text),
    sendWhatsApp('*' + subject + '*\n' + text),
  ]);
  const result = {
    email: email.status === 'fulfilled' ? email.value : { ok: false, error: String(email.reason) },
    whatsapp: whatsapp.status === 'fulfilled' ? whatsapp.value : { ok: false, error: String(whatsapp.reason) },
  };
  if (!result.email.ok && !result.email.skipped) console.error('notify email failed:', JSON.stringify(result.email));
  if (!result.whatsapp.ok && !result.whatsapp.skipped) console.error('notify whatsapp failed:', JSON.stringify(result.whatsapp));
  return result;
}



const app = express();
const PORT = process.env.PORT || 3002;

// ⚠️ Put real secrets in .env — never hardcode them
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
// Secrets must come from the environment. A hardcoded fallback lets anyone who can read this
// file forge a JWT or a session cookie, so production refuses to start without them.
function requireSecret(name, devOnlyValue) {
  const v = String(process.env[name] || '').trim();
  if (v) return v;
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    throw new Error(name + ' is not set. Add it to the hosting environment variables before deploying.');
  }
  console.warn('[security] ' + name + ' is not set — using an insecure development-only value.');
  return devOnlyValue;
}
const JWT_SECRET = requireSecret('JWT_SECRET', 'dev-only-jwt-secret');
const SESSION_SECRET = requireSecret('SESSION_SECRET', 'dev-only-session-secret');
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
      styleSrc: ["'self'", "'unsafe-inline'", 'https://cdnjs.cloudflare.com', 'https://fonts.googleapis.com'],
      // Fonts and the icon set load from these two CDNs; blocking them silently drops Cairo/Amiri and all icons
      fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com'],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'"],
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
// Only this project's own hosts are trusted. Any other *.vercel.app is somebody else's
// deployment, so a wildcard there would hand credentialed API access to strangers.
const OWN_VERCEL_HOST = /^elkot-automotive-palace(-[a-z0-9]+)?(-alqtahmd075-4827)?\.vercel\.app$/i;
function isTrustedOrigin(origin, req) {
  if (!origin) return true;                                  // same-origin / curl / server-to-server
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  try {
    const host = new URL(origin).host.toLowerCase();
    const reqHost = String((req.headers && req.headers.host) || '').toLowerCase();
    if (reqHost && host === reqHost) return true;             // the site calling its own API
    if (OWN_VERCEL_HOST.test(host)) return true;              // this project's own deployments
    if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return true; // local dev
  } catch (_) {}
  return false;
}
app.use(cors((req, cb) => cb(null, { origin: isTrustedOrigin(req.headers.origin, req), credentials: true })));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

// كل طلب بياخد id وبيسجل سطر JSON واحد مع التوقيت لما يخلص
app.use(http.requestId);
app.use(http.accessLog);

// الطلبات اللي بتنشئ حاجة (رسالة/حساب) بتقبل Idempotency-Key عشان إعادة المحاولة ما تعملش نسخة تانية
const idempotent = http.idempotency();
// الصور المرفوعة بتتحفظ في قاعدة البيانات (شوف /api/upload/multiple تحت).
// المجلد ده للصور القديمة اللي لسه على الديسك بس.
const UPLOAD_DIR = process.env.UPLOAD_DIR || (process.env.VERCEL ? '/tmp/uploads' : path.join(__dirname, 'uploads'));
try { fs.mkdirSync(UPLOAD_DIR, { recursive: true }); } catch (_) { /* read-only fs on serverless hosts */ }
app.use('/uploads', express.static(UPLOAD_DIR));

// never serve private/server-side files from the static root
const PRIVATE_FILE = /\.(db|db-wal|db-shm|sqlite|sqlite3|env|log|json|lock|md|map|ts|js)$/i;
const PRIVATE_PATH = /^\/(\.|server\/|node_modules\/|seed\.js$|package\.json$)/;
const API_SOURCE = /^\/api\/.*\.(js|ts|map|json)$/i;
const PUBLIC_JS = /^\/(elkot-boot|elkot-auth|elkot-core|script|admin)\.js$/;
app.use((req, res, next) => {
  const p = decodeURIComponent(req.path);
  if (PUBLIC_JS.test(p)) return next();
  if (PRIVATE_FILE.test(p) || PRIVATE_PATH.test(p) || API_SOURCE.test(p)) return res.status(404).type('text/plain').send('Not found');
  next();
});

// static frontend (public assets are readable cross-origin so the repo mirror can pull them)
app.use((req, res, next) => {
  if ((req.method === 'GET' || req.method === 'HEAD') && !req.path.startsWith('/api')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  next();
});
app.use(express.static(__dirname, { extensions: ['html'] }));

// ------------------------------------------------------------
// Init DB (tables + seed admin & demo cars)
// ------------------------------------------------------------
let dbReady = null;
const dbInit = () => (dbReady || (dbReady = initDB().catch((e) => { dbReady = null; throw e; })));

// ------------------------------------------------------------
// Sessions in the database
//   The default MemoryStore forgets every session when the process restarts,
//   and on a serverless host each instance has its own memory. Rows live in the
//   same database as the rest of the app, so a login survives a restart and works
//   on any instance.
// ------------------------------------------------------------
class DbSessionStore extends session.Store {
  constructor(opts) {
    super();
    this.ttlMs = (opts && opts.ttlMs) || 7 * 24 * 60 * 60 * 1000;
  }
  expiresAt(sess) {
    const c = sess && sess.cookie;
    if (c && c.expires) return new Date(c.expires).getTime();
    if (c && typeof c.maxAge === 'number') return Date.now() + c.maxAge;
    return Date.now() + this.ttlMs;
  }
  get(sid, cb) {
    dbInit()
      .then(() => db.prepare('SELECT sess, expires FROM sessions WHERE sid = ?').get(sid))
      .then((row) => {
        if (!row) return cb(null, null);
        if (row.expires && Number(row.expires) < Date.now()) return this.destroy(sid, () => cb(null, null));
        let data = null;
        try { data = JSON.parse(row.sess); } catch (_) { data = null; }
        cb(null, data);
      })
      .catch((e) => cb(e));
  }
  set(sid, sess, cb) {
    const expires = this.expiresAt(sess);
    dbInit()
      .then(() => db.prepare('INSERT INTO sessions (sid, sess, expires) VALUES (?,?,?) ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires')
        .run(sid, JSON.stringify(sess), expires))
      .then(() => cb && cb(null))
      .catch((e) => cb && cb(e));
  }
  touch(sid, sess, cb) {
    const expires = this.expiresAt(sess);
    dbInit()
      .then(() => db.prepare('UPDATE sessions SET expires = ? WHERE sid = ?').run(expires, sid))
      .then(() => cb && cb(null))
      .catch((e) => cb && cb(e));
  }
  destroy(sid, cb) {
    dbInit()
      .then(() => db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid))
      .then(() => cb && cb(null))
      .catch((e) => cb && cb(e));
  }
}

app.use(session({
  secret: SESSION_SECRET,
  store: new DbSessionStore(),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: !!process.env.VERCEL },
}));

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------
// كل توكن بياخد معرّف (jti) ورقم إصدار (v): الخروج بيبطّل الـ jti،
// و"الخروج من كل الأجهزة" بيزوّد رقم الإصدار فيطلع كل توكن قديم من الحساب.
const sign = (user) => jwt.sign({
  id: user.id,
  role: user.role || 'USER',
  v: Number(user.token_version || 0),
  jti: require('crypto').randomBytes(8).toString('hex'),
}, JWT_SECRET, { expiresIn: '7d', algorithm: 'HS256' });
const pubUser = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone || null, role: u.role || 'USER' });

/* رقم الهاتف كمعرّف حساب: يبقى كما كُتب مع توحيد الصيغة */
const normPhone = (v) => {
  const raw = String(v || '').trim();
  if (!raw) return '';
  const plus = raw.startsWith('+');
  const digits = raw.replace(/\D/g, '');
  return digits ? (plus ? '+' : '') + digits : '';
};

function authOptional(req, _res, next) {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) {
    try { req.user = jwt.verify(h.slice(7), JWT_SECRET, { algorithms: ['HS256'] }); } catch (_) {}
  }
  next();
}
const UNAUTHORIZED = { success: false, message: 'غير مصرح — سجل دخول أولاً' };
async function authRequired(req, res, next) {
  if (!req.user) return res.status(401).json(UNAUTHORIZED);
  try {
    // توكن اتلغى بخروج عادي
    if (req.user.jti) {
      const dead = await db.prepare('SELECT jti FROM revoked_jtis WHERE jti = ?').get(req.user.jti);
      if (dead) return res.status(401).json(UNAUTHORIZED);
    }
    // رقم إصدار قديم = خروج من كل الأجهزة بعد إصدار التوكن
    const row = await db.prepare('SELECT token_version FROM users WHERE id = ?').get(req.user.id);
    if (!row) return res.status(401).json(UNAUTHORIZED);
    if (Number(row.token_version || 0) !== Number(req.user.v || 0)) return res.status(401).json(UNAUTHORIZED);
  } catch (e) {
    console.error('auth check error:', e.message);
    return res.status(500).json({ success: false, message: 'خطأ في قاعدة البيانات' });
  }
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
app.post('/api/register', limiter('register', 10, 60 * 60 * 1000), idempotent, async (req, res) => {
  const { name, password } = req.body || {};
  const email = String((req.body || {}).email || '').trim();
  const phone = normPhone((req.body || {}).phone);
  if (!name || !password || (!email && !phone)) {
    return res.status(400).json({ success: false, message: 'أدخل الاسم وكلمة المرور وبريداً أو رقم هاتف' });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ success: false, message: 'البريد الإلكتروني غير صحيح' });
  }
  if (phone && phone.replace(/\D/g, '').length < 8) {
    return res.status(400).json({ success: false, message: 'رقم الهاتف غير صحيح' });
  }
  try {
    if (email) {
      const dup = await db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (dup) return res.status(400).json({ success: false, message: 'هذا البريد مسجل بالفعل' });
    }
    if (phone) {
      const dup = await db.prepare('SELECT id FROM users WHERE phone = ?').get(phone);
      if (dup) return res.status(400).json({ success: false, message: 'هذا الرقم مسجل بالفعل' });
    }
    const hash = await bcrypt.hash(password, 10);
    // التحقق من البريد اختياري: الحساب بيفتح فوراً بتوكن، والرمز لسه متاح لو حب يفعّل بريده بعدين.
    const r = await db.prepare(`INSERT INTO users (name, email, password, phone, email_verified, role) VALUES (?, ?, ?, ?, ?, 'USER')`)
      .run(name, email || null, hash, phone || null, email ? 1 : 0);
    const user = { id: r.lastInsertRowid, name, email: email || null, phone: phone || null, role: 'USER', token_version: 0 };
    res.status(201).json({
      success: true,
      token: sign(user),
      user: pubUser(user),
      email_verification_optional: !!email,
      message: 'تم إنشاء حسابك.',
    });
  } catch (e) {
    res.status(400).json({ success: false, message: 'هذا الحساب مسجل بالفعل' });
  }
});

app.post('/api/auth/login', limiter('login', 20, 10 * 60 * 1000), async (req, res) => {
  const identifier = String((req.body || {}).email || (req.body || {}).identifier || '').trim();
  const password = (req.body || {}).password;
  if (!identifier || !password) return res.status(400).json({ success: false, message: 'أدخل البريد أو رقم الهاتف وكلمة المرور' });
  const email = identifier;
  try {
    if (await loginBlocked(identifier)) {
      return res.status(429).json({ success: false, message: 'محاولات دخول كثيرة — استنى ربع ساعة وجرب تاني' });
    }
    const user = await db.prepare('SELECT * FROM users WHERE email = ? OR phone = ?').get(identifier, normPhone(identifier));
    if (!user || !user.password) { await bumpLoginFailure(email); return res.status(401).json({ success: false, message: 'البريد أو الرقم أو كلمة المرور غير صحيحة' }); }
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) { await bumpLoginFailure(email); return res.status(401).json({ success: false, message: 'البريد أو الرقم أو كلمة المرور غير صحيحة' }); }
    // التحقق من البريد اختياري — مفيش بوابة على تسجيل الدخول.
    await clearLoginFailures(email);
    res.json({ success: true, token: sign(user), user: pubUser(user) });
  } catch (e) {
    console.error('login error:', e.message);
    res.status(500).json({ success: false, message: 'تعذر تسجيل الدخول دلوقتي' });
  }
});

app.post('/api/login', limiter('login', 20, 10 * 60 * 1000), async (req, res) => {
  const identifier = String((req.body || {}).email || (req.body || {}).identifier || '').trim();
  const password = (req.body || {}).password;
  if (!identifier || !password) return res.status(400).json({ success: false, message: 'أدخل البريد أو رقم الهاتف وكلمة المرور' });
  const email = identifier;
  try {
    if (await loginBlocked(identifier)) {
      return res.status(429).json({ success: false, message: 'محاولات دخول كثيرة — استنى ربع ساعة وجرب تاني' });
    }
    const user = await db.prepare('SELECT * FROM users WHERE email = ? OR phone = ?').get(identifier, normPhone(identifier));
    if (!user || !user.password) { await bumpLoginFailure(email); return res.status(401).json({ success: false, message: 'البريد أو الرقم أو كلمة المرور غير صحيحة' }); }
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) { await bumpLoginFailure(email); return res.status(401).json({ success: false, message: 'البريد أو الرقم أو كلمة المرور غير صحيحة' }); }
    // التحقق من البريد اختياري — مفيش بوابة على تسجيل الدخول.
    await clearLoginFailures(email);
    res.json({ success: true, token: sign(user), user: pubUser(user) });
  } catch (e) {
    console.error('login error:', e.message);
    res.status(500).json({ success: false, message: 'تعذر تسجيل الدخول دلوقتي' });
  }
});

// خروج من الجهاز ده: التوكن نفسه بيتلغى
app.post('/api/auth/logout', authRequired, async (req, res) => {
  try {
    if (req.user.jti) {
      const exp = Number(req.user.exp || 0) * 1000;
      await db.prepare('INSERT OR IGNORE INTO revoked_jtis (jti, user_id, expires_at) VALUES (?, ?, ?)')
        .run(req.user.jti, req.user.id, new Date(exp || Date.now() + 8 * 864e5).toISOString());
    }
    return res.json({ success: true, message: 'تم تسجيل الخروج' });
  } catch (e) {
    return res.status(500).json({ success: false, message: 'تعذر إنهاء الجلسة' });
  }
});

// خروج من كل الأجهزة: رقم الإصدار بيزوّد، فكل توكن قديم بيطلع من الحساب
app.post('/api/auth/logout-all', authRequired, async (req, res) => {
  try {
    await db.prepare('UPDATE users SET token_version = COALESCE(token_version, 0) + 1 WHERE id = ?').run(req.user.id);
    return res.json({ success: true, message: 'تم إبطال كل الجلسات' });
  } catch (e) {
    return res.status(500).json({ success: false, message: 'تعذر إنهاء الجلسات' });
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
// URL أساسي للموقع (يعمل تلقائياً على Vercel بدون متغيرات إضافية)
function reqBase(req) {
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0];
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  // على Vercel نبني العنوان من الطلب نفسه (الـ .env المحلي فيه localhost)
  if (process.env.VERCEL || !process.env.BASE_URL) return `${proto}://${host}`;
  return process.env.BASE_URL.replace(/\/$/, '');
}

// هل مفاتيح الدخول الاجتماعي مضبوطة على السيرفر؟
app.get('/api/auth/status', (req, res) => {
  res.json({
    google: !!(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET),
    facebook: !!(process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET),
  });
});

app.get('/api/auth/google', (req, res) => {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) return res.redirect('/login.html?error=google_not_configured');
  const base = reqBase(req);
  const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${GOOGLE_CLIENT_ID}&redirect_uri=${encodeURIComponent(base + '/api/auth/google/callback')}&response_type=code&scope=profile email&access_type=offline`;
  res.redirect(url);
});

app.get('/api/auth/google/callback', async (req, res) => {
  const { code } = req.query;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) return res.redirect('/login.html?error=google_not_configured');
  if (!code) return res.redirect('/login.html?error=google_auth_failed');
  try {
    const base = reqBase(req);
    const { tokens } = await googleClient.getToken({ code, redirect_uri: base + '/api/auth/google/callback' });
    googleClient.setCredentials(tokens);
    const ticket = await googleClient.verifyIdToken({ idToken: tokens.id_token, audience: GOOGLE_CLIENT_ID });
    const { email, name } = ticket.getPayload();
    let user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user) {
      const r = await db.prepare(`INSERT INTO users (name, email, provider, email_verified, role) VALUES (?, ?, 'google', 1, 'USER')`).run(name, email);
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
  if (!app_id || !process.env.FACEBOOK_APP_SECRET) return res.redirect('/login.html?error=facebook_not_configured');
  const base = reqBase(req);
  res.redirect(`https://www.facebook.com/v26.0/dialog/oauth?client_id=${app_id}&redirect_uri=${encodeURIComponent(base + '/api/auth/facebook/callback')}&scope=email,public_profile`);
});

app.get('/api/auth/facebook/callback', async (req, res) => {
  const { code } = req.query;
  if (!process.env.FACEBOOK_APP_ID || !process.env.FACEBOOK_APP_SECRET) return res.redirect('/login.html?error=facebook_not_configured');
  if (!code) return res.redirect('/login.html?error=facebook_auth_failed');
  try {
    const base = reqBase(req);
    const t = await axios.get('https://graph.facebook.com/v26.0/oauth/access_token', {
      params: { client_id: process.env.FACEBOOK_APP_ID, redirect_uri: base + '/api/auth/facebook/callback', client_secret: process.env.FACEBOOK_APP_SECRET, code },
    });
    const u = await axios.get('https://graph.facebook.com/me', {
      params: { fields: 'id,name,email', access_token: t.data.access_token },
    });
    const name = u.data.name;
    const email = u.data.email || `${u.data.id}@facebook.com`;
    let user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user) {
      const r = await db.prepare(`INSERT INTO users (name, email, provider, email_verified, role) VALUES (?, ?, 'facebook', 1, 'USER')`).run(name, email);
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
// الكتالوج عام: أي زائر يشوف العربيات من غير تسجيل دخول (التعديل والإضافة للأدمن بس)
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
// CONTACT (public post + admin list/update)
// ------------------------------------------------------------
app.post('/api/contact', limiter('contact', 8, 10 * 60 * 1000), idempotent, async (req, res) => {
  const { name, email, phone, subject, message } = req.body || {};
  if (!name || !email || !message || message.length < 5) {
    return res.status(400).json({ success: false, message: 'يرجى إدخال الاسم والبريد ورسالة لا تقل عن 5 أحرف' });
  }
  await db.prepare('INSERT INTO messages (name, email, phone, subject, message) VALUES (?,?,?,?,?)')
    .run(name, email, phone || '', subject || '', message);
  try {
    await notifyOwner('رسالة جديدة من ' + name, [
      'الاسم: ' + name,
      'البريد: ' + email,
      phone ? 'الهاتف: ' + phone : '',
      subject ? 'الموضوع: ' + subject : '',
      'الرسالة: ' + String(message).slice(0, 800),
    ]);
  } catch (e) { console.error('notify message:', e.message); }
  res.json({ success: true, message: 'تم استلام رسالتك بنجاح ✅' });
});

// ------------------------------------------------------------
// تأكيد البريد برمز لمرة واحدة
// ------------------------------------------------------------
app.post('/api/verify/email', limiter('verify', 30, 15 * 60 * 1000), async (req, res) => {
  const email = String((req.body || {}).email || '').trim();
  const code = String((req.body || {}).code || '').trim();
  if (!email || !code) return res.status(400).json({ success: false, message: 'أدخل البريد والرمز' });
  const user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) return res.status(404).json({ success: false, message: 'لا يوجد حساب بهذا البريد' });
  if (user.email_verified) return res.status(400).json({ success: false, message: 'هذا الحساب مُفعَّل بالفعل، يمكنك تسجيل الدخول' });
  if (!user.verify_code || !user.verify_expires) {
    return res.status(400).json({ success: false, message: 'لا يوجد رمز فعّال. اطلب رمزاً جديداً.' });
  }
  if (Number(user.verify_attempts || 0) >= 6) {
    return res.status(429).json({ success: false, message: 'محاولات كثيرة على هذا الرمز. اطلب رمزاً جديداً.' });
  }
  if (Date.now() > Number(user.verify_expires)) {
    return res.status(400).json({ success: false, message: 'انتهت صلاحية الرمز. اطلب رمزاً جديداً.' });
  }
  if (hashCode(code) !== user.verify_code) {
    await db.prepare('UPDATE users SET verify_attempts = COALESCE(verify_attempts, 0) + 1 WHERE id = ?').run(user.id);
    return res.status(401).json({ success: false, message: 'الرمز غير صحيح' });
  }
  await db.prepare('UPDATE users SET email_verified = 1, verify_code = NULL, verify_expires = NULL, verify_attempts = 0 WHERE id = ?').run(user.id);
  const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  res.json({ success: true, token: sign(fresh), user: pubUser(fresh), message: 'تم تفعيل حسابك.' });
});

app.post('/api/verify/resend', limiter('verify_resend', 6, 15 * 60 * 1000), async (req, res) => {
  const email = String((req.body || {}).email || '').trim();
  if (!email) return res.status(400).json({ success: false, message: 'البريد مطلوب' });
  const user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) return res.status(404).json({ success: false, message: 'لا يوجد حساب بهذا البريد' });
  if (user.email_verified) return res.status(400).json({ success: false, message: 'هذا الحساب مُفعَّل بالفعل' });
  const { sent } = await issueVerification(user);
  if (!sent.ok) {
    return res.status(502).json({ success: false, code_sent: false, message: 'تعذّر إرسال الرمز إلى هذا البريد الآن. جرّب لاحقاً أو تواصل معنا.' });
  }
  res.json({ success: true, code_sent: true, message: 'أرسلنا رمزاً جديداً إلى بريدك.' });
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
        newMessages: await q(`SELECT COUNT(*) c FROM messages WHERE status='NEW'`),
      },
    });
  } catch (e) {
    console.error('db error:', e.message);
    res.status(500).json({ success: false, message: 'تعذر تنفيذ الطلب دلوقتي' });
  }
});

// admin: fire a test notification to the owner (email + whatsapp)
app.post('/api/admin/notify-test', adminRequired, async (_req, res) => {
  const result = await notifyOwner('تجربة إشعار من موقع El Kot', [
    'لو وصلتك الرسالة دي يبقى الإشعارات شغالة ✅',
    'وقت الإرسال: ' + new Date().toISOString(),
  ]);
  res.json({ success: true, data: result });
});

app.get('/api/admin/customers', adminRequired, async (_req, res) => {
  try {
    const rows = await db.prepare(`SELECT id, name, email, provider FROM users`).all();
    const data = rows.map((u) => ({ ...u, phone: '-' }));
    res.json({ success: true, data });
  } catch (e) {
    console.error('db error:', e.message);
    res.status(500).json({ success: false, message: 'تعذر تنفيذ الطلب دلوقتي' });
  }
});

// readable, stable per-car reference code
const carCode = (id) => 'EK-' + String(id).padStart(4, '0');

// admin cars CRUD
app.post('/api/cars', adminRequired, async (req, res) => {
  const b = req.body || {};
  if (!b.brand || !b.model || !b.price) return res.status(400).json({ success: false, message: 'الماركة والموديل والسعر مطلوبة' });
  const main = (b.images && b.images[0] && b.images[0].imageUrl) || '';
  const r = await db.prepare(`INSERT INTO cars (brand, name, model, year, price, salePrice, discountPercentage, engine, transmission, fuelType, category, condition, status, featured, description, mainImage, images, colors, features, code, mileage, branch)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(b.brand, b.name || b.model, b.model, b.year || new Date().getFullYear(), b.price, b.salePrice ?? null, b.discountPercentage || 0,
      b.engine || '', b.transmission || '', b.fuelType || '', b.category || 'SEDAN', b.condition || 'NEW', b.status || 'AVAILABLE',
      b.featured ? 1 : 0, b.description || '', main, JSON.stringify(b.images || []), JSON.stringify(b.colors || []), JSON.stringify(b.features || []),
      (b.code || '').trim() || null, Number(b.mileage) || 0, (b.branch || '').trim());
  const newId = r.lastInsertRowid;
  await db.prepare('UPDATE cars SET code = ? WHERE id = ?').run((b.code || '').trim() || carCode(newId), newId);
  res.status(201).json({ success: true, data: mapCar(await db.prepare('SELECT * FROM cars WHERE id = ?').get(newId)) });
});

app.put('/api/cars/:id', adminRequired, async (req, res) => {
  const b = req.body || {};
  const old = await db.prepare('SELECT * FROM cars WHERE id = ?').get(req.params.id);
  if (!old) return res.status(404).json({ success: false, message: 'غير موجودة' });
  const nextCode = (b.code !== undefined ? String(b.code).trim() : '') || old.code || carCode(old.id);
  await db.prepare(`UPDATE cars SET brand=?, name=?, model=?, year=?, price=?, salePrice=?, discountPercentage=?, engine=?, transmission=?, fuelType=?, category=?, condition=?, status=?, featured=?, description=?, images=?, colors=?, features=?, code=?, mileage=?, branch=? WHERE id=?`)
    .run(b.brand ?? old.brand, b.name ?? old.name, b.model ?? old.model, b.year ?? old.year, b.price ?? old.price,
      b.salePrice !== undefined ? b.salePrice : old.salePrice, b.discountPercentage ?? old.discountPercentage,
      b.engine ?? old.engine, b.transmission ?? old.transmission, b.fuelType ?? old.fuelType,
      b.category ?? old.category, b.condition ?? old.condition, b.status ?? old.status,
      b.featured === undefined ? old.featured : (b.featured ? 1 : 0), b.description ?? old.description,
      b.images ? JSON.stringify(b.images) : old.images, b.colors ? JSON.stringify(b.colors) : old.colors,
      b.features ? JSON.stringify(b.features) : old.features, nextCode,
      b.mileage === undefined ? old.mileage : (Number(b.mileage) || 0),
      b.branch === undefined ? old.branch : String(b.branch).trim(), req.params.id);
  res.json({ success: true, data: mapCar(await db.prepare('SELECT * FROM cars WHERE id = ?').get(req.params.id)) });
});

app.delete('/api/cars/:id', adminRequired, async (req, res) => {
  await db.prepare('DELETE FROM cars WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

app.post('/api/cars/:id/duplicate', adminRequired, async (req, res) => {
  const c = await db.prepare('SELECT * FROM cars WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ success: false, message: 'غير موجودة' });
  const r = await db.prepare(`INSERT INTO cars (brand, name, model, year, price, salePrice, discountPercentage, engine, transmission, fuelType, category, condition, status, featured, description, mainImage, images, colors, features, code)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(c.brand, c.name + ' (نسخة)', c.model, c.year, c.price, c.salePrice, c.discountPercentage, c.engine, c.transmission, c.fuelType, c.category, c.condition, 'AVAILABLE', c.featured, c.description, c.mainImage, c.images, c.colors, c.features, null);
  const dupId = r.lastInsertRowid;
  await db.prepare('UPDATE cars SET code = ? WHERE id = ?').run(carCode(dupId), dupId);
  res.status(201).json({ success: true, data: mapCar(await db.prepare('SELECT * FROM cars WHERE id = ?').get(dupId)) });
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

// upload (admin) — the image is stored in the database, not on local disk.
// A serverless host throws /tmp away on every deploy and gives each instance its own
// disk, so a disk path loses the picture; a database row survives both.
// GET /uploads/:name below serves it back.
const UPLOAD_MAX_BYTES = (Number(process.env.UPLOAD_MAX_MB) || 4) * 1024 * 1024;
app.post('/api/upload/multiple', adminRequired, (req, res) => {
  let multer;
  try { multer = require('multer'); }
  catch (_) {
    return res.status(501).json({ success: false, message: 'ثبّت حزمة multer لرفع الملفات، أو استخدم روابط صور مباشرة' });
  }
  const ALLOWED_MIME = /^image\/(jpeg|png|webp|gif|avif)$/i;
  const ALLOWED_EXT = /\.(jpe?g|png|webp|gif|avif)$/i;
  const up = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: UPLOAD_MAX_BYTES, files: 10 },
    fileFilter: (_r, file, cb) => {
      const okMime = ALLOWED_MIME.test(file.mimetype || '');
      const okExt = ALLOWED_EXT.test(String(file.originalname || ''));
      cb(null, okMime && okExt);
    },
  }).array('images', 10);
  up(req, res, async (err) => {
    if (err) return res.status(400).json({ success: false, message: err.message });
    try {
      const urls = [];
      for (const f of req.files || []) {
        const ext = (String(f.originalname).match(/\.[A-Za-z0-9]+$/) || [''])[0].toLowerCase();
        const name = Date.now() + '-' + require('crypto').randomBytes(8).toString('hex') + (ALLOWED_EXT.test(ext) ? ext : '.jpg');
        await db.prepare('INSERT INTO uploads (name, mime, size, data) VALUES (?,?,?,?)')
          .run(name, f.mimetype, f.size, f.buffer.toString('base64'));
        urls.push('/uploads/' + name);
      }
      res.json({ success: true, urls });
    } catch (e) {
      console.error('upload store error:', e.message);
      res.status(500).json({ success: false, message: 'تعذر حفظ الصورة — جرّب تاني' });
    }
  });
});

// serve an uploaded image out of the database (files on disk are handled by express.static above)
app.get('/uploads/:name', async (req, res) => {
  try {
    const row = await db.prepare('SELECT mime, data FROM uploads WHERE name = ?').get(req.params.name);
    if (!row) return res.status(404).type('text/plain').send('Not found');
    res.setHeader('Content-Type', row.mime || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(Buffer.from(row.data, 'base64'));
  } catch (e) {
    console.error('upload read error:', e.message);
    res.status(500).type('text/plain').send('Error');
  }
});

// SPA fallback for extension-less routes
app.get('/api/health', async (req, res) => {
  let dbOk = true;
  try { await db.execute('select 1'); } catch (_) { dbOk = false; }
  res.json({ ok: true, db: dbOk, uptime_s: Math.round(process.uptime()), request_id: req.id });
});

app.get(/^\/(?!api|uploads).*/, (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));

if (require.main === module) app.listen(PORT, () => {
  console.log('=================================');
  console.log(`🚀 السيرفر شغال على: http://localhost:${PORT}`);
  console.log('👑 Admin: admin@elkot.com (password set by ADMIN_PASSWORD)');
  console.log('=================================');
});

module.exports = app;
