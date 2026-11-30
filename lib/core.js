'use strict';
/**
 * Core helpers: database (Upstash Redis over HTTPS), sessions, passwords, small utilities.
 * No npm packages needed.
 */
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

/* ------------------------------------------------------------------ */
/* Database                                                            */
/* ------------------------------------------------------------------ */
const dbUrl = () => (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').replace(/\/+$/, '');
const dbToken = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
const dbConfigured = () => !!(dbUrl() && dbToken());

async function dbFetch(path, payload) {
  if (!dbConfigured()) {
    fail(500, 'The database is not connected yet. In Vercel, open Storage, add Upstash Redis to this project, then redeploy.');
  }
  let res;
  try {
    res = await fetch(dbUrl() + path, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + dbToken(), 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    fail(502, 'Could not reach the database. Please try again.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || data == null) {
    throw new Error('Database error ' + res.status + (data && data.error ? ': ' + data.error : ''));
  }
  return data;
}

/** Run one command, e.g. r('HGET', key, field) */
async function r(...args) {
  const d = await dbFetch('', args.map(String));
  if (d && d.error) throw new Error('Database: ' + d.error);
  return d.result;
}

/** Run many commands in one round trip. Returns the results in order. */
async function pipe(cmds) {
  const out = [];
  for (let i = 0; i < cmds.length; i += 200) {
    const part = cmds.slice(i, i + 200).map((c) => c.map(String));
    const d = await dbFetch('/pipeline', part);
    for (const item of d) {
      if (item && item.error) throw new Error('Database: ' + item.error);
      out.push(item ? item.result : null);
    }
  }
  return out;
}

const pairs = (a) => {
  if (!a) return {};
  if (!Array.isArray(a)) return a;
  const o = {};
  for (let i = 0; i < a.length; i += 2) o[a[i]] = a[i + 1];
  return o;
};
const hgetall = async (key) => pairs(await r('HGETALL', key));
const J = (s) => { try { return s == null ? null : JSON.parse(s); } catch (e) { return null; } };
const chunk = (arr, n) => { const o = []; for (let i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o; };

const K = {
  users: 'ch:users',
  ws: 'ch:ws',
  contacts: (w) => `ch:w:${w}:c`,
  emailIdx: (w) => `ch:w:${w}:ie`,
  phoneIdx: (w) => `ch:w:${w}:ip`,
  camps: (w) => `ch:w:${w}:camps`,
  queue: (c) => `ch:c:${c}:q`,
  log: (c) => `ch:c:${c}:log`,
  stats: (c) => `ch:c:${c}:st`,
  links: (c) => `ch:c:${c}:links`,
  clicks: (c) => `ch:c:${c}:clk`,
  clickers: (c) => `ch:c:${c}:clkr`,
};

/* ------------------------------------------------------------------ */
/* Tokens, sessions, passwords                                         */
/* ------------------------------------------------------------------ */
function secret() {
  const s = process.env.SESSION_SECRET || '';
  if (s.length < 16) fail(500, 'SESSION_SECRET is missing. In Vercel, add an Environment Variable named SESSION_SECRET with a long random value, then redeploy.');
  return s;
}
const hmac = (purpose, data) => crypto.createHmac('sha256', secret() + '|' + purpose).update(data).digest('base64url');
function signToken(purpose, data) {
  const p = Buffer.from(String(data)).toString('base64url');
  return p + '.' + hmac(purpose, p).slice(0, 27);
}
function readToken(purpose, token) {
  const [p, sig] = String(token || '').split('.');
  if (!p || !sig) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(hmac(purpose, p).slice(0, 27));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { return Buffer.from(p, 'base64url').toString('utf8'); } catch (e) { return null; }
}
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, 64);
  return salt.toString('hex') + '$' + key.toString('hex');
}
async function verifyPassword(pw, stored) {
  const [saltHex, keyHex] = String(stored || '').split('$');
  if (!saltHex || !keyHex) return false;
  const key = await scrypt(pw, Buffer.from(saltHex, 'hex'), 64);
  const want = Buffer.from(keyHex, 'hex');
  return key.length === want.length && crypto.timingSafeEqual(key, want);
}

const getUser = async (email) => J(await r('HGET', K.users, String(email || '').toLowerCase()));
async function saveUser(u) { await r('HSET', K.users, u.email, JSON.stringify(u)); return u; }
async function createUser({ email, name, role, password }) {
  const u = { email: email.toLowerCase(), name, role, pw: await hashPassword(password), createdAt: Date.now() };
  return saveUser(u);
}
const publicUser = (u) => ({ email: u.email, name: u.name, role: u.role });

async function rateLimit(key, max, windowSec) {
  const n = Number(await r('INCR', key));
  if (n === 1) await r('EXPIRE', key, windowSec);
  if (n > max) fail(429, 'Too many attempts. Please wait a few minutes and try again.');
}

/* ------------------------------------------------------------------ */
/* Small utilities                                                     */
/* ------------------------------------------------------------------ */
const uid = () => Date.now().toString(36) + crypto.randomBytes(5).toString('hex');
const EMAIL_RE = /^[^\s@<>()\[\]\\,;:"]+@[^\s@<>()\[\]\\,;:"]+\.[a-z]{2,}$/i;
const cleanEmail = (s) => { const e = String(s || '').trim().toLowerCase(); return EMAIL_RE.test(e) && e.length <= 160 ? e : ''; };
function normPhone(raw) {
  let d = String(raw || '').replace(/[^\d]/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d[0] === '0') d = '234' + d.slice(1);
  else if (d.length === 10 && /^[789]/.test(d)) d = '234' + d;
  return d.length >= 8 && d.length <= 15 ? d : '';
}
const normTag = (t) => String(t || '').trim().toLowerCase().replace(/[^a-z0-9\-_ ]/g, '').replace(/\s+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
const cleanTags = (arr) => [...new Set((Array.isArray(arr) ? arr : String(arr || '').split(',')).map(normTag).filter(Boolean))].slice(0, 30);
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'campaign';
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

module.exports = {
  HttpError, fail, r, pipe, hgetall, J, chunk, K, pairs, dbConfigured,
  signToken, readToken, safeEqual, hashPassword, verifyPassword,
  getUser, saveUser, createUser, publicUser, rateLimit,
  uid, cleanEmail, normPhone, normTag, cleanTags, slug, str, EMAIL_RE,
};
