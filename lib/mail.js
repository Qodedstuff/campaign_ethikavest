'use strict';
/**
 * Message engine: merge fields, the branded email template, click-tracking links,
 * and the email / SMS providers (Resend, Amazon SES, Brevo, Termii).
 */
const crypto = require('crypto');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ */
/* Merge fields                                                        */
/* ------------------------------------------------------------------ */
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const lastName = (n) => String(n || '').trim().split(/\s+/).slice(1).join(' ');

function varsFor(contact, ws, extra) {
  return Object.assign({
    first_name: firstName(contact.name), last_name: lastName(contact.name), name: contact.name || '',
    email: contact.email || '', phone: contact.phone || '', workspace: ws.name || '',
  }, extra || {});
}
/** {{first_name}} or {{first_name|there}} (fallback used when the value is empty) */
function mergeText(tpl, vars, escapeValues) {
  return String(tpl == null ? '' : tpl).replace(/\{\{\s*([a-z_]+)\s*(?:\|([^}]*))?\}\}/gi, (m, k, fb) => {
    const v = vars[String(k).toLowerCase()];
    const val = v != null && String(v).trim() !== '' ? String(v) : fb != null ? fb.trim() : '';
    return escapeValues ? esc(val) : val;
  });
}

/* ------------------------------------------------------------------ */
/* Links                                                               */
/* ------------------------------------------------------------------ */
const isWebUrl = (u) => /^https?:\/\/[^\s"'<>]+$/i.test(u);
function addUtm(url, campaignSlug, medium) {
  try {
    const u = new URL(url);
    if (!u.searchParams.has('utm_source')) {
      u.searchParams.set('utm_source', 'campaign-hub');
      u.searchParams.set('utm_medium', medium || 'email');
      u.searchParams.set('utm_campaign', campaignSlug);
    }
    return u.toString();
  } catch (e) { return url; }
}

/* ------------------------------------------------------------------ */
/* Body (simple formatting) -> HTML / text                             */
/* ------------------------------------------------------------------ */
function readableOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5 ? '#10201a' : '#ffffff';
}

function inline(line, linkFn, color) {
  let t = esc(line);
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+|tel:[^\s)]+|\{\{\s*unsubscribe_url\s*\}\})\)/gi, (m, label, url) => {
    const raw = url.replace(/&amp;/g, '&');
    const href = isWebUrl(raw) ? linkFn(raw) : raw;
    return `<a href="${esc(href)}" style="color:${color};text-decoration:underline;">${label}</a>`;
  });
  return t.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

function bodyToHtml(body, { linkFn, color }) {
  const blocks = String(body || '').replace(/\r\n?/g, '\n').trim().split(/\n{2,}/);
  const btnText = readableOn(color);
  return blocks.map((raw) => {
    const b = raw.trim();
    if (!b) return '';
    let m = b.match(/^\[\[\s*([^|\]]+?)\s*\|\s*(\S+?)\s*\]\]$/);
    if (m) {
      if (!isWebUrl(m[2])) return `<p style="margin:0 0 16px;">${esc(m[1])}</p>`;
      const href = linkFn(m[2]);
      return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 24px;"><tr><td style="background:${color};border-radius:8px;"><a href="${esc(href)}" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:${btnText};text-decoration:none;">${esc(m[1])}</a></td></tr></table>`;
    }
    m = b.match(/^(#{1,2})\s+(.+)$/);
    if (m && !b.includes('\n')) {
      const size = m[1].length === 1 ? 24 : 19;
      return `<h2 style="margin:6px 0 14px;font-family:Arial,Helvetica,sans-serif;font-size:${size}px;line-height:1.3;color:#10201a;">${inline(m[2], linkFn, color)}</h2>`;
    }
    // paragraphs, bullet lists and numbered lists can follow each other without blank lines
    const out = [];
    let buf = [], mode = '';
    const kindOf = (l) => (/^\s*[-•*]\s+/.test(l) ? 'ul' : /^\s*\d+[.)]\s+/.test(l) ? 'ol' : 'p');
    const flush = (next) => {
      if (!buf.length) return;
      const items = buf.map((l) => inline(l, linkFn, color));
      if (mode === 'p') out.push(`<p style="margin:0 0 ${next ? 8 : 16}px;">${items.join('<br>')}</p>`);
      else out.push(`<${mode} style="margin:0 0 18px;padding-left:22px;">${items.map((i) => `<li style="margin:0 0 6px;">${i}</li>`).join('')}</${mode}>`);
      buf = [];
    };
    for (const l of b.split('\n')) {
      const k = kindOf(l);
      if (k !== mode) { flush(k !== 'p'); mode = k; }
      buf.push(k === 'ul' ? l.replace(/^\s*[-•*]\s+/, '') : k === 'ol' ? l.replace(/^\s*\d+[.)]\s+/, '') : l);
    }
    flush(false);
    return out.join('\n');
  }).join('\n');
}

function bodyToText(body, linkFn) {
  const fix = (u) => (isWebUrl(u) ? linkFn(u) : u);
  return String(body || '').replace(/\r\n?/g, '\n')
    .replace(/\[\[\s*([^|\]]+?)\s*\|\s*(\S+?)\s*\]\]/g, (m, l, u) => `${l}: ${fix(u)}`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, l, u) => `${l} (${fix(u)})`)
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^#{1,2}\s+/gm, '')
    .replace(/^\s*[-•*]\s+/gm, '• ');
}

/** Every web link in a body (UTM-tagged, de-duplicated, in order). Used for click reports. */
function collectLinks(body, campaignSlug) {
  const found = [];
  const fn = (u) => { const t = addUtm(u, campaignSlug, 'email'); if (!found.includes(t)) found.push(t); return t; };
  bodyToHtml(body, { linkFn: fn, color: '#000000' });
  return found;
}

/* ------------------------------------------------------------------ */
/* Email template                                                      */
/* ------------------------------------------------------------------ */
function shell({ ws, preheader, content, footer }) {
  const c = /^#[0-9a-f]{6}$/i.test(ws.brandColor || '') ? ws.brandColor : '#0d5f47';
  const on = readableOn(c);
  const head = ws.logoUrl && isWebUrl(ws.logoUrl)
    ? `<img src="${esc(ws.logoUrl)}" alt="${esc(ws.name)}" height="34" style="display:block;height:34px;max-width:240px;border:0;">`
    : `<span style="font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:bold;letter-spacing:.2px;color:${on};">${esc(ws.name)}</span>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(ws.name)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f3;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(preheader)}${'&nbsp;&zwnj;'.repeat(24)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f3;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #dde7e2;">
<tr><td style="background:${c};padding:22px 28px;">${head}</td></tr>
<tr><td style="padding:30px 28px 10px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#1b2a24;">
${content}
</td></tr>
<tr><td style="padding:20px 28px 28px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#6b7b74;border-top:1px solid #e6eeea;">
${footer}
</td></tr></table></td></tr></table></body></html>`;
}

/**
 * Build one email.
 * linkFn: (rawUrl) => href  (identity for previews, tracking links for real sends)
 */
function renderEmail({ ws, campaign, contact, unsubscribeUrl, linkFn }) {
  const vars = varsFor(contact, ws, { unsubscribe_url: unsubscribeUrl });
  const color = /^#[0-9a-f]{6}$/i.test(ws.brandColor || '') ? ws.brandColor : '#0d5f47';
  const fn = linkFn || ((u) => u);
  const bodyHtml = mergeText(bodyToHtml(campaign.body, { linkFn: fn, color }), vars, true);
  const legal = ws.footer ? `<div style="margin:0 0 8px;">${esc(ws.footer).replace(/\n/g, '<br>')}</div>` : '';
  const footer = `${legal}<div>You are receiving this email because you are a contact of ${esc(ws.name)}. <a href="${esc(unsubscribeUrl)}" style="color:#6b7b74;text-decoration:underline;">Unsubscribe</a></div>`;
  const subject = mergeText(campaign.subject, vars, false).replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
  const preheader = mergeText(campaign.preheader || '', vars, false).replace(/[\r\n]+/g, ' ').trim();
  const text = mergeText(bodyToText(campaign.body, fn), vars, false) +
    `\n\n--\n${ws.footer ? ws.footer + '\n' : ''}You are receiving this email because you are a contact of ${ws.name}.\nUnsubscribe: ${unsubscribeUrl}\n`;
  return { subject, html: shell({ ws, preheader, content: bodyHtml, footer }), text };
}

function renderSms({ ws, campaign, contact }) {
  return mergeText(campaign.body, varsFor(contact, ws), false).replace(/\r\n?/g, '\n').trim();
}
function smsSegments(text) {
  const t = String(text || '');
  const gsm = /^[\x0A\x0D\x20-\x7E£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¤¡ÄÖÑÜ§¿äöñüà€]*$/.test(t);
  const len = t.length;
  if (!len) return { length: 0, segments: 0, unicode: !gsm };
  return gsm ? { length: len, segments: len <= 160 ? 1 : Math.ceil(len / 153), unicode: false }
    : { length: len, segments: len <= 70 ? 1 : Math.ceil(len / 67), unicode: true };
}

/* ------------------------------------------------------------------ */
/* Providers                                                           */
/* ------------------------------------------------------------------ */
class ProviderDown extends Error {} // whole request failed (bad key, unverified domain, rate limit, outage): pause and keep the queue

function emailProviderName() {
  const p = String(process.env.EMAIL_PROVIDER || '').toLowerCase();
  if (p) return p;
  if (process.env.RESEND_API_KEY) return 'resend';
  if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) return 'ses';
  if (process.env.BREVO_API_KEY) return 'brevo';
  return '';
}
function emailConfigured() {
  switch (emailProviderName()) {
    case 'resend': return !!process.env.RESEND_API_KEY;
    case 'brevo': return !!process.env.BREVO_API_KEY;
    case 'ses': return !!(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
    default: return false;
  }
}
const smsConfigured = () => !!(process.env.TERMII_API_KEY && process.env.TERMII_SENDER_ID);

async function httpJson(url, { method = 'POST', headers = {}, body, timeout = 20000 }) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(url, { method, headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), signal: ctl.signal });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch (e) { /* not json */ }
    return { ok: res.ok, status: res.status, json, text };
  } catch (e) {
    throw new ProviderDown('Could not reach the provider: ' + (e.name === 'AbortError' ? 'timed out' : e.message));
  } finally { clearTimeout(t); }
}
const apiMessage = (res) => {
  const j = res.json || {};
  return String(j.message || (j.error && (j.error.message || j.error)) || j.Message || j.errors && JSON.stringify(j.errors) || res.text || ('HTTP ' + res.status)).slice(0, 300);
};
const isWholeRequestError = (s) => s === 401 || s === 403 || s === 429 || s >= 500;

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

const fromHeader = (name, email) => `"${String(name || '').replace(/["\r\n]/g, '')}" <${email}>`;

/* ---- Resend ---- */
async function sendResend(items) {
  const base = process.env.RESEND_BASE || 'https://api.resend.com';
  const auth = { Authorization: 'Bearer ' + process.env.RESEND_API_KEY };
  const mk = (m) => ({ from: fromHeader(m.fromName, m.fromEmail), to: [m.to], subject: m.subject, html: m.html, text: m.text, reply_to: m.replyTo || undefined, headers: m.headers });
  const res = await httpJson(base + '/emails/batch', { headers: auth, body: items.map(mk) });
  if (res.ok) { const d = (res.json && res.json.data) || []; return items.map((_, i) => ({ ok: true, id: (d[i] && d[i].id) || '' })); }
  if (isWholeRequestError(res.status)) throw new ProviderDown(apiMessage(res));
  const out = []; // a bad address can reject the whole batch, so send one by one to isolate it
  for (const m of items) {
    const one = await httpJson(base + '/emails', { headers: auth, body: mk(m) });
    if (one.ok) out.push({ ok: true, id: (one.json && one.json.id) || '' });
    else if (isWholeRequestError(one.status)) throw new ProviderDown(apiMessage(one));
    else out.push({ ok: false, error: apiMessage(one) });
    await sleep(520);
  }
  return out;
}

/* ---- Brevo ---- */
async function sendBrevo(items) {
  const base = process.env.BREVO_BASE || 'https://api.brevo.com';
  return pool(items, 5, async (m) => {
    const res = await httpJson(base + '/v3/smtp/email', {
      headers: { 'api-key': process.env.BREVO_API_KEY, accept: 'application/json' },
      body: { sender: { name: m.fromName, email: m.fromEmail }, to: [{ email: m.to, name: m.toName || undefined }], subject: m.subject, htmlContent: m.html, textContent: m.text, replyTo: m.replyTo ? { email: m.replyTo } : undefined, headers: m.headers },
    });
    if (res.ok) return { ok: true, id: (res.json && res.json.messageId) || '' };
    if (isWholeRequestError(res.status)) throw new ProviderDown(apiMessage(res));
    return { ok: false, error: apiMessage(res) };
  });
}

/* ---- Amazon SES (v2 API, Signature Version 4) ---- */
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hm = (k, s) => crypto.createHmac('sha256', k).update(s).digest();
function sigv4({ method, host, path, query = '', headers, payload = '', region, service, accessKey, secretKey, sessionToken, amzDate }) {
  const h = Object.assign({}, headers, { host, 'x-amz-date': amzDate });
  if (sessionToken) h['x-amz-security-token'] = sessionToken;
  const names = Object.keys(h).map((k) => k.toLowerCase()).sort();
  const val = (n) => String(h[Object.keys(h).find((k) => k.toLowerCase() === n)]).trim().replace(/\s+/g, ' ');
  const canonHeaders = names.map((n) => `${n}:${val(n)}\n`).join('');
  const signed = names.join(';');
  const canonical = [method, path, query, canonHeaders, signed, sha256(payload)].join('\n');
  const date = amzDate.slice(0, 8);
  const scope = `${date}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const key = hm(hm(hm(hm('AWS4' + secretKey, date), region), service), 'aws4_request');
  const signature = crypto.createHmac('sha256', key).update(toSign).digest('hex');
  return { authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signed}, Signature=${signature}`, signature, headers: h };
}
async function sendSes(items) {
  const region = process.env.AWS_REGION || 'us-east-1';
  const endpoint = process.env.SES_ENDPOINT || `https://email.${region}.amazonaws.com`;
  const u = new URL(endpoint);
  const path = '/v2/email/outbound-emails';
  return pool(items, 4, async (m) => {
    const payload = JSON.stringify({
      FromEmailAddress: fromHeader(m.fromName, m.fromEmail),
      Destination: { ToAddresses: [m.to] },
      ReplyToAddresses: m.replyTo ? [m.replyTo] : undefined,
      Content: { Simple: {
        Subject: { Data: m.subject, Charset: 'UTF-8' },
        Body: { Html: { Data: m.html, Charset: 'UTF-8' }, Text: { Data: m.text, Charset: 'UTF-8' } },
        Headers: Object.entries(m.headers || {}).map(([Name, Value]) => ({ Name, Value })),
      } },
    });
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const s = sigv4({ method: 'POST', host: u.host, path, headers: { 'content-type': 'application/json' }, payload, region, service: 'ses', accessKey: process.env.AWS_ACCESS_KEY_ID, secretKey: process.env.AWS_SECRET_ACCESS_KEY, sessionToken: process.env.AWS_SESSION_TOKEN, amzDate });
    const hdr = { Authorization: s.authorization, 'X-Amz-Date': amzDate };
    if (process.env.AWS_SESSION_TOKEN) hdr['X-Amz-Security-Token'] = process.env.AWS_SESSION_TOKEN;
    const res = await httpJson(endpoint + path, { headers: hdr, body: payload });
    if (res.ok) return { ok: true, id: (res.json && res.json.MessageId) || '' };
    if (res.status === 403 || res.status === 401 || res.status === 429 || res.status >= 500) throw new ProviderDown(apiMessage(res));
    return { ok: false, error: apiMessage(res) };
  });
}

/** items: [{to,toName,fromName,fromEmail,replyTo,subject,html,text,headers}] -> [{ok,id|error}] */
async function sendEmails(items) {
  switch (emailProviderName()) {
    case 'resend': return sendResend(items);
    case 'brevo': return sendBrevo(items);
    case 'ses': return sendSes(items);
    default: throw new ProviderDown('No email provider is set up yet. Add its API key in Vercel and redeploy.');
  }
}

/* ---- Termii SMS ---- */
async function sendSmsMessages(items) { // items: [{to, text}]
  const base = (process.env.TERMII_BASE_URL || 'https://api.ng.termii.com').replace(/\/+$/, '');
  return pool(items, 5, async (m) => {
    const res = await httpJson(base + '/api/sms/send', { body: { api_key: process.env.TERMII_API_KEY, to: m.to, from: process.env.TERMII_SENDER_ID, sms: m.text, type: 'plain', channel: process.env.TERMII_CHANNEL || 'generic' } });
    if (res.ok && res.json && (res.json.code === 'ok' || res.json.message_id)) return { ok: true, id: res.json.message_id || '' };
    if (res.status === 401 || res.status === 403 || res.status === 429 || res.status >= 500) throw new ProviderDown(apiMessage(res));
    return { ok: false, error: apiMessage(res) };
  });
}

function providerStatus() {
  const name = emailProviderName();
  return {
    email: { provider: name || null, configured: emailConfigured() },
    sms: { provider: 'termii', configured: smsConfigured() },
  };
}

module.exports = {
  esc, mergeText, varsFor, firstName, addUtm, isWebUrl, collectLinks, renderEmail, renderSms, smsSegments,
  sendEmails, sendSmsMessages, providerStatus, emailConfigured, smsConfigured, ProviderDown, sigv4, readableOn,
};
