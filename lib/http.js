// El Kot Automotive Palace — HTTP plumbing: request ids, structured logs, rate limiting and
// idempotency keys. Everything here is additive: no route behaviour changes.
const crypto = require('crypto');
const { db } = require('../server/config/database');

// ---------- logging ----------
function log(level, msg, fields) {
  const line = JSON.stringify(Object.assign({ ts: new Date().toISOString(), level: level, msg: msg }, fields || {}));
  if (level === 'error') console.error(line);
  else console.log(line);
}

// One id per request: reuse an upstream one when the platform already set it.
function requestId(req, res, next) {
  const incoming = String(req.headers['x-request-id'] || '').slice(0, 64);
  req.id = /^[\w.:-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.setHeader('x-request-id', req.id);
  next();
}

// One structured line per finished request, with timing.
function accessLog(req, res, next) {
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    log('info', 'request', {
      id: req.id,
      method: req.method,
      path: String(req.originalUrl || req.url).split('?')[0],
      status: res.statusCode,
      ms: Math.round(ms),
    });
  });
  next();
}

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || (req.socket && req.socket.remoteAddress) || 'unknown';
}

// ---------- rate limiting ----------
// Fixed window per bucket+client. State lives in this process only, so on
// serverless hosts it limits per instance rather than globally.
const buckets = new Map();
function rateLimit(opts) {
  const name = opts.name;
  const max = opts.max;
  const windowMs = opts.windowMs;
  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    const key = name + ':' + clientIp(req);
    const hit = buckets.get(key);
    if (!hit || hit.reset <= now) {
      buckets.set(key, { count: 1, reset: now + windowMs });
      return next();
    }
    hit.count += 1;
    if (hit.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((hit.reset - now) / 1000)));
      log('warn', 'rate_limited', { id: req.id, bucket: name, path: req.path });
      return res.status(429).json({ error: 'محاولات كتير في وقت قصير، جرّب تاني بعد شوية.' });
    }
    next();
  };
}
setInterval(() => {
  const now = Date.now();
  for (const entry of buckets) if (entry[1].reset <= now) buckets.delete(entry[0]);
}, 60000).unref();

// ---------- idempotency ----------
// A POST that carries an Idempotency-Key runs once; a replay of the same key
// with the same body returns the stored response instead of creating a second
// record. The same key with a different body is rejected with 409.
const IDEMPOTENCY_DDL =
  'create table if not exists idempotency_keys(' +
  ' key text not null, scope text not null, request_hash text not null,' +
  ' status integer not null, body text not null, created_at text not null,' +
  ' primary key (key, scope))';

let idemTableReady = false;
async function ensureIdemTable() {
  if (idemTableReady) return;
  await db.execute(IDEMPOTENCY_DDL);
  idemTableReady = true;
}

function bodyHash(body) {
  return crypto.createHash('sha256').update(JSON.stringify(body === undefined ? null : body)).digest('hex');
}

function idempotency() {
  return async function idempotencyMiddleware(req, res, next) {
    const key = String(req.headers['idempotency-key'] || '').trim();
    if (!key) return next(); // the header stays optional for existing clients
    if (!/^[\w:.-]{8,128}$/.test(key)) return res.status(400).json({ error: 'Idempotency-Key غير صالح.' });

    const scope = req.method + ' ' + req.baseUrl + req.path;
    const hash = bodyHash(req.body);
    try {
      await ensureIdemTable();
      const found = await db.execute('select request_hash, status, body from idempotency_keys where key=? and scope=?', [key, scope]);
      if (found.rows.length) {
        const row = found.rows[0];
        if (String(row.request_hash) !== hash) {
          return res.status(409).json({ error: 'نفس المفتاح اتبعت ببيانات مختلفة.' });
        }
        res.setHeader('idempotent-replay', '1');
        return res.status(Number(row.status)).type('application/json').send(String(row.body));
      }
    } catch (e) {
      // Never block a real request because the bookkeeping table is unavailable.
      log('error', 'idempotency_lookup_failed', { id: req.id, err: String(e && e.message) });
      return next();
    }

    const sendJson = res.json.bind(res);
    res.json = (payload) => {
      if (res.statusCode < 500) {
        Promise.resolve(db.execute('insert or replace into idempotency_keys(key,scope,request_hash,status,body,created_at) values(?,?,?,?,?,?)',
          [key, scope, hash, res.statusCode, JSON.stringify(payload), new Date().toISOString()]))
          .catch((e) => log('error', 'idempotency_save_failed', { id: req.id, err: String(e && e.message) }));
      }
      return sendJson(payload);
    };
    next();
  };
}

module.exports = { log, requestId, accessLog, rateLimit, idempotency, clientIp };
