'use strict';
// One-tap rating after an order. The day after, a few customers are asked on WhatsApp how it was. The link opens a page with five
// stars; one tap is the whole answer, a reason and a comment are extra. Three stars or less opens a complaint with the order on it.
//
// The orders are the ones the ERP already has (lw_orders, read each night). The message goes out through the same line as campaigns
// (crmsend.js): the same hours, daily limit, opt-outs and stop reasons. It is off until the administrator switches it on.
const crypto = require('node:crypto');
const S = require('./services');
const N = require('./notify');
const C = require('./crmcore');
const CC = require('./crmdata');
const CM = require('./crmcampaigns');
const SEND = require('./crmsend');
const AUTO = require('./crmauto').shared;
const { AppError, bad, audit } = S;

const ADM = 'ADMIN', MKT = 'MARKETING', BR = 'BRANCH';
const must = (u, roles, what) => { if (!u || !roles.includes(u.role)) throw new AppError(403, `Only ${what} can do this`); };
const manage = (u) => must(u, [ADM, MKT], 'the administrator or marketing');
const nowIso = () => new Date().toISOString();
const whole = (v, lo, hi, text) => { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) throw bad(text); return n; };

const KEY = 'rating', LOW = 3;       // this many stars or less opens a complaint
const LINK_DAYS = 14;                // the link works for this many days
const CHANGE_MIN = 30;               // the customer can tap another star for this long
const WAIT_UNTIL = 16;               // yesterday's orders not all read by this hour: ask from the ones that are
const DEFAULTS = { daily: 50, gap: 30 };
const PLACES = ['branch', 'rate_link'];
const REASONS = { FOOD: 'QUALITY', WRONG: 'QUALITY', SLOW: 'SLOW', STAFF: 'STAFF', DELIVERY: 'DELIVERY' };   // → the subject of the complaint
const TEXT = {
  ar: 'شكرًا لطلبك من سبايسي ميل، فرع {{1}}.\nكيف كان طلبك؟ قيّمه بضغطة واحدة:\n{{2}}\nرأيك يصل إلى الإدارة مباشرة.\nلإيقاف الرسائل أرسل: إيقاف',
  en: 'Thank you for your order from SpicyMeal, {{1}} branch.\nHow was it? Rate it with one tap:\n{{2}}\nYour answer goes straight to our management.\nReply STOP to opt out.',
};

/* ---------- the message, and the switch ---------- */
const campOf = (db, r) => db.prepare('SELECT * FROM crm_campaigns WHERE id=?').get(r.campaign_id);
const baseOf = (db) => String(process.env.LINKS_URL || CC.getSetting(db, 'rating_base') || '').replace(/\/$/, '');
const linkOf = (db, token) => `${baseOf(db)}/rate/${token}`;
const sampleLink = (db) => linkOf(db, 'example');
/** The address the customers open is the one the ERP was opened with when the message was written or tested. */
const keepBase = (db, base) => { if (base) CC.setSetting(db, 'rating_base', base); };

function save(db, user, { template, lang, text, daily, gap } = {}, base = null) {
  manage(user);
  const next = { daily: whole(daily, 1, 1000, 'The people a day are a whole number from 1 to 1,000'), gap: whole(gap, 7, 365, 'The days before the same customer is asked again are a whole number from 7 to 365') };
  const old = AUTO.rowOf(db, KEY), t = nowIso();
  if (old?.state === 'on') throw new AppError(409, 'Switch this message off first, then change it');
  db.tx(() => {
    if (old) AUTO.clearLine(db, old);
    let id = old?.campaign_id;
    if (!id) {
      id = Number(db.prepare(`INSERT INTO crm_campaigns (code, version, name, rule_key, params, split, freeze_day, template_ar, template_en, offer, file_vars, status, created_by, created_at)
        VALUES ('AUTO-rating',1,'Rate your order','rating','{}','{}',?,?,?,'Question, no offer',?,'auto',?,?)`).run(C.riyadhDay(t), TEXT.ar, TEXT.en, JSON.stringify(PLACES), user.id, t).lastInsertRowid);
      db.prepare("INSERT INTO crm_auto (key, campaign_id, state, days, max_away, daily, updated_by, updated_at) VALUES (?,?,'off',?,0,?,?,?)").run(KEY, id, next.gap, next.daily, user.id, t);
    } else db.prepare('UPDATE crm_auto SET days=?, daily=?, updated_by=?, updated_at=? WHERE key=?').run(next.gap, next.daily, user.id, t, KEY);
    keepBase(db, base);
    audit(db, user, 'UPDATE', 'crm_auto', id, `Rating request: ${next.daily} people a day, the same customer again after ${next.gap} days`);
    SEND.saveMessage(db, user, { id, template, lang, text }, { comeBack: true });   // throws, saving nothing, when the message is not right
  });
  return setup(db, user);
}
async function test(db, user, base = null, opts = {}) {
  manage(user);
  keepBase(db, base);
  await AUTO.trial(db, user, KEY, opts);
  return setup(db, user, opts.env);
}
function control(db, user, { action } = {}, { env = process.env } = {}) {
  manage(user);
  if (['on', 'continue'].includes(action) && !/^https:\/\//.test(baseOf(db)) && env.NODE_ENV === 'production') throw new AppError(409, 'Open the system from its own web address, then send yourself a test again');
  AUTO.flip(db, user, KEY, action, env);
  return setup(db, user, env);
}

/* ---------- once a day: whom to ask ---------- */
const riyadhHour = (at) => new Date(at.getTime() + 3 * 3600e3).getUTCHours();
/** By a hash, so that nobody chooses who is asked. */
const order = (day, ref) => crypto.createHash('sha256').update(`${KEY}|${day}|${ref}`).digest('hex');
const unread = (db, day) => Number(db.prepare("SELECT COUNT(*) n FROM lw_orders WHERE biz_date=? AND status='PAID' AND detail_at IS NULL").get(day).n);

/** Yesterday's paid orders of customers who can be asked, one order each, spread over the branches. */
function due(db, r, day) {
  const rows = db.prepare(`SELECT o.order_ref, o.order_number, o.lw_branch, o.customer_key AS phone_hash, x.day AS order_day, l.name_en, l.name_ar
    FROM lw_orders o JOIN crm_orders x ON x.order_ref=o.order_ref JOIN crm_phones p ON p.phone_hash=o.customer_key JOIN lw_branches l ON l.lw_id=o.lw_branch
    WHERE o.biz_date=? AND x.kind='sale' AND x.channel<>'delivery_app' AND l.ignored=0 AND p.opted_out_at IS NULL
      AND (p.shared_manual=0 OR (p.shared_manual IS NULL AND NOT EXISTS (SELECT 1 FROM crm_shared s WHERE s.phone_hash=p.phone_hash)))
      AND NOT EXISTS (SELECT 1 FROM crm_ratings q WHERE q.phone_hash=o.customer_key AND q.asked_day>?)
      AND NOT EXISTS (SELECT 1 FROM crm_ratings q WHERE q.order_ref=o.order_ref)
      AND NOT EXISTS (SELECT 1 FROM crm_sends m WHERE m.phone_hash=o.customer_key AND (m.status='QUEUED' OR m.tried_at>?))`)
    .all(C.addDays(day, -1), C.addDays(day, -r.days), new Date(Date.parse(`${day}T00:00:00+03:00`) - 864e5).toISOString())
    .map((x) => ({ ...x, h: order(day, x.order_ref) })).sort((a, b) => (a.h < b.h ? -1 : 1));
  const seen = new Set(), nth = new Map();
  const one = rows.filter((x) => !seen.has(x.phone_hash) && seen.add(x.phone_hash));
  for (const x of one) { x.nth = (nth.get(x.lw_branch) || 0) + 1; nth.set(x.lw_branch, x.nth); }   // the first of every branch, then the second of every branch …
  return one.sort((a, b) => a.nth - b.nth || (a.h < b.h ? -1 : 1)).slice(0, r.daily);
}

/** Puts today's people in line. crmsend.minute() calls it inside the sending hours; the first call after the night's reading does the work. */
function daily(db, { at = new Date() } = {}) {
  const day = C.riyadhDay(at.toISOString()), level = Number(day.replaceAll('-', '')), t = at.toISOString();
  const r = db.prepare("SELECT * FROM crm_auto WHERE key=? AND state='on' AND (last_day IS NULL OR last_day<?)").get(KEY, day);
  if (!r) return 0;
  AUTO.clearLine(db, r, level);   // whoever did not get it yesterday is not asked about an order two days old
  if (riyadhHour(at) < WAIT_UNTIL && unread(db, C.addDays(day, -1))) return 0;
  return db.tx(() => {
    if (!db.prepare("UPDATE crm_auto SET last_day=? WHERE key=? AND state='on' AND (last_day IS NULL OR last_day<?)").run(day, KEY, day).changes) return 0;
    const c = campOf(db, r), m = SEND.messageOf(db, c.id);
    if (!m?.tested_at) return 0;
    const picks = due(db, r, day);
    if (!picks.length) return 0;
    const lang = m.lang === 'ar' ? 'ar' : 'en', words = CM.wordsFor(db, c, PLACES, day, lang);
    for (const x of picks) { x.token = crypto.randomBytes(16).toString('base64url'); x.link = linkOf(db, x.token); x.branch = (lang === 'ar' && x.name_ar) || x.name_en || x.name_ar; }
    CC.insertMany(db, 'crm_ratings', ['token', 'campaign_id', 'level', 'phone_hash', 'order_ref', 'order_number', 'lw_branch', 'order_day', 'lang', 'asked_day'], picks.map((x) => [x.token, c.id, level, x.phone_hash, x.order_ref, x.order_number, x.lw_branch, x.order_day, lang, day]));
    CC.insertMany(db, 'crm_sends', ['campaign_id', 'level', 'phone_hash', 'vars', 'status', 'tries', 'created_at'], picks.map((x) => [c.id, level, x.phone_hash, JSON.stringify(words(x)), 'QUEUED', 0, t]));
    db.prepare("INSERT INTO crm_level_sends (campaign_id, level, state, template, lang, started_by, started_at) VALUES (?,?,'sending',?,?,?,?)").run(c.id, level, m.template, m.lang, r.on_by, t);
    db.prepare('INSERT INTO crm_access (at, user_id, action, campaign_id, level, rows) VALUES (?,?,?,?,?,?)').run(t, r.on_by, 'send', c.id, level, picks.length);
    return picks.length;
  });
}

/* ---------- the customer's answer ---------- */
const TOKEN = /^[A-Za-z0-9_-]{22}$/;
const rowOf = (db, token) => (TOKEN.test(String(token)) ? db.prepare('SELECT r.*, l.name_en, l.name_ar FROM crm_ratings r LEFT JOIN lw_branches l ON l.lw_id=r.lw_branch WHERE r.token=?').get(token) : null) || null;
const over = (r, at) => (r.rated_at ? r.closed || Date.parse(r.rated_at) < at.getTime() - CHANGE_MIN * 60e3 : C.riyadhDay(at.toISOString()) > C.addDays(r.asked_day, LINK_DAYS));

/** One tap (stars), or the reason and comment after it (send). Returns false when the link no longer takes an answer. */
function answer(db, token, { stars, reason, comment, send } = {}, at = new Date()) {
  return db.tx(() => {
    const r = rowOf(db, token);
    if (!r) return false;
    if (stars !== undefined && stars !== null) {
      const n = Number(stars);
      if (over(r, at) || !Number.isInteger(n) || n < 1 || n > 5) return false;
      db.prepare('UPDATE crm_ratings SET stars=?, rated_at=COALESCE(rated_at, ?) WHERE id=? AND closed=0').run(n, at.toISOString(), r.id);
      return true;
    }
    // the comment is taken once, also when it was written slowly and the rating itself is final by now
    if (!send || !r.stars || Number(r.closed) === 2 || C.riyadhDay(at.toISOString()) > C.addDays(r.asked_day, LINK_DAYS)) return false;
    const words = String(comment || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 600) || null;
    db.prepare('UPDATE crm_ratings SET reason=?, comment=? WHERE id=?').run(r.stars <= LOW && Object.hasOwn(REASONS, String(reason)) ? reason : null, words, r.id);
    if (!close(db, r.id)) retell(db, r.id);
    db.prepare('UPDATE crm_ratings SET closed=2 WHERE id=?').run(r.id);
    return true;
  });
}

const starsText = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
/** What the complaint says: the stars, what the customer chose, and their words, in the language they were asked in. */
const said = (r) => { const w = W[r.lang] || W.ar; return [starsText(r.stars), w.reasons[r.reason] || w.noReason].join(' ') + (r.comment ? `: ${r.comment}` : ''); };
/** The comment came after the complaint was opened: it is added to it, and the subject follows the reason. */
function retell(db, id) {
  const r = db.prepare('SELECT * FROM crm_ratings WHERE id=?').get(id);
  if (!r.comment_id) return;
  const before = said({ ...r, reason: null, comment: null }), now = db.prepare('SELECT comment_text FROM ig_comments WHERE id=?').get(r.comment_id)?.comment_text;
  db.prepare('UPDATE ig_comments SET comment_text=? WHERE id=?').run(now === before ? said(r) : `${now}\n${said(r)}`, r.comment_id);   // what marketing wrote there since stays
  if (r.reason) db.prepare("UPDATE ig_comments SET topic=? WHERE id=? AND topic='QUALITY'").run(REASONS[r.reason], r.comment_id);
}
/** The answer is final: a low one becomes a complaint, with its order, for marketing and the branch to follow up. */
function close(db, id) {
  return db.tx(() => {
    if (!db.prepare('UPDATE crm_ratings SET closed=1 WHERE id=? AND closed=0 AND stars IS NOT NULL').run(id).changes) return 0;
    const r = db.prepare('SELECT r.*, l.branch_id FROM crm_ratings r LEFT JOIN lw_branches l ON l.lw_id=r.lw_branch WHERE r.id=?').get(id);
    if (r.stars > LOW) return 1;
    const t = nowIso(), text = said(r);
    const cid = Number(db.prepare(`INSERT INTO ig_comments (comment_text, comment_day, channel, topic, branch_id, status, source, created_at) VALUES (?,?,'WHATSAPP',?,?,'OPEN','RATING',?)`)
      .run(text, C.riyadhDay(r.rated_at), REASONS[r.reason] || 'QUALITY', r.branch_id ?? null, t).lastInsertRowid);
    db.prepare('INSERT INTO complaint_cases (comment_id, order_ref, created_at, updated_at) VALUES (?,?,?,?)').run(cid, String(r.order_number || r.order_ref).slice(0, 40), t, t);
    db.prepare('UPDATE crm_ratings SET comment_id=? WHERE id=?').run(cid, r.id);
    const body = text.replace(/\s+/g, ' ').slice(0, 160);
    N.notify(db, [...new Set([...N.roleUsers(db, MKT), ...N.roleUsers(db, ADM)])], { kind: 'REQUEST', title: 'A low rating opened a complaint', body, link: '#/instagram?tab=complaints&status=FOLLOW' });
    if (r.branch_id) N.notify(db, N.roleUsers(db, BR, { branch_id: r.branch_id }), { kind: 'REQUEST', title: 'A customer complaint about your branch was recorded', body, link: '#/complaints' });
    return 1;
  });
}
/** Every minute: answers the customer can no longer change. */
function closeDue(db, at = new Date()) {
  let n = 0;
  for (const r of db.prepare('SELECT id FROM crm_ratings WHERE closed=0 AND rated_at IS NOT NULL AND rated_at<? ORDER BY id LIMIT 200').all(new Date(at.getTime() - CHANGE_MIN * 60e3).toISOString())) n += close(db, r.id);
  return n;
}

/* ---------- the page the customer opens ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const W = {
  ar: { title: 'قيّم طلبك', ask: 'كيف كان طلبك؟', tap: 'اضغط على عدد النجوم. ضغطة واحدة تكفي.', branch: (n) => `فرع ${n}`, star: (n) => `${n} من 5`, thanks: 'شكرًا لك، وصلنا تقييمك', change: 'ضغطت بالخطأ؟ اضغط على نجمة أخرى أولًا. يمكنك ذلك خلال 30 دقيقة.',
    wrong: 'نعتذر منك. ما الذي لم يعجبك؟', more: 'هل تريد إضافة شيء؟', optional: 'اختياري', words: 'تعليقك', send: 'إرسال', final: 'بعد الإرسال لا يمكن تغيير التقييم.', noReason: '(لم يختر سببًا)', done: 'شكرًا لك. رأيك وصل إلى الإدارة.', sorry: 'سنراجع طلبك مع الفرع.',
    gone: 'هذا الرابط لم يعد يعمل', goneText: 'انتهت مدة التقييم أو أن الرابط غير صحيح.', sample: 'هذه صفحة تجريبية. لا يُحفظ أي تقييم.', other: 'English',
    reasons: { FOOD: 'الطعم أو الجودة', WRONG: 'صنف ناقص أو خطأ', SLOW: 'التأخير', STAFF: 'تعامل الموظفين', DELIVERY: 'التوصيل' } },
  en: { title: 'Rate your order', ask: 'How was your order?', tap: 'Tap a star. One tap is enough.', branch: (n) => `${n} branch`, star: (n) => `${n} of 5`, thanks: 'Thank you, we got your rating', change: 'Tapped the wrong one? Tap another star first. You can do this for 30 minutes.',
    wrong: 'We are sorry. What went wrong?', more: 'Anything to add?', optional: 'optional', words: 'Your comment', send: 'Send', final: 'After you send this, the rating can no longer be changed.', noReason: '(no reason chosen)', done: 'Thank you. Your answer reached our management.', sorry: 'We will look at your order with the branch.',
    gone: 'This link no longer works', goneText: 'The time to rate has ended, or the link is not right.', sample: 'This is an example page. No rating is saved.', other: 'العربية',
    reasons: { FOOD: 'Taste or quality', WRONG: 'Missing or wrong item', SLOW: 'It took too long', STAFF: 'The staff', DELIVERY: 'The delivery' } },
};
const dayText = (d, lang) => new Date(`${d}T00:00:00Z`).toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** { status, html }. `l` is the language the customer chose on the page; otherwise the one of the message. */
function page(db, token, { l } = {}, at = new Date()) {
  const sample = token === 'example';
  const r = sample ? { lang: 'ar', name_ar: 'العليا', name_en: 'Olaya', order_day: C.addDays(C.riyadhDay(at.toISOString()), -1), asked_day: C.riyadhDay(at.toISOString()) } : rowOf(db, token);
  const lang = ['ar', 'en'].includes(l) ? l : r?.lang || 'ar', w = W[lang], other = lang === 'ar' ? 'en' : 'ar';
  const action = `/rate/${esc(token)}?l=${lang}`;
  const stars = () => `<form method="post" action="${action}" class="rate-stars" role="group" aria-label="${esc(w.ask)}">${[1, 2, 3, 4, 5].map((n) => `<button type="submit" name="stars" value="${n}" class="${n <= (r.stars || 0) ? 'on' : ''}" aria-label="${esc(w.star(n))}"${n === r.stars ? ' aria-current="true"' : ''}>${n <= (r.stars || 0) ? '★' : '☆'}</button>`).join('')}</form>`;
  let body;
  if (!r || (over(r, at) && !r.stars)) body = `<h1>${w.gone}</h1><p class="muted">${w.goneText}</p>`;
  else {
    const top = `<p class="muted">${esc(w.branch((lang === 'ar' ? r.name_ar : r.name_en) || r.name_en || r.name_ar || ''))} · ${esc(dayText(r.order_day, lang))}</p>`;
    if (!r.stars) body = `<h1>${w.ask}</h1>${top}<div class="card"><div class="card-b">${stars()}<p class="muted">${sample ? w.sample : w.tap}</p></div></div>`;
    else if (over(r, at)) body = `<h1>${w.done}</h1>${top}<div class="card"><div class="card-b"><p class="rate-shown" role="img" aria-label="${esc(w.star(r.stars))}">${starsText(r.stars)}</p>${r.stars <= LOW ? `<p>${w.sorry}</p>` : ''}</div></div>`;
    else body = `<h1>${w.thanks}</h1>${top}<div class="card"><div class="card-b">${stars()}<p class="muted">${w.change}</p></div></div>
      <form method="post" action="${action}" class="card"><fieldset class="card-b rate-more"><legend>${r.stars <= LOW ? w.wrong : w.more} <span class="muted">(${w.optional})</span></legend>
        ${r.stars <= LOW ? `<div class="rate-why">${Object.entries(w.reasons).map(([k, t]) => `<label><input type="radio" name="reason" value="${k}"><span>${t}</span></label>`).join('')}</div>` : ''}
        <label class="f">${w.words}<textarea class="input" name="comment" rows="3" maxlength="600" dir="auto"></textarea></label>
        <button class="btn primary" type="submit" name="send" value="1">${w.send}</button><p class="muted">${w.final}</p></fieldset></form>`;
  }
  return { status: r ? 200 : 404, html: `<!DOCTYPE html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#171311">
  <meta name="color-scheme" content="light only">
  <meta name="robots" content="noindex">
  <title>${w.title} · Spicy Meal</title>
  <link rel="icon" href="/icon-64.png" type="image/png">
  <link rel="stylesheet" href="/css/tokens.css">
  <link rel="stylesheet" href="/css/base.css">
  <link rel="stylesheet" href="/css/components.css">
  <link rel="stylesheet" href="/css/public.css">
</head>
<body>
<header class="pub-top"><div><b>سبايسي ميل · Spicy Meal</b><nav aria-label="Language"><a href="/rate/${esc(token)}?l=${other}" lang="${other}">${w.other}</a></nav></div></header>
<main class="pub"><section>${body}</section></main>
</body>
</html>
` };
}

/* ---------- for the ERP's own page ---------- */
function setup(db, user, env = process.env, at = new Date()) {
  const r = AUTO.rowOf(db, KEY), c = r ? campOf(db, r) : null, day = C.riyadhDay(at.toISOString()), gate = SEND.next(db, at), sending = SEND.info(db, user, env);
  const o = { state: r?.state || 'off', pause_reason: r?.pause_reason || null, daily: r?.daily ?? DEFAULTS.daily, gap: r?.days ?? DEFAULTS.gap, places: PLACES, text_ar: c?.template_ar || TEXT.ar, text_en: c?.template_en || TEXT.en,
    message: r ? SEND.messageOf(db, r.campaign_id) : null, last_day: r?.last_day || null, next_day: null, full: false, waiting: 0, failed: 0, reasons: [],
    can_switch: user.role === ADM, sending: { ready: sending.ready, from: sending.from, to: sending.to, daily: sending.daily } };
  if (!r) return o;
  const from = Number(C.addDays(day, -29).replaceAll('-', ''));
  for (const x of db.prepare('SELECT status, reason, COUNT(*) n FROM crm_sends WHERE campaign_id=? AND level>=? GROUP BY status, reason').all(r.campaign_id, from)) {
    const n = Number(x.n);
    if (['QUEUED', 'SENDING'].includes(x.status)) o.waiting += n;
    else if (x.status !== 'SENT') { o.failed += n; o.reasons.push({ reason: x.reason || 'other', n }); }
  }
  o.reasons.sort((a, b) => b.n - a.n);
  if (r.state === 'on') Object.assign(o, o.waiting ? gate : { next_day: r.last_day === day ? C.addDays(day, 1) : gate.next_day });
  return o;
}

const PERIODS = [7, 30, 90], SHOWN = 200;   // the newest answers on the screen; the figures count all of them
/** Ratings of the period, by the day of the answer: the average by branch, and the answers themselves. */
function list(db, user, q = {}, env = process.env, at = new Date()) {
  manage(user);
  const days = PERIODS.includes(Number(q.days)) ? Number(q.days) : 30, to = C.riyadhDay(at.toISOString()), from = C.addDays(to, 1 - days);
  const t0 = new Date(`${from}T00:00:00+03:00`).toISOString();
  const per = new Map(), of = (lw, name) => { if (!per.has(lw)) per.set(lw, { lw_branch: lw, branch_name: name, asked: 0, rated: 0, sum: 0, low: 0 }); return per.get(lw); };
  const name = "COALESCE(b.branch_name, l.name_en, r.lw_branch)", join = 'LEFT JOIN lw_branches l ON l.lw_id=r.lw_branch LEFT JOIN branches b ON b.id=l.branch_id';
  for (const x of db.prepare(`SELECT r.lw_branch, ${name} AS name, COUNT(*) n FROM crm_ratings r ${join} JOIN crm_sends s ON s.campaign_id=r.campaign_id AND s.level=r.level AND s.phone_hash=r.phone_hash
    WHERE s.status='SENT' AND r.asked_day>=? GROUP BY r.lw_branch, ${name}`).all(from)) of(x.lw_branch, x.name).asked = Number(x.n);
  for (const x of db.prepare(`SELECT r.lw_branch, ${name} AS name, COUNT(*) n, SUM(r.stars) total, SUM(CASE WHEN r.stars<=${LOW} THEN 1 ELSE 0 END) low FROM crm_ratings r ${join}
    WHERE r.rated_at>=? GROUP BY r.lw_branch, ${name}`).all(t0)) Object.assign(of(x.lw_branch, x.name), { rated: Number(x.n), sum: Number(x.total), low: Number(x.low) });
  const avg = (x) => (x.rated ? Math.round((x.sum / x.rated) * 10) / 10 : null);
  const branches = [...per.values()].map((x) => ({ ...x, average: avg(x) })).sort((a, b) => (a.average ?? 9) - (b.average ?? 9) || b.rated - a.rated || String(a.branch_name).localeCompare(String(b.branch_name)));
  const totals = branches.reduce((a, b) => ({ asked: a.asked + b.asked, rated: a.rated + b.rated, sum: a.sum + b.sum, low: a.low + b.low }), { asked: 0, rated: 0, sum: 0, low: 0 });
  const low = q.low === '1';
  const ratings = db.prepare(`SELECT r.id, r.stars, r.reason, r.comment, r.rated_at, r.order_day, r.order_number, r.order_ref, r.closed, r.comment_id, ${name} AS branch_name FROM crm_ratings r ${join}
    WHERE r.rated_at>=?${low ? ` AND r.stars<=${LOW}` : ''} ORDER BY r.rated_at DESC, r.id DESC LIMIT ${SHOWN}`).all(t0);
  const cases = new Map(require('./complaints').attach(db, user, ratings.filter((x) => x.comment_id).map((x) => ({ id: x.comment_id, topic: 'QUALITY' }))).filter((c) => c.follow).map((c) => [c.id, { state: c.follow.state, late: c.follow.late }]));
  return { days, from, to, low, setup: setup(db, user, env, at), totals: { ...totals, average: avg(totals) }, branches, shown: SHOWN,
    ratings: ratings.map(({ comment_id, closed, ...x }) => ({ ...x, order_number: x.order_number || x.order_ref, complaint: cases.get(comment_id) || null, open: !closed })) };
}

/** The customer's number, to call them about their rating. Logged and limited like every number shown (crmview.js). */
function number(db, user, keys, id) {
  manage(user);
  const r = db.prepare('SELECT phone_hash FROM crm_ratings WHERE id=? AND stars IS NOT NULL').get(S.id(id, 'rating'));
  if (!r) throw new AppError(404, 'Rating not found');
  return require('./crmview').reveal(db, user, keys, { id: r.phone_hash });
}

/** Branch Scorecard: how many customers rated the branch in the period, and their average. Low ratings cost points through their complaint. */
function scorePart(db, from, to) {
  const out = new Map();
  for (const r of db.prepare('SELECT l.branch_id, COUNT(*) n, SUM(r.stars) total FROM crm_ratings r JOIN lw_branches l ON l.lw_id=r.lw_branch WHERE l.branch_id IS NOT NULL AND r.rated_at>=? AND r.rated_at<? GROUP BY l.branch_id')
    .all(new Date(`${from}T00:00:00+03:00`).toISOString(), new Date(`${C.addDays(to, 1)}T00:00:00+03:00`).toISOString())) out.set(r.branch_id, { n: Number(r.n), average: Math.round((Number(r.total) / Number(r.n)) * 10) / 10 });
  return out;
}

module.exports = { save, test, control, daily, answer, closeDue, page, list, number, scorePart, sampleLink, LOW, internal: { due } };
