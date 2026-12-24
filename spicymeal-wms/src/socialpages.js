'use strict';
// Customer Inbox, the public information pages (administrator and Marketing write them, anyone may read them).
//
//   One page per subject customers ask about most: offers, working hours, how to order, the menu, where the meat comes from.
//   Each has its own address, /info/<subject>, that can be linked from Instagram, a QR code or a message, with no sign-in.
//   The same text is given to the AI (socialai.js), so what a customer reads and what the AI answers never disagree.
//   A page can also show the list the ERP already keeps (running offers, branch hours, the menu with prices).
//   Every change is written to the audit log with the text as it was before.
const S = require('./services');
const { AppError, bad, notFound, now, audit } = S;

const TOPICS = ['offers', 'hours', 'order', 'menu', 'sources'];
const NAMES = {
  offers: { ar: 'العروض', en: 'Offers' },
  hours: { ar: 'أوقات العمل', en: 'Working hours' },
  order: { ar: 'للطلب', en: 'How to order' },
  menu: { ar: 'قائمة الطعام', en: 'Menu' },
  sources: { ar: 'مصادر اللحوم', en: 'Meat sources' },
};
const AUTO = ['offers', 'hours', 'menu']; // subjects the ERP already keeps a list for
const MAX_TITLE = 80, MAX_BODY = 6000;
const must = (u) => { if (!u || !['ADMIN', 'MARKETING'].includes(u.role)) throw new AppError(403, 'Only the administrator or marketing can do this'); };
const clean = (v) => String(v ?? '').replace(/\r\n?/g, '\n').trim();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** The address the pages are opened from, when the server knows it (PUBLIC_URL). */
const base = () => (process.env.PUBLIC_URL ? String(process.env.PUBLIC_URL).replace(/\/$/, '') : '');

const row = (db, slug) => db.prepare('SELECT * FROM social_pages WHERE slug=?').get(slug);
const blank = (slug) => ({ slug, title_ar: NAMES[slug].ar, title_en: NAMES[slug].en, body_ar: '', body_en: '', published: 0, auto_list: 0, updated_at: null, updated_by: null });
const shown = (p) => !!(p && p.published && (p.body_ar || p.body_en || p.auto_list));

/* ---------- writing (administrator and Marketing) ---------- */
function list(db, user) {
  must(user);
  const rows = db.prepare('SELECT p.*, u.name updated_name FROM social_pages p LEFT JOIN users u ON u.id=p.updated_by').all();
  return {
    base: base(),
    pages: TOPICS.map((slug) => {
      const p = rows.find((r) => r.slug === slug) || blank(slug);
      return { slug, name: NAMES[slug].en, title_ar: p.title_ar, title_en: p.title_en, body_ar: p.body_ar, body_en: p.body_en, published: !!p.published, auto_list: !!p.auto_list,
        can_auto: AUTO.includes(slug), path: `/info/${slug}`, updated_at: p.updated_at, updated_by: p.updated_name || null };
    }),
  };
}
function save(db, user, slug, b = {}) {
  must(user);
  if (!TOPICS.includes(slug)) throw notFound('Page not found');
  const n = { title_ar: clean(b.title_ar) || NAMES[slug].ar, title_en: clean(b.title_en) || NAMES[slug].en, body_ar: clean(b.body_ar), body_en: clean(b.body_en),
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
    audit(db, user, 'SOCIAL_PAGE', 'social_pages', null, `Public page "${NAMES[slug].en}": ${said.join(', ') || 'saved, nothing changed'}`,
      { slug, before: { title_ar: was.title_ar, title_en: was.title_en, body_ar: was.body_ar, body_en: was.body_en, published: !!was.published, auto_list: !!was.auto_list } });
  });
  return list(db, user);
}

/* ---------- the list the ERP already keeps ---------- */
const money = (h) => (h / 100).toFixed(2).replace(/\.00$/, '');
/** Lines for one subject, in one language: [{ head }] or [{ text }]. Empty when the ERP has nothing. */
function autoLines(db, slug, lang) {
  const ar = lang === 'ar';
  if (slug === 'offers') {
    const today = S.today();
    return db.prepare('SELECT name, end_day FROM mkt_offers WHERE start_day<=? AND end_day>=? ORDER BY start_day').all(today, today)
      .map((o) => ({ text: `${o.name} (${ar ? 'حتى' : 'until'} ${o.end_day})` }));
  }
  if (slug === 'hours') {
    return db.prepare('SELECT b.branch_name, i.name_ar, i.hours FROM branches b JOIN ig_branch_info i ON i.branch_id=b.id WHERE b.active=1 AND i.hours IS NOT NULL AND i.hours<>\'\' ORDER BY b.branch_name').all()
      .map((b) => ({ text: `${(ar && b.name_ar) || b.branch_name}: ${b.hours}` }));
  }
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
  return db.prepare('SELECT * FROM social_pages WHERE published=1').all().filter(shown).sort((x, y) => TOPICS.indexOf(x.slug) - TOPICS.indexOf(y.slug)).map((p) => {
    const auto = p.auto_list ? autoLines(db, p.slug, 'en').map((l) => (l.head ? `${l.head}:` : `- ${l.text}`)).join('\n') : '';
    return [`${NAMES[p.slug].en}${b ? ` (customers can read this page at ${b}/info/${p.slug})` : ''}`, p.body_ar, p.body_en, auto].filter(Boolean).join('\n');
  }).join('\n\n');
}

/* ---------- reading (anyone) ---------- */
// Plain text to HTML: an empty line starts a paragraph, "- " a list line, "# " a small heading; https links become links.
const linked = (s) => esc(s).replace(/https:\/\/[^\s<]+[^\s<.,;:!?)\]»]/g, (u) => `<a href="${u}" rel="noopener">${u}</a>`);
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
const autoHtml = (lines) => { let h = '', open = false; for (const l of lines) { if (l.head) { if (open) { h += '</ul>'; open = false; } h += `<h3>${esc(l.head)}</h3>`; } else { if (!open) { h += '<ul>'; open = true; } h += `<li>${esc(l.text)}</li>`; } } return h + (open ? '</ul>' : ''); };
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
const others = (pages, slug, lang) => { const r = pages.filter((p) => p.slug !== slug); return r.length ? `<nav class="pub-more" aria-label="${lang === 'ar' ? 'صفحات أخرى' : 'Other pages'}">${r.map((p) => `<a class="btn" href="/info/${p.slug}#${lang}">${esc(lang === 'ar' ? p.title_ar : p.title_en)}</a>`).join('')}</nav>` : ''; };

/** The page a customer opens: { status, html }. A page that is not shown answers 404 with the pages that are. */
function page(db, slug) {
  const pages = db.prepare('SELECT * FROM social_pages WHERE published=1').all().filter(shown).sort((x, y) => TOPICS.indexOf(x.slug) - TOPICS.indexOf(y.slug));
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
    <p class="muted">${lang === 'ar' ? 'آخر تحديث' : 'Last updated'}: ${esc(day(p.updated_at, lang))}</p>
    <div class="card"><div class="card-b">${toHtml(text)}${autoHtml(auto)}${none}</div></div>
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

module.exports = { list, save, forAi, page, toHtml, shell, TOPICS };
