'use strict';
// Local test mode for Campaign Hub. Run:  node local.js   then open http://localhost:3000
// Uses a built-in fake database (kept in memory) and a fake email/SMS service that only
// prints messages in this terminal. Nothing is ever sent to a real person.
const http = require('http');
const fs = require('fs');
const path = require('path');

function startFakeRedis(port) {
  const D = new Map(); // key -> {t, v}
  const get = (k, t) => { const e = D.get(k); if (!e) return null; if (e.t !== t) throw new Error('WRONGTYPE'); return e; };
  const hash = (k) => { let e = D.get(k); if (!e) { e = { t: 'h', v: new Map() }; D.set(k, e); } return e.v; };
  const list = (k) => { let e = D.get(k); if (!e) { e = { t: 'l', v: [] }; D.set(k, e); } return e.v; };
  const set = (k) => { let e = D.get(k); if (!e) { e = { t: 's', v: new Set() }; D.set(k, e); } return e.v; };
  function run(a) {
    const [c, k, ...x] = a; const cmd = String(c).toUpperCase();
    switch (cmd) {
      case 'GET': { const e = get(k, 'str'); return e ? e.v : null; }
      case 'SET': D.set(k, { t: 'str', v: x[0] }); return 'OK';
      case 'INCR': { const e = D.get(k) || { t: 'str', v: '0' }; e.v = String(+e.v + 1); D.set(k, e); return +e.v; }
      case 'EXPIRE': return 1;
      case 'DEL': { let n = 0; [k, ...x].forEach((key) => { if (D.delete(key)) n++; }); return n; }
      case 'HSET': { const h = hash(k); let n = 0; for (let i = 0; i < x.length; i += 2) { if (!h.has(x[i])) n++; h.set(x[i], x[i + 1]); } return n; }
      case 'HGET': { const e = get(k, 'h'); return e && e.v.has(x[0]) ? e.v.get(x[0]) : null; }
      case 'HMGET': { const e = get(k, 'h'); return x.map((f) => (e && e.v.has(f) ? e.v.get(f) : null)); }
      case 'HGETALL': { const e = get(k, 'h'); const o = []; if (e) e.v.forEach((v, f) => o.push(f, v)); return o; }
      case 'HDEL': { const e = get(k, 'h'); let n = 0; if (e) x.forEach((f) => { if (e.v.delete(f)) n++; }); return n; }
      case 'HLEN': { const e = get(k, 'h'); return e ? e.v.size : 0; }
      case 'HINCRBY': { const h = hash(k); const v = (+h.get(x[0]) || 0) + (+x[1]); h.set(x[0], String(v)); return v; }
      case 'SADD': { const s = set(k); let n = 0; x.forEach((m) => { if (!s.has(m)) { s.add(m); n++; } }); return n; }
      case 'SCARD': { const e = get(k, 's'); return e ? e.v.size : 0; }
      case 'RPUSH': { const l = list(k); l.push(...x); return l.length; }
      case 'LPUSH': { const l = list(k); x.forEach((m) => l.unshift(m)); return l.length; }
      case 'LLEN': { const e = get(k, 'l'); return e ? e.v.length : 0; }
      case 'LPOP': { const e = get(k, 'l'); if (!e || !e.v.length) return null; if (x[0] != null) return e.v.splice(0, +x[0]); return e.v.shift(); }
      default: throw new Error('unsupported ' + cmd);
    }
  }
  const srv = http.createServer((req, res) => {
    let body = ''; req.on('data', (d) => (body += d)); req.on('end', () => {
      if (req.headers.authorization !== 'Bearer test-token') { res.statusCode = 401; return res.end('{"error":"unauthorized"}'); }
      try {
        const j = JSON.parse(body); res.setHeader('Content-Type', 'application/json');
        if (req.url === '/pipeline') res.end(JSON.stringify(j.map((c) => { try { return { result: run(c) }; } catch (e) { return { error: e.message }; } })));
        else res.end(JSON.stringify({ result: run(j) }));
      } catch (e) { res.statusCode = 400; res.end(JSON.stringify({ error: e.message })); }
    });
  });
  return new Promise((r) => srv.listen(port, () => r({ srv, D })));
}


function startFakeProviders(port) {
  const srv = http.createServer((req, res) => {
    let body = ''; req.on('data', (d) => (body += d)); req.on('end', () => {
      let j = {}; try { j = body ? JSON.parse(body) : {}; } catch (e) {}
      res.setHeader('Content-Type', 'application/json');
      const show = (m) => console.log('  [fake email] to ' + [].concat(m.to).join(', ') + ' | ' + m.subject);
      if (req.url === '/emails/batch') { j.forEach(show); res.end(JSON.stringify({ data: j.map((_, i) => ({ id: 'fake' + i })) })); }
      else if (req.url === '/emails') { show(j); res.end(JSON.stringify({ id: 'fake' })); }
      else if (req.url === '/api/sms/send') { console.log('  [fake sms] to ' + j.to + ' | ' + j.sms); res.end(JSON.stringify({ code: 'ok', message_id: 'fake' })); }
      else { res.statusCode = 404; res.end('{"message":"no route"}'); }
    });
  });
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r(srv)));
}

(async () => {
  const PORT = +process.env.PORT || 3000;
  await startFakeRedis(9101);
  await startFakeProviders(9102);
  Object.assign(process.env, {
    UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:9101', UPSTASH_REDIS_REST_TOKEN: 'test-token',
    SESSION_SECRET: 'local-secret-local-secret-1234567890',
    ADMIN_EMAIL: process.env.ADMIN_EMAIL || 'admin@local.test', ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'local-password-123', ADMIN_NAME: process.env.ADMIN_NAME || 'Local Admin',
    EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_local', RESEND_BASE: 'http://127.0.0.1:9102',
    TERMII_API_KEY: 'tm_local', TERMII_SENDER_ID: 'EthikaVest', TERMII_BASE_URL: 'http://127.0.0.1:9102',
    APP_URL: 'http://localhost:' + PORT,
  });
  const handler = require('./api/index.js');
  const pub = path.join(__dirname, 'public');
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
  http.createServer((req, res) => {
    if (req.url.startsWith('/api/')) return handler(req, res);
    let f = req.url.split('?')[0]; if (f === '/') f = '/index.html';
    const fp = path.join(pub, f);
    if (!fp.startsWith(pub) || !fs.existsSync(fp)) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('Content-Type', types[path.extname(fp)] || 'application/octet-stream'); res.end(fs.readFileSync(fp));
  }).listen(PORT, () => {
    console.log('\nCampaign Hub is running: http://localhost:' + PORT);
    console.log('Sign in with  ' + process.env.ADMIN_EMAIL + '  /  ' + process.env.ADMIN_PASSWORD);
    console.log('Test mode: data is kept in memory and no real emails or texts are sent.\n');
  });
})();
