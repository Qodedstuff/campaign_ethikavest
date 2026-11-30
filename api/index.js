'use strict';
/**
 * Campaign Hub API. One Vercel function; vercel.json rewrites /api/* here.
 */
const core = require('../lib/core');
const mail = require('../lib/mail');
const { r, pipe, hgetall, J, K, fail, HttpError, uid, str, chunk } = core;

/* ------------------------------------------------------------------ */
/* Tiny router                                                         */
/* ------------------------------------------------------------------ */
const routes = [];
function add(method, path, auth, fn) {
  const keys = [];
  const re = new RegExp('^' + path.replace(/:([a-z]+)/gi, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ method, re, keys, auth, fn });
}

const SESSION_DAYS = 7;

function parseCookies(h) {
  const o = {};
  String(h || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return o;
}
function send(res, status, body, headers) {
  res.statusCode = status;
  const h = Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers || {});
  Object.keys(h).forEach((k) => res.setHeader(k, h[k]));
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}
function getAppUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || (req.socket && req.socket.encrypted ? 'https' : 'http')).split(',')[0];
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0];
  return `${proto}://${host}`;
}
async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return Object.fromEntries(new URLSearchParams(req.body)); } }
    if (Buffer.isBuffer(req.body)) return {};
    return req.body;
  }
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 3000000) fail(413, 'That request is too large.'); chunks.push(c); }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  if (String(req.headers['content-type'] || '').includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(raw));
  try { return JSON.parse(raw); } catch (e) { return {}; }
}
async function requireUser(req, adminOnly) {
  const tok = parseCookies(req.headers.cookie).ch_session;
  const raw = core.readToken('s', tok);
  const s = raw && J(raw);
  if (!s || !s.exp || s.exp < Date.now()) fail(401, 'Please sign in.');
  const u = await core.getUser(s.e);
  if (!u) fail(401, 'Please sign in.');
  if (adminOnly && u.role !== 'admin') fail(403, 'Only an admin can do this.');
  return core.publicUser(u);
}
function sessionCookie(req, email) {
  const tok = core.signToken('s', JSON.stringify({ e: email, exp: Date.now() + SESSION_DAYS * 86400000 }));
  const secure = String(req.headers['x-forwarded-proto'] || (req.socket && req.socket.encrypted ? 'https' : '')).startsWith('https') ? '; Secure' : '';
  return `ch_session=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`;
}
const page = (title, inner, status) => ({
  __raw: true, status: status || 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${mail.esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f1f5f3;font:16px/1.6 Arial,Helvetica,sans-serif;color:#1b2a24}main{background:#fff;max-width:440px;margin:16px;padding:32px 28px;border-radius:14px;border:1px solid #dde7e2;text-align:center}h1{font-size:22px;margin:0 0 10px}p{margin:0 0 18px;color:#4a5b54}button{background:#0d5f47;color:#fff;border:0;border-radius:8px;padding:13px 26px;font-size:16px;font-weight:bold;cursor:pointer}</style></head><body><main>${inner}</main></body></html>`,
});

module.exports = async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let p = url.pathname.replace(/^\/api\/?/, '');
    if (p === '' || p === 'index') p = url.searchParams.get('route') || '';
    p = '/' + p.replace(/^\/+/, '');
    const method = String(req.method || 'GET').toUpperCase();
    for (const rt of routes) {
      if (rt.method !== method) continue;
      const m = rt.re.exec(p);
      if (!m) continue;
      const params = {};
      rt.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      const c = { req, res, params, query: Object.fromEntries(url.searchParams), body: {}, user: null, appUrl: getAppUrl(req) };
      if (rt.auth !== 'public') {
        c.user = await requireUser(req, rt.auth === 'admin');
        if (method !== 'GET' && req.headers['x-requested-with'] !== 'campaign-hub') fail(403, 'This request was blocked. Reload the page and try again.');
      }
      if (method !== 'GET') c.body = (await readBody(req)) || {};
      const out = await rt.fn(c);
      if (out && out.__raw) return send(res, out.status, out.body, out.headers);
      return send(res, 200, out === undefined ? { ok: true } : out);
    }
    send(res, 404, { error: 'Not found.' });
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    console.error(e);
    send(res, 500, { error: 'Something went wrong on our side. Please try again.' });
  }
};

/* ------------------------------------------------------------------ */
/* Shared data helpers                                                 */
/* ------------------------------------------------------------------ */
async function getWs(id) {
  const w = J(await r('HGET', K.ws, id));
  if (!w) fail(404, 'That client workspace was not found.');
  return w;
}
async function loadContacts(wid) {
  const h = await hgetall(K.contacts(wid));
  return Object.values(h).map(J).filter(Boolean);
}
async function getCampaign(wid, cid) {
  const c = J(await r('HGET', K.camps(wid), cid));
  if (!c) fail(404, 'That campaign was not found.');
  return c;
}
const saveCampaign = (wid, c) => { c.updatedAt = Date.now(); return r('HSET', K.camps(wid), c.id, JSON.stringify(c)); };

function cleanWorkspace(b, base) {
  const w = Object.assign({}, base || {});
  const name = str(b.name, 80);
  if (!name) fail(400, 'Give the client workspace a name.');
  w.name = name;
  w.brandColor = /^#[0-9a-f]{6}$/i.test(b.brandColor || '') ? b.brandColor : '#0d5f47';
  w.logoUrl = b.logoUrl ? (mail.isWebUrl(String(b.logoUrl).trim()) ? String(b.logoUrl).trim().slice(0, 400) : fail(400, 'The logo link must start with http:// or https://')) : '';
  w.fromName = str(b.fromName, 80) || name;
  const fe = String(b.fromEmail || '').trim();
  if (fe && !core.cleanEmail(fe)) fail(400, 'The "from" email address is not valid.');
  w.fromEmail = fe.toLowerCase();
  const re = String(b.replyTo || '').trim();
  if (re && !core.cleanEmail(re)) fail(400, 'The reply-to email address is not valid.');
  w.replyTo = re.toLowerCase();
  w.footer = str(b.footer, 600);
  return w;
}

/* Audience ------------------------------------------------------------ */
const hasContactFor = (c, channel) => (channel === 'sms' ? !!c.phone : !!c.email);
function tagMatch(c, aud) {
  const inc = core.cleanTags(aud.include), exc = core.cleanTags(aud.exclude), t = c.tags || [];
  if (aud.mode === 'tags' && inc.length) {
    const ok = aud.match === 'all' ? inc.every((x) => t.includes(x)) : inc.some((x) => t.includes(x));
    if (!ok) return false;
  }
  return !exc.some((x) => t.includes(x));
}
function selectAudience(contacts, aud, channel) {
  return contacts.filter((c) => c.status === 'subscribed' && hasContactFor(c, channel) && tagMatch(c, aud));
}
function cleanAudience(a) {
  a = a || {};
  return { mode: a.mode === 'tags' ? 'tags' : 'all', match: a.match === 'all' ? 'all' : 'any', include: core.cleanTags(a.include), exclude: core.cleanTags(a.exclude) };
}

/* ------------------------------------------------------------------ */
/* Auth & team                                                         */
/* ------------------------------------------------------------------ */
add('GET', '/health', 'public', async () => ({ ok: true, database: core.dbConfigured(), providers: mail.providerStatus() }));

add('POST', '/login', 'public', async (c) => {
  const email = str(c.body.email, 160).toLowerCase();
  const pw = String(c.body.password || '');
  if (!email || !pw) fail(400, 'Enter your email and password.');
  const ip = String(c.req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'local';
  const rlKey = `ch:rl:${ip}:${email}`;
  await core.rateLimit('ch:rl:ip:' + ip, 40, 900);
  await core.rateLimit(rlKey, 8, 900);
  let u = await core.getUser(email);
  if (!u && process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const n = Number(await r('HLEN', K.users));
    if (n === 0 && email === process.env.ADMIN_EMAIL.trim().toLowerCase() && core.safeEqual(pw, process.env.ADMIN_PASSWORD)) {
      const nm = str(process.env.ADMIN_NAME, 80) || email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
      u = await core.createUser({ email, name: nm, role: 'admin', password: pw });
    }
  }
  if (!u || !(await core.verifyPassword(pw, u.pw))) fail(401, 'That email or password is not right.');
  await r('DEL', rlKey);
  c.res.setHeader('Set-Cookie', sessionCookie(c.req, u.email));
  return { user: core.publicUser(u) };
});
add('POST', '/logout', 'user', async (c) => {
  c.res.setHeader('Set-Cookie', 'ch_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  return { ok: true };
});
add('GET', '/me', 'user', async (c) => ({ user: c.user }));

add('GET', '/settings', 'user', async (c) => ({ providers: mail.providerStatus(), appUrl: c.appUrl, senderId: process.env.TERMII_SENDER_ID || '' }));

add('GET', '/users', 'admin', async () => {
  const h = await hgetall(K.users);
  return { users: Object.values(h).map(J).filter(Boolean).map(core.publicUser).sort((a, b) => a.name.localeCompare(b.name)) };
});
add('POST', '/users', 'admin', async (c) => {
  const email = core.cleanEmail(c.body.email), name = str(c.body.name, 80), pw = String(c.body.password || '');
  if (!email) fail(400, 'Enter a valid email address.');
  if (!name) fail(400, 'Enter the person\'s name.');
  if (pw.length < 10) fail(400, 'The starting password needs at least 10 characters.');
  if (await core.getUser(email)) fail(409, 'Someone with that email already has an account.');
  await core.createUser({ email, name, role: c.body.role === 'admin' ? 'admin' : 'editor', password: pw });
  return { ok: true };
});
add('PUT', '/users/:email', 'admin', async (c) => {
  const u = await core.getUser(c.params.email);
  if (!u) fail(404, 'User not found.');
  if (c.body.role && c.params.email.toLowerCase() === c.user.email) fail(400, 'You cannot change your own role.');
  if (c.body.name) u.name = str(c.body.name, 80);
  if (c.body.role) u.role = c.body.role === 'admin' ? 'admin' : 'editor';
  if (c.body.password) { if (String(c.body.password).length < 10) fail(400, 'The password needs at least 10 characters.'); u.pw = await core.hashPassword(String(c.body.password)); }
  await core.saveUser(u);
  return { ok: true };
});
add('DELETE', '/users/:email', 'admin', async (c) => {
  if (c.params.email.toLowerCase() === c.user.email) fail(400, 'You cannot remove your own account.');
  await r('HDEL', K.users, c.params.email.toLowerCase());
  return { ok: true };
});
add('POST', '/password', 'user', async (c) => {
  const u = await core.getUser(c.user.email);
  if (!(await core.verifyPassword(String(c.body.current || ''), u.pw))) fail(400, 'Your current password is not right.');
  if (String(c.body.next || '').length < 10) fail(400, 'The new password needs at least 10 characters.');
  u.pw = await core.hashPassword(String(c.body.next));
  await core.saveUser(u);
  return { ok: true };
});

/* ------------------------------------------------------------------ */
/* Workspaces (one per client / brand)                                 */
/* ------------------------------------------------------------------ */
add('GET', '/workspaces', 'user', async () => {
  const h = await hgetall(K.ws);
  return { workspaces: Object.values(h).map(J).filter(Boolean).sort((a, b) => a.createdAt - b.createdAt) };
});
add('POST', '/workspaces', 'user', async (c) => {
  const w = cleanWorkspace(c.body, { id: uid(), createdAt: Date.now() });
  await r('HSET', K.ws, w.id, JSON.stringify(w));
  return { workspace: w };
});
add('PUT', '/workspaces/:wid', 'user', async (c) => {
  const w = cleanWorkspace(c.body, await getWs(c.params.wid));
  await r('HSET', K.ws, w.id, JSON.stringify(w));
  return { workspace: w };
});
add('DELETE', '/workspaces/:wid', 'admin', async (c) => {
  const wid = c.params.wid;
  await getWs(wid);
  const camps = Object.keys(await hgetall(K.camps(wid)));
  const del = [['DEL', K.contacts(wid), K.emailIdx(wid), K.phoneIdx(wid), K.camps(wid)], ['HDEL', K.ws, wid]];
  camps.forEach((id) => del.push(['DEL', K.queue(id), K.log(id), K.stats(id), K.links(id), K.clicks(id), K.clickers(id)]));
  await pipe(del);
  return { ok: true };
});

add('POST', '/w/:wid/test-email', 'user', async (c) => {
  const w = await getWs(c.params.wid);
  const to = core.cleanEmail(c.body.to);
  if (!to) fail(400, 'Enter a valid email address to send the test to.');
  if (!mail.emailConfigured()) fail(400, 'No email provider is set up yet. See the setup guide.');
  if (!w.fromEmail) fail(400, 'Add a "from" email address to this workspace first.');
  const camp = { subject: `Test from ${w.name}`, preheader: 'Your email setup works.', body: `Hello,\n\nThis is a test email from ${w.name}. If you can read it, your sending setup works.\n\n[[Open the dashboard | ${c.appUrl}]]` };
  const msg = mail.renderEmail({ ws: w, campaign: camp, contact: { name: c.user.name, email: to }, unsubscribeUrl: c.appUrl + '/#test' });
  try {
    const [out] = await mail.sendEmails([{ to, fromName: w.fromName, fromEmail: w.fromEmail, replyTo: w.replyTo, subject: msg.subject, html: msg.html, text: msg.text, headers: {} }]);
    if (!out.ok) fail(400, out.error || 'The provider rejected the test email.');
  } catch (e) { if (e instanceof mail.ProviderDown) fail(400, e.message); throw e; }
  return { ok: true };
});

/* ------------------------------------------------------------------ */
/* Contacts                                                            */
/* ------------------------------------------------------------------ */
add('GET', '/w/:wid/summary', 'user', async (c) => {
  const wid = c.params.wid;
  await getWs(wid);
  const [contacts, campsH] = await Promise.all([loadContacts(wid), hgetall(K.camps(wid))]);
  const camps = Object.values(campsH).map(J).filter(Boolean).sort((a, b) => b.createdAt - a.createdAt);
  const stats = await pipe(camps.slice(0, 5).map((x) => ['HGETALL', K.stats(x.id)]));
  const recent = camps.slice(0, 5).map((x, i) => Object.assign({}, x, { stats: numStats(core.pairs(stats[i])) }));
  const t = { all: contacts.length, subscribed: 0, unsubscribed: 0 };
  const tagCounts = {};
  contacts.forEach((x) => { if (x.status === 'subscribed') { t.subscribed++; (x.tags || []).forEach((g) => { tagCounts[g] = (tagCounts[g] || 0) + 1; }); } else t.unsubscribed++; });
  return { totals: t, tagCounts, campaigns: { total: camps.length, sent: camps.filter((x) => x.status === 'sent').length, drafts: camps.filter((x) => x.status === 'draft').length }, recent };
});

add('GET', '/w/:wid/contacts', 'user', async (c) => {
  const wid = c.params.wid;
  await getWs(wid);
  const all = await loadContacts(wid);
  const tagCounts = {};
  const totals = { all: all.length, subscribed: 0, unsubscribed: 0 };
  all.forEach((x) => { if (x.status === 'subscribed') { totals.subscribed++; (x.tags || []).forEach((g) => { tagCounts[g] = (tagCounts[g] || 0) + 1; }); } else totals.unsubscribed++; });
  const q = str(c.query.q, 100).toLowerCase(), tag = core.normTag(c.query.tag), status = c.query.status;
  let list = all.filter((x) => {
    if (status && status !== 'all' && x.status !== status) return false;
    if (tag === 'untagged' ? (x.tags || []).length : tag && !(x.tags || []).includes(tag)) return false;
    if (q && !(`${x.name} ${x.email} ${x.phone}`.toLowerCase().includes(q))) return false;
    return true;
  }).sort((a, b) => b.createdAt - a.createdAt);
  const per = Math.min(Math.max(parseInt(c.query.per, 10) || 50, 10), 200);
  const pages = Math.max(1, Math.ceil(list.length / per));
  const pg = Math.min(Math.max(parseInt(c.query.page, 10) || 1, 1), pages);
  return { items: list.slice((pg - 1) * per, pg * per), total: list.length, page: pg, pages, totals, tagCounts };
});

async function upsertContacts(wid, rows, extraTags) {
  const stats = { created: 0, updated: 0, invalid: 0, unsubscribedKept: 0 };
  const globalTags = core.cleanTags(extraTags);
  const clean = [];
  for (const x of rows) {
    const email = core.cleanEmail(x.email), phone = core.normPhone(x.phone);
    if (!email && !phone) { stats.invalid++; continue; }
    clean.push({ name: str(x.name, 120).replace(/\s+/g, ' '), email, phone, tags: core.cleanTags([].concat(core.cleanTags(x.tags), globalTags)) });
  }
  if (!clean.length) return stats;
  const emails = [...new Set(clean.map((x) => x.email).filter(Boolean))];
  const phones = [...new Set(clean.map((x) => x.phone).filter(Boolean))];
  const eRes = emails.length ? await r('HMGET', K.emailIdx(wid), ...emails) : [];
  const pRes = phones.length ? await r('HMGET', K.phoneIdx(wid), ...phones) : [];
  const eMap = new Map(emails.map((e, i) => [e, eRes[i]]));
  const pMap = new Map(phones.map((p, i) => [p, pRes[i]]));
  const ids = [...new Set([...eRes, ...pRes].filter(Boolean))];
  const exRes = ids.length ? await r('HMGET', K.contacts(wid), ...ids) : [];
  const existing = new Map();
  ids.forEach((id, i) => { const v = J(exRes[i]); if (v) existing.set(id, v); });
  const touched = new Map();
  const newE = [], newP = [];
  for (const x of clean) {
    const id = (x.email && eMap.get(x.email)) || (x.phone && pMap.get(x.phone)) || null;
    let cur = id ? (touched.get(id) || existing.get(id)) : null;
    if (cur) {
      if (!cur.name && x.name) cur.name = x.name;
      if (!cur.email && x.email) { cur.email = x.email; newE.push(x.email, cur.id); eMap.set(x.email, cur.id); }
      if (!cur.phone && x.phone) { cur.phone = x.phone; newP.push(x.phone, cur.id); pMap.set(x.phone, cur.id); }
      cur.tags = [...new Set([...(cur.tags || []), ...x.tags])].slice(0, 30);
      touched.set(cur.id, cur);
      stats.updated++;
      if (cur.status === 'unsubscribed') stats.unsubscribedKept++;
    } else {
      cur = { id: uid(), name: x.name, email: x.email, phone: x.phone, tags: x.tags, status: 'subscribed', createdAt: Date.now() };
      touched.set(cur.id, cur);
      if (x.email) { newE.push(x.email, cur.id); eMap.set(x.email, cur.id); }
      if (x.phone) { newP.push(x.phone, cur.id); pMap.set(x.phone, cur.id); }
      stats.created++;
    }
  }
  const cmds = [];
  const flat = []; touched.forEach((v, k) => flat.push(k, JSON.stringify(v)));
  chunk(flat, 400).forEach((part) => cmds.push(['HSET', K.contacts(wid), ...part]));
  if (newE.length) chunk(newE, 400).forEach((part) => cmds.push(['HSET', K.emailIdx(wid), ...part]));
  if (newP.length) chunk(newP, 400).forEach((part) => cmds.push(['HSET', K.phoneIdx(wid), ...part]));
  await pipe(cmds);
  return stats;
}

add('POST', '/w/:wid/contacts/import', 'user', async (c) => {
  await getWs(c.params.wid);
  const rows = Array.isArray(c.body.rows) ? c.body.rows : [];
  if (rows.length > 500) fail(400, 'Import at most 500 contacts per request.');
  return { stats: await upsertContacts(c.params.wid, rows, c.body.tags) };
});

add('PUT', '/w/:wid/contacts/:cid', 'user', async (c) => {
  const wid = c.params.wid;
  const cur = J(await r('HGET', K.contacts(wid), c.params.cid));
  if (!cur) fail(404, 'That contact was not found.');
  const email = c.body.email ? core.cleanEmail(c.body.email) : '';
  const phone = c.body.phone ? core.normPhone(c.body.phone) : '';
  if (c.body.email && !email) fail(400, 'That email address is not valid.');
  if (c.body.phone && !phone) fail(400, 'That phone number is not valid.');
  if (!email && !phone) fail(400, 'A contact needs an email address or a phone number.');
  const cmds = [];
  if (email !== cur.email) {
    if (email) { const taken = await r('HGET', K.emailIdx(wid), email); if (taken && taken !== cur.id) fail(409, 'Another contact already uses that email.'); cmds.push(['HSET', K.emailIdx(wid), email, cur.id]); }
    if (cur.email) cmds.push(['HDEL', K.emailIdx(wid), cur.email]);
  }
  if (phone !== cur.phone) {
    if (phone) { const taken = await r('HGET', K.phoneIdx(wid), phone); if (taken && taken !== cur.id) fail(409, 'Another contact already uses that phone number.'); cmds.push(['HSET', K.phoneIdx(wid), phone, cur.id]); }
    if (cur.phone) cmds.push(['HDEL', K.phoneIdx(wid), cur.phone]);
  }
  cur.name = str(c.body.name, 120); cur.email = email; cur.phone = phone;
  cur.tags = core.cleanTags(c.body.tags);
  if (c.body.status === 'subscribed' || c.body.status === 'unsubscribed') cur.status = c.body.status;
  cmds.push(['HSET', K.contacts(wid), cur.id, JSON.stringify(cur)]);
  await pipe(cmds);
  return { contact: cur };
});

add('POST', '/w/:wid/contacts/bulk', 'user', async (c) => {
  const wid = c.params.wid;
  const ids = (Array.isArray(c.body.ids) ? c.body.ids : []).slice(0, 2000).map(String);
  const action = c.body.action, tag = core.normTag(c.body.tag);
  if (!ids.length) fail(400, 'Select at least one contact.');
  if ((action === 'addTag' || action === 'removeTag') && !tag) fail(400, 'Enter a segment name.');
  const cmds = [];
  for (const part of chunk(ids, 200)) {
    const vals = (await r('HMGET', K.contacts(wid), ...part)).map(J);
    vals.forEach((x) => {
      if (!x) return;
      if (action === 'delete') {
        cmds.push(['HDEL', K.contacts(wid), x.id]);
        if (x.email) cmds.push(['HDEL', K.emailIdx(wid), x.email]);
        if (x.phone) cmds.push(['HDEL', K.phoneIdx(wid), x.phone]);
        return;
      }
      if (action === 'addTag') x.tags = [...new Set([...(x.tags || []), tag])].slice(0, 30);
      else if (action === 'removeTag') x.tags = (x.tags || []).filter((g) => g !== tag);
      else if (action === 'unsubscribe') x.status = 'unsubscribed';
      else if (action === 'resubscribe') x.status = 'subscribed';
      else fail(400, 'Unknown action.');
      cmds.push(['HSET', K.contacts(wid), x.id, JSON.stringify(x)]);
    });
  }
  await pipe(cmds);
  return { ok: true, count: ids.length };
});

add('GET', '/w/:wid/contacts-export', 'user', async (c) => {
  const w = await getWs(c.params.wid);
  const list = (await loadContacts(c.params.wid)).sort((a, b) => b.createdAt - a.createdAt);
  const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const csv = ['name,email,phone,status,segments'].concat(list.map((x) => [x.name, x.email, x.phone, x.status, (x.tags || []).join(';')].map(q).join(','))).join('\n');
  return { __raw: true, status: 200, headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${core.slug(w.name)}-contacts.csv"`, 'Cache-Control': 'no-store' }, body: csv };
});

/* ------------------------------------------------------------------ */
/* Campaigns                                                           */
/* ------------------------------------------------------------------ */
const numStats = (h) => ({ sent: +h.sent || 0, failed: +h.failed || 0, skipped: +h.skipped || 0, unsub: +h.unsub || 0 });

function cleanCampaign(b, base) {
  const c = Object.assign({}, base);
  c.name = str(b.name, 100) || 'Untitled campaign';
  c.channel = b.channel === 'sms' ? 'sms' : 'email';
  c.subject = str(b.subject, 200);
  c.preheader = str(b.preheader, 200);
  c.body = String(b.body == null ? '' : b.body).slice(0, c.channel === 'sms' ? 1600 : 30000);
  c.audience = cleanAudience(b.audience);
  c.trackClicks = b.trackClicks !== false;
  return c;
}

add('GET', '/w/:wid/campaigns', 'user', async (c) => {
  await getWs(c.params.wid);
  const list = Object.values(await hgetall(K.camps(c.params.wid))).map(J).filter(Boolean).sort((a, b) => b.createdAt - a.createdAt);
  const st = await pipe(list.map((x) => ['HGETALL', K.stats(x.id)]));
  return { campaigns: list.map((x, i) => Object.assign({}, x, { body: undefined, stats: numStats(core.pairs(st[i])) })) };
});
add('POST', '/w/:wid/campaigns', 'user', async (c) => {
  await getWs(c.params.wid);
  const camp = cleanCampaign(c.body, { id: uid(), status: 'draft', createdAt: Date.now(), createdBy: c.user.name, total: 0 });
  await saveCampaign(c.params.wid, camp);
  return { campaign: camp };
});
add('GET', '/w/:wid/campaigns/:cid', 'user', async (c) => {
  const camp = await getCampaign(c.params.wid, c.params.cid);
  return { campaign: camp, report: await report(camp, c.params.wid, true) };
});
add('PUT', '/w/:wid/campaigns/:cid', 'user', async (c) => {
  const cur = await getCampaign(c.params.wid, c.params.cid);
  if (cur.status !== 'draft') fail(400, 'This campaign has already been sent, so it can no longer be edited. Duplicate it to send a new version.');
  const camp = cleanCampaign(c.body, cur);
  await saveCampaign(c.params.wid, camp);
  return { campaign: camp };
});
add('DELETE', '/w/:wid/campaigns/:cid', 'user', async (c) => {
  const cur = await getCampaign(c.params.wid, c.params.cid);
  if (cur.status === 'sending') fail(400, 'Pause this campaign before deleting it.');
  await pipe([['HDEL', K.camps(c.params.wid), cur.id], ['DEL', K.queue(cur.id), K.log(cur.id), K.stats(cur.id), K.links(cur.id), K.clicks(cur.id), K.clickers(cur.id)]]);
  return { ok: true };
});
add('POST', '/w/:wid/campaigns/:cid/duplicate', 'user', async (c) => {
  const cur = await getCampaign(c.params.wid, c.params.cid);
  const copy = cleanCampaign(Object.assign({}, cur, { name: cur.name + ' (copy)' }), { id: uid(), status: 'draft', createdAt: Date.now(), createdBy: c.user.name, total: 0 });
  await saveCampaign(c.params.wid, copy);
  return { campaign: copy };
});

add('POST', '/w/:wid/audience', 'user', async (c) => {
  await getWs(c.params.wid);
  const channel = c.body.channel === 'sms' ? 'sms' : 'email';
  const aud = cleanAudience(c.body.audience);
  const contacts = await loadContacts(c.params.wid);
  const matched = contacts.filter((x) => tagMatch(x, aud));
  const ok = matched.filter((x) => x.status === 'subscribed' && hasContactFor(x, channel));
  return {
    count: ok.length,
    unsubscribed: matched.filter((x) => x.status !== 'subscribed').length,
    missingContact: matched.filter((x) => x.status === 'subscribed' && !hasContactFor(x, channel)).length,
    sample: ok.slice(0, 5).map((x) => x.name || x.email || x.phone),
  };
});

add('POST', '/w/:wid/preview', 'user', async (c) => {
  const w = await getWs(c.params.wid);
  const camp = cleanCampaign(c.body, {});
  const sample = { name: 'Amina Yusuf', email: 'amina@example.com', phone: '2348012345678' };
  if (camp.channel === 'sms') {
    const text = mail.renderSms({ ws: w, campaign: camp, contact: sample });
    return { text, sms: mail.smsSegments(text) };
  }
  const m = mail.renderEmail({ ws: w, campaign: camp, contact: sample, unsubscribeUrl: '#', linkFn: (u) => u });
  return { subject: m.subject, html: m.html, text: m.text };
});

/* Message building for real sends */
function linkFnFor(appUrl, wid, camp, contactId, linksArr) {
  const slug = core.slug(camp.name);
  return (u) => {
    if (!camp.trackClicks) return u;
    const tagged = mail.addUtm(u, slug, 'email');
    const idx = linksArr.indexOf(tagged);
    if (idx < 0) return tagged;
    return appUrl + '/api/r/' + core.signToken('r', [wid, camp.id, contactId, idx].join('~'));
  };
}
function buildEmail(appUrl, w, camp, contact, linksArr) {
  const unsub = appUrl + '/api/u/' + core.signToken('u', [w.id, contact.id, camp.id].join('~'));
  const m = mail.renderEmail({ ws: w, campaign: camp, contact, unsubscribeUrl: unsub, linkFn: linkFnFor(appUrl, w.id, camp, contact.id, linksArr) });
  return { to: contact.email, toName: contact.name, fromName: w.fromName, fromEmail: w.fromEmail, replyTo: w.replyTo, subject: m.subject, html: m.html, text: m.text, headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
}

add('POST', '/w/:wid/campaigns/:cid/test', 'user', async (c) => {
  const w = await getWs(c.params.wid);
  const camp = await getCampaign(c.params.wid, c.params.cid);
  const to = String(c.body.to || '').trim();
  if (camp.channel === 'sms') {
    if (!mail.smsConfigured()) fail(400, 'SMS is not set up yet. See the setup guide.');
    const phone = core.normPhone(to);
    if (!phone) fail(400, 'Enter a valid phone number to send the test to.');
    const text = mail.renderSms({ ws: w, campaign: camp, contact: { name: c.user.name, phone } });
    try {
      const [out] = await mail.sendSmsMessages([{ to: phone, text }]);
      if (!out.ok) fail(400, out.error || 'The SMS provider rejected the test.');
    } catch (e) { if (e instanceof mail.ProviderDown) fail(400, e.message); throw e; }
    return { ok: true };
  }
  const email = core.cleanEmail(to);
  if (!email) fail(400, 'Enter a valid email address to send the test to.');
  if (!mail.emailConfigured()) fail(400, 'No email provider is set up yet. See the setup guide.');
  if (!w.fromEmail) fail(400, 'Add a "from" email address to this workspace first.');
  if (!camp.subject || !camp.body) fail(400, 'Add a subject and a message before sending a test.');
  const links = mail.collectLinks(camp.body, core.slug(camp.name));
  const msg = buildEmail(c.appUrl, w, camp, { id: 'test', name: c.user.name, email }, camp.trackClicks ? links : []);
  msg.subject = '[TEST] ' + msg.subject;
  try {
    const [out] = await mail.sendEmails([msg]);
    if (!out.ok) fail(400, out.error || 'The email provider rejected the test.');
  } catch (e) { if (e instanceof mail.ProviderDown) fail(400, e.message); throw e; }
  return { ok: true };
});

/* Start sending ------------------------------------------------------- */
add('POST', '/w/:wid/campaigns/:cid/start', 'user', async (c) => {
  const wid = c.params.wid;
  const w = await getWs(wid);
  const camp = await getCampaign(wid, c.params.cid);
  if (camp.status !== 'draft') fail(400, 'This campaign has already been started.');
  if (camp.channel === 'email') {
    if (!camp.subject) fail(400, 'Add a subject line first.');
    if (!camp.body.trim()) fail(400, 'Write the message first.');
    if (!mail.emailConfigured()) fail(400, 'No email provider is set up yet. See the setup guide.');
    if (!w.fromEmail) fail(400, 'Add a "from" email address to this workspace first.');
  } else {
    if (!camp.body.trim()) fail(400, 'Write the message first.');
    if (!mail.smsConfigured()) fail(400, 'SMS is not set up yet. See the setup guide.');
  }
  if (camp.audience.mode === 'tags' && !camp.audience.include.length) fail(400, 'Pick at least one segment, or choose everyone.');
  const recipients = selectAudience(await loadContacts(wid), camp.audience, camp.channel);
  if (!recipients.length) fail(400, 'No one matches this audience. Check your segments.');
  const id = camp.id;
  await pipe([['DEL', K.queue(id), K.log(id), K.stats(id), K.links(id), K.clicks(id), K.clickers(id)]]);
  if (camp.channel === 'email' && camp.trackClicks) {
    const links = mail.collectLinks(camp.body, core.slug(camp.name));
    if (links.length) await r('HSET', K.links(id), ...links.flatMap((u, i) => [i, u]));
  }
  for (const part of chunk(recipients.map((x) => x.id), 500)) await r('RPUSH', K.queue(id), ...part);
  camp.status = 'sending'; camp.total = recipients.length; camp.startedAt = Date.now(); camp.startedBy = c.user.name; camp.pauseReason = '';
  await saveCampaign(wid, camp);
  return { campaign: camp, report: await report(camp, wid, true) };
});

async function report(camp, wid, full) {
  const id = camp.id;
  const [st, remaining] = await Promise.all([hgetall(K.stats(id)), r('LLEN', K.queue(id))]);
  const s = numStats(st);
  const out = { total: camp.total || 0, remaining: Number(remaining) || 0, sent: s.sent, failed: s.failed, skipped: s.skipped, unsubscribed: s.unsub };
  if (!full) return out;
  const [linkH, clkH, clickers, logH] = await Promise.all([
    hgetall(K.links(id)), hgetall(K.clicks(id)), r('SCARD', K.clickers(id)), camp.status === 'draft' ? {} : hgetall(K.log(id)),
  ]);
  const errs = Object.entries(logH).filter(([, v]) => String(v).startsWith('err|')).slice(0, 50);
  let failures = [];
  if (errs.length) {
    const cs = await r('HMGET', K.contacts(wid), ...errs.map(([k]) => k));
    failures = errs.map(([k, v], i) => { const x = J(cs[i]) || {}; return { id: k, error: String(v).slice(4), name: x.name || '', to: x.email || x.phone || '' }; });
  }
  out.uniqueClickers = Number(clickers) || 0;
  out.links = Object.entries(linkH).map(([i, url]) => ({ url, clicks: +clkH[i] || 0 })).sort((a, b) => b.clicks - a.clicks);
  out.failures = failures;
  return out;
}

/* Send the next batch ------------------------------------------------- */
const BATCH = 20;
add('POST', '/w/:wid/campaigns/:cid/batch', 'user', async (c) => {
  const wid = c.params.wid;
  const w = await getWs(wid);
  const camp = await getCampaign(wid, c.params.cid);
  if (camp.status !== 'sending') return { campaign: camp, report: await report(camp, wid), done: camp.status === 'sent' };
  const id = camp.id;
  const popped = await r('LPOP', K.queue(id), BATCH);
  const ids = Array.isArray(popped) ? popped : popped ? [popped] : [];
  if (!ids.length) {
    camp.status = 'sent'; camp.finishedAt = Date.now(); camp.pauseReason = '';
    await saveCampaign(wid, camp);
    return { campaign: camp, report: await report(camp, wid), done: true };
  }
  const contacts = (await r('HMGET', K.contacts(wid), ...ids)).map(J);
  const links = camp.channel === 'email' && camp.trackClicks ? Object.entries(await hgetall(K.links(id))).sort((a, b) => a[0] - b[0]).map((e) => e[1]) : [];
  const todo = [], skipLog = [];
  contacts.forEach((x, i) => {
    if (!x || x.status !== 'subscribed' || !hasContactFor(x, camp.channel)) skipLog.push(ids[i], 'skip|' + (!x ? 'removed' : x.status !== 'subscribed' ? 'unsubscribed' : 'no contact detail'));
    else todo.push(x);
  });
  const cmds = [];
  if (skipLog.length) { cmds.push(['HSET', K.log(id), ...skipLog]); cmds.push(['HINCRBY', K.stats(id), 'skipped', skipLog.length / 2]); }
  let results = [], paused = '';
  if (todo.length) {
    await r('HSET', K.log(id), ...todo.flatMap((x) => [x.id, 'inflight|' + Date.now()]));
    try {
      results = camp.channel === 'sms'
        ? await mail.sendSmsMessages(todo.map((x) => ({ to: x.phone, text: mail.renderSms({ ws: w, campaign: camp, contact: x }) })))
        : await mail.sendEmails(todo.map((x) => buildEmail(c.appUrl, w, camp, x, links)));
    } catch (e) {
      if (!(e instanceof mail.ProviderDown)) throw e;
      paused = e.message;
    }
    if (!paused && todo.length >= 3 && results.every((x) => !x.ok)) paused = results[0].error || 'Every message in this batch was rejected.';
    if (paused) { // keep these people in the queue so nothing is lost
      cmds.push(['LPUSH', K.queue(id), ...todo.map((x) => x.id).reverse()]);
      cmds.push(['HDEL', K.log(id), ...todo.map((x) => x.id)]);
      camp.status = 'paused'; camp.pauseReason = String(paused).slice(0, 300);
    } else {
      const logs = [];
      let okN = 0, failN = 0;
      results.forEach((x, i) => { if (x.ok) { okN++; logs.push(todo[i].id, 'ok|' + (x.id || '')); } else { failN++; logs.push(todo[i].id, 'err|' + String(x.error || 'Rejected').slice(0, 200)); } });
      cmds.push(['HSET', K.log(id), ...logs]);
      if (okN) cmds.push(['HINCRBY', K.stats(id), 'sent', okN]);
      if (failN) cmds.push(['HINCRBY', K.stats(id), 'failed', failN]);
    }
  }
  if (cmds.length) await pipe(cmds);
  if (paused) await saveCampaign(wid, camp);
  return { campaign: camp, report: await report(camp, wid), paused: paused || '' };
});

add('POST', '/w/:wid/campaigns/:cid/pause', 'user', async (c) => {
  const camp = await getCampaign(c.params.wid, c.params.cid);
  if (camp.status === 'sending') { camp.status = 'paused'; camp.pauseReason = 'Paused by ' + c.user.name; await saveCampaign(c.params.wid, camp); }
  return { campaign: camp, report: await report(camp, c.params.wid, true) };
});
add('POST', '/w/:wid/campaigns/:cid/resume', 'user', async (c) => {
  const camp = await getCampaign(c.params.wid, c.params.cid);
  if (camp.status === 'paused') { camp.status = 'sending'; camp.pauseReason = ''; await saveCampaign(c.params.wid, camp); }
  return { campaign: camp, report: await report(camp, c.params.wid, true) };
});
add('POST', '/w/:wid/campaigns/:cid/retry', 'user', async (c) => {
  const camp = await getCampaign(c.params.wid, c.params.cid);
  if (camp.status === 'draft') fail(400, 'This campaign has not been sent yet.');
  const id = camp.id;
  const log = await hgetall(K.log(id));
  const retry = Object.entries(log).filter(([, v]) => String(v).startsWith('err|') || (String(v).startsWith('inflight|') && Date.now() - Number(String(v).slice(9)) > 300000)).map(([k]) => k);
  if (!retry.length) fail(400, 'There is nothing to retry.');
  for (const part of chunk(retry, 500)) { await r('RPUSH', K.queue(id), ...part); await r('HDEL', K.log(id), ...part); }
  const errCount = Object.values(log).filter((v) => String(v).startsWith('err|')).length;
  if (errCount) await r('HINCRBY', K.stats(id), 'failed', -errCount);
  camp.status = 'sending'; camp.finishedAt = null; camp.pauseReason = '';
  await saveCampaign(c.params.wid, camp);
  return { campaign: camp, report: await report(camp, c.params.wid, true) };
});

/* ------------------------------------------------------------------ */
/* Public: unsubscribe and click tracking                              */
/* ------------------------------------------------------------------ */
function readPair(purpose, token) {
  const raw = core.readToken(purpose, token);
  return raw ? raw.split('~') : null;
}
add('GET', '/u/:token', 'public', async (c) => {
  const t = readPair('u', c.params.token);
  if (!t) return page('Link not valid', '<h1>This link is not valid</h1><p>It may have been copied incorrectly. Use the unsubscribe link in the email you received.</p>', 400);
  const w = J(await r('HGET', K.ws, t[0]));
  return page('Unsubscribe', `<h1>Unsubscribe</h1><p>Stop receiving emails from ${mail.esc(w ? w.name : 'this sender')}?</p><form method="post" action="/api/u/${mail.esc(c.params.token)}"><button type="submit">Yes, unsubscribe me</button></form>`);
});
add('POST', '/u/:token', 'public', async (c) => {
  const t = readPair('u', c.params.token);
  if (!t) return page('Link not valid', '<h1>This link is not valid</h1><p>Use the unsubscribe link in the email you received.</p>', 400);
  const [wid, contactId, campId] = t;
  if (contactId !== 'test') {
    const x = J(await r('HGET', K.contacts(wid), contactId));
    if (x && x.status === 'subscribed') {
      x.status = 'unsubscribed'; x.unsubscribedAt = Date.now();
      await r('HSET', K.contacts(wid), contactId, JSON.stringify(x));
      if (campId && campId !== 'undefined') await r('HINCRBY', K.stats(campId), 'unsub', 1);
    }
  }
  return page('Unsubscribed', '<h1>You are unsubscribed</h1><p>You will not receive any more emails from this sender.</p>');
});
add('GET', '/r/:token', 'public', async (c) => {
  const t = readPair('r', c.params.token);
  if (!t) return page('Link not valid', '<h1>This link is not valid</h1>', 400);
  const [, campId, contactId, idx] = t;
  const url = await r('HGET', K.links(campId), idx);
  if (!url || !mail.isWebUrl(url)) return page('Link not found', '<h1>This link is no longer available</h1>', 404);
  const cmds = [['HINCRBY', K.clicks(campId), idx, 1]];
  if (contactId !== 'test') cmds.push(['SADD', K.clickers(campId), contactId]);
  await pipe(cmds).catch(() => {});
  return { __raw: true, status: 302, headers: { Location: url, 'Cache-Control': 'no-store' }, body: '' };
});
