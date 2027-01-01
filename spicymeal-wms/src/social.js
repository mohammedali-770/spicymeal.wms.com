'use strict';
// The Customer Inbox: customers' private chats, comments and reviews from Instagram, Google Maps and WhatsApp in one list,
// answered from here. Administrator and Marketing only.
//
//   ingest()       every message that arrives, by webhook or by the regular check, lands here once
//   send()         one answer to the customer: written down first, then sent, so nothing is sent twice
//   minute()       the regular work: reading what is new, renewing access, and the AI answers (socialai.js)
// A chat on Instagram or WhatsApp can only be answered within 24 hours of the customer's last message (their rule).
// What is written in the website's contact form (src/webcontact.js) is answered by phone or e-mail, never from here and never by the AI.
// When a conversation has a subject, the same row shows in Marketing → All complaints and the weekly check (ig_comments).
const crypto = require('node:crypto');
const { sameText } = require('./crypto');
const S = require('./services');
const N = require('./notify');
const NET = require('./socialnet');
const IGM = require('./instagram');
const { AppError, bad, notFound, conflict, now, audit } = S;

const ADM = 'ADMIN', MKT = 'MARKETING';
const must = (u) => { if (!u || ![ADM, MKT].includes(u.role)) throw new AppError(403, 'Only the administrator or marketing can do this'); };
const admOnly = (u) => { if (!u || u.role !== ADM) throw new AppError(403, 'Only the administrator can do this'); };
const PLATFORMS = ['INSTAGRAM', 'GOOGLE', 'WHATSAPP', 'WEBSITE'];
const HOUR = 3600e3, DAY = 864e5, WINDOW = 24 * HOUR, PRIVATE_DAYS = 7;
const PAGE = 40;

const iso = (v) => {
  const n = typeof v === 'number' || /^\d+$/.test(String(v ?? '')) ? Number(v) : NaN;
  const ms = Number.isFinite(n) ? (n < 1e11 ? n * 1000 : n) : Date.parse(v);
  return new Date(Number.isFinite(ms) ? Math.min(ms, Date.now()) : Date.now()).toISOString();
};
const cut = (v, n) => { const s = String(v ?? '').trim(); return s ? s.slice(0, n) : null; };
const maskPhone = (p) => (p ? `+${String(p).slice(0, 5)}•••${String(p).slice(-3)}` : null);

/* ---------- settings ---------- */
const KEY = 'social.settings';
const DEFAULTS = { wa_on: false, ai_mode: 'OFF', ai_facts: '', ai_lookups: false, ai_intake: true, ai_reviews: true, duty_from: '', duty_to: '' };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
function settings(db) {
  try { return { ...DEFAULTS, ...JSON.parse(db.prepare('SELECT value FROM app_meta WHERE key=?').get(KEY)?.value || '{}') }; } catch { return { ...DEFAULTS }; }
}
/** What the AI does now: OFF, DRAFT (a person presses Send) or AUTO. Off whenever AI itself is off. */
function aiMode(db) {
  const s = settings(db);
  return s.ai_mode !== 'OFF' && require('./ai').usable(db, 'social') ? s.ai_mode : 'OFF';
}
/**
 * What the AI does with one conversation. A Google review is never answered by the AI alone: it writes a draft and Marketing approves
 * it (Ahmed, 24 Dec 2026). That works with the chats switched off too; its own switch is ai_reviews.
 */
function modeOf(db, t) {
  if (t.platform === 'WEBSITE') return 'OFF';
  if (t.kind !== 'REVIEW') return aiMode(db);
  return settings(db).ai_reviews && require('./ai').usable(db, 'social') ? 'DRAFT' : 'OFF';
}
function saveSettings(db, user, b = {}) {
  must(user);
  const s = settings(db), next = { ...s };
  if (b.wa_on != null || b.ai_mode != null || b.ai_lookups != null || b.ai_intake != null || b.ai_reviews != null || b.duty_from != null || b.duty_to != null) admOnly(user);
  if (b.ai_intake != null) next.ai_intake = b.ai_intake === true;
  if (b.ai_reviews != null) next.ai_reviews = b.ai_reviews === true;
  if (b.duty_from != null || b.duty_to != null) {
    next.duty_from = String(b.duty_from ?? s.duty_from).trim(); next.duty_to = String(b.duty_to ?? s.duty_to).trim();
    if (!next.duty_from !== !next.duty_to) throw bad('Give both hours, from and to, or leave both empty');
    if (next.duty_from && !(HHMM.test(next.duty_from) && HHMM.test(next.duty_to))) throw bad('Write the hours as 09:00 and 23:00');
    if (next.duty_from && next.duty_from === next.duty_to) throw bad('The two hours cannot be the same');
  }
  if (b.ai_lookups != null) next.ai_lookups = b.ai_lookups === true;
  if (b.wa_on != null) next.wa_on = b.wa_on === true;
  if (b.ai_mode != null) { if (!['OFF', 'DRAFT', 'AUTO'].includes(b.ai_mode)) throw bad('Choose what the AI may do'); next.ai_mode = b.ai_mode; }
  if (b.ai_facts != null) { next.ai_facts = String(b.ai_facts).replace(/\r\n?/g, '\n').trim(); if (next.ai_facts.length > 6000) throw bad('The facts are too long (at most 6000 characters)'); }
  db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(KEY, JSON.stringify(next));
  const said = [];
  if (next.wa_on !== s.wa_on) said.push(`WhatsApp customer chats ${next.wa_on ? 'on' : 'off'}`);
  if (next.ai_mode !== s.ai_mode) said.push(`AI answers: ${s.ai_mode} → ${next.ai_mode}`);
  if (next.ai_facts !== s.ai_facts) said.push('facts for the AI changed');
  if (next.ai_lookups !== s.ai_lookups) said.push(`AI look-ups of orders and points on WhatsApp ${next.ai_lookups ? 'on' : 'off'}`);
  if (next.ai_intake !== s.ai_intake) said.push(`AI asks for the details of a complaint ${next.ai_intake ? 'on' : 'off'}`);
  if (next.ai_reviews !== s.ai_reviews) said.push(`AI drafts for Google reviews ${next.ai_reviews ? 'on' : 'off'}`);
  if (next.duty_from !== s.duty_from || next.duty_to !== s.duty_to) said.push(next.duty_from ? `a colleague answers from ${next.duty_from} to ${next.duty_to}` : 'answering hours removed');
  if (said.length) audit(db, user, 'SOCIAL_SETTINGS', 'social', null, `Customer Inbox: ${said.join('; ')}`);
  return connections(db, user);
}

/** The Connections page: accounts, places, what is missing on the server, and the AI settings. No token ever leaves the server. */
function connections(db, user, base = null) {
  must(user);
  const k = NET.keys(), w = require('./whatsapp').internal.env(), s = settings(db), AI = require('./ai');
  return {
    is_admin: user.role === ADM, settings: s, ai_ready: AI.usable(db, 'social'), app_ready: require('./smaclient').configured(),
    keys: { INSTAGRAM_APP_ID: !!k.ig_id, INSTAGRAM_APP_SECRET: !!k.ig_secret, INSTAGRAM_LOGIN_CONFIG_ID: !!k.ig_config, INSTAGRAM_VERIFY_TOKEN: !!k.ig_verify, GOOGLE_BUSINESS_CLIENT_ID: !!k.gg_id, GOOGLE_BUSINESS_CLIENT_SECRET: !!k.gg_secret,
      WHATSAPP_TOKEN: !!w.token, WHATSAPP_PHONE_NUMBER_ID: !!w.phone_id, WHATSAPP_APP_SECRET: !!w.app_secret, WHATSAPP_VERIFY_TOKEN: !!w.verify_token },
    accounts: db.prepare(`SELECT a.id, a.platform, a.name, a.active, a.expires_at, a.last_ok_at, a.last_error, a.connected_at, u.name connected_by
      FROM social_accounts a LEFT JOIN users u ON u.id=a.connected_by WHERE a.active=1 ORDER BY a.platform, a.id`).all(),
    places: db.prepare(`SELECT p.id, p.title, p.address, p.branch_id, p.active, p.rating, p.review_count, p.last_error FROM social_places p JOIN social_accounts a ON a.id=p.account_id
      WHERE a.active=1 ORDER BY p.title, p.id`).all(),
    branches: db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all(),
    addresses: base ? { instagram_callback: `${base}/api/social/callback/instagram`, instagram_webhook: `${base}/api/social/instagram/webhook`, google_callback: `${base}/api/social/callback/google`, whatsapp_webhook: `${base}/api/whatsapp/webhook` } : null,
  };
}
function savePlace(db, user, pid, b = {}) {
  admOnly(user);
  const p = db.prepare('SELECT * FROM social_places WHERE id=?').get(S.id(pid, 'place'));
  if (!p) throw notFound('Place not found');
  const branch = b.branch_id == null || b.branch_id === '' ? null : S.id(b.branch_id, 'branch');
  if (branch && !db.prepare('SELECT 1 FROM branches WHERE id=?').get(branch)) throw bad('Unknown branch');
  db.tx(() => {
    db.prepare('UPDATE social_places SET branch_id=?, active=? WHERE id=?').run(branch, b.active === false ? 0 : 1, p.id);
    // reviews already read follow the place, unless someone chose another branch by hand
    if (branch) db.prepare('UPDATE social_threads SET branch_id=? WHERE place_id=? AND (branch_id IS NULL OR branch_id=?)').run(branch, p.id, p.branch_id);
    for (const t of db.prepare('SELECT * FROM social_threads WHERE place_id=? AND comment_row_id IS NOT NULL').all(p.id)) linkTopic(db, t.id);
  });
  return connections(db, user);
}

/* ---------- a message arrives ---------- */
function preview(m) { return cut(m.body, 160) || (m.file_kind ? `[${m.file_kind}]` : ''); }
/** When a rewritten review counts as written: always after our last answer, because that answered the old words (we may have read the change only later). */
function afterReply(db, id, at) {
  const out = db.prepare("SELECT MAX(at) a FROM social_messages WHERE thread_id=? AND direction='OUT' AND status<>'FAILED'").get(id).a;
  return out && out >= at ? new Date(Date.parse(out) + 1).toISOString() : at;
}
/**
 * Stores what arrived. t: the conversation { platform, kind, external_id, … }; msgs: [{ external_id, direction, body, at, file_kind, file_ref, file_mime }].
 * The same message arriving twice (webhook and check) is stored once. Returns { id, added }.
 */
function ingest(db, t, msgs) {
  return db.tx(() => {
    const at0 = msgs.length ? msgs[0].at : now();
    const made = db.prepare(`INSERT INTO social_threads (platform, kind, external_id, account_id, place_id, branch_id, customer_name, customer_ref, channel_ref, post_url, post_text, rating, last_at, unread, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0,?) ON CONFLICT(platform, kind, external_id) DO NOTHING`).run(t.platform, t.kind, t.external_id, t.account_id ?? null, t.place_id ?? null, t.branch_id ?? null,
      cut(t.customer_name, 120), t.customer_ref ?? null, t.channel_ref ?? null, cut(t.post_url, 500), cut(t.post_text, 500), t.rating ?? null, at0, now()).changes > 0;
    const row = db.prepare('SELECT * FROM social_threads WHERE platform=? AND kind=? AND external_id=?').get(t.platform, t.kind, t.external_id);
    let newIn = 0, added = 0;
    // new stars with the same words are news too: a review closed at five stars may now have one
    const restarred = !made && t.kind === 'REVIEW' && t.rating != null && Number(t.rating) !== Number(row.rating);
    for (const m of msgs) {
      if (!m.body && !m.file_kind) continue;
      const old = db.prepare('SELECT id, body FROM social_messages WHERE thread_id=? AND external_id=?').get(row.id, m.external_id);
      if (old) {
        // a review (or our reply to it) can be rewritten; a chat message or a comment never changes
        if (t.kind === 'REVIEW' && ((old.body || null) !== (cut(m.body, 5000)) || (restarred && m.direction === 'IN'))) {
          db.prepare("UPDATE social_messages SET body=?, file_kind=?, at=?, status='SENT', error=NULL WHERE id=?").run(cut(m.body, 5000), m.file_kind ?? null, m.direction === 'IN' ? afterReply(db, row.id, m.at) : m.at, old.id); added++;
          if (m.direction === 'IN') newIn++;
        }
        continue;
      }
      if (m.direction === 'OUT') {
        // our own answer coming back before its id was written down: the same row, not a second one
        const mine = db.prepare(`SELECT id, status FROM social_messages WHERE thread_id=? AND direction='OUT' AND external_id IS NULL AND body=? AND at>=? ORDER BY id DESC LIMIT 1`).get(row.id, cut(m.body, 5000), new Date(Date.parse(m.at) - 10 * 60e3).toISOString());
        if (mine) { db.prepare("UPDATE social_messages SET external_id=?, status='SENT', error=NULL WHERE id=?").run(m.external_id, mine.id); if (mine.status === 'FAILED') added++; continue; }
      }
      // the webhook and the regular check may name the same private message differently: same words at the same second are one
      if (t.platform === 'INSTAGRAM' && t.kind === 'DM' && m.body && db.prepare('SELECT 1 FROM social_messages WHERE thread_id=? AND direction=? AND body=? AND at BETWEEN ? AND ?')
        .get(row.id, m.direction, cut(m.body, 5000), new Date(Date.parse(m.at) - 1000).toISOString(), new Date(Date.parse(m.at) + 1000).toISOString())) continue;
      db.prepare(`INSERT INTO social_messages (thread_id, direction, external_id, body, file_kind, file_ref, file_mime, status, at) VALUES (?,?,?,?,?,?,?,'SENT',?)`)
        .run(row.id, m.direction, m.external_id, cut(m.body, 5000), m.file_kind ?? null, m.file_ref ?? null, m.file_mime ?? null, m.at);
      added++;
      if (m.direction === 'IN') newIn++;
    }
    if (t.customer_name && !row.customer_name) db.prepare('UPDATE social_threads SET customer_name=? WHERE id=?').run(cut(t.customer_name, 120), row.id);
    if (t.rating != null && Number(t.rating) !== Number(row.rating)) db.prepare('UPDATE social_threads SET rating=? WHERE id=?').run(t.rating, row.id);
    if (made || added) settle(db, row.id, { made, newIn });
    return { id: row.id, added };
  });
}
// our note "a colleague will answer" does not count as the answer
const isAnswer = (m) => !(m.by_ai && Object.values(require('./socialai').HANDOVER).includes(m.body));
/** Works out where a conversation stands after messages were added. */
function settle(db, id, { made, newIn }) {
  const t = db.prepare('SELECT * FROM social_threads WHERE id=?').get(id);
  const last = db.prepare("SELECT * FROM social_messages WHERE thread_id=? AND status<>'FAILED' ORDER BY at DESC, id DESC LIMIT 1").get(id);
  const of = (dir) => db.prepare("SELECT MAX(at) a FROM social_messages WHERE thread_id=? AND direction=? AND status<>'FAILED'").get(id, dir).a;
  const inAt = of('IN'), outAt = of('OUT');
  let status = t.status;
  if (last && last.direction === 'OUT') { if (status === 'OPEN' && isAnswer(last)) status = 'ANSWERED'; } else if (newIn) status = 'OPEN';
  if (last && last.direction === 'IN' && newIn) {
    const age = Date.now() - Date.parse(last.at);
    // what was there long before the account was connected is kept, but nobody is asked to answer it
    if (made && age > (t.kind === 'REVIEW' ? 30 : 7) * DAY) status = 'CLOSED';
    if (t.kind === 'REVIEW' && !last.body && (t.rating || 0) >= 4) status = 'CLOSED'; // only stars, and good ones
  }
  const waiting = status === 'OPEN' && newIn > 0;
  const mode = waiting ? modeOf(db, t) : 'OFF';
  db.prepare(`UPDATE social_threads SET status=?, last_in_at=?, last_out_at=?, last_at=?, preview=?, unread=? WHERE id=?`)
    .run(status, inAt, outAt, last ? last.at : t.last_at, last ? preview(last) : t.preview, waiting ? 1 : status === 'OPEN' ? t.unread : 0, id);
  if (newIn || status !== 'OPEN') {
    // a chat a person took over stays with that person
    const held = waiting && mode === 'AUTO' && t.ai_hold;
    db.prepare('UPDATE social_threads SET ai_state=?, ai_reason=?, ai_draft=NULL, ai_tries=0, ai_at=NULL WHERE id=?')
      .run(held ? 'PERSON' : waiting && mode !== 'OFF' ? 'PENDING' : null, held ? t.ai_reason : null, id);
  }
  if (status !== 'OPEN') db.prepare('UPDATE social_threads SET notified_at=NULL WHERE id=?').run(id);
  if (t.comment_row_id) linkTopic(db, id);
  // someone is told at once, unless the AI answers by itself (then only when it hands over)
  if (waiting && (mode !== 'AUTO' || t.ai_hold) && (t.kind === 'DM' || (t.rating && t.rating <= 3))) tellPeople(db, id);
}
/** One notification each time a conversation starts waiting for a person. It never carries what the customer wrote. */
function tellPeople(db, id) {
  if (!db.prepare('UPDATE social_threads SET notified_at=? WHERE id=? AND notified_at IS NULL').run(now(), id).changes) return;
  const t = db.prepare('SELECT t.*, b.branch_name FROM social_threads t LEFT JOIN branches b ON b.id=t.branch_id WHERE t.id=?').get(id);
  const where = { INSTAGRAM: 'Instagram', GOOGLE: 'Google Maps', WHATSAPP: 'WhatsApp', WEBSITE: 'the website' }[t.platform];
  const mk = N.roleUsers(db, MKT);
  N.notify(db, mk.length ? mk : N.roleUsers(db, ADM), { kind: 'REQUEST', title: t.kind === 'REVIEW' ? `A ${t.rating}-star review is waiting for a reply` : `A customer on ${where} is waiting for a reply`,
    body: t.branch_name || null, link: `#/social/${t.id}` });
}

/** Once a day, from the hour of the morning summary: Marketing hears how many Google reviews wait for a reply. Low ratings are also told at once. */
const TOLD_REVIEWS = 'social.reviews_told';
function tellReviews(db, at = new Date()) {
  const local = N.internal.riyadh(at), day = local.slice(0, 10);
  if (local.slice(11, 16) < require('./whatsapp').settings(db).digest_hour || db.prepare('SELECT 1 FROM app_meta WHERE key=? AND value>=?').get(TOLD_REVIEWS, day)) return 0;
  return db.tx(() => {
    if (!db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE app_meta.value<excluded.value').run(TOLD_REVIEWS, day).changes) return 0;
    const c = db.prepare("SELECT COUNT(*) n, COUNT(ai_draft) d FROM social_threads WHERE platform='GOOGLE' AND kind='REVIEW' AND status='OPEN'").get();
    if (!Number(c.n)) return 0;
    const mk = N.roleUsers(db, MKT);
    return N.notify(db, mk.length ? mk : N.roleUsers(db, ADM), { kind: 'REQUEST', title: `Google reviews waiting for a reply: ${c.n}`,
      body: Number(c.d) ? `Answers written by the AI, ready to check and send: ${c.d}` : null, link: '#/social?view=open&platform=GOOGLE' }).length;
  });
}

/** What the customer told the AI about a complaint: { when, what } or null. */
function intakeOf(t) {
  try { const n = JSON.parse(t.intake_note || 'null'); return n && (n.when || n.what) ? { when: n.when || null, what: n.what || null } : null; } catch { return null; }
}

/** Marketing's complaints list and weekly check read ig_comments: a conversation with a subject has one row there, kept in step. */
function linkTopic(db, id) {
  const t = db.prepare('SELECT * FROM social_threads WHERE id=?').get(id);
  if (!t.topic) return;
  const first = db.prepare("SELECT body, at FROM social_messages WHERE thread_id=? AND direction='IN' ORDER BY at, id LIMIT 1").get(id) || {};
  const status = t.hidden ? 'HIDDEN' : t.status === 'OPEN' ? 'OPEN' : t.last_out_at ? (t.private_replied_at || (t.kind === 'DM' && t.platform !== 'WEBSITE') ? 'DM' : 'REPLIED') : 'NO_REPLY';
  const f = [cut(t.post_url, 300), cut(t.kind === 'DM' && t.platform === 'WHATSAPP' ? t.customer_name || maskPhone(t.customer_ref) : t.customer_name, 60),
    cut(first.body, 2200) || (t.rating ? '★'.repeat(t.rating) : '—'), new Date(Date.parse(first.at || t.created_at) + 3 * HOUR).toISOString().slice(0, 10),
    t.platform === 'WEBSITE' ? 'OTHER' : t.platform, t.topic, t.branch_id, status, status === 'OPEN' ? null : t.handled_by, status === 'OPEN' ? null : t.handled_at || now()];
  if (t.comment_row_id) {
    db.prepare('UPDATE ig_comments SET post_url=?, author=?, comment_text=?, comment_day=?, channel=?, topic=?, branch_id=?, status=?, handled_by=?, handled_at=? WHERE id=?').run(...f, t.comment_row_id);
  } else {
    const r = db.prepare('INSERT INTO ig_comments (post_url, author, comment_text, comment_day, channel, topic, branch_id, status, handled_by, handled_at, source, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(...f, `SOCIAL:${t.id}`, now());
    db.prepare('UPDATE social_threads SET comment_row_id=? WHERE id=?').run(Number(r.lastInsertRowid), id);
  }
}

/* ---------- the list and one conversation ---------- */
const get = (db, id) => { const t = db.prepare('SELECT * FROM social_threads WHERE id=?').get(S.id(id, 'conversation')); if (!t) throw notFound('Conversation not found'); return t; };
const VIEWS = { open: "t.status='OPEN'", person: "t.status='OPEN' AND t.ai_state='PERSON'", drafts: "t.status='OPEN' AND t.ai_state='DRAFT'", answered: "t.status='ANSWERED'", closed: "t.status='CLOSED'", all: '1=1' };
function list(db, user, q = {}) {
  must(user);
  const view = VIEWS[q.view] ? q.view : 'open', where = [VIEWS[view]], args = [];
  if (PLATFORMS.includes(q.platform)) { where.push('t.platform=?'); args.push(q.platform); }
  const search = cut(q.search, 80);
  if (search) {
    const like = `%${search.toLowerCase().replace(/[\\%_]/g, (c) => '\\' + c)}%`;
    where.push("(lower(COALESCE(t.customer_name,'')) LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM social_messages m WHERE m.thread_id=t.id AND lower(COALESCE(m.body,'')) LIKE ? ESCAPE '\\'))"); args.push(like, like);
  }
  const page = Math.min(100000, Math.max(1, parseInt(q.page, 10) || 1)), w = where.join(' AND ');
  const rows = db.prepare(`SELECT t.id, t.platform, t.kind, t.customer_name, t.customer_ref, t.rating, t.topic, t.status, t.last_at, t.preview, t.unread, t.ai_state, b.branch_name
    FROM social_threads t LEFT JOIN branches b ON b.id=t.branch_id WHERE ${w} ORDER BY t.last_at DESC, t.id DESC LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`).all(...args)
    .map(({ customer_ref, ...r }) => ({ ...r, customer_name: r.customer_name || (r.platform === 'WHATSAPP' ? maskPhone(customer_ref) : null) }));
  const n = (sql) => Number(db.prepare(`SELECT COUNT(*) n FROM social_threads t WHERE ${sql}`).get().n);
  return { view, page, page_size: PAGE, total: Number(db.prepare(`SELECT COUNT(*) n FROM social_threads t WHERE ${w}`).get(...args).n), threads: rows,
    counts: { open: n(VIEWS.open), person: n(VIEWS.person), drafts: n(VIEWS.drafts) }, ai_mode: aiMode(db),
    connected: !!db.prepare('SELECT 1 FROM social_accounts WHERE active=1 LIMIT 1').get() || settings(db).wa_on || !!db.prepare('SELECT 1 FROM social_threads LIMIT 1').get() };
}
/** How this conversation can be answered now, and until when. */
function answerable(db, t, at = Date.now()) {
  if (t.platform === 'WEBSITE') return { ok: false, why: 'WEBSITE' };
  if (t.kind === 'DM') {
    const until = t.last_in_at ? Date.parse(t.last_in_at) + WINDOW : 0;
    return until > at ? { ok: true, until: new Date(until).toISOString() } : { ok: false, why: 'WINDOW' };
  }
  if (t.kind === 'COMMENT') {
    const first = db.prepare("SELECT MIN(at) a FROM social_messages WHERE thread_id=? AND direction='IN'").get(t.id).a;
    return { ok: true, private_ok: !t.private_replied_at && !!first && Date.parse(first) + PRIVATE_DAYS * DAY > at };
  }
  return { ok: true };
}
function thread(db, user, id) {
  must(user);
  const t = get(db, id);
  db.prepare('UPDATE social_threads SET unread=0 WHERE id=? AND unread=1').run(t.id);
  const messages = db.prepare(`SELECT m.id, m.direction, m.body, m.file_kind, m.file_ref, m.status, m.delivery, m.error, m.private_reply, m.by_ai, m.at, u.name by_name FROM social_messages m
    LEFT JOIN users u ON u.id=m.sent_by WHERE m.thread_id=? ORDER BY m.at DESC, m.id DESC LIMIT 200`).all(t.id).reverse().map(({ file_ref, ...m }) => ({ ...m, has_file: !!file_ref }));
  const place = t.place_id ? db.prepare('SELECT title FROM social_places WHERE id=?').get(t.place_id)?.title : null;
  return { thread: { id: t.id, platform: t.platform, kind: t.kind, customer_name: t.customer_name || (t.platform === 'WHATSAPP' ? maskPhone(t.customer_ref) : null), phone: t.platform === 'WHATSAPP' ? maskPhone(t.customer_ref) : t.platform === 'WEBSITE' ? `+${t.customer_ref}` : null,
    email: t.contact_email || null, about: t.contact_type || null,
    post_url: t.post_url, post_text: t.post_text, place, rating: t.rating, topic: t.topic, branch_id: t.branch_id, status: t.status, hidden: !!t.hidden, last_at: t.last_at,
    ai_state: t.ai_state, ai_draft: t.ai_draft, ai_reason: t.ai_reason, ai_hold: !!t.ai_hold, intake: intakeOf(t) }, messages, answer: answerable(db, t), ai_mode: modeOf(db, t), topics: IGM.TOPICS,
  branches: db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all() };
}
function update(db, user, id, b = {}) {
  must(user);
  db.tx(() => {
    const t = get(db, id), f = { status: t.status, topic: t.topic, branch_id: t.branch_id, ai_hold: t.ai_hold };
    if (b.status != null) { if (!['OPEN', 'CLOSED'].includes(b.status) && !(b.status === 'ANSWERED' && t.platform === 'WEBSITE')) throw bad('Choose a status'); f.status = b.status; }
    if (b.topic !== undefined) { if (b.topic && !IGM.TOPICS.includes(b.topic)) throw bad('Choose a topic'); f.topic = b.topic || t.topic; }
    if (b.branch_id !== undefined) { f.branch_id = b.branch_id === '' || b.branch_id == null ? null : S.id(b.branch_id, 'branch'); if (f.branch_id && !db.prepare('SELECT 1 FROM branches WHERE id=?').get(f.branch_id)) throw bad('Unknown branch'); }
    if (b.ai_hold != null) f.ai_hold = b.ai_hold ? 1 : 0;
    const done = f.status === 'CLOSED' && t.status !== 'CLOSED';
    db.prepare('UPDATE social_threads SET status=?, topic=?, branch_id=?, ai_hold=? WHERE id=?').run(f.status, f.topic, f.branch_id, done ? 0 : f.ai_hold, t.id);
    if (done) require('./socialknow').logDropped(db, t);
    // called or e-mailed: said by the person who did it
    if (f.status === 'ANSWERED' && t.status !== 'ANSWERED') db.prepare('UPDATE social_threads SET handled_by=?, handled_at=?, last_out_at=?, notified_at=NULL, unread=0 WHERE id=?').run(user.id, now(), now(), t.id);
    if (done) db.prepare('UPDATE social_threads SET handled_by=?, handled_at=?, ai_state=NULL, ai_draft=NULL, ai_reason=NULL, notified_at=NULL, unread=0, intake_asks=0, intake_note=NULL WHERE id=?').run(user.id, now(), t.id);
    // handed back to the AI while the customer is still waiting: it looks at the conversation again
    if (t.ai_hold && !f.ai_hold && f.status === 'OPEN' && modeOf(db, t) !== 'OFF') db.prepare("UPDATE social_threads SET ai_state='PENDING', ai_tries=0, ai_at=NULL WHERE id=?").run(t.id);
    linkTopic(db, t.id);
    if (f.status !== t.status) audit(db, user, 'SOCIAL_STATUS', 'social_threads', t.id, `${t.platform} conversation: ${t.status} → ${f.status}`);
  });
  return thread(db, user, id);
}

/* ---------- answering ---------- */
const bytes = (s) => Buffer.byteLength(s, 'utf8');
function checkText(t, text) {
  const s = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  if (!s) throw bad('Write the reply first');
  const long = t.platform === 'WHATSAPP' ? s.length > 4000 : t.platform === 'GOOGLE' ? bytes(s) > 4000 : t.kind === 'DM' ? bytes(s) > 1000 : s.length > 2000;
  if (long) throw bad(t.platform === 'INSTAGRAM' && t.kind === 'DM' ? 'The reply is too long for Instagram (about 500 Arabic or 1000 English letters)' : 'The reply is too long');
  return s;
}
/**
 * Sends one answer. by: the person, or null for the AI. onlyIf: a last check made in the same step that writes the answer down.
 * keepOpen: the customer was told that a person will answer, so the conversation goes on waiting.
 * Returns { ok, error }. What was tried is always kept in the conversation.
 */
async function send(db, by, id, { text, isPrivate = false, onlyIf = null, keepOpen = false, handover = false } = {}, { fetchImpl = globalThis.fetch, env = process.env } = {}) {
  const t0 = get(db, id);
  if (t0.platform === 'WEBSITE') throw conflict('This came from the website’s contact form. Answer the customer by phone or e-mail.');
  const body = checkText(isPrivate ? { ...t0, kind: 'DM' } : t0, text);
  const acc = t0.account_id ? db.prepare('SELECT * FROM social_accounts WHERE id=?').get(t0.account_id) : null;
  let token = null;
  if (t0.platform !== 'WHATSAPP') {
    token = await NET.tokenOf(db, acc, { fetchImpl, env });
    if (!token) throw new AppError(409, `${NET.LABEL[t0.platform]} is not connected. The administrator connects it under Connections.`);
  }
  const wa = require('./whatsapp'), we = wa.internal.env(env);
  if (t0.platform === 'WHATSAPP' && !(we.token && t0.channel_ref)) throw new AppError(409, 'WhatsApp is not connected to the server yet');
  const started = now();
  const mid = db.tx(() => {
    const t = get(db, id), a = answerable(db, t);
    if (onlyIf && !onlyIf(t)) return null;
    if (!a.ok) throw conflict('More than 24 hours have passed since the customer’s last message, so the platform no longer allows a reply here.');
    if (isPrivate && !a.private_ok) throw conflict('A private reply to this comment is no longer possible (one only, within 7 days).');
    if (db.prepare("SELECT 1 FROM social_messages WHERE thread_id=? AND status='SENDING' AND at>?").get(t.id, new Date(Date.now() - 60e3).toISOString())) throw conflict('A reply is already being sent. Wait a moment.');
    return Number(db.prepare("INSERT INTO social_messages (thread_id, direction, body, status, private_reply, by_ai, handover, sent_by, at) VALUES (?,'OUT',?,'SENDING',?,?,?,?,?)").run(t.id, body, isPrivate ? 1 : 0, by ? 0 : 1, handover ? 1 : 0, by ? by.id : null, started).lastInsertRowid);
  });
  if (mid == null) return { ok: false, skipped: true };
  let r, ext = null;
  if (t0.platform === 'WHATSAPP') {
    const x = await wa.internal.post(fetchImpl, we, t0.channel_ref, { messaging_product: 'whatsapp', recipient_type: 'individual', to: t0.customer_ref, type: 'text', text: { body, preview_url: true } });
    r = { ok: x.ok, unknown: !x.ok && x.retry, error: x.err }; ext = x.wamid;
  } else if (t0.platform === 'GOOGLE') { r = await NET.gg.reply(fetchImpl, token, t0.external_id, body); ext = 'reply'; } else if (isPrivate) { r = await NET.ig.privateReply(fetchImpl, token, acc.external_id, t0.external_id, body); ext = r.body.message_id; } else if (t0.kind === 'DM') { r = await NET.ig.sendDm(fetchImpl, token, acc.external_id, t0.customer_ref, body); ext = r.body.message_id; } else { r = await NET.ig.replyComment(fetchImpl, token, t0.external_id, body); ext = r.body.id; }
  const error = r.ok ? null : r.unknown ? 'Could not confirm that it was sent. Check on the platform before sending it again.' : r.error;
  db.tx(() => {
    if (r.ok) {
      // Google keeps one reply per review: the new text takes the place of the old one
      if (t0.platform === 'GOOGLE') db.prepare("DELETE FROM social_messages WHERE thread_id=? AND external_id='reply' AND id<>?").run(t0.id, mid);
      const back = ext ? db.prepare('SELECT id FROM social_messages WHERE thread_id=? AND external_id=? AND id<>?').get(t0.id, String(ext), mid) : null;
      if (back) db.prepare('DELETE FROM social_messages WHERE id=?').run(back.id); // it came back by webhook before the answer did
      db.prepare("UPDATE social_messages SET status='SENT', external_id=COALESCE(?, external_id), error=NULL WHERE id=?").run(ext ? String(ext).slice(0, 300) : null, mid);
      const t = get(db, id), newer = keepOpen || (t.last_in_at && t.last_in_at > started); // the customer wrote again meanwhile: still open
      db.prepare(`UPDATE social_threads SET status=?, handled_by=?, handled_at=?, last_out_at=?, private_replied_at=CASE WHEN ?=1 THEN ? ELSE private_replied_at END, ai_hold=? WHERE id=?`)
        .run(newer ? 'OPEN' : 'ANSWERED', by ? by.id : null, now(), started, isPrivate ? 1 : 0, started, by && aiMode(db) === 'AUTO' && t.kind === 'DM' ? 1 : t.ai_hold, t.id);
      if (!newer) db.prepare('UPDATE social_threads SET last_at=?, preview=?, unread=0, notified_at=NULL, ai_state=?, ai_draft=NULL, ai_reason=NULL WHERE id=?').run(started, preview({ body }), by ? null : 'SENT', t.id);
      if (t.topic) linkTopic(db, t.id);
      if (by) audit(db, by, 'SOCIAL_REPLY', 'social_threads', t.id, `Answered a customer on ${t.platform} (${t.kind})`);
      if (by) require('./socialknow').logSent(db, t, body);
    } else db.prepare("UPDATE social_messages SET status='FAILED', error=? WHERE id=? AND status='SENDING'").run(error, mid);
  });
  return { ok: r.ok, error };
}
async function reply(db, user, id, b = {}, opts) {
  must(user);
  const r = await send(db, user, id, { text: b.text, isPrivate: b.private === true }, opts);
  if (!r.ok) throw new AppError(502, `The reply was not sent: ${r.error}`);
  return thread(db, user, id);
}
async function hide(db, user, id, b = {}, { fetchImpl = globalThis.fetch, env = process.env } = {}) {
  must(user);
  const t = get(db, id);
  if (t.platform !== 'INSTAGRAM' || t.kind !== 'COMMENT') throw bad('Only an Instagram comment can be hidden');
  const token = await NET.tokenOf(db, db.prepare('SELECT * FROM social_accounts WHERE id=?').get(t.account_id), { fetchImpl, env });
  if (!token) throw new AppError(409, 'Instagram is not connected. The administrator connects it under Connections.');
  const on = b.hidden !== false, r = await NET.ig.hide(fetchImpl, token, t.external_id, on);
  if (!r.ok) throw new AppError(502, `Instagram did not accept it: ${r.error}`);
  db.tx(() => {
    db.prepare('UPDATE social_threads SET hidden=? WHERE id=?').run(on ? 1 : 0, t.id);
    if (on) db.prepare("UPDATE social_threads SET status='CLOSED', handled_by=?, handled_at=?, ai_state=NULL, ai_draft=NULL, notified_at=NULL, unread=0 WHERE id=?").run(user.id, now(), t.id);
    linkTopic(db, t.id);
    audit(db, user, 'SOCIAL_HIDE', 'social_threads', t.id, `Instagram comment ${on ? 'hidden' : 'shown again'}`);
  });
  return thread(db, user, id);
}

/* ---------- photos and voice messages: read from the platform when someone opens them, not kept here ---------- */
const FILE_MAX = 4 * 1024 * 1024;
const HOSTS = /(^|\.)(fbsbx\.com|facebook\.com|fbcdn\.net|whatsapp\.net|cdninstagram\.com)$/;
const MIMES = /^(image\/(jpeg|png|webp|gif)|audio\/(ogg|mpeg|mp4|aac|amr|wav|x-m4a)|video\/(mp4|3gpp|quicktime)|application\/pdf)$/;
async function file(db, user, mid, { fetchImpl = globalThis.fetch, env = process.env } = {}) {
  must(user);
  const m = db.prepare('SELECT m.*, t.platform FROM social_messages m JOIN social_threads t ON t.id=m.thread_id WHERE m.id=?').get(S.id(mid, 'message'));
  if (!m || !m.file_ref) throw notFound('Not found');
  const gone = () => new AppError(404, 'The file is no longer available on the platform');
  let url = m.file_ref, headers = {};
  const okHost = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && HOSTS.test(x.hostname); } catch { return false; } };
  try {
    if (m.platform === 'WHATSAPP') {
      const e = require('./whatsapp').internal.env(env);
      headers = { Authorization: `Bearer ${e.token}` };
      const info = await NET.call(fetchImpl, `https://graph.facebook.com/${e.version}/${encodeURIComponent(m.file_ref)}`, { token: e.token });
      if (!info.ok) throw gone();
      if (Number(info.body.file_size) > FILE_MAX) throw new AppError(413, 'The file is too large to open here (over 4 MB)');
      url = info.body.url;
    }
    if (!okHost(url)) throw gone();
    const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(20000) });
    if (!res.ok || (res.url && !okHost(res.url))) throw gone();
    if (Number(res.headers?.get?.('content-length')) > FILE_MAX) throw new AppError(413, 'The file is too large to open here (over 4 MB)');
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length > FILE_MAX) throw new AppError(413, 'The file is too large to open here (over 4 MB)');
    const mime = String(res.headers?.get?.('content-type') || m.file_mime || '').split(';')[0].trim().toLowerCase();
    if (!MIMES.test(mime)) throw bad('This kind of file cannot be opened here');
    return { data, mime };
  } catch (x) { if (x instanceof AppError) throw x; throw gone(); }
}

/* ---------- Instagram ---------- */
const isUs = (a, from, username) => (from?.id != null && String(from.id) === a.external_id) || (!!a.name && (from?.username || username) === a.name);
const igComment = (a, c, media) => ({ platform: 'INSTAGRAM', kind: 'COMMENT', external_id: String(c.id), account_id: a.id, customer_name: c.username || c.from?.username, customer_ref: c.from?.id ? String(c.from.id) : null, post_url: media?.permalink, post_text: media?.caption });
const igMsg = (a, c) => ({ external_id: String(c.id), direction: isUs(a, c.from, c.username) ? 'OUT' : 'IN', body: c.text, at: iso(c.timestamp) });
function verifyInstagram(query, env = process.env) {
  const v = NET.keys(env).ig_verify;
  if (query['hub.mode'] === 'subscribe' && v && sameText(query['hub.verify_token'], v) && /^[\w-]{1,200}$/.test(query['hub.challenge'] || '')) return { text: query['hub.challenge'] };
  throw new AppError(403, 'Not allowed');
}
function receiveInstagram(db, raw, signature, env = process.env) {
  const secret = NET.keys(env).ig_secret;
  if (!secret) throw new AppError(403, 'Not allowed');
  const want = Buffer.from('sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex')), got = Buffer.from(String(signature || ''));
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) throw new AppError(403, 'Not allowed');
  let data; try { data = JSON.parse(raw.toString('utf8')); } catch { throw bad('Invalid data'); }
  const out = { added: 0 };
  for (const en of Array.isArray(data.entry) ? data.entry.slice(0, 50) : []) {
    const a = db.prepare("SELECT * FROM social_accounts WHERE platform='INSTAGRAM' AND active=1 AND external_id=?").get(String(en?.id ?? ''));
    if (!a) continue;
    for (const ch of Array.isArray(en.changes) ? en.changes.slice(0, 100) : []) {
      const v = ch?.value, c = v && { ...v, id: v.comment_id || v.id }; // Unified login names it comment_id
      if (ch?.field !== 'comments' || !c?.id || typeof c.text !== 'string') continue;
      const m = igMsg(a, { ...c, timestamp: c.timestamp || en.time });
      if (c.parent_id) {
        // a reply under a comment we have joins it; under one we do not have yet, the regular check reads both together
        const p = db.prepare("SELECT * FROM social_threads WHERE platform='INSTAGRAM' AND kind='COMMENT' AND external_id=?").get(String(c.parent_id));
        if (p) out.added += ingest(db, { platform: 'INSTAGRAM', kind: 'COMMENT', external_id: p.external_id }, [m]).added;
      } else if (m.direction === 'IN') out.added += ingest(db, igComment(a, c, null), [m]).added;
    }
    for (const ev of Array.isArray(en.messaging) ? en.messaging.slice(0, 100) : []) {
      const m = ev?.message; if (!m?.mid || !ev.sender?.id || !ev.recipient?.id) continue;
      const echo = !!m.is_echo || String(ev.sender.id) === a.external_id, who = String(echo ? ev.recipient.id : ev.sender.id);
      if (m.is_deleted) { // the customer took the message back
        db.prepare("UPDATE social_messages SET body=NULL, file_kind='deleted', file_ref=NULL WHERE external_id=? AND thread_id IN (SELECT id FROM social_threads WHERE platform='INSTAGRAM' AND kind='DM' AND account_id=?)").run(String(m.mid), a.id);
        const t = db.prepare("SELECT id FROM social_threads WHERE platform='INSTAGRAM' AND kind='DM' AND external_id=?").get(`${a.external_id}:${who}`);
        if (t) settle(db, t.id, { made: false, newIn: 0 });
        continue;
      }
      const at = iso(ev.timestamp), files = Array.isArray(m.attachments) ? m.attachments.slice(0, 10) : [];
      const msgs = [];
      if (typeof m.text === 'string' && m.text) msgs.push({ external_id: String(m.mid), direction: echo ? 'OUT' : 'IN', body: m.text, at });
      files.forEach((f, i) => msgs.push({ external_id: msgs.length || i ? `${m.mid}#${i}` : String(m.mid), direction: echo ? 'OUT' : 'IN', at, file_kind: ['image', 'audio', 'video'].includes(f?.type) ? f.type : 'share', file_ref: typeof f?.payload?.url === 'string' ? f.payload.url.slice(0, 2000) : null }));
      if (msgs.length) out.added += ingest(db, { platform: 'INSTAGRAM', kind: 'DM', external_id: `${a.external_id}:${who}`, account_id: a.id, customer_ref: who }, msgs).added;
    }
  }
  return out;
}
const ended = (r) => (r.code === 190 ? RECONNECT : r.error); // 190: Meta no longer accepts this access
async function syncInstagram(db, a, token, fetchImpl) {
  let added = 0;
  const md = await NET.ig.media(fetchImpl, token, a.external_id);
  if (!md.ok) return { error: ended(md), added };
  for (const media of md.body.data || []) for (const c of media.comments?.data || []) {
    if (!c?.id) continue;
    const own = igMsg(a, c);
    if (own.direction === 'OUT') continue; // our own comment under our own post
    added += ingest(db, igComment(a, c, media), [own, ...(c.replies?.data || []).map((r) => igMsg(a, r))]).added;
    // a comment that came by webhook has no post yet
    db.prepare("UPDATE social_threads SET post_url=?, post_text=? WHERE platform='INSTAGRAM' AND kind='COMMENT' AND external_id=? AND post_url IS NULL").run(cut(media.permalink, 500), cut(media.caption, 500), String(c.id));
  }
  const ch = await NET.ig.chats(fetchImpl, token, a.external_id);
  if (!ch.ok) return { error: ended(ch), added };
  for (const cv of ch.body.data || []) {
    const msgs = (cv.messages?.data || []).filter((m) => m?.id && m.from?.id).sort((x, y) => Date.parse(x.created_time) - Date.parse(y.created_time));
    let who = null;
    for (const m of msgs) { const o = [m.from, ...(m.to?.data || [])].find((p) => p?.id && !isUs(a, p)); if (o) { who = o; break; } }
    if (!who) continue;
    added += ingest(db, { platform: 'INSTAGRAM', kind: 'DM', external_id: `${a.external_id}:${who.id}`, account_id: a.id, customer_ref: String(who.id), customer_name: who.username },
      msgs.map((m) => ({ external_id: String(m.id), direction: isUs(a, m.from) ? 'OUT' : 'IN', body: m.message, file_kind: m.message ? null : 'share', at: iso(m.created_time) }))).added;
  }
  return { error: null, added };
}

/* ---------- Google reviews ---------- */
const STARS = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
// Google adds its own translation to the text; the customer's words are kept
const original = (s) => { const t = String(s || ''); const m = /\(Original\)\s*([\s\S]+)$/.exec(t); return (m ? m[1] : t.split(/\n*\(Translated by Google\)/)[0]).trim(); };
function takeReviews(db, p, reviews) {
  let added = 0;
  for (const r of reviews) {
    const name = r?.name || (r?.reviewId ? `${p.external_id}/reviews/${r.reviewId}` : null);
    if (!name) continue;
    const body = original(r.comment), rep = r.reviewReply, state = String(rep?.reviewReplyState || rep?.state || '');
    const msgs = [{ external_id: 'review', direction: 'IN', body: body || null, file_kind: body ? null : 'stars', at: iso(r.updateTime || r.createTime) }];
    if (rep?.comment && !/REJECT/.test(state)) msgs.push({ external_id: 'reply', direction: 'OUT', body: rep.comment, at: iso(rep.updateTime) });
    const x = ingest(db, { platform: 'GOOGLE', kind: 'REVIEW', external_id: name, account_id: p.account_id, place_id: p.id, branch_id: p.branch_id, customer_name: r.reviewer?.isAnonymous ? null : r.reviewer?.displayName, rating: STARS[r.starRating] || null }, msgs);
    added += x.added;
    if (/REJECT/.test(state)) { // Google refused to show our reply: it waits for a new one
      const n = db.prepare("UPDATE social_messages SET status='FAILED', external_id=NULL, error='Google did not accept this reply. Write it in another way.' WHERE thread_id=? AND external_id='reply'").run(x.id).changes;
      if (n) { db.prepare("UPDATE social_threads SET status='OPEN', last_out_at=NULL WHERE id=?").run(x.id); tellPeople(db, x.id); added++; }
    }
  }
  return added;
}

/* ---------- WhatsApp (called by whatsapp.js for people who are neither staff nor suppliers) ---------- */
const WA_FILES = ['image', 'audio', 'video', 'document', 'sticker'];
function receiveWhatsApp(db, value, m) {
  if (!settings(db).wa_on) return false;
  const from = String(m?.from || '').replace(/\D/g, ''), us = String(value?.metadata?.phone_number_id || '');
  if (!from || !/^\d+$/.test(us) || typeof m.id !== 'string') return false;
  const f = WA_FILES.includes(m.type) ? m[m.type] : null, L = m.type === 'location' ? m.location : null;
  const body = m.type === 'text' ? m.text?.body : m.type === 'button' ? m.button?.text : m.type === 'interactive' ? (m.interactive?.button_reply?.title || m.interactive?.list_reply?.title) : f ? f.caption : L ? [L.name, L.address, `${L.latitude}, ${L.longitude}`].filter(Boolean).join(' · ') : null;
  if (!body && !f) return false; // a reaction or something WhatsApp does not pass on
  const name = (Array.isArray(value.contacts) ? value.contacts : []).find((c) => String(c?.wa_id) === from)?.profile?.name;
  ingest(db, { platform: 'WHATSAPP', kind: 'DM', external_id: `${us}:${from}`, customer_name: name, customer_ref: from, channel_ref: us },
    [{ external_id: m.id.slice(0, 300), direction: 'IN', body: typeof body === 'string' ? body : null, at: iso(m.timestamp), file_kind: f ? m.type : L ? 'location' : null, file_ref: typeof f?.id === 'string' ? f.id.slice(0, 200) : null, file_mime: cut(String(f?.mime_type || '').split(';')[0], 100) }]);
  return true;
}
function whatsappStatus(db, st) {
  const m = db.prepare("SELECT m.id, m.thread_id, m.delivery FROM social_messages m JOIN social_threads t ON t.id=m.thread_id WHERE t.platform='WHATSAPP' AND m.direction='OUT' AND m.external_id=?").get(st.id.slice(0, 300));
  if (!m || m.delivery === 'read') return 0;
  db.prepare('UPDATE social_messages SET delivery=? WHERE id=?').run(st.status, m.id);
  if (st.status === 'failed') db.tx(() => { // it never reached the customer: the chat is open again
    db.prepare("UPDATE social_messages SET status='FAILED', error=? WHERE id=?").run(cut(st.errors?.[0]?.error_data?.details || st.errors?.[0]?.title, 300) || 'WhatsApp could not deliver it', m.id);
    db.prepare("UPDATE social_threads SET status='OPEN', unread=1, ai_state=CASE WHEN ai_state='SENT' THEN 'PERSON' ELSE ai_state END, ai_reason=CASE WHEN ai_state='SENT' THEN 'FAILED' ELSE ai_reason END WHERE id=?").run(m.thread_id);
    tellPeople(db, m.thread_id);
  });
  return 1;
}

/* ---------- every minute ---------- */
// several servers may run at once: whoever moves last_sync_at does the reading
const claim = (db, table, r) => db.prepare(`UPDATE ${table} SET last_sync_at=? WHERE id=? AND COALESCE(last_sync_at,'')=?`).run(now(), r.id, r.last_sync_at || '').changes > 0;
const before = (ms) => new Date(Date.now() - ms).toISOString();
function accountResult(db, a, error) {
  if (!error) { db.prepare('UPDATE social_accounts SET last_ok_at=?, last_error=NULL WHERE id=?').run(now(), a.id); return; }
  db.prepare('UPDATE social_accounts SET last_error=? WHERE id=?').run(cut(error, 300), a.id);
  if (error === RECONNECT && a.last_error !== RECONNECT) N.notify(db, N.roleUsers(db, ADM), { kind: 'REQUEST', title: `${NET.LABEL[a.platform]} must be connected again`, body: 'New messages from customers are not coming in.', link: '#/social/connections' });
}
const RECONNECT = 'The access has ended. Connect again.';
async function minute(db, { fetchImpl = globalThis.fetch, env = process.env, deadline = Date.now() + 40e3 } = {}) {
  let changed = db.prepare("UPDATE social_messages SET status='FAILED', error='Could not confirm that it was sent. Check on the platform before sending it again.' WHERE status='SENDING' AND at<?").run(before(3 * 60e3)).changes;
  for (const a of db.prepare("SELECT * FROM social_accounts WHERE active=1 AND platform='INSTAGRAM' AND (last_sync_at IS NULL OR last_sync_at<?)").all(before(5 * 60e3))) {
    if (Date.now() > deadline || !claim(db, 'social_accounts', a)) continue;
    const token = await NET.tokenOf(db, a, { fetchImpl, env });
    const r = token ? await syncInstagram(db, a, token, fetchImpl) : { error: RECONNECT, added: 0 };
    accountResult(db, a, r.error); changed += r.added;
    // the name of whoever wrote privately for the first time
    if (token) for (const t of db.prepare("SELECT id, customer_ref FROM social_threads WHERE platform='INSTAGRAM' AND kind='DM' AND account_id=? AND customer_name IS NULL AND last_at>? ORDER BY last_at DESC LIMIT 5").all(a.id, before(DAY))) {
      const p = await NET.ig.person(fetchImpl, token, t.customer_ref);
      if (p.ok && (p.body.username || p.body.name)) db.prepare('UPDATE social_threads SET customer_name=? WHERE id=?').run(cut(p.body.username || p.body.name, 120), t.id);
    }
  }
  const places = db.prepare(`SELECT p.* FROM social_places p JOIN social_accounts a ON a.id=p.account_id WHERE p.active=1 AND a.active=1 AND (p.last_sync_at IS NULL OR p.last_sync_at<?) ORDER BY COALESCE(p.last_sync_at,'') LIMIT 5`).all(before(10 * 60e3));
  for (const p of places) {
    if (Date.now() > deadline || !claim(db, 'social_places', p)) continue;
    const a = db.prepare('SELECT * FROM social_accounts WHERE id=?').get(p.account_id);
    const token = await NET.tokenOf(db, a, { fetchImpl, env });
    if (!token) { accountResult(db, a, RECONNECT); break; }
    const r = await NET.gg.reviews(fetchImpl, token, p.external_id);
    if (r.ok) {
      changed += takeReviews(db, p, Array.isArray(r.body.reviews) ? r.body.reviews : []);
      db.prepare('UPDATE social_places SET rating=?, review_count=?, last_error=NULL WHERE id=?').run(r.body.averageRating != null ? Number(r.body.averageRating).toFixed(1) : null, Number(r.body.totalReviewCount) || 0, p.id);
      accountResult(db, a, null);
    } else db.prepare('UPDATE social_places SET last_error=? WHERE id=?').run(cut(r.error, 300), p.id);
  }
  changed += await require('./socialai').run(db, { fetchImpl, env, deadline });
  return changed;
}

module.exports = { settings, saveSettings, aiMode, modeOf, tellReviews, connections, savePlace, list, thread, update, reply, hide, file, send, answerable, tellPeople, linkTopic, ingest,
  verifyInstagram, receiveInstagram, receiveWhatsApp, whatsappStatus, takeReviews, minute, must, admOnly };
