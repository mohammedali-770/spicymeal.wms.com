'use strict';
// WhatsApp, through Meta's official WhatsApp Business Cloud API. It is off until the owner connects
// a WhatsApp Business account. The keys are never kept in the code or the database: they are read
// from the server's environment (WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET,
// WHATSAPP_VERIFY_TOKEN). Only people who typed their own number and switched WhatsApp on get
// anything. Messages the company starts must use a message template approved by Meta; the template
// has one text slot, filled with the notification.
const crypto = require('node:crypto');
const { sameText } = require('./crypto');
const S = require('./services');
const { AppError, audit, bad, now } = S;

const DEFAULTS = { enabled: false, template: 'spicymeal_notice', lang: 'en', digest_hour: '07:00',
  // quotation requests to suppliers (src/quotes.js): their own switch and template
  quotes_on: false, quote_template: 'spicymeal_quotation', quote_lang: 'ar' };
const API = 'https://graph.facebook.com';
function env(e = process.env) {
  return { token: e.WHATSAPP_TOKEN || '', phone_id: e.WHATSAPP_PHONE_NUMBER_ID || '', app_secret: e.WHATSAPP_APP_SECRET || '', verify_token: e.WHATSAPP_VERIFY_TOKEN || '',
    marketing_id: e.WHATSAPP_PHONE_NUMBER_ID_MARKETING || '',   // optional: a number of its own for campaigns to customers (crmsend.js)
    // optional: a number of its own for the warehouse or the factory; otherwise the company number sends for both
    phone_ids: { WH: e.WHATSAPP_PHONE_NUMBER_ID_WAREHOUSE || '', FAC: e.WHATSAPP_PHONE_NUMBER_ID_FACTORY || '' }, version: /^v\d{1,3}\.\d$/.test(e.WHATSAPP_API_VERSION || '') ? e.WHATSAPP_API_VERSION : 'v21.0' };
}
function settings(db) {
  try { return { ...DEFAULTS, ...JSON.parse(db.prepare("SELECT value FROM app_meta WHERE key='wa.settings'").get()?.value || '{}') }; } catch { return { ...DEFAULTS }; }
}
const ready = (db, e = env()) => { const s = settings(db); return !!(s.enabled && s.template && e.token && e.phone_id); };
const quoteSettings = (db) => { const s = settings(db); return { on: !!s.quotes_on, template: s.quote_template, lang: s.quote_lang }; };
const quoteFrom = (e, code) => e.phone_ids?.[code] || e.phone_id;
const quoteReady = (db, code, e = env()) => { const s = quoteSettings(db); return !!(s.on && s.template && e.token && quoteFrom(e, code)); };
const admOnly = (u) => { if (u.role !== 'ADMIN') throw new AppError(403, 'Only the administrator can do this'); };
const mask = (p) => (p ? p.slice(0, 4) + '•••' + p.slice(-3) : null);
// a template slot cannot hold line breaks, tabs or long runs of spaces
const slot = (t) => String(t || '').replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim().slice(0, 1000) || '-';

// ───────────────────────── the administrator's screen ─────────────────────────
function getStatus(db, user) {
  admOnly(user);
  const e = env(), s = settings(db);
  const stats = Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM wa_outbox GROUP BY status').all().map((r) => [r.status, r.n]));
  const recent = db.prepare(`SELECT o.id, o.status, o.tries, o.last_error, o.delivery, o.created_at, o.sent_at, o.phone, u.name, n.kind FROM wa_outbox o JOIN users u ON u.id=o.user_id
    LEFT JOIN notifications n ON n.id=o.notification_id ORDER BY o.id DESC LIMIT 100`).all().map((r) => ({ ...r, phone: mask(r.phone) }));
  const people = db.prepare('SELECT u.name, c.phone, c.wa_on FROM user_contact c JOIN users u ON u.id=c.user_id WHERE u.active=1 AND c.wa_on=1 ORDER BY u.name COLLATE NOCASE').all().map((r) => ({ name: r.name, phone: mask(r.phone) }));
  return { settings: s, keys: { token: !!e.token, phone_id: !!e.phone_id, app_secret: !!e.app_secret, verify_token: !!e.verify_token }, own_numbers: { warehouse: !!e.phone_ids.WH, factory: !!e.phone_ids.FAC }, ready: ready(db, e), quotes_ready: { warehouse: quoteReady(db, 'WH', e), factory: quoteReady(db, 'FAC', e) }, stats, recent, people };
}
function saveSettings(db, user, b) {
  admOnly(user);
  const s = settings(db);
  const template = String(b.template ?? s.template).trim();
  if (!/^[a-z0-9_]{1,512}$/.test(template)) throw bad('Template name: small letters, numbers and _ only (as written in Meta)');
  const lang = String(b.lang ?? s.lang).trim();
  if (!/^[a-z]{2}(_[A-Z]{2})?$/.test(lang)) throw bad('Template language: for example en, en_US or ar');
  const hour = String(b.digest_hour ?? s.digest_hour);
  if (!/^([01]\d|2[0-3]):00$/.test(hour)) throw bad('Morning summary: choose a whole hour');
  const qTemplate = String(b.quote_template ?? s.quote_template).trim(), qLang = String(b.quote_lang ?? s.quote_lang);
  if (!/^[a-z0-9_]{1,512}$/.test(qTemplate)) throw bad('Template name: small letters, numbers and _ only (as written in Meta)');
  if (!['ar', 'en'].includes(qLang)) throw bad('Quotation requests are written in Arabic or English');
  const next = { enabled: b.enabled === true || (b.enabled == null && s.enabled), template, lang, digest_hour: hour,
    quotes_on: b.quotes_on === true || (b.quotes_on == null && !!s.quotes_on), quote_template: qTemplate, quote_lang: qLang };
  db.prepare("INSERT INTO app_meta (key, value) VALUES ('wa.settings', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(next));
  audit(db, user, 'WHATSAPP_SETTINGS', 'whatsapp', null, `WhatsApp ${next.enabled ? 'switched on' : 'switched off'}; template ${template} (${lang}); morning summary at ${hour}; quotation requests ${next.quotes_on ? 'on' : 'off'}, template ${qTemplate} (${qLang})`);
  return getStatus(db, user);
}
async function sendTest(db, user, opts = {}) {
  admOnly(user);
  const c = db.prepare('SELECT phone FROM user_contact WHERE user_id=?').get(user.id);
  if (!c || !c.phone) throw bad('First add your own phone number under My notifications');
  if (!ready(db, opts.env)) throw bad('WhatsApp is not ready yet — see what is missing on this page');
  db.prepare("INSERT INTO wa_outbox (user_id, phone, text, status, tries, created_at) VALUES (?,?,?,'QUEUED',0,?)").run(user.id, c.phone, 'SpicyMeal ERP test message: WhatsApp is connected.', now());
  await processOutbox(db, opts);
  return getStatus(db, user);
}

// ───────────────────────── sending (every minute) ─────────────────────────
const NEVER_LEFT = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT'];   // no connection was made
async function post(fetchImpl, e, phoneId, body) {
  try {
    const res = await fetchImpl(`${API}/${e.version}/${encodeURIComponent(phoneId)}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${e.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.messages && j.messages[0]) return { ok: true, wamid: String(j.messages[0].id).slice(0, 200), err: null, retry: false };
    // code: Meta's own error number. lost: nobody can tell whether the message went out.
    return { ok: false, wamid: null, err: String(j.error?.message || `HTTP ${res.status}`).slice(0, 300), retry: res.status === 429 || res.status >= 500, code: j.error?.code ?? null, lost: res.status >= 500 && !j.error };
  } catch (x) { return { ok: false, wamid: null, err: String(x.message || x).slice(0, 300), retry: true, code: null, lost: !NEVER_LEFT.includes(x.cause?.code) }; }
}
let running = false;
// deadline (ms since epoch): the minute job's shared end; messages still waiting go at the next minute
async function processOutbox(db, { fetchImpl = globalThis.fetch, env: e = env(), at = new Date(), deadline = null } = {}) {
  if (running) return { sent: 0, failed: 0 };
  running = true;
  const out = { sent: 0, failed: 0, skipped: 0 };
  try {
    // anything older than a day is no longer useful
    out.skipped = db.prepare("UPDATE wa_outbox SET status='SKIPPED', last_error='Too old to send' WHERE status='QUEUED' AND created_at<?").run(new Date(at.getTime() - 864e5).toISOString()).changes;
    if (!ready(db, e)) return out;
    const s = settings(db);
    const rows = db.prepare("SELECT * FROM wa_outbox WHERE status='QUEUED' AND (next_try_at IS NULL OR next_try_at<=?) ORDER BY id LIMIT 20").all(at.toISOString());
    for (const r of rows) {
      if (deadline && Date.now() >= deadline) break;
      const body = r.free ? { messaging_product: 'whatsapp', to: r.phone, type: 'text', text: { body: String(r.text).slice(0, 4000) } }
        : { messaging_product: 'whatsapp', to: r.phone, type: 'template', template: { name: s.template, language: { code: s.lang }, components: [{ type: 'body', parameters: [{ type: 'text', text: slot(r.text) }] }] } };
      const { ok, err, wamid, retry } = await post(fetchImpl, e, e.phone_id, body);
      if (ok) { db.prepare("UPDATE wa_outbox SET status='SENT', wamid=?, sent_at=?, tries=tries+1, last_error=NULL WHERE id=?").run(wamid, new Date().toISOString(), r.id); out.sent++; }
      else {
        const tries = r.tries + 1, give = !retry || tries >= 5;
        db.prepare('UPDATE wa_outbox SET status=?, tries=?, last_error=?, next_try_at=? WHERE id=?').run(give ? 'FAILED' : 'QUEUED', tries, err, give ? null : new Date(at.getTime() + tries * tries * 60e3).toISOString(), r.id);
        if (give) out.failed++;
      }
    }
    return out;
  } finally { running = false; }
}

// Quotation requests to suppliers. With ids: sent now, by the manager who pressed Send. Without: what is due another try.
async function sendQuotes(db, { fetchImpl = globalThis.fetch, env: e = env(), at = new Date(), ids = null } = {}) {
  const out = { sent: 0, failed: 0 };
  if (ids && !ids.length) return out;
  if (!ids) db.prepare("UPDATE quote_messages SET status='FAILED', last_error='Too old to send' WHERE status='QUEUED' AND created_at<?").run(new Date(at.getTime() - 864e5).toISOString());
  const rows = db.prepare(`SELECT m.*, w.code FROM quote_messages m JOIN quote_requests q ON q.id=m.quote_id JOIN warehouses w ON w.id=q.warehouse_id
    WHERE m.status='QUEUED' AND ${ids ? `m.id IN (${S.IN(ids)})` : '(m.next_try_at IS NULL OR m.next_try_at<=?)'} ORDER BY m.id LIMIT 20`).all(...(ids || [at.toISOString()]));
  const s = quoteSettings(db);
  for (const r of rows) {
    if (!quoteReady(db, r.code, e)) continue;
    // taken for two minutes, so that two servers never send the same message
    if (!db.prepare("UPDATE quote_messages SET tries=tries+1, next_try_at=? WHERE id=? AND status='QUEUED' AND tries=?").run(new Date(at.getTime() + 120e3).toISOString(), r.id, r.tries).changes) continue;
    const parts = r.params ? JSON.parse(r.params) : null;
    const body = parts ? { messaging_product: 'whatsapp', to: r.phone, type: 'template', template: { name: s.template, language: { code: s.lang }, components: [{ type: 'body', parameters: parts.map((p) => ({ type: 'text', text: slot(p) })) }] } }
      : { messaging_product: 'whatsapp', to: r.phone, type: 'text', text: { body: String(r.body).slice(0, 4000) } };
    const x = await post(fetchImpl, e, quoteFrom(e, r.code), body);
    if (x.ok) { db.prepare("UPDATE quote_messages SET status='SENT', wamid=?, sent_at=?, last_error=NULL WHERE id=?").run(x.wamid, new Date().toISOString(), r.id); out.sent++; continue; }
    const tries = r.tries + 1, give = !x.retry || tries >= 5;
    db.prepare('UPDATE quote_messages SET status=?, last_error=?, next_try_at=? WHERE id=?').run(give ? 'FAILED' : 'QUEUED', x.err, give ? null : new Date(at.getTime() + tries * tries * 60e3).toISOString(), r.id);
    if (give) out.failed++;
  }
  return out;
}
// Photos and PDFs from suppliers are copied into the system, because Meta keeps them only for a short time.
const MEDIA = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }, MEDIA_MAX = 4 * 1024 * 1024;
async function fetchQuoteFiles(db, { fetchImpl = globalThis.fetch, env: e = env() } = {}) {
  if (!e.token) return 0;
  let n = 0;
  for (const m of db.prepare('SELECT id, media_id, media_mime, tries FROM quote_messages WHERE media_id IS NOT NULL AND file_name IS NULL AND media_error IS NULL ORDER BY id LIMIT 5').all()) {
    let error = null, retry = false;
    try {
      const ext = MEDIA[m.media_mime];
      if (!ext) error = 'This kind of file cannot be kept here. Ask the supplier for a PDF or a photo.';
      else {
        const auth = { headers: { Authorization: `Bearer ${e.token}` } };
        const info = await fetchImpl(`${API}/${e.version}/${encodeURIComponent(m.media_id)}`, { ...auth, signal: AbortSignal.timeout(10000) });
        const j = await info.json().catch(() => ({}));
        // the token only ever goes to Meta's own addresses
        const host = (() => { try { const u = new URL(j.url); return u.protocol === 'https:' ? u.hostname : ''; } catch { return ''; } })();
        if (!info.ok || !/(^|\.)(fbsbx\.com|facebook\.com|fbcdn\.net|whatsapp\.net)$/.test(host)) { retry = info.status === 429 || info.status >= 500; error = 'The file could not be read from WhatsApp.'; }
        else if (Number(j.file_size) > MEDIA_MAX) error = 'The file is too large (at most 4 MB).';
        else {
          const res = await fetchImpl(j.url, { ...auth, signal: AbortSignal.timeout(20000) });
          const buf = res.ok ? Buffer.from(await res.arrayBuffer()) : null;
          if (!buf) { retry = res.status === 429 || res.status >= 500; error = 'The file could not be read from WhatsApp.'; }
          else if (buf.length > MEDIA_MAX) error = 'The file is too large (at most 4 MB).';
          else {
            const name = `quote-${m.id}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
            require('./filestore').putFile(db, name, buf);
            db.prepare('UPDATE quote_messages SET file_name=? WHERE id=?').run(name, m.id);
            n++;
          }
        }
      }
    } catch { retry = true; error = 'The file could not be read from WhatsApp.'; }
    if (error) db.prepare('UPDATE quote_messages SET tries=tries+1, media_error=? WHERE id=?').run(retry && m.tries < 5 ? null : error, m.id);
  }
  return n;
}

// ───────────────────────── Meta calls the server back ─────────────────────────
// 1. once, to check the address: it must answer with the "challenge" it was given
function verifyHook(query, e = env()) {
  if (query['hub.mode'] === 'subscribe' && e.verify_token && sameText(query['hub.verify_token'], e.verify_token) && /^[\w-]{1,200}$/.test(query['hub.challenge'] || '')) return { text: query['hub.challenge'] };
  throw new AppError(403, 'Not allowed');
}
// 2. for every reply and delivery report. Only calls signed with the app secret are accepted.
function receiveHook(db, raw, signature, e = env()) {
  if (!e.app_secret) throw new AppError(403, 'Not allowed');
  const want = 'sha256=' + crypto.createHmac('sha256', e.app_secret).update(raw).digest('hex');
  const got = String(signature || '');
  if (got.length !== want.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want))) throw new AppError(403, 'Not allowed');
  let data;
  try { data = JSON.parse(raw.toString('utf8')); } catch { throw bad('Invalid data'); }
  const IB = require('./inbox'), N = require('./notify'), QT = require('./quotes');
  const out = { replies: 0, unmatched: 0, statuses: 0 };
  for (const entry of Array.isArray(data.entry) ? data.entry.slice(0, 50) : []) for (const ch of Array.isArray(entry?.changes) ? entry.changes.slice(0, 50) : []) {
    const v = ch?.value || {};
    for (const st of Array.isArray(v.statuses) ? v.statuses.slice(0, 200) : []) {
      if (typeof st?.id !== 'string' || !['sent', 'delivered', 'read', 'failed'].includes(st.status)) continue;
      out.statuses += db.prepare('UPDATE wa_outbox SET delivery=? WHERE wamid=?').run(st.status, st.id.slice(0, 200)).changes;
      // for a quotation request the reason of a failure is kept too (a "read" is never turned back into "delivered")
      out.statuses += require('./social').whatsappStatus(db, st) + require('./crmsend').report(db, st);
      const why = st.status === 'failed' ? String(st.errors?.[0]?.error_data?.details || st.errors?.[0]?.title || 'WhatsApp could not deliver it').slice(0, 300) : null;
      out.statuses += db.prepare(`UPDATE quote_messages SET delivery=?, status=CASE WHEN ?='failed' THEN 'FAILED' ELSE status END, last_error=COALESCE(?, last_error)
        WHERE wamid=? AND direction='OUT' AND COALESCE(delivery,'')<>'read'`).run(st.status, st.status, why, st.id.slice(0, 200)).changes;
    }
    for (const m of Array.isArray(v.messages) ? v.messages.slice(0, 100) : []) {
      const from = String(m?.from || '').replace(/\D/g, '');
      const body = m?.type === 'text' ? m.text?.body : m?.type === 'button' ? m.button?.text : m?.type === 'interactive' ? (m.interactive?.button_reply?.title || m.interactive?.list_reply?.title) : null;
      // a supplier answering a quotation request, with words, a photo or a PDF
      if (from) {
        const ctxId = typeof m.context?.id === 'string' ? m.context.id.slice(0, 200) : null;
        const file = ['image', 'document', 'audio', 'video', 'sticker'].includes(m.type) && typeof m[m.type]?.id === 'string' ? m[m.type] : null;
        const said = typeof body === 'string' ? body : String(file?.caption || '');
        // the number of someone who works here only counts as a supplier when it answers a quotation request directly
        const staff = db.prepare('SELECT 1 FROM user_contact c JOIN users u ON u.id=c.user_id WHERE c.phone=? AND c.wa_on=1 AND u.active=1').get(from);
        if ((said.trim() || file) && (!staff || QT.answersQuote(db, ctxId, from))) {
          const took = db.tx(() => QT.receive(db, { from, wamid: typeof m.id === 'string' ? m.id.slice(0, 200) : null, contextId: ctxId, body: said,
            media: file ? { id: file.id.slice(0, 200), mime: String(file.mime_type || '').split(';')[0].trim().toLowerCase().slice(0, 100), name: file.filename ? String(file.filename).slice(0, 120) : null } : null }));
          if (took) { out.replies++; continue; }
        }
      }
      if (!from) continue;
      const who = db.prepare('SELECT c.user_id FROM user_contact c JOIN users u ON u.id=c.user_id WHERE c.phone=? AND c.wa_on=1 AND u.active=1').all(from);
      const answers = typeof m.context?.id === 'string' ? m.context.id.slice(0, 200) : null, CS = require('./crmsend');
      if (answers) CS.answered(db, answers);
      // "stop" and nothing else: no more offers, whether or not the Customer Inbox is on. Someone who works here may be a customer
      // too; only their answer to a message from the ERP itself is left for the conversation it belongs to.
      const ours = who.length && answers && db.prepare('SELECT 1 FROM wa_outbox WHERE wamid=?').get(answers);
      if (typeof body === 'string' && !ours && CS.stopWord(db, from, body)) { out.stopped = (out.stopped || 0) + 1; continue; }
      // nobody who works here: a customer, for the Customer Inbox (when the administrator switched it on)
      if (!who.length) {
        if (require('./social').receiveWhatsApp(db, v, m)) out.customers = (out.customers || 0) + 1;
        continue;
      }
      if (who.length !== 1 || typeof body !== 'string' || !body.trim()) continue; // a shared number: ignored
      const uid = who[0].user_id;
      const ctx = typeof m.context?.id === 'string' ? db.prepare('SELECT thread_id FROM wa_outbox WHERE wamid=? AND user_id=?').get(m.context.id.slice(0, 200), uid) : null;
      db.tx(() => {
        if (ctx && ctx.thread_id && IB.replyFromWhatsApp(db, uid, ctx.thread_id, body)) { out.replies++; return; }
        // no conversation to join: kept as a private note the person can pass on from the app
        const t = now();
        const tid = Number(db.prepare("INSERT INTO msg_threads (subject, kind, status, priority, to_label, created_by, created_at, updated_at) VALUES ('Sent from WhatsApp','MESSAGE','OPEN','NORMAL','Only you',?,?,?)").run(uid, t, t).lastInsertRowid);
        db.prepare('INSERT INTO msg_members (thread_id, user_id, added_by, added_at, last_read) VALUES (?,?,?,?,0)').run(tid, uid, uid, t);
        db.prepare("INSERT INTO msg_posts (thread_id, user_id, kind, body, created_at) VALUES (?,?,'WHATSAPP',?,?)").run(tid, uid, String(body).slice(0, 4000), t);
        N.notify(db, [uid], { kind: 'MESSAGE', title: 'Your WhatsApp message was saved', body: 'It did not answer a particular conversation, so it is kept as a note only you can see. Open it to pass it on, or reply to a notification by swiping it.', link: `#/inbox/${tid}`, thread_id: tid });
        out.unmatched++;
      });
    }
  }
  return out;
}

module.exports = { getStatus, saveSettings, sendTest, processOutbox, verifyHook, receiveHook, ready, settings, quoteSettings, quoteReady, sendQuotes, fetchQuoteFiles, internal: { env, slot, mask, post } };
