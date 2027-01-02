'use strict';
// Customer Inbox, the public information pages (administrator and Marketing write them, anyone may read them).
//
//   One page per subject customers ask about most: offers, branches, working hours, how to order, the menu, where the meat comes
//   from. Marketing can add more pages, one for every Instagram highlight.
//   Each has its own address, /info/<subject>, that can be linked from Instagram, a QR code or a message, with no sign-in.
//   The same text is given to the AI (socialai.js), so what a customer reads and what the AI answers never disagree.
//   A page can also show the list the ERP already keeps (running offers, the branches and their hours, the menu with prices).
//   Every change is written to the audit log with the text as it was before.
const S = require('./services');
const BR = require('./socialbranches');
const WO = require('./weboffers');
const { AppError, bad, notFound, now, audit } = S;

const TOPICS = ['offers', 'branches', 'hours', 'order', 'menu', 'sources'];
const NAMES = {
  offers: { ar: 'العروض', en: 'Offers' },
  branches: { ar: 'الفروع', en: 'Branches' },
  hours: { ar: 'أوقات العمل', en: 'Working hours' },
  order: { ar: 'للطلب', en: 'How to order' },
  menu: { ar: 'قائمة الطعام', en: 'Menu' },
  sources: { ar: 'مصادر اللحوم', en: 'Meat sources' },
};
const AUTO = ['offers', 'branches', 'hours', 'menu']; // subjects the ERP already keeps a list for
const MAX_TITLE = 80, MAX_BODY = 6000, MAX_OWN = 30;
// The text each page starts with: what Mohammed confirmed (24 Dec 2026) and the Meat sources highlight. Marketing changes it from then on.
const USUAL = {
  offers: { ar: '', en: '', auto: 1 },
  branches: { ar: 'الرقم الموحد لجميع الفروع: 920031495', en: 'One number for all branches: 920031495', auto: 1 },
  hours: { ar: '', en: '', auto: 1 },
  order: { ar: 'اطلب توصيل أو استلام:\n\n- من الموقع: https://order.lazywait.com/store/spicymeal\n- من التطبيق: https://www.spicymeal.com.sa/links\n- بالاتصال على الرقم الموحد لجميع الفروع: 920031495\n\nالحد الأدنى لطلب التوصيل 25 ريالًا في جميع الفروع.',
    en: 'Order delivery or pickup:\n\n- On the website: https://order.lazywait.com/store/spicymeal\n- In the app: https://www.spicymeal.com.sa/links\n- By phone, one number for all branches: 920031495\n\nThe smallest delivery order is 25 SAR at all branches.', auto: 0 },
  menu: { ar: 'القائمة بالصور: https://www.spicymeal.com.sa/menu', en: 'The menu with pictures: https://www.spicymeal.com.sa/en/menu', auto: 1 },
  sources: { ar: '# الدجاج\n- دواجن الدوحة\n- التقى للدواجن\n- الفروج الذهبي\n- أبناء علي التاروتي\n\n# اللحوم\n- شركة أبناء علي التاروتي\n\n# الروبيان\n- محلي', en: '# Chicken\n- Doha Poultry\n- Al Tuqa Poultry\n- Golden Chicken\n- Abnaa Ali Al-Tarouti\n\n# Meat\n- Abnaa Ali Al-Tarouti Company\n\n# Shrimp\n- Local', auto: 0 },
};
const must = (u) => { if (!u || !['ADMIN', 'MARKETING'].includes(u.role)) throw new AppError(403, 'Only the administrator or marketing can do this'); };
const clean = (v) => String(v ?? '').replace(/\r\n?/g, '\n').trim();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** The address the pages are opened from, when the server knows it (PUBLIC_URL). */
const base = () => (process.env.PUBLIC_URL ? String(process.env.PUBLIC_URL).replace(/\/$/, '') : '');

const row = (db, slug) => db.prepare('SELECT * FROM social_pages WHERE slug=?').get(slug);
const nameOf = (p) => NAMES[p.slug]?.en || p.title_en;
const order = (x, y) => (TOPICS.includes(x.slug) ? TOPICS.indexOf(x.slug) : 99) - (TOPICS.includes(y.slug) ? TOPICS.indexOf(y.slug) : 99) || Number(x.id) - Number(y.id); // ours first, then the added ones as they came
const blank = (slug) => ({ slug, title_ar: NAMES[slug].ar, title_en: NAMES[slug].en, body_ar: '', body_en: '', published: 0, auto_list: 0, updated_at: null, updated_by: null });
const shown = (p) => !!(p && p.published && (p.body_ar || p.body_en || p.auto_list));

/* ---------- writing (administrator and Marketing) ---------- */
function list(db, user) {
  must(user);
  const rows = db.prepare('SELECT p.*, u.name updated_name FROM social_pages p LEFT JOIN users u ON u.id=p.updated_by').all();
  return {
    base: base(),
    branches_read_at: BR.lastRead(db),                                       // the last time the ordering app gave the branches and hours
    to_fill: TOPICS.filter((slug) => !rows.some((r) => r.slug === slug)).length,
    pages: [...TOPICS.map((slug) => rows.find((r) => r.slug === slug) || blank(slug)), ...rows.filter((r) => !TOPICS.includes(r.slug)).sort(order)].map((p) => {
      const slug = p.slug;
      return { slug, name: nameOf(p), own: !TOPICS.includes(slug), title_ar: p.title_ar, title_en: p.title_en, body_ar: p.body_ar, body_en: p.body_en, published: !!p.published, auto_list: !!p.auto_list,
        can_auto: AUTO.includes(slug), path: `/info/${slug}`, updated_at: p.updated_at, updated_by: p.updated_name || null };
    }),
  };
}
function save(db, user, slug, b = {}) {
  must(user);
  const had = row(db, slug);
  if (!had && !TOPICS.includes(slug)) throw notFound('Page not found');
  const n = { title_ar: clean(b.title_ar) || NAMES[slug]?.ar || had.title_ar, title_en: clean(b.title_en) || NAMES[slug]?.en || had.title_en, body_ar: clean(b.body_ar), body_en: clean(b.body_en),
    published: b.published ? 1 : 0, auto_list: b.auto_list && AUTO.includes(slug) ? 1 : 0 };
  if (n.title_ar.length > MAX_TITLE || n.title_en.length > MAX_TITLE) throw bad('The title is too long (at most 80 characters)');
  if (n.body_ar.length > MAX_BODY || n.body_en.length > MAX_BODY) throw bad('The text is too long (at most 6000 characters)');
  if (n.published && !(n.body_ar || n.body_en || n.auto_list)) throw bad('Write the text before showing the page to customers');
  db.tx(() => {
    const p = row(db, slug), at = now();
    if (p) db.prepare('UPDATE social_pages SET title_ar=?, title_en=?, body_ar=?, body_en=?, published=?, auto_list=?, updated_by=?, updated_at=? WHERE slug=?').run(n.title_ar, n.title_en, n.body_ar, n.body_en, n.published, n.auto_list, user.id, at, slug);
    else db.prepare('INSERT INTO social_pages (slug, title_ar, title_en, body_ar, body_en, published, auto_list, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?)').run(slug, n.title_ar, n.title_en, n.body_ar, n.body_en, n.published, n.auto_list, user.id, at);
    const was = p || blank(slug);
    const said = [n.published !== (was.published ? 1 : 0) && (n.published ? 'shown to customers' : 'hidden from customers'), (n.body_ar !== was.body_ar || n.body_en !== was.body_en) && 'text changed',
      (n.title_ar !== was.title_ar || n.title_en !== was.title_en) && 'title changed', n.auto_list !== (was.auto_list ? 1 : 0) && (n.auto_list ? 'ERP list shown' : 'ERP list hidden')].filter(Boolean);
    // the earlier text stays readable in the audit log
    audit(db, user, 'SOCIAL_PAGE', 'social_pages', null, `Public page "${nameOf({ slug, title_en: n.title_en })}": ${said.join(', ') || 'saved, nothing changed'}`,
      { slug, before: { title_ar: was.title_ar, title_en: was.title_en, body_ar: was.body_ar, body_en: was.body_en, published: !!was.published, auto_list: !!was.auto_list } });
  });
  return list(db, user);
}

/** A page for another subject, hidden until Marketing writes it and shows it. Its address comes from the English title. */
function add(db, user, b = {}) {
  must(user);
  const ar = clean(b.title_ar), en = clean(b.title_en);
  if (!ar || !en) throw bad('Write the title in Arabic and in English');
  if (ar.length > MAX_TITLE || en.length > MAX_TITLE) throw bad('The title is too long (at most 80 characters)');
  const slug = en.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '');
  if (!slug) throw bad('Write the English title in English letters: the page link is made from it');
  db.tx(() => {
    if (TOPICS.includes(slug) || row(db, slug)) throw bad('There is already a page with this link. Choose another English title.');
    if (db.prepare('SELECT COUNT(*) n FROM social_pages').get().n >= TOPICS.length + MAX_OWN) throw bad('There are too many pages. Remove one first.');
    db.prepare("INSERT INTO social_pages (slug, title_ar, title_en, body_ar, body_en, published, auto_list, updated_by, updated_at) VALUES (?,?,?,'','',0,0,?,?)").run(slug, ar, en, user.id, now());
    audit(db, user, 'SOCIAL_PAGE', 'social_pages', null, `Public page "${en}" added`, { slug });
  });
  return { ...list(db, user), added: slug };
}
/** Takes away a page Marketing added. The usual subjects can only be hidden. */
function remove(db, user, slug) {
  must(user);
  const p = TOPICS.includes(slug) ? null : row(db, slug);
  if (!p) throw notFound('Page not found');
  db.tx(() => {
    db.prepare('DELETE FROM social_pages WHERE id=?').run(p.id);
    audit(db, user, 'SOCIAL_PAGE', 'social_pages', null, `Public page "${p.title_en}" removed`, { slug, before: { title_ar: p.title_ar, title_en: p.title_en, body_ar: p.body_ar, body_en: p.body_en, published: !!p.published } });
  });
  return list(db, user);
}
/** Writes the agreed text into every usual page nobody has written yet, and shows them. A page already saved is left alone. */
function fill(db, user) {
  must(user);
  return db.tx(() => {
    for (const slug of TOPICS) if (!row(db, slug)) save(db, user, slug, { body_ar: USUAL[slug].ar, body_en: USUAL[slug].en, auto_list: USUAL[slug].auto, published: true });
    return list(db, user);
  });
}

/* ---------- the list the ERP already keeps ---------- */
const money = (h) => (h / 100).toFixed(2).replace(/\.00$/, '');
/** Lines for one subject, in one language: [{ head }], [{ text }] or a branch [{ text, more, map }]. Empty when the ERP has nothing. */
function autoLines(db, slug, lang) {
  const ar = lang === 'ar';
  if (slug === 'offers') {
    // only the offers Marketing shows to customers, in the words written for them (weboffers.js)
    return WO.running(db).map((o) => ({ text: o[lang].title, more: [...o[lang].text.split('\n').map((l) => l.trim()).filter(Boolean), `${ar ? 'حتى' : 'Until'} ${day(o.end_day, lang)}`,
      ...(o[lang].branches.length ? [`${ar ? 'في فروع' : 'Only at'}: ${o[lang].branches.join(ar ? '، ' : ', ')}`] : [])] }));
  }
  if (slug === 'hours') {
    return BR.list(db).map((b) => b[lang]).filter((b) => b.hours).map((b) => ({ text: `${b.name}: ${b.hours}` }));
  }
  if (slug === 'branches') return BR.list(db).map((b) => ({ text: b[lang].name, more: [b[lang].area, b[lang].hours].filter(Boolean), map: b.map }));
  if (slug === 'menu') {
    const out = []; let cat = null;
    for (const m of require('./pos').menu(db).items.slice(0, 400)) {
      const c = (ar ? m.category_ar : m.category_en) || m.category_en || m.category_ar || '';
      if (c !== cat) { cat = c; if (c) out.push({ head: c }); }
      out.push({ text: `${(ar ? m.name_ar : m.name_en) || m.name_ar || m.name_en}: ${m.sizes.map((z) => `${z.size ? `${z.size} ` : ''}${money(z.price_h)} ${ar ? 'ريال' : 'SAR'}`).join(ar ? '، ' : ', ')}` });
    }
    return out;
  }
  return [];
}

/* ---------- what the AI reads ---------- */
/** The pages customers can read, as facts for the AI, each with its link when the server knows its own address. */
function forAi(db) {
  const b = base();
  return db.prepare('SELECT * FROM social_pages WHERE published=1').all().filter(shown).sort(order).map((p) => {
    const auto = p.auto_list ? autoLines(db, p.slug, 'en').map((l) => (l.head ? `${l.head}:` : `- ${[l.text, ...(l.more || []), l.map].filter(Boolean).join(' | ')}`)).join('\n') : '';
    return [`${nameOf(p)}${b ? ` (customers can read this page at ${b}/info/${p.slug})` : ''}`, p.body_ar, p.body_en, auto].filter(Boolean).join('\n');
  }).join('\n\n');
}

/* ---------- reading (anyone) ---------- */
// Plain text to HTML: an empty line starts a paragraph, "- " a list line, "# " a small heading; https links and our 9200 number become links.
const linked = (s) => esc(s).replace(/https:\/\/[^\s<]+[^\s<.,;:!?)\]»]|\b9200\d{5}\b/g, (u) => (u.startsWith('https') ? `<a href="${u}" rel="noopener">${u}</a>` : `<a href="tel:${u}">${u}</a>`));
function toHtml(text) {
  const out = []; let list = [], para = [];
  const flush = () => { if (list.length) { out.push(`<ul>${list.map((l) => `<li>${linked(l)}</li>`).join('')}</ul>`); list = []; } if (para.length) { out.push(`<p>${para.map(linked).join('<br>')}</p>`); para = []; } };
  for (const raw of String(text || '').split('\n')) {
    const l = raw.trim();
    if (!l) { flush(); continue; }
    if (/^#\s+/.test(l)) { flush(); out.push(`<h3>${esc(l.replace(/^#\s+/, ''))}</h3>`); continue; }
    if (/^[-•]\s+/.test(l)) { if (para.length) flush(); list.push(l.replace(/^[-•]\s+/, '')); continue; }
    if (list.length) flush();
    para.push(l);
  }
  flush();
  return out.join('');
}
const item = (l, lang) => (l.more ? `<b>${esc(l.text)}</b>${l.more.map((m) => `<br>${esc(m)}`).join('')}${l.map ? `<br><a href="${esc(l.map)}" rel="noopener">${lang === 'ar' ? 'الموقع على الخريطة' : 'Open in Maps'}</a>` : ''}` : esc(l.text));
const autoHtml = (lines, lang) => { let h = '', open = false; for (const l of lines) { if (l.head) { if (open) { h += '</ul>'; open = false; } h += `<h3>${esc(l.head)}</h3>`; } else { if (!open) { h += '<ul>'; open = true; } h += `<li>${item(l, lang)}</li>`; } } return h + (open ? '</ul>' : ''); };
const day = (iso, lang) => { try { return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { timeZone: 'Asia/Riyadh', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso)); } catch { return String(iso).slice(0, 10); } };
const shell = (title, body) => `<!doctype html>
<html lang="ar">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#171311">
  <meta name="color-scheme" content="light only">
  <title>${esc(title)}</title>
  <link rel="icon" href="/icon-64.png" type="image/png">
  <link rel="stylesheet" href="/css/tokens.css">
  <link rel="stylesheet" href="/css/base.css">
  <link rel="stylesheet" href="/css/components.css">
  <link rel="stylesheet" href="/css/public.css">
</head>
<body>
${body}
</body>
</html>
`;
/** When what the page says was last known to be right: a list is as fresh as its source, the rest is the day it was written. */
function fresh(db, p) {
  const at = !p.auto_list ? null : p.slug === 'offers' ? now() : p.slug === 'menu' ? require('./pos').menu(db).version : ['branches', 'hours'].includes(p.slug) ? BR.lastRead(db) : null;
  return at && at > p.updated_at ? at : p.updated_at;
}
const others = (pages, slug, lang) => { const r = pages.filter((p) => p.slug !== slug); return r.length ? `<nav class="pub-more" aria-label="${lang === 'ar' ? 'صفحات أخرى' : 'Other pages'}">${r.map((p) => `<a class="btn" href="/info/${p.slug}#${lang}">${esc(lang === 'ar' ? p.title_ar : p.title_en)}</a>`).join('')}</nav>` : ''; };

/** The page a customer opens: { status, html }. A page that is not shown answers 404 with the pages that are. */
function page(db, slug) {
  const pages = db.prepare('SELECT * FROM social_pages WHERE published=1').all().filter(shown).sort(order);
  const p = slug ? pages.find((x) => x.slug === slug) : null;
  const top = (both) => `<header class="pub-top"><div><b>سبايسي ميل · Spicy Meal</b>${both ? '<nav aria-label="Language"><a href="#ar" lang="ar">العربية</a><a href="#en" lang="en">English</a></nav>' : ''}</div></header>`;
  if (!p) {
    const links = (lang) => (pages.length ? `<nav class="pub-more">${pages.map((x) => `<a class="btn" href="/info/${x.slug}#${lang}">${esc(lang === 'ar' ? x.title_ar : x.title_en)}</a>`).join('')}</nav>` : '');
    const missing = !!slug;
    return { status: missing ? 404 : 200, html: shell('سبايسي ميل · Spicy Meal', `${top(true)}
  <main class="pub">
  <section id="ar" lang="ar" dir="rtl"><h1>${missing ? 'هذه الصفحة غير متوفرة' : 'معلومات سبايسي ميل'}</h1><p class="muted">${pages.length ? 'اختر ما تبحث عنه:' : 'لا توجد صفحات منشورة حاليًا.'}</p>${links('ar')}</section>
  <section id="en" lang="en" dir="ltr"><h1>${missing ? 'This page is not available' : 'Spicy Meal information'}</h1><p class="muted">${pages.length ? 'Choose what you are looking for:' : 'No pages are published at the moment.'}</p>${links('en')}</section>
  </main>`) };
  }
  const part = (lang) => {
    const text = lang === 'ar' ? p.body_ar : p.body_en, auto = p.auto_list ? autoLines(db, p.slug, lang) : [];
    // a language with no text of its own is left out, unless the page shows only the ERP list: then both languages stay,
    // and say so when that list is empty today (for example after the last offer ended)
    if (!text && !auto.length && !(p.auto_list && !p.body_ar && !p.body_en)) return '';
    const none = !text && !auto.length ? `<p class="muted">${lang === 'ar' ? 'لا يوجد ما يُعرض حاليًا. يُحدَّث هذا القسم باستمرار.' : 'Nothing to show at the moment. This page is kept up to date.'}</p>` : '';
    return `<section id="${lang}" lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
    <h1>${esc(lang === 'ar' ? p.title_ar : p.title_en)}</h1>
    <p class="muted">${lang === 'ar' ? 'آخر تحديث' : 'Last updated'}: ${esc(day(fresh(db, p), lang))}</p>
    <div class="card"><div class="card-b">${toHtml(text)}${autoHtml(auto, lang)}${none}</div></div>
    ${others(pages, p.slug, lang)}
  </section>`;
  };
  const ar = part('ar'), en = part('en');
  return { status: 200, html: shell(`${p.title_ar} · ${p.title_en} · Spicy Meal`, `${top(!!(ar && en))}
  <main class="pub">
  ${ar}
  ${en}
  </main>`) };
}

module.exports = { list, save, add, remove, fill, forAi, page, toHtml, shell, TOPICS };
