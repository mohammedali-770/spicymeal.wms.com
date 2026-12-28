'use strict';
// Tills & Licences: a daily look at the ERP's own tills (Branch POS), the e-invoices they send to ZATCA, and the licences
// and subscriptions the administrator lists with the day each one ends. For the administrator and the CFO.
// Everything here is the ERP's own data (pos_terminals, pos_orders, pos_invoices, sys_licences). Nothing is read from
// another system for it.
//
//   findings()  what is true now: a till that sold lately and has stopped reaching the ERP, a branch where every such till
//               has, e-invoices ZATCA refused or that were not reported within a day, invoices that never arrived or do not
//               follow on from the one before, sales with no invoice, a till's ZATCA certificate or a licence about to end.
//   evaluate()  opens what is newly true, closes what is no longer true, and tells the administrator and the CFO once about
//               each new one. It runs from the hourly job and after each change to the licence list.

const S = require('./services');
const Z = require('./poszatca');
const N = require('./notify');
const { AppError, bad, notFound, now } = S;

const DAY = 864e5;
const EINV_DAYS = 7;            // the e-invoice counts cover the last seven days
const LATE_HOURS = 24;          // ZATCA expects a simplified invoice within 24 hours
const QUIET_DAYS = 3;           // a till that sold lately and has not reached the ERP for this long
const DARK_DAYS = 2;            // a branch where no such till has reached the ERP for this long
const IN_USE_DAYS = 30;         // "sold lately": a real sale in the last 30 days
const LICENCE_WARN = 30, LICENCE_HIGH = 7;

const riyadhDay = (ms) => new Date(ms + 3 * 3600e3).toISOString().slice(0, 10);
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const dmy = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const must = (u, roles, what) => { if (!u || !roles.includes(u.role)) throw new AppError(403, what); };
// "3 days" in Arabic: one, two, a few (3 to 10), many
const arDays = (n) => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n >= 3 && n <= 10 ? `${n} أيام` : `${n} يومًا`);
const enDays = (n) => (n === 1 ? '1 day' : `${n} days`);
const arInvoices = (n) => (n === 1 ? 'فاتورة إلكترونية واحدة' : n === 2 ? 'فاتورتان إلكترونيتان' : n >= 3 && n <= 10 ? `${n} فواتير إلكترونية` : `${n} فاتورة إلكترونية`);

// ───────────────────────── what the ERP knows ─────────────────────────

/** Every till that is switched on, with its branch, its last real sale and whether it may send e-invoices.
 *  state: training · not_linked (no iPad linked yet) · in_use (reached the ERP in the last 3 days) ·
 *         quiet (sold in the last 30 days and has not reached the ERP for 3 days or more) · idle (anything else). */
function tills(db, nowMs = Date.now()) {
  const sold = new Map(db.prepare('SELECT terminal_id, max(created_at) at FROM pos_orders WHERE training=0 GROUP BY terminal_id').all().map((r) => [r.terminal_id, r.at]));
  // the till's link to ZATCA, in Branch POS's own words (NONE, COMPLIANCE, READY)
  const unit = new Map();
  for (const r of db.prepare('SELECT terminal_id, status FROM pos_zatca_units').all()) if (r.status === 'READY' || !unit.has(r.terminal_id)) unit.set(r.terminal_id, r.status);
  const age = (t) => (t ? Math.floor((nowMs - Date.parse(t)) / DAY) : null);
  return db.prepare(`SELECT t.id, t.branch_id, t.name, t.letter, t.training, t.key_hash, t.paired_at, t.last_seen_at, b.branch_name
      FROM pos_terminals t JOIN branches b ON b.id=t.branch_id WHERE t.active=1 ORDER BY b.branch_name, t.letter`).all().map((t) => {
    const lastSale = sold.get(t.id) || null, seen = age(t.last_seen_at), soldAge = age(lastSale);
    const lately = soldAge != null && soldAge <= IN_USE_DAYS;
    const state = t.training ? 'training' : !t.key_hash ? 'not_linked' : seen != null && seen < QUIET_DAYS ? 'in_use' : lately ? 'quiet' : 'idle';
    return { id: t.id, branch_id: t.branch_id, branch_name: t.branch_name, name: t.name, letter: t.letter, training: !!t.training, linked: !!t.key_hash,
      last_seen_at: t.last_seen_at, last_sale_at: lastSale, zatca_status: unit.get(t.id) || 'NONE', einvoice_ready: unit.get(t.id) === 'READY', state, days_unseen: seen, sold_lately: lately };
  });
}

/** E-invoices per branch: the last seven days' counts, and what still needs somebody (refused by ZATCA, or waiting over a day). */
function einvoices(db, nowMs = Date.now()) {
  const since = new Date(nowMs - EINV_DAYS * DAY).toISOString(), lateBefore = new Date(nowMs - LATE_HOURS * 3600e3).toISOString();
  // the 24 hours run from the time on the invoice (older ones, kept before that was noted: from when they arrived)
  const at = 'COALESCE(i.issued_at, i.received_at)';
  const { env } = Z.settings(db); // only those of the ZATCA environment chosen now: the ones from before a change are left as they are
  const rows = db.prepare(`SELECT i.branch_id, b.branch_name,
        sum(CASE WHEN i.received_at >= ? THEN 1 ELSE 0 END) total,
        sum(CASE WHEN i.received_at >= ? AND i.status='REPORTED' THEN 1 ELSE 0 END) reported,
        sum(CASE WHEN i.received_at >= ? AND i.status='WARNING' THEN 1 ELSE 0 END) warned,
        sum(CASE WHEN i.status='PENDING' AND ${at} >= ? THEN 1 ELSE 0 END) waiting,
        sum(CASE WHEN i.status='PENDING' AND ${at} < ? THEN 1 ELSE 0 END) late,
        sum(CASE WHEN i.status='REJECTED' AND i.replaced_by IS NULL THEN 1 ELSE 0 END) rejected,
        sum(CASE WHEN i.status='FAILED' THEN 1 ELSE 0 END) failed
      FROM pos_invoices i JOIN branches b ON b.id=i.branch_id WHERE i.status <> 'TRAINING' AND ${Z.IN_ENV} GROUP BY i.branch_id, b.branch_name ORDER BY b.branch_name`)
    .all(since, since, since, lateBefore, lateBefore, env, env).map((r) => ({ branch_id: r.branch_id, branch_name: r.branch_name, total: Number(r.total), reported: Number(r.reported), warned: Number(r.warned),
      waiting: Number(r.waiting), late: Number(r.late), rejected: Number(r.rejected), failed: Number(r.failed) }))
    .filter((r) => r.total + r.late + r.rejected + r.failed > 0);
  const stuck = db.prepare(`SELECT i.id, i.branch_id, b.branch_name, i.number, i.kind, i.status, i.tries, i.result, i.received_at, t.letter
      FROM pos_invoices i JOIN branches b ON b.id=i.branch_id JOIN pos_terminals t ON t.id=i.terminal_id
      WHERE ((i.status IN ('REJECTED','FAILED') AND i.replaced_by IS NULL) OR (i.status='PENDING' AND ${at} < ?)) AND ${Z.IN_ENV} ORDER BY i.received_at DESC, i.id DESC LIMIT 200`).all(lateBefore, env, env)
    .map((r) => {
      let why = null;
      try { const m = JSON.parse(r.result || 'null')?.messages; if (Array.isArray(m) && m.length) why = String(m[0]?.message ?? m[0]).slice(0, 300); } catch { /* not JSON: no reason to show */ }
      return { id: r.id, branch_id: r.branch_id, branch_name: r.branch_name, number: r.number, till: r.letter, kind: r.kind, status: r.status === 'PENDING' ? 'LATE' : r.status, tries: r.tries, received_at: r.received_at, why };
    });
  return { rows, stuck, from: riyadhDay(nowMs - EINV_DAYS * DAY), to: riyadhDay(nowMs) };
}

const daysLeft = (endsOn, today) => Math.round((Date.parse(`${endsOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);

// ───────────────────────── the things to look at ─────────────────────────

/** What is true now. Pure: nothing is written. */
function findings(db, { nowMs = Date.now() } = {}) {
  const out = [];
  const add = (rule, subject, severity, branchId, en, ar, facts) => out.push({ issue_key: `${rule}:${subject}`, rule, severity, branch_id: branchId, title_en: en, title_ar: ar, facts });
  const today = riyadhDay(nowMs);

  // tills: a branch where every till that sold lately has gone quiet, else each quiet till on its own
  const byBranch = new Map();
  for (const t of tills(db, nowMs)) { if (!t.linked || t.training || !t.sold_lately) continue; if (!byBranch.has(t.branch_id)) byBranch.set(t.branch_id, []); byBranch.get(t.branch_id).push(t); }
  for (const [id, list] of byBranch) {
    const b = list[0].branch_name, newest = Math.min(...list.map((t) => (t.days_unseen == null ? Infinity : t.days_unseen)));
    if (newest >= DARK_DAYS && Number.isFinite(newest)) {
      add('BRANCH_DARK', id, 'HIGH', id, `No till at ${b} has reached the ERP for ${enDays(newest)}`, `لم يتصل أي جهاز بيع في ${b} بالنظام منذ ${arDays(newest)}`, { days: newest, tills: list.length });
      continue;
    }
    for (const t of list) {
      if (t.state !== 'quiet' || t.days_unseen == null) continue;
      const label = t.letter || t.name;
      add('TILL_QUIET', t.id, 'WARN', id, `Till ${label} at ${b} has not reached the ERP for ${enDays(t.days_unseen)}`, `جهاز البيع ${label} في ${b} لم يتصل بالنظام منذ ${arDays(t.days_unseen)}`,
        { days: t.days_unseen, last_seen_at: t.last_seen_at, last_sale_at: t.last_sale_at, till: label });
    }
  }

  // e-invoices: refused by ZATCA (or given up after many tries), and ones still not reported a day after the sale
  for (const r of einvoices(db, nowMs).rows) {
    const n = r.rejected + r.failed;
    if (n) add('EINV_FAILED', r.branch_id, 'HIGH', r.branch_id, `${n} e-invoice${n === 1 ? '' : 's'} from ${r.branch_name} ${n === 1 ? 'was' : 'were'} not accepted by ZATCA`,
      `${arInvoices(n)} من ${r.branch_name} لم تقبلها هيئة الزكاة والضريبة`, { rejected: r.rejected, failed: r.failed });
    if (r.late) add('EINV_LATE', r.branch_id, 'HIGH', r.branch_id, `${r.late} e-invoice${r.late === 1 ? '' : 's'} from ${r.branch_name} ${r.late === 1 ? 'has' : 'have'} waited more than 24 hours to be reported to ZATCA`,
      `${arInvoices(r.late)} من ${r.branch_name} تنتظر الإرسال إلى هيئة الزكاة والضريبة منذ أكثر من 24 ساعة`, { late: r.late });
  }

  // invoices a till signed that never arrived, or that do not follow on from the one before: ZATCA wants one unbroken chain
  const { env } = Z.settings(db);
  for (const m of Z.missing(db)) add('EINV_MISSING', m.terminal_id, 'HIGH', m.branch_id, `${m.n} e-invoice${m.n === 1 ? '' : 's'} signed by till ${m.letter} at ${m.branch_name} never arrived`,
    `${arInvoices(m.n)} من جهاز البيع ${m.letter} في ${m.branch_name} لم تصل إلى النظام`, { missing: m.n, till: m.letter });
  for (const m of db.prepare(`SELECT i.terminal_id, t.letter, t.branch_id, b.branch_name, COUNT(*) n FROM pos_invoices i JOIN pos_terminals t ON t.id=i.terminal_id JOIN branches b ON b.id=t.branch_id
      WHERE i.problem IS NOT NULL AND i.status<>'TRAINING' AND i.replaced_by IS NULL AND ${Z.IN_ENV} AND i.received_at >= ? GROUP BY i.terminal_id, t.letter, t.branch_id, b.branch_name`).all(env, env, new Date(nowMs - IN_USE_DAYS * DAY).toISOString())) {
    const n = Number(m.n);
    add('EINV_BROKEN', m.terminal_id, 'HIGH', m.branch_id, `${n} e-invoice${n === 1 ? '' : 's'} from till ${m.letter} at ${m.branch_name} ${n === 1 ? 'does' : 'do'} not match the invoice before or ${n === 1 ? 'was' : 'were'} changed on the way`,
      `${arInvoices(n)} من جهاز البيع ${m.letter} في ${m.branch_name} لا تتسلسل مع ما قبلها أو تغيّرت أثناء الإرسال`, { invoices: n, till: m.letter });
  }
  // a till linked to ZATCA that made a sale with no invoice (a sale to a company gets its invoice from the ERP: tilltax.js)
  for (const m of db.prepare(`SELECT o.terminal_id, t.letter, t.branch_id, b.branch_name, COUNT(*) n FROM pos_orders o JOIN pos_zatca_units u ON u.terminal_id=o.terminal_id AND u.status='READY'
      JOIN pos_terminals t ON t.id=o.terminal_id JOIN branches b ON b.id=t.branch_id
      WHERE o.training=0 AND t.training=0 AND o.buyer IS NULL AND o.created_at >= u.onboarded_at AND o.created_at >= ? AND o.created_at < ? AND NOT EXISTS (SELECT 1 FROM pos_invoices i WHERE i.order_uuid=o.uuid)
      GROUP BY o.terminal_id, t.letter, t.branch_id, b.branch_name`).all(new Date(nowMs - EINV_DAYS * DAY).toISOString(), new Date(nowMs - 3600e3).toISOString())) {
    const n = Number(m.n);
    add('EINV_NONE', m.terminal_id, 'HIGH', m.branch_id, `${n} sale${n === 1 ? '' : 's'} at till ${m.letter} of ${m.branch_name} ${n === 1 ? 'has' : 'have'} no e-invoice`,
      `مبيعات بلا فاتورة إلكترونية على جهاز البيع ${m.letter} في ${m.branch_name}: ${n}`, { sales: n, till: m.letter });
  }
  // a ZATCA certificate about to end: the invoices to companies first, then each till; it is linked again with a new code before then
  const office = require('./einvoice').overview(db).cert_ends_at, officeLeft = office ? daysLeft(riyadhDay(Date.parse(office)), today) : null;
  if (office && officeLeft <= LICENCE_WARN) add('EINV_CERT', 'office', officeLeft <= LICENCE_HIGH ? 'HIGH' : 'WARN', null, officeLeft < 0 ? 'The ZATCA certificate of the invoices to companies has ended: link them again' : officeLeft === 0 ? 'The ZATCA certificate of the invoices to companies ends today: link them again' : `The ZATCA certificate of the invoices to companies ends in ${enDays(officeLeft)}: link them again before then`,
    officeLeft < 0 ? 'انتهت شهادة هيئة الزكاة لفواتير الشركات: اربطها من جديد' : officeLeft === 0 ? 'تنتهي اليوم شهادة هيئة الزكاة لفواتير الشركات: اربطها من جديد' : `تنتهي شهادة هيئة الزكاة لفواتير الشركات خلال ${arDays(officeLeft)}: اربطها من جديد قبل ذلك`, { days_left: officeLeft });
  for (const u of db.prepare(`SELECT u.terminal_id, u.cert, t.letter, t.branch_id, b.branch_name FROM pos_zatca_units u JOIN pos_terminals t ON t.id=u.terminal_id JOIN branches b ON b.id=t.branch_id WHERE u.status='READY' AND t.active=1`).all()) {
    const ends = Z.certEnds(u.cert);
    if (!ends) continue;
    const left = daysLeft(riyadhDay(Date.parse(ends)), today);
    if (left > LICENCE_WARN) continue;
    const till = `${u.letter} at ${u.branch_name}`, tillAr = `${u.letter} في ${u.branch_name}`;
    add('EINV_CERT', u.terminal_id, left <= LICENCE_HIGH ? 'HIGH' : 'WARN', u.branch_id, left < 0 ? `The ZATCA certificate of till ${till} has ended: link the till again` : left === 0 ? `The ZATCA certificate of till ${till} ends today: link the till again` : `The ZATCA certificate of till ${till} ends in ${enDays(left)}: link the till again before then`,
      left < 0 ? `انتهت شهادة هيئة الزكاة لجهاز البيع ${tillAr}: اربط الجهاز من جديد` : left === 0 ? `تنتهي اليوم شهادة هيئة الزكاة لجهاز البيع ${tillAr}: اربط الجهاز من جديد` : `تنتهي شهادة هيئة الزكاة لجهاز البيع ${tillAr} خلال ${arDays(left)}: اربط الجهاز من جديد قبل ذلك`, { days_left: left, till: u.letter });
  }

  // licences and subscriptions
  for (const l of db.prepare('SELECT * FROM sys_licences WHERE removed_at IS NULL').all()) {
    const left = daysLeft(l.ends_on, today);
    if (left > LICENCE_WARN) continue;
    const d = dmy(l.ends_on), sev = left <= LICENCE_HIGH ? 'HIGH' : 'WARN';
    const en = left < 0 ? `Licence “${l.name}” ended ${enDays(-left)} ago (${d})` : left === 0 ? `Licence “${l.name}” ends today (${d})` : `Licence “${l.name}” ends in ${enDays(left)} (${d})`;
    const ar = left < 0 ? `ترخيص «${l.name}» انتهى منذ ${arDays(-left)} (${d})` : left === 0 ? `ترخيص «${l.name}» ينتهي اليوم (${d})` : `ترخيص «${l.name}» ينتهي خلال ${arDays(left)} (${d})`;
    add('LICENCE', l.id, sev, null, en, ar, { days_left: left, ends_on: l.ends_on, licence_id: l.id });
  }
  return out;
}

/**
 * Opens what is newly true, closes what is no longer true, and tells the administrator and the CFO once about each new one
 * (again when a warning becomes urgent).
 */
function evaluate(db, { nowMs = Date.now() } = {}) {
  const at = new Date(nowMs).toISOString();
  const list = findings(db, { nowMs });
  return db.tx(() => {
    const open = new Map(db.prepare('SELECT * FROM sys_watch_issues WHERE resolved_at IS NULL').all().map((r) => [r.issue_key, r]));
    let opened = 0, closed = 0;
    for (const f of list) {
      const old = open.get(f.issue_key);
      if (old) {
        const worse = old.severity === 'WARN' && f.severity === 'HIGH';
        db.prepare(`UPDATE sys_watch_issues SET severity=?, branch_id=?, title_en=?, title_ar=?, facts=?, seen_at=?${worse ? ', notified_at=NULL' : ''} WHERE id=?`)
          .run(f.severity, f.branch_id, f.title_en, f.title_ar, JSON.stringify(f.facts), at, old.id);
        open.delete(f.issue_key);
      } else {
        db.prepare('INSERT INTO sys_watch_issues (issue_key, rule, severity, branch_id, title_en, title_ar, facts, first_seen, seen_at) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(f.issue_key, f.rule, f.severity, f.branch_id, f.title_en, f.title_ar, JSON.stringify(f.facts), at, at);
        opened += 1;
      }
    }
    for (const old of open.values()) { db.prepare('UPDATE sys_watch_issues SET resolved_at=? WHERE id=?').run(at, old.id); closed += 1; }
    const fresh = db.prepare("SELECT * FROM sys_watch_issues WHERE resolved_at IS NULL AND notified_at IS NULL ORDER BY CASE severity WHEN 'HIGH' THEN 0 ELSE 1 END, id").all();
    if (fresh.length) {
      // the title is fixed wording (the screens translate it); the lines themselves name branches, so they go in the body
      const title = fresh.length === 1 ? 'Tills & Licences: 1 new thing to look at' : `Tills & Licences: ${fresh.length} new things to look at`;
      N.notify(db, [...N.roleUsers(db, 'ADMIN'), ...N.roleUsers(db, 'CFO')], { kind: 'DIGEST', title, body: fresh.slice(0, 3).map((i) => i.title_en).join(' · '), link: '#/till-watch' });
      db.prepare('UPDATE sys_watch_issues SET notified_at=? WHERE resolved_at IS NULL AND notified_at IS NULL').run(at);
    }
    return { opened, closed, open: Number(db.prepare('SELECT count(*) n FROM sys_watch_issues WHERE resolved_at IS NULL').get().n), told: fresh.length };
  });
}

/** The open issues, urgent first. Other screens (the home list of things to fix) read this. */
function openIssues(db) {
  return db.prepare(`SELECT i.id, i.rule, i.severity, i.branch_id, b.branch_name, i.title_en, i.title_ar, i.first_seen FROM sys_watch_issues i LEFT JOIN branches b ON b.id=i.branch_id
      WHERE i.resolved_at IS NULL ORDER BY CASE i.severity WHEN 'HIGH' THEN 0 ELSE 1 END, i.first_seen, i.id`).all();
}

// ───────────────────────── the screen ─────────────────────────

const VIEW = ['ADMIN', 'CFO'];

function overview(db, user, { nowMs = Date.now() } = {}) {
  must(user, VIEW, 'Only the administrator and the CFO can open this');
  const today = riyadhDay(nowMs);
  const all = tills(db, nowMs), e = einvoices(db, nowMs);
  const licences = db.prepare('SELECT id, name, ends_on, notes FROM sys_licences WHERE removed_at IS NULL ORDER BY ends_on, id').all().map((l) => ({ ...l, days_left: daysLeft(l.ends_on, today) }));
  const issues = openIssues(db);
  return {
    can: { edit: user.role === 'ADMIN' },
    issues, tills: all, einvoices: e, licences,
    counts: { issues: issues.length, urgent: issues.filter((i) => i.severity === 'HIGH').length, tills_in_use: all.filter((t) => t.state === 'in_use').length, tills_quiet: all.filter((t) => t.state === 'quiet').length,
      einvoices_bad: e.rows.reduce((s, r) => s + r.rejected + r.failed + r.late, 0), licences_soon: licences.filter((l) => l.days_left <= LICENCE_WARN).length },
  };
}

// ───────────────────────── the administrator's part ─────────────────────────

function text(v, field, max, required = false) {
  if (v != null && typeof v !== 'string' && typeof v !== 'number') throw bad(`Invalid ${field}`);
  const s = String(v ?? '').trim();
  if (!s) { if (required) throw bad(`${field} is required`); return null; }
  if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  return s;
}

function saveLicence(db, user, lid, body = {}, opts = {}) {
  must(user, ['ADMIN'], 'Only the administrator can change the licences');
  const out = db.tx(() => {
    const old = lid == null ? null : db.prepare('SELECT * FROM sys_licences WHERE id=? AND removed_at IS NULL').get(S.id(lid, 'licence'));
    if (lid != null && !old) throw notFound('Licence not found');
    const name = text(body.name, 'Licence name', 120, true), notes = text(body.notes, 'Notes', 500);
    if (!isDate(body.ends_on)) throw bad('Choose the day the licence ends');
    if (db.prepare('SELECT 1 FROM sys_licences WHERE removed_at IS NULL AND lower(name)=lower(?) AND id<>?').get(name, old ? old.id : 0)) throw bad('A licence with this name is already on the list');
    let id;
    if (old) {
      db.prepare('UPDATE sys_licences SET name=?, ends_on=?, notes=?, updated_at=? WHERE id=?').run(name, body.ends_on, notes, now(), old.id);
      id = old.id;
      S.audit(db, user, 'LICENCE_EDIT', 'sys_licences', id, `Licence changed: ${name}, ends ${body.ends_on}`, { before: { name: old.name, ends_on: old.ends_on } });
    } else {
      id = Number(db.prepare('INSERT INTO sys_licences (name, ends_on, notes, created_by, created_at) VALUES (?,?,?,?,?)').run(name, body.ends_on, notes, user.id, now()).lastInsertRowid);
      S.audit(db, user, 'LICENCE_ADD', 'sys_licences', id, `Licence added: ${name}, ends ${body.ends_on}`);
    }
    return db.prepare('SELECT id, name, ends_on, notes FROM sys_licences WHERE id=?').get(id);
  });
  evaluate(db, opts);
  return out;
}

function removeLicence(db, user, lid, opts = {}) {
  must(user, ['ADMIN'], 'Only the administrator can change the licences');
  db.tx(() => {
    const old = db.prepare('SELECT * FROM sys_licences WHERE id=? AND removed_at IS NULL').get(S.id(lid, 'licence'));
    if (!old) throw notFound('Licence not found');
    db.prepare('UPDATE sys_licences SET removed_at=? WHERE id=?').run(now(), old.id);
    S.audit(db, user, 'LICENCE_REMOVE', 'sys_licences', old.id, `Licence taken off the list: ${old.name}`);
  });
  evaluate(db, opts);
  return { ok: true };
}

module.exports = { evaluate, findings, openIssues, overview, tills, einvoices, saveLicence, removeLicence,
  internal: { arDays, QUIET_DAYS, DARK_DAYS, IN_USE_DAYS, EINV_DAYS, LATE_HOURS } };
