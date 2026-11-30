/* Campaign Hub: the whole interface in one file. No build step. */
(() => {
'use strict';

/* ================================================================== */
/* Helpers                                                             */
/* ================================================================== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n || 0).toLocaleString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const store = {
  get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
};
const when = (ms) => (ms ? new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const EMAIL_RE = /^[^\s@<>()\[\]\\,;:"]+@[^\s@<>()\[\]\\,;:"]+\.[a-z]{2,}$/i;
const sampleMerge = (t) => String(t || '').replace(/\{\{\s*([a-z_]+)\s*(?:\|([^}]*))?\}\}/gi, (m, k, fb) => {
  const v = { first_name: 'Amina', last_name: 'Yusuf', name: 'Amina Yusuf', email: 'amina@example.com', phone: '0801 234 5678', workspace: (curWs() || {}).name || '' }[k.toLowerCase()];
  return v != null ? v : (fb || '').trim();
});
const showPhone = (p) => (/^234\d{10}$/.test(p || '') ? '0' + p.slice(3) : (p || ''));
const plural = (n, a, b) => `${fmt(n)} ${n === 1 ? a : (b || a + 's')}`;

const ICONS = {
  home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9.5" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  sms: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  check: '<path d="M20 6L9 17l-5-5"/>', x: '<path d="M18 6L6 18M6 6l12 12"/>',
  alert: '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>', pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>', play: '<path d="M5 3l14 9-14 9z"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/>', logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>', retry: '<path d="M1 4v6h6"/><path d="M3.5 15a9 9 0 1 0 2.1-9.4L1 10"/>',
  bold: '<path d="M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6z"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  head: '<path d="M6 4v16M18 4v16M6 12h12"/>', btn: '<rect x="3" y="8" width="18" height="8" rx="4"/>',
};
const icon = (n, s = 20) => `<svg class="i" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ================================================================== */
/* State, API, UI primitives                                           */
/* ================================================================== */
const S = { user: null, workspaces: [], wsId: store.get('ch_ws'), providers: { email: {}, sms: {} }, appUrl: '' };
const curWs = () => S.workspaces.find((w) => w.id === S.wsId) || S.workspaces[0] || null;
const isAdmin = () => S.user && S.user.role === 'admin';

async function api(path, opt = {}) {
  const res = await fetch('/api' + path, {
    method: opt.method || 'GET', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'campaign-hub' },
    body: opt.body ? JSON.stringify(opt.body) : undefined,
  });
  if (opt.raw) return res;
  const j = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') { S.user = null; showLogin(); throw new Error(j.error || 'Please sign in.'); }
  if (!res.ok) throw new Error(j.error || 'Something went wrong. Please try again.');
  return j;
}

function toast(msg, bad) {
  const box = $('#toasts');
  while (box.children.length >= 2) box.firstChild.remove();
  const el = document.createElement('div');
  el.className = 'toast' + (bad ? ' bad' : '');
  el.innerHTML = `${icon(bad ? 'alert' : 'check', 18)}<span>${esc(msg)}</span>`;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), bad ? 6500 : 2800);
}
const fail = (e) => { console.error(e); toast(e.message || String(e), true); };

function openModal({ title, body, actions = [], wide, onMount }) {
  const m = $('#modal');
  m.innerHTML = `<div class="ov" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="dlg ${wide ? 'wide' : ''}"><h2>${esc(title)}</h2><div class="mb">${body}</div>
    <div class="foot">${actions.map((a, i) => `<button class="btn ${a.cls || ''}" data-mi="${i}">${esc(a.label)}</button>`).join('')}</div></div></div>`;
  const ov = $('.ov', m);
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) closeModal(); });
  $$('[data-mi]', m).forEach((b) => b.addEventListener('click', async () => {
    const a = actions[+b.dataset.mi];
    if (!a.onClick) return closeModal();
    b.disabled = true;
    try { const keep = await a.onClick(m); if (!keep) closeModal(); } catch (e) { fail(e); b.disabled = false; }
  }));
  const first = $('input:not([type=checkbox]),textarea,select', m); if (first && !('ontouchstart' in window)) first.focus();
  if (onMount) onMount(m);
}
const closeModal = () => { $('#modal').innerHTML = ''; };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
function confirmBox(title, msg, label, danger) {
  return new Promise((resolve) => openModal({
    title, body: `<p>${msg}</p>`,
    actions: [{ label: 'Cancel', onClick: () => { resolve(false); } }, { label, cls: danger ? 'danger solid' : 'primary', onClick: () => { resolve(true); } }],
  }));
}

const view = (html, title) => { $('#view').innerHTML = html; window.scrollTo(0, 0); document.title = (title ? title + ' – ' : '') + 'Campaign Hub'; };
const skeleton = () => view('<div class="skel"></div><div class="skel"></div>');
const head = (title, sub, actions) => `<div class="head"><div><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;

/* ================================================================== */
/* Templates                                                           */
/* ================================================================== */
const LINK = 'https://example.com/replace-me';
const TEMPLATES = [
  { id: 'kyc', ch: 'email', quick: true, tag: 'kyc-pending', name: 'Finish your verification (KYC)', desc: 'For customers who signed up but have not completed KYC',
    subject: '{{first_name|Hello}}, your account is one step from ready', preheader: 'Finish your identity verification in about five minutes.',
    body: `Hello {{first_name|there}},\n\nThank you for signing up with {{workspace}}. Your account is almost ready. We just need you to finish your identity verification (KYC) before you can continue.\n\nIt takes about five minutes. Have these ready:\n- Your BVN\n- A valid government-issued ID\n- A clear selfie\n\n[[Finish my verification | ${LINK}]]\n\nStuck on a step? Reply to this email and our team will help you.\n\nWarm regards,\nThe {{workspace}} team` },
  { id: 'funded', ch: 'email', quick: true, tag: 'funded-not-trading', name: 'Funded, but not investing yet', desc: 'For customers who funded their account and have not started',
    subject: '{{first_name|Hello}}, your account is funded. Here is your next step', preheader: 'Choose where to put your funds in three quick steps.',
    body: `Hello {{first_name|there}},\n\nYour {{workspace}} account is funded and ready. The next step is choosing where to put it.\n\nHere is how to start:\n1. Open the app and go to [REPLACE: tab name]\n2. Pick [REPLACE: product or plan]\n3. Enter your amount and confirm\n\n[[Make my first investment | ${LINK}]]\n\nEvery investment carries risk, so please read the product details before you decide. Questions? Reply to this email and we will walk you through it.\n\nWarm regards,\nThe {{workspace}} team` },
  { id: 'product', ch: 'email', quick: true, tag: '', name: 'New product announcement', desc: 'Tell everyone about something new that is now live',
    subject: 'New on {{workspace}}: [REPLACE: product name]', preheader: 'Here is what it is and how to get started.',
    body: `Hello {{first_name|there}},\n\nWe have something new for you: [REPLACE: product name].\n\n## What it is\n[REPLACE: two plain-language sentences about the product]\n\nWhy it matters to you:\n- [REPLACE: benefit 1]\n- [REPLACE: benefit 2]\n- [REPLACE: benefit 3]\n\n[[See the details | ${LINK}]]\n\nPlease read the full terms and risks before you decide.\n\nWarm regards,\nThe {{workspace}} team` },
  { id: 'welcome', ch: 'email', quick: true, tag: 'prospect', name: 'Welcome new prospects', desc: 'A first introduction for people who showed interest',
    subject: 'Welcome to {{workspace}}, {{first_name|friend}}', preheader: 'A short introduction and how to get started.',
    body: `Hello {{first_name|there}},\n\nThank you for your interest in {{workspace}}. In short: [REPLACE: one sentence on what the company does].\n\nWhat you can do with us:\n- [REPLACE: point 1]\n- [REPLACE: point 2]\n- [REPLACE: point 3]\n\n[[Create my account | ${LINK}]]\n\nHave a question first? Reply to this email. A real person will answer.\n\nWarm regards,\nThe {{workspace}} team` },
  { id: 'winback', ch: 'email', tag: 'inactive', name: 'We miss you', desc: 'A friendly nudge for customers who went quiet',
    subject: '{{first_name|Hello}}, it has been a while', preheader: 'Here is what is new since you last visited.',
    body: `Hello {{first_name|there}},\n\nIt has been a while since we saw you on {{workspace}}, and a lot has changed.\n\nSince your last visit:\n- [REPLACE: update 1]\n- [REPLACE: update 2]\n\n[[Take a look | ${LINK}]]\n\nIf something stopped you from continuing, reply and tell us. We read every message.\n\nWarm regards,\nThe {{workspace}} team` },
  { id: 'event', ch: 'email', tag: '', name: 'Event invitation', desc: 'Invite contacts to an event or webinar',
    subject: 'You are invited: [REPLACE: event name]', preheader: '[REPLACE: date and place]',
    body: `Hello {{first_name|there}},\n\nYou are invited to [REPLACE: event name].\n\n**Date:** [REPLACE: date and time]\n**Place:** [REPLACE: venue or link]\n\n[REPLACE: one or two sentences on what will happen and who will speak]\n\n[[Reserve my seat | ${LINK}]]\n\nWe hope to see you there.\n\nWarm regards,\nThe {{workspace}} team` },
  { id: 'sms-kyc', ch: 'sms', quick: false, tag: 'kyc-pending', name: 'KYC reminder (text)', desc: 'Short nudge to finish verification',
    body: `Hi {{first_name|there}}, finish your {{workspace}} verification in 5 minutes to get started: ${LINK}` },
  { id: 'sms-funded', ch: 'sms', tag: 'funded-not-trading', name: 'First investment nudge (text)', desc: 'Reminder for funded accounts',
    body: `Hi {{first_name|there}}, your {{workspace}} account is funded. Make your first investment here: ${LINK}` },
  { id: 'sms-product', ch: 'sms', tag: '', name: 'New product (text)', desc: 'Announce something new in one message',
    body: `New on {{workspace}}: [REPLACE: product name]. Details: ${LINK}` },
];
const SUGGESTED_SEGMENTS = ['kyc-pending', 'funded-not-trading', 'active-investor', 'prospect', 'inactive', 'newsletter'];
const MERGE = [['first_name|there', 'First name'], ['name', 'Full name'], ['email', 'Email'], ['phone', 'Phone'], ['workspace', 'Client name']];

async function createFromTemplate(tpl, ch) {
  const w = curWs();
  const t = tpl || { ch: ch || 'email', name: 'Untitled campaign', subject: '', preheader: '', body: '', tag: '' };
  const d = await api(`/w/${w.id}/campaigns`, { method: 'POST', body: {
    name: t.name, channel: t.ch, subject: t.subject || '', preheader: t.preheader || '', body: t.body || '',
    audience: { mode: t.tag ? 'tags' : 'all', match: 'any', include: t.tag ? [t.tag] : [], exclude: [] }, trackClicks: true,
  } });
  location.hash = '#/campaigns/' + d.campaign.id;
}

/* ================================================================== */
/* Sign in and app shell                                               */
/* ================================================================== */
function showLogin(msg) {
  $('#app').innerHTML = `<div class="login">
    <section class="hero"><div class="brand"><span class="mark">${icon('mail', 20)}</span>Campaign Hub</div>
      <div><h1>The right message to the right customer.</h1>
        <ul><li>Keep each client's contacts and campaigns separate</li><li>Reach people who still need to finish KYC, or who funded and have not started</li><li>Send email and text from one place, and see who clicked</li></ul></div>
      <div class="small" style="color:#7fa393">For the team only.</div></section>
    <form id="lf" novalidate><h2>Sign in</h2>
      <label class="field"><span>Email</span><input type="email" name="email" autocomplete="username" required inputmode="email"></label>
      <label class="field"><span>Password</span><input type="password" name="password" autocomplete="current-password" required></label>
      <div class="err" id="lerr" role="alert">${esc(msg || '')}</div>
      <button class="btn primary" style="width:100%" type="submit">Sign in</button></form></div>`;
  $('#lf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, btn = $('button', f);
    btn.disabled = true; $('#lerr').textContent = '';
    try {
      const d = await api('/login', { method: 'POST', body: { email: f.email.value, password: f.password.value } });
      S.user = d.user; await loadBase(); renderShell(); route();
    } catch (err) { $('#lerr').textContent = err.message; btn.disabled = false; }
  });
}

async function loadBase() {
  const [w, s] = await Promise.all([api('/workspaces'), api('/settings')]);
  S.workspaces = w.workspaces; S.providers = s.providers; S.appUrl = s.appUrl;
  if (!S.workspaces.find((x) => x.id === S.wsId)) S.wsId = S.workspaces[0] ? S.workspaces[0].id : '';
  store.set('ch_ws', S.wsId);
}

const NAV = [['/', 'Home', 'home'], ['/contacts', 'Contacts', 'users'], ['/campaigns', 'Campaigns', 'mail'], ['/clients', 'Clients', 'briefcase'], ['/team', 'Team', 'shield']];
function renderShell() {
  $('#app').innerHTML = `<div class="shell">
    <aside class="side"><a class="brand" href="#/"><span class="mark">${icon('mail', 20)}</span>Campaign Hub</a>
      <nav class="nav" aria-label="Main">${NAV.map(([h, l, i]) => `<a href="#${h}" data-nav="${h}">${icon(i)}${l}</a>`).join('')}</nav>
      <div class="who"><b>${esc(S.user.name)}</b><span style="color:#8fb0a1">${S.user.role === 'admin' ? 'Admin' : 'Editor'}</span><br><button id="lo">${icon('logout', 17)}Sign out</button></div></aside>
    <div class="main"><header class="topbar"><span class="brand-m">${icon('mail', 19)}</span>
      <div class="wsPick"><label for="wsSel">Working on</label><select id="wsSel" aria-label="Client workspace"></select></div></header>
      <main id="view" class="view" tabindex="-1"></main></div>
    <nav class="tabbar" aria-label="Main">${NAV.map(([h, l, i]) => `<a href="#${h}" data-nav="${h}">${icon(i, 22)}${l}</a>`).join('')}</nav></div>`;
  drawWsSelect();
  $('#wsSel').addEventListener('change', (e) => { S.wsId = e.target.value; store.set('ch_ws', S.wsId); if (/^\/campaigns\/.+/.test(curPath())) location.hash = '#/campaigns'; else route(); });
  $('#lo').addEventListener('click', async () => { try { await api('/logout', { method: 'POST' }); } catch (e) { /* ignore */ } S.user = null; showLogin(); });
}
function drawWsSelect() {
  const sel = $('#wsSel'); if (!sel) return;
  sel.innerHTML = S.workspaces.length ? S.workspaces.map((w) => `<option value="${esc(w.id)}" ${w.id === S.wsId ? 'selected' : ''}>${esc(w.name)}</option>`).join('') : '<option>No client yet</option>';
}

/* ================================================================== */
/* Router                                                              */
/* ================================================================== */
const curPath = () => (location.hash.slice(1) || '/').split('?')[0];
const ROUTES = [
  [/^\/$/, () => dashboard()], [/^\/contacts$/, () => contactsView()], [/^\/contacts\/import$/, () => importView()],
  [/^\/campaigns$/, () => campaignsView()], [/^\/campaigns\/([^/]+)$/, (id) => campaignView(id)],
  [/^\/clients$/, () => clientsView()], [/^\/team$/, () => teamView()],
];
function route() {
  if (!S.user) return;
  stopLoop(); flushEditor();
  const path = curPath();
  $$('[data-nav]').forEach((a) => { const h = a.dataset.nav; a.classList.toggle('on', h === '/' ? path === '/' : path === h || path.startsWith(h + '/')); });
  const ws = curWs();
  if (!ws && path !== '/clients' && path !== '/team') return onboarding();
  for (const [re, fn] of ROUTES) { const m = re.exec(path); if (m) { Promise.resolve(fn(...m.slice(1))).catch((e) => { view(`<div class="note bad">${icon('alert')}<div><b>That did not load</b>${esc(e.message)}</div></div><button class="btn" onclick="location.reload()">Try again</button>`); }); return; } }
  view('<div class="empty"><h3>Page not found</h3><a class="btn primary" href="#/">Go home</a></div>');
}
window.addEventListener('hashchange', route);

/* ================================================================== */
/* Clients (workspaces)                                                */
/* ================================================================== */
function clientForm(w) {
  w = w || {};
  return `<label class="field"><span>Client or brand name</span><input type="text" name="name" value="${esc(w.name)}" placeholder="e.g. EthikaVest" maxlength="80" required></label>
  <div class="two"><label class="field"><span>Sender name</span><input type="text" name="fromName" value="${esc(w.fromName)}" placeholder="Shown as the sender" maxlength="80"><small>Defaults to the client name.</small></label>
  <label class="field"><span>Sender email</span><input type="email" name="fromEmail" value="${esc(w.fromEmail)}" placeholder="hello@yourdomain.com" inputmode="email"><small>Must be on a domain verified with your email provider.</small></label></div>
  <div class="two"><label class="field"><span>Reply-to email</span><input type="email" name="replyTo" value="${esc(w.replyTo)}" placeholder="support@yourdomain.com" inputmode="email"><small>Where replies go. Optional.</small></label>
  <label class="field"><span>Brand colour</span><div style="display:flex;gap:10px"><input type="color" name="brandColor" value="${esc(w.brandColor || '#0d5f47')}"><input type="text" name="brandHex" value="${esc(w.brandColor || '#0d5f47')}" maxlength="7" aria-label="Brand colour code"></div></label></div>
  <label class="field"><span>Logo link</span><input type="url" name="logoUrl" value="${esc(w.logoUrl)}" placeholder="https://… (optional)"><small>A link to a PNG or JPG. Leave empty to show the name instead.</small></label>
  <label class="field"><span>Footer text on every email</span><textarea name="footer" rows="3" maxlength="600" placeholder="Company address, registration number, risk notice…">${esc(w.footer)}</textarea></label>`;
}
function readClientForm(root) {
  const g = (n) => $(`[name=${n}]`, root).value.trim();
  return { name: g('name'), fromName: g('fromName'), fromEmail: g('fromEmail'), replyTo: g('replyTo'), brandColor: g('brandHex') || g('brandColor'), logoUrl: g('logoUrl'), footer: g('footer') };
}
function bindColor(root) {
  const c = $('[name=brandColor]', root), h = $('[name=brandHex]', root);
  if (!c || !h) return;
  c.addEventListener('input', () => { h.value = c.value; });
  h.addEventListener('input', () => { if (/^#[0-9a-f]{6}$/i.test(h.value)) c.value = h.value; });
}
async function saveClient(body, id) {
  const d = await api(id ? '/workspaces/' + id : '/workspaces', { method: id ? 'PUT' : 'POST', body });
  const i = S.workspaces.findIndex((x) => x.id === d.workspace.id);
  if (i >= 0) S.workspaces[i] = d.workspace; else S.workspaces.push(d.workspace);
  return d.workspace;
}

function onboarding() {
  view(`<div style="max-width:620px;margin:0 auto"><h1>Add your first client</h1>
    <p class="muted">Each client or brand gets its own contacts, segments and campaigns, so nothing gets mixed up. You can add more clients any time.</p>
    <form id="ob">${clientForm()}<button class="btn primary" type="submit">Create client</button></form></div>`, 'Welcome');
  bindColor($('#ob'));
  $('#ob').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const w = await saveClient(readClientForm(e.target)); S.wsId = w.id; store.set('ch_ws', w.id); drawWsSelect(); toast('Client created'); location.hash = '#/'; route(); } catch (err) { fail(err); }
  });
}

async function clientsView() {
  const p = S.providers;
  const emailLine = p.email.configured ? `<div class="note ok">${icon('check')}<div><b>Email sending is connected</b>Provider: ${esc(p.email.provider)}</div></div>` : `<div class="note warn">${icon('alert')}<div><b>Email sending is not connected yet</b>Add a provider key in Vercel (see the setup guide), then redeploy.</div></div>`;
  const smsLine = p.sms.configured ? `<div class="note ok">${icon('check')}<div><b>Text messages are connected</b>Provider: Termii</div></div>` : `<div class="note warn">${icon('alert')}<div><b>Text messages are not connected</b>Optional. Add your Termii key and sender ID in Vercel to turn them on.</div></div>`;
  view(`${head('Clients', 'Every client or brand has its own sender details, contacts and campaigns.', `<button class="btn primary" data-act="addClient">${icon('plus', 18)}Add client</button>`)}
    ${emailLine}${smsLine}
    <div class="rows">${S.workspaces.length ? S.workspaces.map((w) => `<div class="row"><span class="swatch" style="background:${esc(w.brandColor)}"></span>
      <div class="grow"><span class="title">${esc(w.name)}</span><span class="sub">${w.fromEmail ? esc(w.fromName) + ' &lt;' + esc(w.fromEmail) + '&gt;' : 'No sender email yet'}</span></div>
      ${w.fromEmail ? '' : '<span class="pill warn">Needs sender</span>'}
      <button class="btn sm" data-act="testClient" data-id="${esc(w.id)}">Send test</button>
      <button class="btn sm" data-act="editClient" data-id="${esc(w.id)}">${icon('edit', 16)}Edit</button>
      ${isAdmin() ? `<button class="btn sm danger" data-act="delClient" data-id="${esc(w.id)}" aria-label="Delete ${esc(w.name)}">${icon('trash', 16)}</button>` : ''}</div>`).join('') : `<div class="empty"><h3>No clients yet</h3><p>Add the first one to get started.</p></div>`}</div>`, 'Clients');
}
const clientActions = {
  addClient() {
    openModal({ title: 'Add client', body: `<form id="cf">${clientForm()}</form>`, onMount: (m) => bindColor(m), actions: [{ label: 'Cancel' }, { label: 'Create client', cls: 'primary', onClick: async (m) => {
      const w = await saveClient(readClientForm($('#cf', m))); S.wsId = w.id; store.set('ch_ws', w.id); drawWsSelect(); toast('Client created'); route(); } }] });
  },
  editClient(el) {
    const w = S.workspaces.find((x) => x.id === el.dataset.id);
    openModal({ title: 'Edit ' + w.name, body: `<form id="cf">${clientForm(w)}</form>`, onMount: (m) => bindColor(m), actions: [{ label: 'Cancel' }, { label: 'Save changes', cls: 'primary', onClick: async (m) => {
      await saveClient(readClientForm($('#cf', m)), w.id); drawWsSelect(); toast('Saved'); route(); } }] });
  },
  testClient(el) {
    const w = S.workspaces.find((x) => x.id === el.dataset.id);
    openModal({ title: 'Send a test email', body: `<p class="muted">Sends a short test from <b>${esc(w.fromEmail || 'no sender yet')}</b> to check your setup.</p><label class="field"><span>Send to</span><input type="email" id="te" value="${esc(S.user.email)}" inputmode="email"></label>`,
      actions: [{ label: 'Cancel' }, { label: 'Send test', cls: 'primary', onClick: async (m) => { await api(`/w/${w.id}/test-email`, { method: 'POST', body: { to: $('#te', m).value } }); toast('Test sent. Check your inbox.'); } }] });
  },
  async delClient(el) {
    const w = S.workspaces.find((x) => x.id === el.dataset.id);
    openModal({ title: 'Delete ' + w.name + '?', body: `<p>This permanently deletes the client with all its contacts and campaigns. It cannot be undone.</p><label class="field"><span>Type the client name to confirm</span><input type="text" id="dn" autocomplete="off"></label>`,
      actions: [{ label: 'Cancel' }, { label: 'Delete everything', cls: 'danger solid', onClick: async (m) => {
        if ($('#dn', m).value.trim() !== w.name) throw new Error('The name does not match.');
        await api('/workspaces/' + w.id, { method: 'DELETE' }); S.workspaces = S.workspaces.filter((x) => x.id !== w.id); if (S.wsId === w.id) S.wsId = S.workspaces[0] ? S.workspaces[0].id : ''; store.set('ch_ws', S.wsId); drawWsSelect(); toast('Client deleted'); route(); } }] });
  },
};

/* ================================================================== */
/* Dashboard                                                           */
/* ================================================================== */
async function dashboard() {
  const w = curWs(); skeleton();
  const d = await api(`/w/${w.id}/summary`);
  const quick = TEMPLATES.filter((t) => t.quick);
  const t = d.totals, ec = S.providers.email.configured;
  const steps = [
    [!!w.fromEmail, 'Add a sender email for ' + esc(w.name), '#/clients', 'Open clients'],
    [t.all > 0, 'Import your contacts', '#/contacts/import', 'Import contacts'],
    [ec, 'Connect an email provider', '#/clients', 'See status'],
    [d.campaigns.sent > 0, 'Send your first campaign', '#/campaigns', 'Open campaigns'],
  ];
  const allDone = steps.every((s) => s[0]);
  view(`<div class="today"><h1>What are you sending today?</h1><p>Pick a starting point for ${esc(w.name)}. You can change everything before it goes out.</p>
    ${quick.map((q) => { const n = q.tag ? (d.tagCounts[q.tag] || 0) : t.subscribed; return `<button class="pick" data-act="tpl" data-id="${q.id}"><div class="t"><b>${esc(q.name)}</b><span>${esc(q.desc)}</span></div><div class="cnt">${fmt(n)}<small>${n === 1 ? 'person' : 'people'}</small></div>${icon('send', 20)}</button>`; }).join('')}
    <button class="pick" data-act="newCampaign"><div class="t"><b>Something else</b><span>Start blank, or choose from all templates</span></div>${icon('plus', 20)}</button></div>
    <div class="figures"><div class="fig"><b>${fmt(t.subscribed)}</b><span>subscribed contacts</span></div><div class="fig"><b>${fmt(t.unsubscribed)}</b><span>unsubscribed</span></div>
      <div class="fig"><b>${fmt(d.campaigns.sent)}</b><span>campaigns sent</span></div><div class="fig"><b>${fmt(d.campaigns.drafts)}</b><span>drafts</span></div></div>
    ${allDone ? '' : `<div class="sec"><div class="sh"><h2>Get ready to send</h2></div><ul class="steps">${steps.map((s) => `<li><span class="dot ${s[0] ? 'done' : ''}">${s[0] ? icon('check', 14) : ''}</span><div class="grow" style="flex:1"><span ${s[0] ? 'class="muted" style="text-decoration:line-through"' : ''}>${s[1]}</span></div>${s[0] ? '' : `<a class="btn sm" href="${s[2]}">${s[3]}</a>`}</li>`).join('')}</ul></div>`}
    <div class="sec"><div class="sh"><h2>Recent campaigns</h2><a href="#/campaigns">See all</a></div>
      ${d.recent.length ? `<div class="rows">${d.recent.map(campRow).join('')}</div>` : `<div class="empty"><h3>No campaigns yet</h3><p>Choose a starting point above to write your first one.</p></div>`}</div>`, 'Home');
}
function statusPill(c) { const m = { draft: 'Draft', sending: 'Sending', paused: 'Paused', sent: 'Sent' }; return `<span class="pill ${c.status}">${m[c.status] || c.status}</span>`; }
function campRow(c) {
  const s = c.stats || {};
  const line = c.status === 'draft' ? 'Not sent yet' : `${fmt(s.sent)} of ${fmt(c.total)} sent${s.failed ? ', ' + fmt(s.failed) + ' failed' : ''}`;
  return `<a class="row" href="#/campaigns/${esc(c.id)}"><span class="ico">${icon(c.channel === 'sms' ? 'sms' : 'mail')}</span><div class="grow"><span class="title">${esc(c.name)}</span><span class="sub">${line}. ${when(c.createdAt)}</span></div>${statusPill(c)}</a>`;
}

/* ================================================================== */
/* Contacts                                                            */
/* ================================================================== */
const C = { q: '', tag: '', status: 'all', page: 1, sel: new Set(), data: null };
async function contactsView() {
  const w = curWs();
  view(`${head('Contacts', `People in ${esc(w.name)}. Use segments to group them, like <i>kyc-pending</i>.`, `<a class="btn" href="#/contacts/import">${icon('upload', 18)}Import</a><button class="btn primary" data-act="addContact">${icon('plus', 18)}Add contact</button>`)}
    <div id="cSeg" class="chips"></div>
    <div class="toolbar"><input type="search" id="cq" placeholder="Search name, email or phone" value="${esc(C.q)}" aria-label="Search contacts"><select id="cs" aria-label="Status"><option value="all">All statuses</option><option value="subscribed">Subscribed</option><option value="unsubscribed">Unsubscribed</option></select></div>
    <div id="cBulk"></div><div id="cRes"><div class="skel"></div></div>`, 'Contacts');
  $('#cs').value = C.status;
  $('#cq').addEventListener('input', debounce((e) => { C.q = e.target.value.trim(); C.page = 1; loadContacts().catch(fail); }, 300));
  $('#cs').addEventListener('change', (e) => { C.status = e.target.value; C.page = 1; loadContacts().catch(fail); });
  await loadContacts();
}
async function loadContacts() {
  const w = curWs();
  const p = new URLSearchParams({ q: C.q, tag: C.tag, status: C.status, page: C.page });
  C.data = await api(`/w/${w.id}/contacts?` + p);
  drawContacts();
}
function drawContacts() {
  const d = C.data; if (!d || !$('#cRes')) return;
  const tags = Object.entries(d.tagCounts).sort((a, b) => b[1] - a[1]);
  $('#cSeg').innerHTML = `<button class="chip ${C.tag ? '' : 'on'}" data-act="seg" data-tag="">Everyone <span class="n">${fmt(d.totals.all)}</span></button>` + tags.map(([t, n]) => `<button class="chip ${C.tag === t ? 'on' : ''}" data-act="seg" data-tag="${esc(t)}">${esc(t)} <span class="n">${fmt(n)}</span></button>`).join('') + `<button class="chip ${C.tag === 'untagged' ? 'on' : ''}" data-act="seg" data-tag="untagged">No segment</button>`;
  const n = C.sel.size;
  $('#cBulk').innerHTML = n ? `<div class="bulk"><b>${fmt(n)} selected</b><span style="flex:1"></span><button class="btn sm" data-act="bulk" data-a="addTag">Add to segment</button><button class="btn sm" data-act="bulk" data-a="removeTag">Remove from segment</button><button class="btn sm" data-act="bulk" data-a="unsubscribe">Unsubscribe</button><button class="btn sm" data-act="bulk" data-a="delete">Delete</button><button class="btn sm" data-act="selNone">Clear</button></div>` : '';
  if (!d.totals.all) { $('#cRes').innerHTML = `<div class="empty"><h3>No contacts yet</h3><p>Paste a list or upload a spreadsheet. It takes under a minute.</p><a class="btn primary" href="#/contacts/import">${icon('upload', 18)}Import contacts</a></div>`; return; }
  if (!d.items.length) { $('#cRes').innerHTML = '<div class="empty"><h3>No one matches</h3><p>Try a different search or segment.</p></div>'; return; }
  const allOn = d.items.every((x) => C.sel.has(x.id));
  $('#cRes').innerHTML = `<div class="crow" style="border-bottom:2px solid var(--ink);padding-top:6px"><input type="checkbox" data-act="selPage" ${allOn ? 'checked' : ''} aria-label="Select everyone on this page"><span class="muted small">${plural(d.total, 'contact')}${C.tag || C.q ? ' match' : ''}</span></div>` +
    d.items.map((x) => `<div class="crow"><input type="checkbox" data-act="sel" data-id="${esc(x.id)}" ${C.sel.has(x.id) ? 'checked' : ''} aria-label="Select ${esc(x.name || x.email)}">
      <div class="cmain" data-act="editContact" data-id="${esc(x.id)}"><b>${esc(x.name || x.email || x.phone)}</b><span>${esc([x.email, showPhone(x.phone)].filter(Boolean).join('  ·  ') || '')}</span></div>
      <div class="ctags tags">${(x.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>${x.status === 'unsubscribed' ? '<span class="pill unsubscribed">Unsubscribed</span>' : ''}</div>`).join('') +
    `<div class="pager"><button class="btn sm" data-act="page" data-p="${d.page - 1}" ${d.page <= 1 ? 'disabled' : ''}>Previous</button><span class="muted small">Page ${d.page} of ${d.pages}</span><button class="btn sm" data-act="page" data-p="${d.page + 1}" ${d.page >= d.pages ? 'disabled' : ''}>Next</button></div>
    <div style="margin-top:6px"><button class="btn sm link" data-act="export">${icon('download', 16)}Export all contacts as CSV</button></div>`;
}
function tagInput(id, value) {
  const have = C.data ? Object.keys(C.data.tagCounts) : [];
  const sugg = [...new Set([...have, ...SUGGESTED_SEGMENTS])];
  return `<input type="text" id="${id}" value="${esc(value || '')}" list="${id}L" autocomplete="off" placeholder="kyc-pending, prospect"><datalist id="${id}L">${sugg.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>`;
}
function contactForm(x) {
  x = x || {};
  return `<label class="field"><span>Name</span><input type="text" id="cn" value="${esc(x.name)}" maxlength="120"></label>
  <div class="two"><label class="field"><span>Email</span><input type="email" id="ce" value="${esc(x.email)}" inputmode="email"></label>
  <label class="field"><span>Phone</span><input type="tel" id="cp" value="${esc(showPhone(x.phone))}" inputmode="tel" placeholder="0803 123 4567"></label></div>
  <label class="field"><span>Segments</span>${tagInput('ct', (x.tags || []).join(', '))}<small>Separate with commas.</small></label>
  ${x.id ? `<label class="check"><input type="checkbox" id="cu" ${x.status === 'unsubscribed' ? 'checked' : ''}><span>Unsubscribed. Do not send them campaigns.</span></label>` : ''}`;
}
const contactActions = {
  seg(el) { C.tag = el.dataset.tag; C.page = 1; loadContacts().catch(fail); },
  page(el) { C.page = +el.dataset.p; loadContacts().catch(fail); },
  sel(el) { el.checked ? C.sel.add(el.dataset.id) : C.sel.delete(el.dataset.id); drawContacts(); },
  selPage(el) { C.data.items.forEach((x) => (el.checked ? C.sel.add(x.id) : C.sel.delete(x.id))); drawContacts(); },
  selNone() { C.sel.clear(); drawContacts(); },
  addContact() {
    openModal({ title: 'Add contact', body: contactForm(), actions: [{ label: 'Cancel' }, { label: 'Add contact', cls: 'primary', onClick: async (m) => {
      const w = curWs();
      const r = await api(`/w/${w.id}/contacts/import`, { method: 'POST', body: { rows: [{ name: $('#cn', m).value, email: $('#ce', m).value, phone: $('#cp', m).value }], tags: $('#ct', m).value.split(',') } });
      if (r.stats.invalid) throw new Error('Add a valid email address or phone number.');
      toast(r.stats.created ? 'Contact added' : 'That contact already existed, so it was updated'); await loadContacts(); } }] });
  },
  editContact(el) {
    const x = C.data.items.find((i) => i.id === el.dataset.id);
    openModal({ title: 'Edit contact', body: contactForm(x), actions: [{ label: 'Delete', cls: 'danger', onClick: async () => {
      if (!(await confirmBox('Delete this contact?', 'This removes them from this client for good.', 'Delete', true))) return true;
      await api(`/w/${curWs().id}/contacts/bulk`, { method: 'POST', body: { ids: [x.id], action: 'delete' } }); toast('Deleted'); loadContacts(); } },
      { label: 'Cancel' }, { label: 'Save', cls: 'primary', onClick: async (m) => {
        await api(`/w/${curWs().id}/contacts/${x.id}`, { method: 'PUT', body: { name: $('#cn', m).value, email: $('#ce', m).value, phone: $('#cp', m).value, tags: $('#ct', m).value.split(','), status: $('#cu', m).checked ? 'unsubscribed' : 'subscribed' } });
        toast('Saved'); await loadContacts(); } }] });
  },
  bulk(el) {
    const a = el.dataset.a, ids = [...C.sel], w = curWs();
    const run = async (extra) => { await api(`/w/${w.id}/contacts/bulk`, { method: 'POST', body: Object.assign({ ids, action: a }, extra) }); C.sel.clear(); toast('Done'); await loadContacts(); };
    if (a === 'addTag' || a === 'removeTag') {
      openModal({ title: a === 'addTag' ? 'Add to segment' : 'Remove from segment', body: `<label class="field"><span>Segment name</span>${tagInput('bt', '')}</label>`, actions: [{ label: 'Cancel' }, { label: 'Apply', cls: 'primary', onClick: (m) => run({ tag: $('#bt', m).value }) }] });
    } else {
      confirmBox(a === 'delete' ? `Delete ${plural(ids.length, 'contact')}?` : `Unsubscribe ${plural(ids.length, 'contact')}?`, a === 'delete' ? 'They will be removed from this client for good.' : 'They will no longer receive campaigns.', a === 'delete' ? 'Delete' : 'Unsubscribe', a === 'delete').then((ok) => ok && run({}).catch(fail));
    }
  },
  async export() {
    const res = await api(`/w/${curWs().id}/contacts-export`, { raw: true });
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a'); a.href = url; a.download = 'contacts.csv'; a.click(); URL.revokeObjectURL(url);
  },
};

/* ================================================================== */
/* Import                                                              */
/* ================================================================== */
const I = { contacts: [], raw: '' };
function parseDelimited(text, d) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"' && cell === '') q = true;
    else if (ch === d) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  row.push(cell); rows.push(row);
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}
function rowsToContacts(rows) {
  if (!rows.length) return [];
  const head = rows[0].map((c) => String(c == null ? '' : c).trim().toLowerCase());
  const map = { email: [], phone: [], name: [], first: [], last: [], tags: [] };
  head.forEach((h, i) => {
    if (/e-?mail/.test(h)) map.email.push(i); else if (/phone|mobile|whatsapp|^tel/.test(h)) map.phone.push(i);
    else if (/first\s*name|given/.test(h)) map.first.push(i); else if (/last\s*name|surname|family/.test(h)) map.last.push(i);
    else if (/full\s*name|^name/.test(h)) map.name.push(i); else if (/tag|segment|group|categor/.test(h)) map.tags.push(i);
  });
  const hasHeader = !head.some((c) => c.includes('@')) && (map.email.length || map.phone.length);
  const cellAt = (r, i) => String(r[i] == null ? '' : r[i]).trim();
  return (hasHeader ? rows.slice(1) : rows).map((r) => {
    let name = '', email = '', phone = '', tags = '';
    if (hasHeader) {
      email = map.email.map((i) => cellAt(r, i)).find((v) => EMAIL_RE.test(v)) || '';
      phone = map.phone.map((i) => cellAt(r, i)).find((v) => v.replace(/\D/g, '').length >= 8) || '';
      name = map.name.map((i) => cellAt(r, i)).find(Boolean) || [map.first, map.last].map((a) => a.map((i) => cellAt(r, i)).find(Boolean) || '').join(' ').trim();
      tags = map.tags.map((i) => cellAt(r, i)).filter(Boolean).join(',');
    } else {
      r.forEach((c) => { const v = String(c == null ? '' : c).trim(); if (!v) return; if (EMAIL_RE.test(v)) email = email || v; else if (/^[+\d][\d\s\-()]{6,}$/.test(v)) phone = phone || v; else name = name ? name + ' ' + v : v; });
    }
    return { name, email, phone, tags };
  });
}
function parseText(text) {
  text = String(text || '').replace(/^﻿/, '').trim();
  if (!text) return [];
  const first = text.split(/\r?\n/)[0];
  const cnt = (c) => first.split(c).length - 1;
  const d = cnt('\t') ? '\t' : cnt(';') > cnt(',') ? ';' : ',';
  return rowsToContacts(parseDelimited(text, d));
}
const validContact = (c) => EMAIL_RE.test(c.email) || c.phone.replace(/\D/g, '').length >= 8;
async function loadXlsx() {
  if (window.XLSX) return;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = res; s.onerror = () => rej(new Error('Could not load the Excel reader. Save the file as CSV and try again.')); document.head.appendChild(s); });
}

async function importView() {
  const w = curWs(); I.contacts = [];
  view(`<a class="back" href="#/contacts">${icon('back', 18)}Contacts</a>${head('Import contacts', `Add people to <b>${esc(w.name)}</b>. Paste a list or upload a CSV or Excel file. Names, emails and phone numbers are found automatically.`)}
    <div class="drop"><textarea id="ip" placeholder="Paste here. One person per line, for example:&#10;Amina Yusuf, amina@example.com, 08012345678&#10;&#10;Or paste straight from Excel or Google Sheets, headings included."></textarea>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:8px"><label class="btn sm" for="if" style="cursor:pointer">${icon('upload', 16)}Upload a file</label><input type="file" id="if" accept=".csv,.txt,.tsv,.xlsx,.xls" class="hide"><span class="muted small" id="fn">CSV, TSV or Excel</span></div></div>
    <div id="ires"></div>`, 'Import');
  $('#ip').addEventListener('input', debounce(() => { I.contacts = parseText($('#ip').value); drawImport(); }, 250));
  $('#if').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    $('#fn').textContent = f.name;
    try {
      if (/\.(xlsx|xls)$/i.test(f.name)) { await loadXlsx(); const wb = window.XLSX.read(await f.arrayBuffer(), { type: 'array' }); I.contacts = rowsToContacts(window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' })); $('#ip').value = ''; }
      else { const t = await f.text(); $('#ip').value = t.length < 200000 ? t : ''; I.contacts = parseText(t); }
      drawImport();
    } catch (err) { fail(err); }
  });
}
function drawImport() {
  const box = $('#ires'), all = I.contacts;
  if (!all.length) { box.innerHTML = ''; return; }
  const ok = all.filter(validContact), bad = all.length - ok.length;
  const seen = new Set(); let dup = 0;
  ok.forEach((c) => { const k = (c.email || c.phone).toLowerCase(); if (seen.has(k)) dup++; else seen.add(k); });
  const withMail = ok.filter((c) => EMAIL_RE.test(c.email)).length, withPhone = ok.filter((c) => c.phone.replace(/\D/g, '').length >= 8).length;
  box.innerHTML = `<div class="sec"><div class="sh"><h2>Check before you import</h2></div>
    <div class="figures"><div class="fig"><b>${fmt(ok.length)}</b><span>ready to import</span></div><div class="fig"><b>${fmt(withMail)}</b><span>with an email</span></div><div class="fig"><b>${fmt(withPhone)}</b><span>with a phone number</span></div>${dup ? `<div class="fig"><b>${fmt(dup)}</b><span>repeated in this list</span></div>` : ''}${bad ? `<div class="fig"><b style="color:var(--bad)">${fmt(bad)}</b><span>skipped: no email or phone</span></div>` : ''}</div>
    <div style="overflow-x:auto;margin:10px 0 18px"><table class="prev"><thead><tr><th>Name</th><th>Email</th><th>Phone</th></tr></thead><tbody>${ok.slice(0, 6).map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.email)}</td><td>${esc(c.phone)}</td></tr>`).join('')}</tbody></table>${ok.length > 6 ? `<div class="muted small" style="padding-top:6px">and ${fmt(ok.length - 6)} more</div>` : ''}</div>
    <label class="field"><span>Put everyone in these segments</span>${tagInput('it', '')}<small>For example kyc-pending, or funded-not-trading. A segment is how you pick who gets a campaign. Anyone already in your list keeps their other segments.</small></label>
    <div class="chips" style="margin-bottom:18px">${SUGGESTED_SEGMENTS.map((t) => `<button type="button" class="chip" data-act="addSugg" data-t="${t}">${t}</button>`).join('')}</div>
    <div id="iprog" class="hide" style="margin-bottom:14px"><div class="bar"><i></i></div><div class="small muted" style="margin-top:6px"></div></div>
    <button class="btn primary" id="ido" ${ok.length ? '' : 'disabled'}>${icon('upload', 18)}Import ${fmt(ok.length)} ${ok.length === 1 ? 'contact' : 'contacts'}</button></div>`;
  $('#ido').addEventListener('click', doImport);
}
async function doImport() {
  const w = curWs(), btn = $('#ido');
  const ok = I.contacts.filter(validContact), tags = $('#it').value.split(',');
  btn.disabled = true; $('#iprog').classList.remove('hide');
  const agg = { created: 0, updated: 0, invalid: 0, unsubscribedKept: 0 };
  try {
    for (let i = 0; i < ok.length; i += 400) {
      const r = await api(`/w/${w.id}/contacts/import`, { method: 'POST', body: { rows: ok.slice(i, i + 400), tags } });
      Object.keys(agg).forEach((k) => { agg[k] += r.stats[k]; });
      const pct = Math.round(Math.min(i + 400, ok.length) / ok.length * 100);
      $('#iprog .bar i').style.width = pct + '%'; $('#iprog .small').textContent = `Importing… ${pct}%`;
    }
  } catch (e) { fail(e); btn.disabled = false; return; }
  C.tag = ''; C.q = ''; C.page = 1; C.sel.clear();
  view(`<div style="max-width:560px"><div class="note ok">${icon('check')}<div><b>Import finished</b>${plural(agg.created, 'new contact')} added, ${plural(agg.updated, 'existing contact')} updated${agg.invalid ? ', ' + plural(agg.invalid, 'row') + ' skipped' : ''}.${agg.unsubscribedKept ? ` ${plural(agg.unsubscribedKept, 'person', 'people')} had unsubscribed before and stay unsubscribed.` : ''}</div></div>
    <div class="actions"><a class="btn primary" href="#/campaigns">${icon('mail', 18)}Write a campaign</a><a class="btn" href="#/contacts">View contacts</a></div></div>`, 'Import done');
}

/* ================================================================== */
/* Campaigns list and creation                                         */
/* ================================================================== */
async function campaignsView() {
  const w = curWs(); skeleton();
  const d = await api(`/w/${w.id}/campaigns`);
  view(`${head('Campaigns', `Everything sent or drafted for ${esc(w.name)}.`, `<button class="btn primary" data-act="newCampaign">${icon('plus', 18)}New campaign</button>`)}
    ${d.campaigns.length ? `<div class="rows">${d.campaigns.map(campRow).join('')}</div>` : `<div class="empty"><h3>No campaigns yet</h3><p>Start from a ready-made message and change what you need.</p><button class="btn primary" data-act="newCampaign">${icon('plus', 18)}New campaign</button></div>`}`, 'Campaigns');
}
function newCampaign() {
  let ch = 'email';
  const draw = (m) => {
    $('.tpls', m).innerHTML = `<button class="tpl" data-t=""><b>Blank ${ch === 'sms' ? 'text message' : 'email'}</b><span>Write it from scratch</span></button>` + TEMPLATES.filter((t) => t.ch === ch).map((t) => `<button class="tpl" data-t="${t.id}"><b>${esc(t.name)}</b><span>${esc(t.desc)}</span></button>`).join('');
    $$('.seg2 button', m).forEach((b) => b.classList.toggle('on', b.dataset.c === ch));
  };
  openModal({ title: 'New campaign', wide: true, actions: [{ label: 'Cancel' }], onMount: (m) => {
    draw(m);
    $$('.seg2 button', m).forEach((b) => b.addEventListener('click', () => { ch = b.dataset.c; draw(m); }));
    m.addEventListener('click', (e) => { const t = e.target.closest('.tpl'); if (!t) return; closeModal(); createFromTemplate(TEMPLATES.find((x) => x.id === t.dataset.t), ch).catch(fail); });
  }, body: `<div class="seg2" style="margin-bottom:12px"><button data-c="email">Email</button><button data-c="sms">Text message</button></div><div class="tpls"></div>` });
}

/* ================================================================== */
/* Campaign: editor                                                    */
/* ================================================================== */
const E = { w: null, c: null, tab: 'message', dirty: false, saving: false, timer: null, tested: false, tags: {}, totals: {}, mode: 'desktop', count: null };

async function campaignView(id) {
  const w = curWs(); skeleton();
  const d = await api(`/w/${w.id}/campaigns/${id}`);
  if (d.campaign.status === 'draft') return editor(d.campaign);
  return reportView(d);
}
function flushEditor() { if (E.dirty && E.c && E.w) saveDraft(); E.c = null; }
async function saveDraft() {
  if (!E.c || E.saving) return;
  clearTimeout(E.timer); E.saving = true; setSaved('Saving…');
  const c = E.c, wid = E.w.id;
  try { await api(`/w/${wid}/campaigns/${c.id}`, { method: 'PUT', body: c }); E.dirty = false; setSaved('Saved'); }
  catch (e) { setSaved('Not saved'); fail(e); }
  finally { E.saving = false; }
}
const setSaved = (t) => { const el = $('#saved'); if (el) el.innerHTML = t === 'Saved' ? `${icon('check', 15)}Saved` : esc(t); };
function markDirty() { E.dirty = true; setSaved('Unsaved changes'); clearTimeout(E.timer); E.timer = setTimeout(saveDraft, 1200); }

async function editor(c) {
  const w = curWs();
  Object.assign(E, { w, c, tab: 'message', dirty: false, saving: false, tested: false, count: null, mode: 'desktop' });
  try { const s = await api(`/w/${w.id}/summary`); E.tags = s.tagCounts; E.totals = s.totals; } catch (e) { E.tags = {}; E.totals = {}; }
  view(`<a class="back" href="#/campaigns">${icon('back', 18)}Campaigns</a>
    <div style="display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:8px"><input class="titleInput" id="cname" value="${esc(c.name)}" maxlength="100" aria-label="Campaign name" style="flex:1;min-width:200px"><span class="saved" id="saved">${icon('check', 15)}Saved</span></div>
    <div class="muted small" style="margin-bottom:14px">${c.channel === 'sms' ? 'Text message' : 'Email'} for ${esc(w.name)}</div>
    <div class="tabs" role="tablist"><button data-tab="message" class="on">1. Message</button><button data-tab="audience">2. Audience</button><button data-tab="review">3. Review</button></div><div id="panel"></div>`, c.name);
  $('#cname').addEventListener('input', (e) => { E.c.name = e.target.value; markDirty(); });
  $('.tabs').addEventListener('click', async (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; await setTab(b.dataset.tab); });
  drawPanel();
}
async function setTab(t) {
  if (E.dirty) await saveDraft();
  E.tab = t; $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t)); drawPanel();
}
function drawPanel() { ({ message: drawMessage, audience: drawAudience, review: drawReview })[E.tab](); window.scrollTo(0, 0); }

function mergeSelect(target) {
  return `<select data-merge="${target}" aria-label="Insert a name or detail"><option value="">Insert detail…</option>${MERGE.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>`;
}
function insertAt(el, text, wrapBefore, wrapAfter) {
  const s = el.selectionStart, e = el.selectionEnd, v = el.value;
  const sel = v.slice(s, e);
  const ins = wrapBefore != null ? wrapBefore + (sel || text) + wrapAfter : text;
  el.value = v.slice(0, s) + ins + v.slice(e);
  const pos = s + ins.length; el.focus(); el.setSelectionRange(pos, pos);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function drawMessage() {
  const c = E.c, sms = c.channel === 'sms';
  $('#panel').innerHTML = `<div class="editor"><div>
    ${sms ? '' : `<label class="field"><span>Subject line</span><div style="display:flex;gap:8px"><input type="text" id="subject" value="${esc(c.subject)}" maxlength="200" placeholder="What the email is about" style="flex:1"><span style="flex:none">${mergeSelect('subject')}</span></div></label>
    <label class="field"><span>Preview text</span><input type="text" id="preheader" value="${esc(c.preheader)}" maxlength="200" placeholder="Shown next to the subject in the inbox"></label>`}
    <div class="field" style="margin-bottom:0"><span>${sms ? 'Text message' : 'Message'}</span></div>
    ${sms ? `<div class="tools">${mergeSelect('body')}<button class="btn" data-act="tplPick">Use a template</button></div>` : `<div class="tools"><button class="btn" data-act="fmt" data-k="bold" title="Bold">${icon('bold', 16)}Bold</button><button class="btn" data-act="fmt" data-k="head" title="Heading">${icon('head', 16)}Heading</button><button class="btn" data-act="fmt" data-k="list" title="Bulleted list">${icon('list', 16)}List</button><button class="btn" data-act="fmt" data-k="link" title="Link">${icon('link', 16)}Link</button><button class="btn" data-act="fmt" data-k="button" title="Button">${icon('btn', 16)}Button</button>${mergeSelect('body')}<button class="btn" data-act="tplPick">Template</button></div>`}
    <textarea id="body" rows="${sms ? 6 : 15}" placeholder="${sms ? 'Hi {{first_name|there}}, …' : 'Hello {{first_name|there}},\n\nWrite your message here. Leave a blank line between paragraphs.'}">${esc(c.body)}</textarea>
    ${sms ? '<div class="small muted" id="smsCount" style="margin-top:6px"></div>' : `<small class="muted">Leave a blank line between paragraphs. Use **bold**, start lines with - for bullets, and the Button tool for a big call-to-action. A footer with an unsubscribe link is added for you.</small>
    <label class="check" style="margin-top:16px"><input type="checkbox" id="track" ${c.trackClicks ? 'checked' : ''}><span><b>Track clicks</b><br><span class="muted small">Shows which links people click. Also adds campaign tags to your links, so they show up in website analytics.</span></span></label>`}
    </div>
    <div><div class="preview ${E.mode === 'phone' ? 'phone' : ''}" id="prev"><div class="pt"><b>Preview</b>${sms ? '' : `<div class="seg2"><button data-mode="desktop" class="${E.mode === 'desktop' ? 'on' : ''}">Desktop</button><button data-mode="phone" class="${E.mode === 'phone' ? 'on' : ''}">Phone</button></div>`}</div>
      <div id="pv"><div class="muted small" style="padding:16px">Loading preview…</div></div></div>
      <div class="sec" style="margin-top:20px"><label class="field"><span>Send yourself a test</span><div style="display:flex;gap:8px"><input type="${sms ? 'tel' : 'email'}" id="testTo" value="${sms ? '' : esc(S.user.email)}" placeholder="${sms ? '0803 123 4567' : 'you@example.com'}" style="flex:1"><button class="btn" data-act="sendTest" style="flex:none">Send test</button></div><small>Names show as "Amina Yusuf" in the preview. A test uses your name.</small></label></div>
      <div style="margin-top:16px"><button class="btn primary" data-act="toAudience">Next: choose who gets it</button></div></div></div>`;
  ['subject', 'preheader', 'body'].forEach((f) => { const el = $('#' + f); if (el) el.addEventListener('input', () => { E.c[f] = el.value; markDirty(); schedulePreview(); if (f === 'body') smsCount(); }); });
  const tr = $('#track'); if (tr) tr.addEventListener('change', () => { E.c.trackClicks = tr.checked; markDirty(); });
  $$('[data-merge]').forEach((s) => s.addEventListener('change', () => { if (s.value) insertAt($('#' + s.dataset.merge), `{{${s.value}}}`); s.value = ''; }));
  $$('[data-mode]').forEach((b) => b.addEventListener('click', () => { E.mode = b.dataset.mode; $$('[data-mode]').forEach((x) => x.classList.toggle('on', x === b)); $('#prev').classList.toggle('phone', E.mode === 'phone'); }));
  smsCount(); schedulePreview(0);
}
function smsCount() {
  const el = $('#smsCount'); if (!el) return;
  const t = E.c.body || '', uni = /[^\x0A\x0D\x20-\x7E£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¤¡ÄÖÑÜ§¿äöñüà€]/.test(t);
  const n = t.length, seg = !n ? 0 : uni ? (n <= 70 ? 1 : Math.ceil(n / 67)) : (n <= 160 ? 1 : Math.ceil(n / 153));
  el.innerHTML = `${fmt(n)} characters, ${plural(seg, 'message part')}.${uni ? ' Special characters are used, so each part is shorter (70 characters).' : ' Aim for 160 or fewer to keep to one part.'}`;
}
let prevSeq = 0;
function schedulePreview(ms) { clearTimeout(schedulePreview.t); schedulePreview.t = setTimeout(runPreview, ms == null ? 500 : ms); }
async function runPreview() {
  const c = E.c; if (!c || E.tab !== 'message' || !$('#pv')) return;
  const my = ++prevSeq;
  try {
    const p = await api(`/w/${E.w.id}/preview`, { method: 'POST', body: { channel: c.channel, subject: c.subject, preheader: c.preheader, body: c.body } });
    if (my !== prevSeq || !$('#pv')) return;
    if (c.channel === 'sms') $('#pv').innerHTML = `<div class="bubble">${p.text ? esc(p.text) : '<span class="muted">Your message appears here.</span>'}</div>`;
    else { $('#pv').innerHTML = `<div class="subj"><span class="muted">Subject:</span> <b>${esc(p.subject) || '<span class="muted">(none yet)</span>'}</b></div><iframe title="Email preview" sandbox="" id="pf"></iframe>`; $('#pf').srcdoc = p.html; }
  } catch (e) { if ($('#pv')) $('#pv').innerHTML = `<div class="note bad" style="margin:14px">${esc(e.message)}</div>`; }
}

const editorActions = {
  toAudience() { setTab('audience'); },
  fmt(el) {
    const ta = $('#body'), k = el.dataset.k;
    if (k === 'bold') insertAt(ta, 'bold text', '**', '**');
    else if (k === 'head') insertAt(ta, '\n\n## Heading\n\n');
    else if (k === 'list') insertAt(ta, '\n\n- First point\n- Second point\n\n');
    else if (k === 'link' || k === 'button') {
      openModal({ title: k === 'link' ? 'Add a link' : 'Add a button', body: `<label class="field"><span>${k === 'link' ? 'Link text' : 'Button label'}</span><input type="text" id="lt" value="${k === 'link' ? esc(ta.value.slice(ta.selectionStart, ta.selectionEnd)) : ''}" placeholder="${k === 'link' ? 'Read more' : 'Finish my verification'}"></label><label class="field"><span>Web address</span><input type="url" id="lu" placeholder="https://" inputmode="url"></label>`,
        actions: [{ label: 'Cancel' }, { label: 'Add', cls: 'primary', onClick: (m) => {
          const t = $('#lt', m).value.trim(), u = $('#lu', m).value.trim();
          if (!t) throw new Error('Enter some text.'); if (!/^https?:\/\/\S+$/i.test(u)) throw new Error('The address must start with http:// or https://');
          const s = ta.selectionStart, e2 = ta.selectionEnd, v = ta.value; ta.value = v.slice(0, s) + (k === 'link' ? `[${t}](${u})` : `\n\n[[${t} | ${u}]]\n\n`) + v.slice(e2); ta.dispatchEvent(new Event('input', { bubbles: true })); } }] });
    }
  },
  tplPick() {
    const list = TEMPLATES.filter((t) => t.ch === E.c.channel);
    openModal({ title: 'Use a template', wide: true, body: `<p class="muted small">This replaces what you have written so far.</p>${list.map((t) => `<button class="tpl" data-t="${t.id}"><b>${esc(t.name)}</b><span>${esc(t.desc)}</span></button>`).join('')}`, actions: [{ label: 'Cancel' }],
      onMount: (m) => m.addEventListener('click', (e) => { const b = e.target.closest('.tpl'); if (!b) return; const t = TEMPLATES.find((x) => x.id === b.dataset.t); Object.assign(E.c, { subject: t.subject || '', preheader: t.preheader || '', body: t.body }); closeModal(); markDirty(); drawMessage(); }) });
  },
  async sendTest() {
    const to = $('#testTo').value.trim(); if (!to) return toast('Enter where to send the test.', true);
    if (E.dirty) await saveDraft();
    try { await api(`/w/${E.w.id}/campaigns/${E.c.id}/test`, { method: 'POST', body: { to } }); E.tested = true; toast('Test sent. Check your ' + (E.c.channel === 'sms' ? 'phone.' : 'inbox.')); } catch (e) { fail(e); }
  },
};

/* Audience tab */
function drawAudience() {
  const a = E.c.audience, tags = Object.entries(E.tags).sort((x, y) => y[1] - x[1]);
  const all = [...new Set([...tags.map((t) => t[0]), ...a.include, ...a.exclude])];
  const cnt = (t) => E.tags[t] || 0;
  $('#panel').innerHTML = `<div style="max-width:720px"><h2>Who should get this?</h2><p class="muted">Only subscribed people with ${E.c.channel === 'sms' ? 'a phone number' : 'an email address'} are included. Anyone who unsubscribed is always left out.</p>
    <label class="check" style="margin:16px 0 10px"><input type="radio" name="mode" value="all" ${a.mode === 'all' ? 'checked' : ''}><span><b>Everyone</b><br><span class="muted small">All subscribed contacts of ${esc(E.w.name)}</span></span></label>
    <label class="check" style="margin-bottom:14px"><input type="radio" name="mode" value="tags" ${a.mode === 'tags' ? 'checked' : ''}><span><b>Only certain segments</b><br><span class="muted small">Like customers who still need to finish KYC</span></span></label>
    <div id="segs" class="${a.mode === 'tags' ? '' : 'hide'}"><div class="field"><span>Send to people in</span>${all.length ? `<div class="chips">${all.map((t) => `<button class="chip ${a.include.includes(t) ? 'on' : ''}" data-act="inc" data-t="${esc(t)}">${esc(t)} <span class="n">${fmt(cnt(t))}</span></button>`).join('')}</div>` : `<div class="note warn">${icon('alert')}<div><b>No segments yet</b>Import contacts and put them in a segment first, like kyc-pending. <a href="#/contacts/import">Import contacts</a></div></div>`}</div>
      ${a.include.length > 1 ? `<div class="chips" style="margin-bottom:16px"><button class="chip ${a.match === 'any' ? 'on' : ''}" data-act="match" data-m="any">Any of these</button><button class="chip ${a.match === 'all' ? 'on' : ''}" data-act="match" data-m="all">All of these</button></div>` : ''}
      <details ${a.exclude.length ? 'open' : ''} style="margin-bottom:16px"><summary style="cursor:pointer;font-weight:600">Leave out some segments</summary><div class="chips" style="margin-top:10px">${all.map((t) => `<button class="chip x ${a.exclude.includes(t) ? 'on' : ''}" data-act="exc" data-t="${esc(t)}">${esc(t)}</button>`).join('') || '<span class="muted small">No segments yet.</span>'}</div></details></div>
    <div class="sec" style="margin-top:20px"><div class="sh"><h2>This will reach</h2></div><div style="padding:16px 0" id="cnt"><span class="muted">Counting…</span></div></div>
    <div class="actions"><button class="btn" data-act="toMessage">Back</button><button class="btn primary" data-act="toReview">Next: review and send</button></div></div>`;
  $$('[name=mode]').forEach((r) => r.addEventListener('change', () => { a.mode = r.value; markDirty(); drawAudience(); }));
  refreshCount();
}
const refreshCount = debounce(async () => {
  const el = $('#cnt'); if (!el || !E.c) return;
  try {
    const r = await api(`/w/${E.w.id}/audience`, { method: 'POST', body: { channel: E.c.channel, audience: E.c.audience } });
    E.count = r;
    if ($('#cnt')) $('#cnt').innerHTML = `<div class="count">${fmt(r.count)}</div><div style="margin-top:4px">${r.count === 1 ? 'person' : 'people'}${r.sample.length ? `, including ${esc(r.sample.slice(0, 3).join(', '))}` : ''}</div>
      ${r.unsubscribed ? `<div class="muted small" style="margin-top:8px">${plural(r.unsubscribed, 'person', 'people')} left out because they unsubscribed.</div>` : ''}${r.missingContact ? `<div class="muted small">${plural(r.missingContact, 'person', 'people')} left out with no ${E.c.channel === 'sms' ? 'phone number' : 'email address'}.</div>` : ''}
      ${!r.count ? `<div class="note warn" style="margin-top:12px">${icon('alert')}<div><b>No one matches yet</b>Pick a different segment, or import contacts first.</div></div>` : ''}`;
  } catch (e) { if ($('#cnt')) $('#cnt').innerHTML = `<span class="muted">${esc(e.message)}</span>`; }
}, 250);
const toggle = (arr, t) => { const i = arr.indexOf(t); if (i >= 0) arr.splice(i, 1); else arr.push(t); };
const audienceActions = {
  toMessage() { setTab('message'); }, toReview() { setTab('review'); },
  inc(el) { toggle(E.c.audience.include, el.dataset.t); E.c.audience.exclude = E.c.audience.exclude.filter((x) => x !== el.dataset.t); markDirty(); drawAudience(); },
  exc(el) { toggle(E.c.audience.exclude, el.dataset.t); E.c.audience.include = E.c.audience.include.filter((x) => x !== el.dataset.t); markDirty(); drawAudience(); },
  match(el) { E.c.audience.match = el.dataset.m; markDirty(); drawAudience(); },
};

/* Review tab */
async function drawReview() {
  const c = E.c, w = E.w, sms = c.channel === 'sms', a = c.audience;
  $('#panel').innerHTML = '<div class="skel"></div>';
  let count = 0;
  try { const r = await api(`/w/${w.id}/audience`, { method: 'POST', body: { channel: c.channel, audience: a } }); count = r.count; } catch (e) { /* shown below */ }
  const provider = sms ? S.providers.sms.configured : S.providers.email.configured;
  const placeholders = /\[REPLACE[^\]]*\]|example\.com\/replace-me/i.test([c.subject, c.preheader, c.body].join(' '));
  const checks = [
    sms ? [c.body.trim() ? 'ok' : 'bad', c.body.trim() ? 'Message written' : 'Write your message', 'message'] : [c.subject.trim() ? 'ok' : 'bad', c.subject.trim() ? `Subject: ${esc(sampleMerge(c.subject))}` : 'Add a subject line', 'message'],
    sms ? null : [c.body.trim() ? 'ok' : 'bad', c.body.trim() ? 'Message written' : 'Write your message', 'message'],
    [placeholders ? 'bad' : 'ok', placeholders ? 'Replace the [REPLACE: …] notes and the example.com link before sending' : 'No placeholder text left', 'message'],
    [a.mode === 'tags' && !a.include.length ? 'bad' : count ? 'ok' : 'bad', a.mode === 'tags' && !a.include.length ? 'Pick at least one segment' : count ? `${plural(count, 'person', 'people')} will receive this` : 'No one matches this audience', 'audience'],
    sms ? null : [w.fromEmail ? 'ok' : 'bad', w.fromEmail ? `Sent from ${esc(w.fromName)} &lt;${esc(w.fromEmail)}&gt;` : 'Add a sender email for this client', 'clients'],
    [provider ? 'ok' : 'bad', provider ? (sms ? 'Text messaging is connected' : 'Email sending is connected') : (sms ? 'Text messaging is not connected yet' : 'Email sending is not connected yet'), 'clients'],
    [E.tested ? 'ok' : 'warn', E.tested ? 'You sent yourself a test' : 'Recommended: send yourself a test first', 'message'],
  ].filter(Boolean);
  const blocked = checks.some((x) => x[0] === 'bad');
  $('#panel').innerHTML = `<div style="max-width:720px"><h2>Ready to send?</h2><p class="muted">Check each line. Once people start receiving it, it cannot be taken back.</p>
    <ul class="checks">${checks.map(([s, t, go]) => `<li><span class="mk ${s === 'ok' ? '' : s}">${icon(s === 'ok' ? 'check' : s === 'warn' ? 'alert' : 'x', 15)}</span><span style="flex:1">${t}</span>${s === 'ok' ? '' : `<button class="btn sm link" data-act="goFix" data-go="${go}">Fix</button>`}</li>`).join('')}</ul>
    <div class="actions" style="margin-top:22px"><button class="btn" data-act="toAudience2">Back</button><button class="btn gold" data-act="send" ${blocked ? 'disabled' : ''}>${icon('send', 18)}Send to ${fmt(count)} ${count === 1 ? 'person' : 'people'}</button></div></div>`;
  E.count = { count };
}
const reviewActions = {
  toAudience2() { setTab('audience'); },
  goFix(el) { const g = el.dataset.go; if (g === 'clients') location.hash = '#/clients'; else setTab(g); },
  async send() {
    if (E.dirty) await saveDraft();
    const n = (E.count && E.count.count) || 0, c = E.c, w = E.w;
    openModal({ title: `Send to ${plural(n, 'person', 'people')}?`, body: `<p><b>${esc(c.name)}</b> goes to ${plural(n, 'person', 'people')} in ${esc(w.name)}${c.channel === 'email' ? ` from <b>${esc(w.fromEmail)}</b>` : ''}.</p><p class="muted">Keep this page open while it sends. If you close it, you can continue from the campaign page.</p>`,
      actions: [{ label: 'Not yet' }, { label: 'Send now', cls: 'gold', onClick: async () => {
        await api(`/w/${w.id}/campaigns/${c.id}/start`, { method: 'POST' }); E.dirty = false; E.c = null;
        if (location.hash === '#/campaigns/' + c.id) route(); else location.hash = '#/campaigns/' + c.id; } }] });
  },
};

/* ================================================================== */
/* Campaign: sending and report                                        */
/* ================================================================== */
let loopId = 0, wakeLock = null;
const R = { c: null, r: null, err: '', running: false };
function stopLoop() { loopId++; R.running = false; if (wakeLock) { try { wakeLock.release(); } catch (e) { /* ignore */ } wakeLock = null; } }

async function reportView(d) {
  R.c = d.campaign; R.r = d.report; R.err = '';
  drawReport();
  if (R.c.status === 'sending') runLoop();
}
async function runLoop() {
  const my = ++loopId, w = curWs(); R.running = true; let errs = 0;
  try { if (navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* not available */ }
  drawReport();
  while (my === loopId) {
    try {
      const d = await api(`/w/${w.id}/campaigns/${R.c.id}/batch`, { method: 'POST' });
      if (my !== loopId) return;
      R.c = d.campaign; R.r = d.report; R.err = ''; errs = 0; drawReport();
      if (d.done || R.c.status !== 'sending') break;
    } catch (e) {
      if (my !== loopId) return;
      R.err = e.message; errs++; drawReport();
      if (errs >= 4) break;
      await sleep(2500);
    }
  }
  if (my === loopId) { R.running = false; drawReport(); if (R.c.status === 'sent') toast('Campaign finished'); }
}
function drawReport() {
  const c = R.c, r = R.r; if (!c || !$('#view')) return;
  const total = r.total || 1, pct = (n) => (n / total * 100).toFixed(2) + '%';
  const done = r.sent + r.failed + r.skipped, live = c.status === 'sending' && R.running;
  const sms = c.channel === 'sms';
  const headline = c.status === 'sent' ? 'Finished' : c.status === 'paused' ? 'Paused' : R.running ? 'Sending' : 'Ready to continue';
  const body = `<a class="back" href="#/campaigns">${icon('back', 18)}Campaigns</a>
    <div class="head"><div><h1>${esc(c.name)}</h1><p>${sms ? 'Text message' : 'Email'} sent by ${esc(c.startedBy || c.createdBy || 'the team')} on ${when(c.startedAt)}. ${statusPill(c)}</p></div>
      <div class="actions">${c.status === 'sending' && R.running ? `<button class="btn" data-act="pause">${icon('pause', 18)}Pause</button>` : ''}${c.status === 'paused' ? `<button class="btn primary" data-act="resume">${icon('play', 18)}Resume sending</button>` : ''}${c.status === 'sending' && !R.running ? `<button class="btn primary" data-act="continue">${icon('play', 18)}Continue sending</button>` : ''}${r.failed && c.status !== 'sending' ? `<button class="btn" data-act="retry">${icon('retry', 18)}Retry ${fmt(r.failed)} failed</button>` : ''}<button class="btn" data-act="dup">${icon('copy', 18)}Duplicate</button>${c.status !== 'sending' ? `<button class="btn danger" data-act="delCamp" aria-label="Delete campaign">${icon('trash', 18)}</button>` : ''}</div></div>
    ${c.status === 'paused' && c.pauseReason ? `<div class="note warn">${icon('alert')}<div><b>Sending is paused</b>${esc(c.pauseReason)}${/domain|verif|key|auth|forbid|unauthor|token/i.test(c.pauseReason) ? '<br>This usually means the sender domain or API key needs attention. Nobody was skipped. Fix it, then resume.' : ''}</div></div>` : ''}
    ${R.err ? `<div class="note bad">${icon('alert')}<div><b>Connection problem</b>${esc(R.err)}. ${R.running ? 'Trying again…' : 'Press Continue sending when you are back online.'}</div></div>` : ''}
    <div class="sec" style="margin-top:6px"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:10px"><div class="big">${fmt(done)}<span class="muted" style="font:500 20px var(--f-body)"> of ${fmt(r.total)}</span></div><div class="muted">${headline}${live ? ', keep this page open' : ''}</div></div>
      <div class="runway ${live ? 'live' : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="${r.total}" aria-valuenow="${done}"><span class="s sent" style="width:${pct(r.sent)}"></span><span class="s fail" style="width:${pct(r.failed)}"></span><span class="s skip" style="width:${pct(r.skipped)}"></span></div>
      <div class="figures"><div class="fig"><b>${fmt(r.sent)}</b><span>sent</span></div><div class="fig"><b style="${r.failed ? 'color:var(--bad)' : ''}">${fmt(r.failed)}</b><span>failed</span></div><div class="fig"><b>${fmt(r.skipped)}</b><span>skipped</span></div><div class="fig"><b>${fmt(r.remaining)}</b><span>left to send</span></div>${sms ? '' : `<div class="fig"><b>${fmt(r.unsubscribed)}</b><span>unsubscribed</span></div>`}${!sms && c.trackClicks ? `<div class="fig"><b>${fmt(r.uniqueClickers || 0)}</b><span>people clicked</span></div>` : ''}</div>
      <p class="muted small">"Sent" means your provider accepted the message. Skipped means the person unsubscribed or was removed after sending began.</p></div>
    ${!sms && r.links && r.links.length ? `<div class="sec"><div class="sh"><h2>Links</h2></div><table class="tbl"><thead><tr><th>Link</th><th style="width:80px">Clicks</th></tr></thead><tbody>${r.links.map((l) => `<tr><td>${esc(l.url.replace(/[?&]utm_[^&]*/g, '').replace(/\?$/, ''))}</td><td>${fmt(l.clicks)}</td></tr>`).join('')}</tbody></table><p class="muted small" style="margin-top:8px">Some email apps open links automatically to scan for viruses, so click counts can run a little high.</p></div>` : ''}
    ${r.failures && r.failures.length ? `<div class="sec"><div class="sh"><h2>Failed (${fmt(r.failed)})</h2></div><table class="tbl"><thead><tr><th>Contact</th><th>Why</th></tr></thead><tbody>${r.failures.map((f) => `<tr><td>${esc(f.name || f.to)}<br><span class="muted small">${esc(f.name ? f.to : '')}</span></td><td>${esc(f.error)}</td></tr>`).join('')}</tbody></table>${r.failed > r.failures.length ? `<p class="muted small">Showing the first ${r.failures.length}.</p>` : ''}</div>` : ''}`;
  $('#view').innerHTML = body;
}
const reportActions = {
  async pause() { stopLoop(); const d = await api(`/w/${curWs().id}/campaigns/${R.c.id}/pause`, { method: 'POST' }); R.c = d.campaign; R.r = d.report; drawReport(); },
  async resume() { const d = await api(`/w/${curWs().id}/campaigns/${R.c.id}/resume`, { method: 'POST' }); R.c = d.campaign; R.r = d.report; runLoop(); },
  continue() { R.err = ''; runLoop(); },
  async retry() { const d = await api(`/w/${curWs().id}/campaigns/${R.c.id}/retry`, { method: 'POST' }); R.c = d.campaign; R.r = d.report; runLoop(); },
  async dup() { const d = await api(`/w/${curWs().id}/campaigns/${R.c.id}/duplicate`, { method: 'POST' }); toast('Copied as a new draft'); location.hash = '#/campaigns/' + d.campaign.id; },
  async delCamp() {
    if (!(await confirmBox('Delete this campaign?', 'The report goes away too. People who already received it keep it.', 'Delete', true))) return;
    await api(`/w/${curWs().id}/campaigns/${R.c.id}`, { method: 'DELETE' }); toast('Deleted'); location.hash = '#/campaigns';
  },
};

/* ================================================================== */
/* Team                                                                */
/* ================================================================== */
async function teamView() {
  skeleton();
  const d = isAdmin() ? await api('/users') : { users: [S.user] };
  view(`${head('Team', 'Everyone here can sign in and send campaigns. Only admins manage the team and delete clients.', isAdmin() ? `<button class="btn primary" data-act="addUser">${icon('plus', 18)}Add teammate</button>` : '')}
    <div class="rows">${d.users.map((u) => `<div class="row"><span class="ico">${icon('shield')}</span><div class="grow"><span class="title">${esc(u.name)}${u.email === S.user.email ? ' (you)' : ''}</span><span class="sub">${esc(u.email)}</span></div><span class="pill ${u.role === 'admin' ? 'ok' : ''}">${u.role === 'admin' ? 'Admin' : 'Editor'}</span>${isAdmin() && u.email !== S.user.email ? `<button class="btn sm" data-act="editUser" data-e="${esc(u.email)}" data-n="${esc(u.name)}" data-r="${u.role}">Manage</button>` : ''}</div>`).join('')}</div>
    <div class="sec"><div class="sh"><h2>Change your password</h2></div><form id="pw" style="max-width:420px;padding-top:14px"><label class="field"><span>Current password</span><input type="password" id="pc" autocomplete="current-password"></label><label class="field"><span>New password</span><input type="password" id="pn" autocomplete="new-password"><small>At least 10 characters.</small></label><button class="btn primary" type="submit">Change password</button></form></div>`, 'Team');
  $('#pw').addEventListener('submit', async (e) => { e.preventDefault(); try { await api('/password', { method: 'POST', body: { current: $('#pc').value, next: $('#pn').value } }); toast('Password changed'); e.target.reset(); } catch (err) { fail(err); } });
}
const teamActions = {
  addUser() {
    openModal({ title: 'Add teammate', body: `<label class="field"><span>Name</span><input type="text" id="un"></label><label class="field"><span>Email</span><input type="email" id="ue" inputmode="email"></label><label class="field"><span>Starting password</span><input type="text" id="up" autocomplete="off"><small>At least 10 characters. Share it privately and ask them to change it after signing in.</small></label><label class="field"><span>Role</span><select id="ur"><option value="editor">Editor</option><option value="admin">Admin</option></select></label>`,
      actions: [{ label: 'Cancel' }, { label: 'Add teammate', cls: 'primary', onClick: async (m) => { await api('/users', { method: 'POST', body: { name: $('#un', m).value, email: $('#ue', m).value, password: $('#up', m).value, role: $('#ur', m).value } }); toast('Teammate added'); teamView(); } }] });
  },
  editUser(el) {
    const e = el.dataset.e;
    openModal({ title: el.dataset.n, body: `<label class="field"><span>Role</span><select id="ur"><option value="editor" ${el.dataset.r === 'editor' ? 'selected' : ''}>Editor</option><option value="admin" ${el.dataset.r === 'admin' ? 'selected' : ''}>Admin</option></select></label><label class="field"><span>Set a new password (optional)</span><input type="text" id="up" autocomplete="off"></label>`,
      actions: [{ label: 'Remove', cls: 'danger', onClick: async () => { if (!(await confirmBox('Remove this person?', 'They will be signed out and lose access.', 'Remove', true))) return true; await api('/users/' + encodeURIComponent(e), { method: 'DELETE' }); toast('Removed'); teamView(); } }, { label: 'Cancel' },
        { label: 'Save', cls: 'primary', onClick: async (m) => { const b = { role: $('#ur', m).value }; if ($('#up', m).value) b.password = $('#up', m).value; await api('/users/' + encodeURIComponent(e), { method: 'PUT', body: b }); toast('Saved'); teamView(); } }] });
  },
};

/* ================================================================== */
/* Click handling and start                                            */
/* ================================================================== */
const ACTIONS = Object.assign({}, clientActions, contactActions, editorActions, audienceActions, reviewActions, reportActions, teamActions, {
  newCampaign, tpl(el) { createFromTemplate(TEMPLATES.find((t) => t.id === el.dataset.id)).catch(fail); },
  addSugg(el) { const i = $('#it'), t = el.dataset.t, cur = i.value.split(',').map((x) => x.trim()).filter(Boolean); if (!cur.includes(t)) cur.push(t); i.value = cur.join(', '); },
});
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || !ACTIONS[el.dataset.act]) return;
  if (el.tagName === 'INPUT') return; // checkboxes use change
  Promise.resolve(ACTIONS[el.dataset.act](el)).catch(fail);
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.tagName === 'INPUT' && el.type === 'checkbox' && el.dataset.act && ACTIONS[el.dataset.act]) ACTIONS[el.dataset.act](el);
});
window.addEventListener('beforeunload', (e) => { if (E.dirty) { e.preventDefault(); e.returnValue = ''; } });

(async function boot() {
  try {
    const me = await api('/me'); S.user = me.user; await loadBase(); renderShell(); route();
  } catch (e) { if (!S.user) showLogin(); else fail(e); }
})();
})();
