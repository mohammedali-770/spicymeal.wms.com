'use strict';
// The pages a customer opens for the loyalty card (src/stamps.js): /card to open one, /card/<token> for the card itself. Plain forms,
// no sign-in, no script, Arabic first. Nothing here shows a phone number, an order or a receipt.
const C = require('./crmcore');
const T = require('./stamps');
const W = require('./stampwallet');
const qrcode = require('./vendor/qrcode-generator');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Arabic: the word after a number. 3 to 10 take the plural, 11 to 99 the singular with tanween, whole hundreds the plain singular. */
const arWord = (n, few, many, one) => (n % 100 >= 3 && n % 100 <= 10 ? few : n % 100 >= 11 ? many : one);
const arStamps = (n) => (n === 1 ? 'ختم واحد' : n === 2 ? 'ختمان' : `${n} ${arWord(n, 'أختام', 'ختمًا', 'ختم')}`);
const arDays = (n) => (n === 1 ? 'يومًا واحدًا' : n === 2 ? 'يومين' : `${n} ${arWord(n, 'أيام', 'يومًا', 'يوم')}`);
const WORDS = {
  ar: { other: 'English', join: 'افتح بطاقتك', lead: (p) => `كل ${p.need === 2 ? 'ختمين' : arStamps(p.need)} تعطيك: ${p.reward_ar}.`, name: 'الاسم الأول', optional: 'اختياري', phone: 'رقم الجوال', hint: 'مثال: 05XXXXXXXX', open: 'افتح البطاقة',
    keep: 'نحفظ رقم جوالك مشفّرًا لنعرف بطاقتك عند الطلب، ونحفظ أختامك فقط. لا نرسل لك عروضًا بسبب هذه البطاقة، ويمكنك حذفها في أي وقت من صفحتها.', privacy: 'سياسة الخصوصية',
    rules: 'كيف تعمل', rule: (p, min) => [`أبرز البطاقة أو أعطِ رقم جوالك للكاشير عند الطلب.`, min ? `كل طلب من ${min} ريال فأكثر يعطيك ختمًا، وبحد أقصى ${arStamps(p.day_max)} في اليوم.` : `كل طلب يعطيك ختمًا، وبحد أقصى ${arStamps(p.day_max)} في اليوم.`, `تبقى المكافأة صالحة ${arDays(p.valid_days)} بعد اكتمال البطاقة.`],
    taken: 'تم. بطاقتك محفوظة بهذا الرقم. لعرضها على جوالك أعطِ رقمك للكاشير في الفرع.',
    errors: { PHONE: 'اكتب رقم جوال سعودي صحيح، مثل 05XXXXXXXX.', HAS_CARD: 'لهذا الرقم بطاقة من قبل. اطلب من الكاشير في الفرع أن يفتحها لك من جديد.', BUSY: 'فُتحت بطاقات كثيرة من هذا الاتصال خلال ساعة. حاول بعد قليل، أو اطلب من الكاشير أن يفتحها لك.' },
    off: 'البطاقة غير متاحة الآن', offText: 'اسأل فرعنا عن العروض المتوفرة.', gone: 'لم نجد هذه البطاقة', goneText: 'قد تكون حُذفت أو استُبدلت ببطاقة جديدة. اسأل الكاشير في الفرع.', hello: (n) => `أهلًا ${n}`, count: (n, all) => (all === 2 ? `${n} من ختمين` : `${n} من ${all} ${arWord(all, 'أختام', 'ختمًا', 'ختم')}`),
    left: (n) => `باقٍ ${arStamps(n)} على مكافأتك.`, ready: 'مكافأة جاهزة لك', until: (d) => `صالحة حتى ${d}`, use: 'أبرز هذه الصفحة للكاشير عند الطلب.', show: 'أبرز هذا الرمز للكاشير', code: 'رمز البطاقة',
    apple: 'أضفها إلى محفظة Apple', google: 'أضفها إلى محفظة Google', save: 'احفظ هذه الصفحة في جوالك لتجد بطاقتك بسهولة.', paused: 'لا تُعطى أختام جديدة الآن. المكافآت الجاهزة تبقى صالحة حتى موعدها.', del: 'حذف بطاقتي', ask: 'هل تريد حذف بطاقتك؟', askText: 'نحذف اسمك ورقم جوالك، وتفقد أختامك ومكافآتك. لا يمكن التراجع.', yes: 'احذف البطاقة', no: 'أبقِ البطاقة', deleted: 'حُذفت بطاقتك', deletedText: 'لم نعد نحتفظ باسمك ورقم جوالك في هذه البطاقة. إذا أضفتها إلى محفظة جوالك فاحذفها من هناك أيضًا.' },
  en: { other: 'العربية', join: 'Open your card', lead: (p) => `${p.need} stamps bring you: ${p.reward_en}.`, name: 'First name', optional: 'optional', phone: 'Mobile number', hint: 'Example: 05XXXXXXXX', open: 'Open the card',
    keep: 'We keep your mobile number encrypted, to find your card when you order, and your stamps. This card brings you no offers by message, and you can delete it at any time on its page.', privacy: 'Privacy policy',
    rules: 'How it works', rule: (p, min) => ['Show the card, or give the cashier your mobile number, when you order.', `${min ? `Every order of ${min} riyals or more` : 'Every order'} gives a stamp, at most ${p.day_max === 1 ? 'one' : p.day_max} a day.`, `A reward can be used for ${p.valid_days === 1 ? 'one day' : `${p.valid_days} days`} after the card is full.`],
    taken: 'Done. Your card is kept under this number. To see it on your phone, give your number to the cashier at the branch.',
    errors: { PHONE: 'Type a Saudi mobile number, like 05XXXXXXXX.', HAS_CARD: 'This number already has a card. Ask the cashier at the branch to open it for you again.', BUSY: 'Many cards were opened from this connection in the last hour. Try again later, or ask the cashier to open one for you.' },
    off: 'The card is not available now', offText: 'Ask our branch about the offers of today.', gone: 'We could not find this card', goneText: 'It may have been deleted, or replaced by a new one. Ask the cashier at the branch.', hello: (n) => `Welcome, ${n}`, count: (n, all) => `${n} of ${all} stamps`,
    left: (n) => (n === 1 ? 'One more stamp until your reward.' : `${n} more stamps until your reward.`), ready: 'A reward is ready for you', until: (d) => `Valid until ${d}`, use: 'Show this page to the cashier when you order.', show: 'Show this code to the cashier', code: 'Card code',
    apple: 'Add to Apple Wallet', google: 'Add to Google Wallet', save: 'Save this page on your phone to find your card easily.', paused: 'No new stamps are given now. Rewards that are ready stay valid until their day.', del: 'Delete my card', ask: 'Delete your card?', askText: 'We delete your name and mobile number, and you lose your stamps and rewards. This cannot be undone.', yes: 'Delete the card', no: 'Keep the card', deleted: 'Your card was deleted', deletedText: 'We no longer keep your name and mobile number on this card. If you added it to the wallet on your phone, remove it there too.' },
};
const dayText = (d, l) => new Date(`${d}T00:00:00Z`).toLocaleDateString(l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
function qr(code) { const q = qrcode(0, 'M'); q.addData(code); q.make(); return `data:image/svg+xml;base64,${Buffer.from(q.createSvgTag({ cellSize: 4, margin: 8, scalable: true })).toString('base64')}`; }
/** The same code as rows of 1 and 0: the phone app draws the squares itself. */
function qrRows(code) { const q = qrcode(0, 'M'); q.addData(code); q.make(); const n = q.getModuleCount(); return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => (q.isDark(r, c) ? 1 : 0)).join('')); }
const langOf = (l, other = 'ar') => (['ar', 'en'].includes(l) ? l : other);

function shell(lang, title, body, swap) {
  const o = lang === 'ar' ? 'en' : 'ar';
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#171311">
  <meta name="color-scheme" content="light only">
  <meta name="robots" content="noindex">
  <title>${esc(title)} · Spicy Meal</title>
  <link rel="icon" href="/icon-64.png" type="image/png">
  <link rel="apple-touch-icon" href="/icon-192.png">
  <link rel="stylesheet" href="/css/tokens.css">
  <link rel="stylesheet" href="/css/base.css">
  <link rel="stylesheet" href="/css/components.css">
  <link rel="stylesheet" href="/css/public.css">
</head>
<body>
<header class="pub-top"><div><b>سبايسي ميل · Spicy Meal</b><nav aria-label="Language"><a href="${esc(swap(o))}" lang="${o}">${WORDS[lang].other}</a></nav></div></header>
<main class="pub"><section>${body}</section></main>
</body>
</html>
`;
}
const rules = (w, p) => `<div class="card"><div class="card-b"><h2>${w.rules}</h2><ul>${w.rule(p, p.min_h ? (p.min_h / 100).toLocaleString('en-US') : '').map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div>`;

/** /card. `back` is what the customer typed, shown again beside the error. */
function joinPage(db, { l, b, error = null, back = {} } = {}) {
  const lang = langOf(l), w = WORDS[lang], p = T.program(db), on = p && p.active && C.keysConfigured(), from = /^[A-Za-z0-9_-]{1,20}$/.test(String(b || '')) ? b : '';
  const url = (x) => `/card?l=${x}${from ? `&b=${from}` : ''}`;
  if (!on || error === 'OFF') return { status: 200, html: shell(lang, w.off, `<h1>${w.off}</h1><p class="muted">${w.offText}</p>`, url) };
  // a number that already has a card gets the same quiet answer as a new one would from the cashier: the page never tells a
  // stranger whether a number is a customer (the cashier opens the card for the real owner)
  if (error === 'HAS_CARD') return { status: 200, html: shell(lang, p[`name_${lang}`], `<h1>${esc(p[`name_${lang}`])}</h1><div class="card"><div class="card-b"><p>${esc(w.taken)}</p></div></div>${rules(w, p)}`, url) };
  const err = error ? w.errors[error] : null, onPhone = err && error !== 'BUSY';
  return { status: err ? 400 : 200, html: shell(lang, p[`name_${lang}`], `<h1>${esc(p[`name_${lang}`])}</h1><p class="muted">${esc(w.lead(p))}</p>
    <form method="post" action="${esc(url(lang))}" class="card"><div class="card-b stack">
      ${err ? `<p class="stamp-err" id="stamp-err" role="alert">${esc(err)}</p>` : ''}
      <label class="f">${w.phone}<input class="input" name="phone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" maxlength="20" required value="${esc(String(back.phone || '').slice(0, 20))}"${onPhone ? ' aria-invalid="true" aria-describedby="stamp-err" autofocus' : ' aria-describedby="stamp-hint"'}><span class="muted" id="stamp-hint">${w.hint}</span></label>
      <label class="f">${w.name} (${w.optional})<input class="input" name="name" autocomplete="given-name" maxlength="60" dir="auto" value="${esc(String(back.name || '').slice(0, 60))}"></label>
      <button class="btn primary" type="submit">${w.open}</button>
      <p class="muted">${w.keep} <a href="/privacy">${w.privacy}</a></p></div></form>${rules(w, p)}`, url) };
}

/** /card/<token>. ask: the question before deleting; deleted: the page after it. */
function cardPage(db, token, { l, ask = false, deleted = false } = {}, env = process.env, at = new Date()) {
  const card = deleted ? null : T.byToken(db, token), p = T.program(db), lang = langOf(l, card?.lang), w = WORDS[lang], url = (x) => `/card/${encodeURIComponent(token)}?l=${x}${deleted ? '&deleted=1' : ''}`;
  if (deleted) return { status: 200, html: shell(lang, w.deleted, `<h1>${w.deleted}</h1><p>${w.deletedText}</p>`, url) };
  if (!card || !p) return { status: 404, html: shell(lang, w.gone, `<h1>${w.gone}</h1><p class="muted">${w.goneText}</p>`, url) };
  if (ask) return { status: 200, html: shell(lang, w.ask, `<h1>${w.ask}</h1><p>${w.askText}</p><form method="post" action="${esc(url(lang))}" class="pub-more"><button class="btn danger" type="submit" name="do" value="delete">${w.yes}</button><a class="btn" href="${esc(url(lang))}">${w.no}</a></form>`, (x) => `${url(x)}&ask=1`) };
  const n = Math.min(p.need, Math.max(0, T.held(db, card.id))), list = T.ready(db, card.id, C.riyadhDay(at.toISOString())), wallet = W.status(env), base = `/card/${encodeURIComponent(token)}`;
  const body = `<h1>${esc(p[`name_${lang}`])}</h1>${card.name ? `<p class="muted"><bdi>${esc(w.hello(card.name))}</bdi></p>` : ''}
    ${p.active ? '' : `<p class="note">${w.paused}</p>`}
    ${list.map((r) => `<div class="card stamp-ready"><div class="card-b"><h2>${w.ready}</h2><p><b>${esc(r[`reward_${lang}`])}</b></p><p class="muted">${esc(w.until(dayText(r.ends_on, lang)))}. ${w.use}</p></div></div>`).join('')}
    <div class="card"><div class="card-b"><div class="stamp-row" role="img" aria-label="${esc(w.count(n, p.need))}">${Array.from({ length: p.need }, (_, i) => `<span class="${i < n ? 'on' : ''}">${i < n ? '★' : i + 1}</span>`).join('')}</div>
      <p><b>${esc(w.count(n, p.need))}</b></p>${p.active ? `<p class="muted">${esc(w.left(p.need - n))} ${esc(w.lead(p))}</p>` : ''}</div></div>
    <div class="card"><div class="card-b stamp-qr"><h2>${w.show}</h2><img src="${qr(card.code)}" alt="" width="220" height="220"><p class="muted">${w.code}: <b dir="ltr">${T.codeText(card.code)}</b></p></div></div>
    ${wallet.apple || wallet.google ? `<div class="pub-more">${wallet.apple ? `<a class="btn" href="${base}/apple">${w.apple}</a>` : ''}${wallet.google ? `<a class="btn" href="${base}/google">${w.google}</a>` : ''}</div>` : ''}
    <p class="muted stamp-save">${w.save}</p>${rules(w, p)}
    <p class="stamp-save"><a href="${esc(url(lang))}&amp;ask=1">${w.del}</a> · <a href="/privacy">${w.privacy}</a></p>`;
  return { status: 200, html: shell(lang, p[`name_${lang}`], body, url) };
}

/** Everything under /card and /wallet. `io` gives what the server knows: { method, url, base, ip, form(), raw(), auth }. Returns { status, headers, body, changed }. */
async function handle(db, io) {
  const { url, method } = io, q = url.searchParams, l = q.get('l'), head = { 'Cache-Control': 'no-store' }, html = (o) => ({ status: o.status, headers: { ...head, 'Content-Type': 'text/html; charset=utf-8' }, body: o.html });
  const go = (to, changed = false) => ({ status: 303, headers: { ...head, Location: to }, changed });
  if (url.pathname.startsWith('/wallet/')) {
    const r = W.service(db, { method, path: url.pathname.slice(7), query: q, auth: io.auth, body: method === 'POST' ? await io.raw() : null }, io.base());
    if (r.file) return { status: r.status, headers: { ...head, 'Content-Type': 'application/vnd.apple.pkpass', 'Last-Modified': new Date(r.changed).toUTCString() }, body: r.file };
    return { status: r.status, headers: r.json ? { ...head, 'Content-Type': 'application/json' } : head, body: r.json ? JSON.stringify(r.json) : undefined };
  }
  const m = /^\/card(?:\/([A-Za-z0-9_-]{22})(?:\/(apple|google))?)?\/?$/.exec(url.pathname);
  if (!m) return { status: 404, headers: head };
  const [, token, wallet] = m;
  if (!['GET', 'HEAD', 'POST'].includes(method) || (wallet && method === 'POST')) return { status: 405, headers: head };
  if (!token) {
    if (method !== 'POST') return html(joinPage(db, { l, b: q.get('b') }));
    const f = await io.form(), lang = langOf(l), r = T.join(db, { phone: f.get('phone'), name: f.get('name'), lang, branch: q.get('b') }, io.ip());
    return r.token ? go(`/card/${r.token}?l=${lang}`, true) : html(joinPage(db, { l, b: q.get('b'), error: r.error, back: { phone: f.get('phone'), name: f.get('name') } }));
  }
  const card = T.byToken(db, token);
  if (wallet) {
    if (!card || !W.status()[wallet]) return html(cardPage(db, token, { l }));
    if (wallet === 'google') return { status: 302, headers: { ...head, Location: W.googleLink(db, card, io.base()) } };
    return { status: 200, headers: { ...head, 'Content-Type': 'application/vnd.apple.pkpass', 'Content-Disposition': 'attachment; filename="spicymeal.pkpass"' }, body: W.passFile(db, card, io.base()) };
  }
  if (method === 'POST') {
    const f = await io.form();
    if (f.get('do') === 'delete' && card) { T.erase(db, card); return go(`/card/${token}?l=${langOf(l, card.lang)}&deleted=1`, true); }
    return go(`/card/${token}`);
  }
  return html(cardPage(db, token, { l, ask: q.get('ask') === '1', deleted: q.get('deleted') === '1' && !card }));
}

module.exports = { handle, qr, qrRows, joinPage, cardPage };
