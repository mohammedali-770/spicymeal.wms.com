'use strict';
// Marketing: short links, their QR codes and the public link page. Administrator and Marketing.
//
//   /go/<code>   sends the visitor on to the link's address. The code never changes (it is printed); the address behind it can.
//   /links       the link page: every link marked "on the link page", in Arabic and English.
//   /api/public/links   the same links as JSON. The public website shows them on its own links page (the one for the profiles).
// A link is never deleted, because a printed QR code may still be scanned: it is switched off, or it ends on its last day, and
// then opens the link page instead. Visits are counted per link and day (Riyadh), and apart for the QR code. Nothing about the
// visitor is kept: no address, device or cookie. Programs that only fetch a preview of the page are not counted.
const { randomInt } = require('node:crypto');
const qrcode = require('./vendor/qrcode-generator');
const S = require('./services');
const PG = require('./socialpages');
const { AppError, bad, notFound, now, today, audit } = S;

const PAGE = 0;                                   // mkt_link_days.link_id of the link page itself
const CODE = /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])$/;
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';   // no letters that are read as another (i, l, o, 0, 1)
const NOT_PEOPLE = /bot\b|crawl|spider|slurp|facebookexternalhit|facebookcatalog|meta-external|^WhatsApp\/|preview|curl\/|wget\/|python|node-fetch|okhttp|headless|monitor/i;
const must = (u) => { if (!u || !['ADMIN', 'MARKETING'].includes(u.role)) throw new AppError(403, 'Only the administrator or marketing can do this'); };
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function text(v, field, max, required) {
  if (v != null && typeof v !== 'string' && typeof v !== 'number') throw bad(`Invalid ${field}`);
  const s = String(v ?? '').trim();
  if (!s && required) throw bad(`${field} is required`);
  if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  return s || null;
}
/** ON, OFF (switched off) or ENDED (after its last day). */
const state = (l, d = today()) => (!l.active ? 'OFF' : l.last_day && l.last_day < d ? 'ENDED' : 'ON');

/** Where a link goes: a full https address, a page of this system that anyone can open, or a phone number (kept as tel:). */
function target(v) {
  const s = text(v, 'The address it opens', 1000, true);
  if (/^\/info(\/[a-z0-9-]{1,40})?$/.test(s)) return s;
  if (/^(tel:)?\s*\+?[\d\s()-]+$/i.test(s)) {
    const phone = s.replace(/[^\d+]/g, '');
    if (!/^\+?\d{7,15}$/.test(phone)) throw bad('Write the phone number in full, 7 to 15 digits');
    return `tel:${phone}`;
  }
  let u; try { u = new URL(s); } catch { u = null; }
  if (!u || u.protocol !== 'https:' || !u.hostname.includes('.') || u.username || u.password) throw bad('Write the full address, starting with https://, or a phone number');
  if (/^\/(go\/|links\/?$)/.test(u.pathname) && ownHosts().includes(u.host)) throw bad('A short link cannot open another short link or the link page');
  return u.href;
}
const ownHosts = () => [process.env.PUBLIC_URL, process.env.LINKS_URL].filter(Boolean).map((x) => { try { return new URL(x).host; } catch { return ''; } });

function newCode(db) {
  for (;;) {
    const c = Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    if (!db.prepare('SELECT 1 FROM mkt_links WHERE code=?').get(c)) return c;
  }
}

/* ---------- the list, one link, its QR code ---------- */
const sums = (db, from, to) => new Map(db.prepare('SELECT link_id, sum(visits) v, sum(scans) s FROM mkt_link_days WHERE day BETWEEN ? AND ? GROUP BY link_id').all(from, to).map((r) => [r.link_id, { visits: Number(r.v), scans: Number(r.s) }]));

function list(db, user, base) {
  must(user);
  const d = today(), week = sums(db, S.addDays(d, -6), d), month = sums(db, S.addDays(d, -29), d), all = sums(db, '0000-01-01', '9999-12-31');
  const zero = { visits: 0, scans: 0 };
  const figures = (id) => ({ week: week.get(id) || zero, month: month.get(id) || zero, all: all.get(id) || zero });
  const links = db.prepare('SELECT l.*, o.name offer_name FROM mkt_links l LEFT JOIN mkt_offers o ON o.id=l.offer_id ORDER BY l.id DESC').all()
    .map((l) => ({ ...l, state: state(l, d), ...figures(l.id) }));
  const rank = { ON: 0, ENDED: 1, OFF: 2 };
  links.sort((a, b) => rank[a.state] - rank[b.state] || b.month.visits - a.month.visits || b.id - a.id);
  return { base, page_url: pageUrl(), today: d, links, page: figures(PAGE),
    offers: db.prepare('SELECT id, name, start_day, end_day FROM mkt_offers ORDER BY start_day DESC, id DESC LIMIT 200').all(),
    pages: db.prepare('SELECT slug, title_ar, title_en FROM social_pages WHERE published=1 ORDER BY slug').all().map((p) => ({ ...p, path: `/info/${p.slug}` })) };
}

/** One link's visits, day by day, for the last 30 days (0 = the link page). */
function days(db, user, lid) {
  must(user);
  const id = String(lid) === '0' ? PAGE : S.id(lid, 'link');
  if (id !== PAGE && !db.prepare('SELECT 1 FROM mkt_links WHERE id=?').get(id)) throw notFound('Link not found');
  const d = today(), got = new Map(db.prepare('SELECT day, visits, scans FROM mkt_link_days WHERE link_id=? AND day>=?').all(id, S.addDays(d, -29)).map((r) => [r.day, r]));
  return { id, days: Array.from({ length: 30 }, (_, i) => { const day = S.addDays(d, i - 29), r = got.get(day); return { day, visits: r ? Number(r.visits) : 0, scans: r ? Number(r.scans) : 0 }; }) };
}

/** The QR code of a link: its squares row by row ("1" = dark), and the same as a picture. */
function qr(db, user, lid, base) {
  must(user);
  const l = db.prepare('SELECT id, code, name FROM mkt_links WHERE id=?').get(S.id(lid, 'link'));
  if (!l) throw notFound('Link not found');
  const url = `${base}/go/${l.code}?q`;
  const q = qrcode(0, 'M'); q.addData(url); q.make();
  const n = q.getModuleCount();
  return { id: l.id, code: l.code, name: l.name, url: `${base}/go/${l.code}`, rows: Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => (q.isDark(r, c) ? '1' : '0')).join('')),
    svg: q.createSvgTag({ cellSize: 10, margin: 40, scalable: true }) };
}

/* ---------- adding and changing ---------- */
function fields(db, b, old) {
  const v = (k) => (b[k] === undefined ? old[k] : b[k]);
  const on_page = v('on_page') ? 1 : 0;
  const f = { name: text(v('name'), 'Link name', 120, true), target: target(v('target')), last_day: v('last_day') || null, offer_id: v('offer_id') || null, active: v('active') === undefined || v('active') ? 1 : 0,
    on_page, title_ar: text(v('title_ar'), 'Arabic title', 80, !!on_page), title_en: text(v('title_en'), 'English title', 80, !!on_page), place: null };
  if (f.last_day && !isDate(f.last_day)) throw bad('Choose a correct date for Works until');
  if (f.offer_id) { f.offer_id = S.id(f.offer_id, 'offer'); if (!db.prepare('SELECT 1 FROM mkt_offers WHERE id=?').get(f.offer_id)) throw notFound('Offer not found'); }
  const place = v('place');
  if (on_page && place != null && place !== '') { f.place = Number(place); if (!Number.isInteger(f.place) || f.place < 1 || f.place > 99) throw bad('The place on the page is a number from 1 to 99'); }
  return f;
}

function save(db, user, lid, body = {}) {
  must(user);
  return db.tx(() => {
    const old = lid == null ? null : db.prepare('SELECT * FROM mkt_links WHERE id=?').get(S.id(lid, 'link'));
    if (lid != null && !old) throw notFound('Link not found');
    const f = fields(db, body, old || {});
    const vals = [f.name, f.target, f.last_day, f.offer_id, f.active, f.on_page, f.title_ar, f.title_en, f.place];
    if (old) {
      if (body.code !== undefined && String(body.code).trim().toLowerCase() !== old.code) throw bad('The short name cannot be changed, because it may already be printed. Add a new link instead');
      db.prepare('UPDATE mkt_links SET name=?, target=?, last_day=?, offer_id=?, active=?, on_page=?, title_ar=?, title_en=?, place=?, updated_by=?, updated_at=? WHERE id=?').run(...vals, user.id, now(), old.id);
      const said = [f.target !== old.target && `now opens ${f.target} (before: ${old.target})`, f.active !== old.active && (f.active ? 'switched on' : 'switched off'), f.last_day !== old.last_day && (f.last_day ? `works until ${f.last_day}` : 'no end date')].filter(Boolean);
      audit(db, user, 'MKT_LINK_EDIT', 'mkt_links', old.id, `Short link "${old.code}" changed${said.length ? `: ${said.join(', ')}` : ''}`);
      return db.prepare('SELECT * FROM mkt_links WHERE id=?').get(old.id);
    }
    const code = String(body.code ?? '').trim().toLowerCase() || newCode(db);
    if (!CODE.test(code)) throw bad('The short name is 2 to 30 small English letters, digits or dashes');
    if (db.prepare('SELECT 1 FROM mkt_links WHERE code=?').get(code)) throw bad('Another link already has this short name');
    const id = Number(db.prepare('INSERT INTO mkt_links (code, name, target, last_day, offer_id, active, on_page, title_ar, title_en, place, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(code, ...vals, user.id, now()).lastInsertRowid);
    audit(db, user, 'MKT_LINK_ADD', 'mkt_links', id, `Short link "${code}" added: ${f.name}, opens ${f.target}`);
    return db.prepare('SELECT * FROM mkt_links WHERE id=?').get(id);
  });
}

// the links every restaurant's page needs, so that Marketing starts from a full page; the website shows the same list by itself until then
const USUAL = [
  ['iphone', 'iPhone app', 'https://apps.apple.com/sa/app/spicy-meal-sa/id6836319823', 'حمّل التطبيق للآيفون', 'Get the iPhone app'],
  ['android', 'Android app', 'https://play.google.com/store/apps/details?id=sa.com.spicymeal.app', 'حمّل التطبيق للأندرويد', 'Get the Android app'],
  ['menu', 'Menu and ordering', 'https://order.lazywait.com/store/spicymeal?utm_source=spicymeal.com.sa&utm_medium=website&utm_campaign=order&utm_content=links', 'المنيو والطلب', 'Menu and ordering'],
  ['branches', 'Branches', 'https://www.spicymeal.com.sa/branches', 'فروعنا', 'Our branches'],
  ['call', 'Phone', 'tel:920031495', 'اتصل بنا: 9200 31495', 'Call us: 9200 31495'],
  ['website', 'Website', 'https://www.spicymeal.com.sa/', 'الموقع الرسمي', 'Official website'],
  ['instagram', 'Instagram', 'https://www.instagram.com/spicymeal/', 'إنستغرام', 'Instagram'],
  ['tiktok', 'TikTok', 'https://www.tiktok.com/@spicymeal', 'تيك توك', 'TikTok'],
  ['whatsapp', 'WhatsApp', 'https://wa.me/966920031495', 'واتساب', 'WhatsApp'],
];
/** Adds the usual links to an empty link page. A short name already in use is left alone and another one is made. */
function starter(db, user) {
  must(user);
  return db.tx(() => {
    if (db.prepare('SELECT 1 FROM mkt_links WHERE on_page=1 LIMIT 1').get()) throw bad('The link page already has links');
    USUAL.forEach(([code, name, to, title_ar, title_en], i) => save(db, user, null, { name, target: to, title_ar, title_en, on_page: true, place: i + 1,
      code: db.prepare('SELECT 1 FROM mkt_links WHERE code=?').get(code) ? '' : code }));
    return { added: USUAL.length };
  });
}

/** An offer's links, with their visits during the offer's days. */
function ofOffer(db, offer) {
  return db.prepare(`SELECT l.id, l.name, l.code, coalesce(sum(d.visits),0) visits, coalesce(sum(d.scans),0) scans
    FROM mkt_links l LEFT JOIN mkt_link_days d ON d.link_id=l.id AND d.day BETWEEN ? AND ? WHERE l.offer_id=? GROUP BY l.id, l.name, l.code ORDER BY visits DESC, l.id`)
    .all(offer.start_day, offer.end_day, offer.id).map((r) => ({ ...r, visits: Number(r.visits), scans: Number(r.scans) }));
}

/* ---------- visitors (anyone) ---------- */
function count(db, id, scan, agent) {
  if (!agent || NOT_PEOPLE.test(agent)) return;
  try {
    db.prepare('INSERT INTO mkt_link_days (link_id, day, visits, scans) VALUES (?,?,1,?) ON CONFLICT (link_id, day) DO UPDATE SET visits=mkt_link_days.visits+1, scans=mkt_link_days.scans+excluded.scans').run(id, today(), scan ? 1 : 0);
  } catch (e) { console.error('Link visit not counted:', e.message); }   // the visitor still gets where they were going
}

/** GET /go/<code> → { status, location } or the link page, saying that the link is not in use. */
function go(db, code, { scan = false, agent = '', head = false } = {}) {
  const l = db.prepare('SELECT * FROM mkt_links WHERE code=?').get(String(code).toLowerCase());
  const st = l ? state(l) : null;
  if (st) { if (!head) count(db, l.id, scan, agent); }
  if (st === 'ON') return { status: 302, location: l.target };
  return { status: 404, html: html(db, st === 'ENDED' ? 'ENDED' : 'MISSING') };
}

/** GET /links → the link page. */
function page(db, { agent = '', head = false } = {}) {
  if (!head) count(db, PAGE, false, agent);
  return { status: 200, html: html(db, null) };
}

/** The links page on the public website, the one to put in the social profiles. */
const pageUrl = () => String(process.env.LINKS_PAGE_URL || 'https://www.spicymeal.com.sa/links').replace(/\/+$/, '');

const onPage = (db) => { const d = today(); return db.prepare('SELECT * FROM mkt_links WHERE on_page=1 AND active=1 ORDER BY coalesce(place, 100), id').all().filter((l) => state(l, d) === 'ON'); };

/** GET /api/public/links → what the public website shows: titles and addresses, nothing for staff. */
function publicList(db, base) {
  return { links: onPage(db).map((l) => ({ title_ar: l.title_ar, title_en: l.title_en, target: l.target.startsWith('/') ? base + l.target : l.target,
    href: l.target.startsWith('tel:') ? l.target : `${base}/go/${l.code}` })) };   // a phone number is dialled straight from the button, so those taps are not counted
}

const NOTE = { ENDED: { ar: 'انتهى هذا الرابط. هذه روابطنا الحالية:', en: 'This link has ended. These are our current links:' }, MISSING: { ar: 'هذا الرابط غير مستخدم. هذه روابطنا الحالية:', en: 'This link is not in use. These are our current links:' } };
function html(db, note) {
  const links = onPage(db);
  const part = (lang) => `<section id="${lang}" lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
    <h1>${lang === 'ar' ? 'روابط سبايسي ميل' : 'Spicy Meal links'}</h1>
    ${note && links.length ? `<p class="muted">${NOTE[note][lang]}</p>` : ''}
    ${links.length ? `<nav class="pub-links">${links.map((l) => `<a class="btn" href="${esc(l.target.startsWith('tel:') ? l.target : `/go/${l.code}`)}">${esc(lang === 'ar' ? l.title_ar : l.title_en)}</a>`).join('')}</nav>`
    : `<p class="muted">${note ? (lang === 'ar' ? 'هذا الرابط لم يعد مستخدمًا.' : 'This link is no longer in use.') : (lang === 'ar' ? 'لا توجد روابط حاليًا.' : 'There are no links at the moment.')}</p>`}
  </section>`;
  return PG.shell('سبايسي ميل · Spicy Meal', `<header class="pub-top"><div><b>سبايسي ميل · Spicy Meal</b><nav aria-label="Language"><a href="#ar" lang="ar">العربية</a><a href="#en" lang="en">English</a></nav></div></header>
  <main class="pub">
  ${part('ar')}
  ${part('en')}
  </main>`);
}

module.exports = { list, days, qr, save, starter, ofOffer, go, page, publicList };
