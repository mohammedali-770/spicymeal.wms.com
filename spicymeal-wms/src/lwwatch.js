'use strict';
// Tills & Licences: a daily look at what LazyWait says about its own tills and e-invoices, and at the licences the
// administrator lists by hand (LazyWait does not give their end dates). For the administrator and the CFO.
//
//   read()      asks LazyWait (read-only tools only, see lwsource.js) for the branches, the tills and the e-invoice counts of
//               the last seven days, and keeps the latest answer. It runs once a day from the server's minute job.
//   evaluate()  turns what is kept into "things to look at" (lw_watch_issues). It needs no LazyWait, so the licence countdown
//               goes on even when LazyWait cannot be reached. It runs after each reading and from the hourly job.
//   An issue is opened once, told once to the administrator and the CFO, and closed by itself when it is no longer true.
// Nothing here writes to LazyWait, and no customer or cashier data is read or kept.

const S = require('./services');
const LW = require('./lwsource');
const LS = require('./lwstore');
const N = require('./notify');
const { AppError, bad, notFound, now } = S;

const DAY = 864e5;
const READ_HOUR = 6;            // Riyadh: the reading waits until the business day (04:00) is over
const RETRY_MS = 30 * 60e3;     // after a reading that failed
const STALE_MS = 2 * DAY;       // older than this, what is kept says nothing about today
const EINV_DAYS = 7;
const QUIET_DAYS = 3;           // a till in use that nobody signed in to for this long
const DARK_DAYS = 2;            // a branch where no till was signed in to for this long
const IN_USE_DAYS = 30;         // a till nobody signed in to for longer than this is a spare
const LICENCE_WARN = 30, LICENCE_HIGH = 7;

const meta = (db, k) => db.prepare('SELECT value FROM app_meta WHERE key=?').get(k)?.value || null;
const setMeta = (db, k, v) => (v == null ? db.prepare('DELETE FROM app_meta WHERE key=?').run(k)
  : db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, v));
const readJson = (db, k) => { try { return JSON.parse(meta(db, k) || 'null'); } catch { return null; } };
const riyadh = (ms) => new Date(ms + 3 * 3600e3).toISOString();
const riyadhDay = (ms) => riyadh(ms).slice(0, 10);
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const dmy = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : 0);
const str = (v, max) => (v == null || v === '' ? null : String(v).slice(0, max));
const iso = (v) => { const t = Date.parse(v); return Number.isFinite(t) ? new Date(t).toISOString() : null; };
const must = (u, roles, what) => { if (!u || !roles.includes(u.role)) throw new AppError(403, what); };
// "3 days" in Arabic: one, two, a few (3 to 10), many
const arDays = (n) => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n >= 3 && n <= 10 ? `${n} أيام` : `${n} يومًا`);
const enDays = (n) => (n === 1 ? '1 day' : `${n} days`);
// "26.12.23" → months since year 0, so two versions can be told apart by age; anything else → null
const versionMonth = (v) => { const m = /^(\d{2})\.(\d{1,2})\./.exec(String(v || '')); return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? Number(m[1]) * 12 + Number(m[2]) : null; };

// ───────────────────────── the daily reading ─────────────────────────

/** Whether the minute job should read now: once a day after 06:00 Riyadh, and again half an hour after a reading that failed. */
function due(db, nowMs = Date.now()) {
  const r = riyadh(nowMs);
  if (Number(r.slice(11, 13)) < READ_HOUR) return false;
  const last = meta(db, 'lww.read_at');
  if (last && riyadhDay(Date.parse(last)) === r.slice(0, 10)) return false;
  const tried = meta(db, 'lww.tried_at');
  return !tried || nowMs - Date.parse(tried) >= RETRY_MS;
}

/**
 * One reading of LazyWait. Returns null without a source, else what evaluate() found. An error is kept for the screen and thrown.
 * The e-invoice days are the seven days before today (Riyadh).
 */
async function read(db, source, { nowMs = Date.now(), sleep, connected = true } = {}) {
  if (!source) return null;
  const at = new Date(nowMs).toISOString();
  setMeta(db, 'lww.tried_at', at);
  const retry = (fn) => LW.withRetry(fn, sleep ? { sleep } : {});
  try {
    const today = riyadhDay(nowMs), from = LS.addDays(today, -EINV_DAYS), to = LS.addDays(today, -1);
    const list = await retry(() => source.listBranches());
    const branches = (list?.branches || []).filter((b) => b.branch_id && b.is_active !== false);
    if (!branches.length) throw Object.assign(new Error('LazyWait gave no branches'), { code: 'LW_EMPTY' });
    let terms = await retry(() => source.listTerminals());
    let rows = terms?.terminals || [];
    if (terms?.truncated) {   // more tills than one answer holds: ask branch by branch
      rows = [];
      for (const b of branches) rows.push(...((await retry(() => source.listTerminals(b.branch_id)))?.terminals || []));
    }
    const einv = await retry(() => source.einvoiceStatus(from, to));
    const counts = einv?.zatca_by_branch || [];
    let failures = [];
    if (counts.some((c) => num(c.rejected) + num(c.failed) > 0)) failures = (await retry(() => source.einvoiceFailures(from, to)))?.failures || [];
    const open = new Set(branches.map((b) => b.branch_id));
    db.tx(() => {
      for (const b of branches) LS.touchBranch(db, b.branch_id, b.name_en || b.name || '', b.name_ar || '', at);
      const up = db.prepare(`INSERT INTO lw_terminals (terminal_id, lw_branch, name, letter, is_main, kind, platform, app_version, version_updated_at, last_login, first_seen, seen_at, gone)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0)
        ON CONFLICT(terminal_id) DO UPDATE SET lw_branch=excluded.lw_branch, name=excluded.name, letter=excluded.letter, is_main=excluded.is_main, kind=excluded.kind,
          platform=excluded.platform, app_version=excluded.app_version, version_updated_at=excluded.version_updated_at, last_login=excluded.last_login, seen_at=excluded.seen_at, gone=0`);
      db.prepare('UPDATE lw_terminals SET gone=1 WHERE gone=0').run();
      for (const t of rows) {
        if (!t || !t.terminal_id || !open.has(t.branch_id) || t.archived_at) continue;
        up.run(String(t.terminal_id).slice(0, 80), t.branch_id, str(t.name, 80), str(t.letter, 8), t.is_main ? 1 : 0, str(t.type, 20), str(t.platform, 20), str(t.app_version, 30),
          iso(t.version_updated_at), iso(t.last_login), at, at);
      }
      db.prepare('DELETE FROM lw_einvoices').run();
      const ins = db.prepare('INSERT INTO lw_einvoices (lw_branch, from_day, to_day, signed, submitted, reported, cleared, warned, rejected, failed, total, read_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
      const seen = new Set();
      for (const c of counts) {
        if (!c || !open.has(c.branch_id) || seen.has(c.branch_id)) continue;
        seen.add(c.branch_id);
        ins.run(c.branch_id, from, to, num(c.signed), num(c.submitted), num(c.reported), num(c.cleared), num(c.cleared_with_warnings), num(c.rejected), num(c.failed), num(c.total), at);
      }
      db.prepare('DELETE FROM lw_einvoice_failures').run();
      const insF = db.prepare('INSERT INTO lw_einvoice_failures (lw_branch, invoice_no, kind, status, retries, day, read_at) VALUES (?,?,?,?,?,?,?)');
      for (const f of failures.slice(0, 100)) {
        if (!f || typeof f !== 'object') continue;
        const day = String(f.date || f.issued_at || f.created_at || '').slice(0, 10);
        insF.run(str(f.branch_id, 80), str(f.invoice_number ?? f.invoice_no ?? f.number, 60), str(f.type ?? f.invoice_type, 40), str(f.status, 40),
          f.retries == null && f.retry_count == null ? null : num(f.retries ?? f.retry_count), isDate(day) ? day : null, at);
      }
      setMeta(db, 'lww.read_at', at);
      setMeta(db, 'lww.error', null);
    });
  } catch (e) {
    // the message is ours or LazyWait's short one, never an answer's content
    setMeta(db, 'lww.error', JSON.stringify({ at, message: String(e.message || 'error').slice(0, 200) }));
    throw e;
  }
  return evaluate(db, { nowMs, connected });
}

// ───────────────────────── the things to look at ─────────────────────────

function branchNames(db) {
  const m = new Map();
  for (const r of db.prepare('SELECT l.lw_id, l.name_en, l.name_ar, l.ignored, b.branch_name FROM lw_branches l LEFT JOIN branches b ON b.id=l.branch_id').all()) {
    const en = r.branch_name || r.name_en || r.lw_id;
    m.set(r.lw_id, { en, ar: r.name_ar || en, ignored: !!r.ignored });
  }
  return m;
}
/** The last business day with a sale the ERP knows of, per LazyWait branch (from Till Sales and from the orders sync). */
function lastSales(db) {
  const m = new Map();
  const keep = (id, d) => { if (d && (!m.get(id) || d > m.get(id))) m.set(id, d); };
  for (const r of db.prepare('SELECT lw_branch, max(business_date) d FROM lw_days WHERE order_count > 0 GROUP BY lw_branch').all()) keep(r.lw_branch, r.d);
  for (const r of db.prepare('SELECT lw_branch, max(biz_date) d FROM si_daily WHERE paid_n > 0 GROUP BY lw_branch').all()) keep(r.lw_branch, r.d);
  return m;
}

/** What is true now, from what is kept. Pure: nothing is written. */
function findings(db, { nowMs = Date.now(), connected = true } = {}) {
  const out = [];
  const add = (rule, subject, severity, lwBranch, en, ar, facts) => out.push({ issue_key: `${rule}:${subject}`, rule, severity, lw_branch: lwBranch, title_en: en, title_ar: ar, facts });
  const readAt = meta(db, 'lww.read_at');
  const fresh = !!readAt && nowMs - Date.parse(readAt) < STALE_MS;
  const today = riyadhDay(nowMs);
  const names = branchNames(db);
  const name = (id) => names.get(id) || { en: id, ar: id, ignored: false };
  const age = (t) => (t ? Math.floor((nowMs - Date.parse(t)) / DAY) : null);

  if (connected && readAt && !fresh) {
    const d = dmy(riyadhDay(Date.parse(readAt)));
    add('READ_STALE', 'all', 'HIGH', null, `LazyWait has not answered since ${d}, so the tills and e-invoices here are not up to date`,
      `لم يستجب LazyWait منذ ${d}، لذلك بيانات أجهزة البيع والفواتير الإلكترونية هنا غير محدّثة`, { read_at: readAt });
  }

  if (fresh) {
    // tills: a branch where no till was signed in to, else a single till in use that went quiet
    const sales = lastSales(db);
    const byBranch = new Map();
    for (const t of db.prepare("SELECT * FROM lw_terminals WHERE gone=0 AND kind='POS'").all()) { if (!byBranch.has(t.lw_branch)) byBranch.set(t.lw_branch, []); byBranch.get(t.lw_branch).push(t); }
    const trading = new Set();   // branches with a till signed in to during the e-invoice days
    for (const [id, tills] of byBranch) {
      const b = name(id);
      if (b.ignored) continue;
      const newest = tills.map((t) => t.last_login).filter(Boolean).sort().pop() || null;
      const a = age(newest);
      if (a == null || a > IN_USE_DAYS) continue;   // a spare licence, or a branch that is closed
      if (a <= EINV_DAYS) trading.add(id);
      const sold = sales.get(id) || null;
      if (a >= DARK_DAYS && !(sold && sold > riyadhDay(Date.parse(newest)))) {
        add('BRANCH_DARK', id, 'HIGH', id, `No till at ${b.en} has been signed in to for ${enDays(a)}`, `لم يُسجَّل الدخول إلى أي جهاز بيع في ${b.ar} منذ ${arDays(a)}`, { days: a, last_login: newest, last_sale: sold });
        continue;
      }
      for (const t of tills) {
        const ta = age(t.last_login);
        if (ta == null || ta < QUIET_DAYS || ta > IN_USE_DAYS) continue;
        const label = t.letter || t.name || t.terminal_id;
        add('TILL_QUIET', t.terminal_id, 'WARN', id, `Till ${label} at ${b.en} has not been signed in to for ${enDays(ta)}`, `جهاز البيع ${label} في ${b.ar} لم يُسجَّل الدخول إليه منذ ${arDays(ta)}`,
          { days: ta, last_login: t.last_login, till: label });
      }
    }
    // e-invoices: rejected or failed ones, a branch that sent none while others did, and nothing at all
    const einv = db.prepare('SELECT * FROM lw_einvoices').all();
    const span = einv[0] ? { from: einv[0].from_day, to: einv[0].to_day } : null;
    const sent = new Map(einv.map((r) => [r.lw_branch, r]));
    const all = einv.reduce((s, r) => s + Number(r.total), 0);
    for (const r of einv) {
      const n = Number(r.rejected) + Number(r.failed), b = name(r.lw_branch);
      if (!n || b.ignored) continue;
      add('EINV_FAILED', r.lw_branch, 'HIGH', r.lw_branch, `${n} e-invoice${n === 1 ? '' : 's'} from ${b.en} ${n === 1 ? 'was' : 'were'} rejected or failed between ${dmy(r.from_day)} and ${dmy(r.to_day)}`,
        `${n === 1 ? 'فاتورة إلكترونية واحدة' : n === 2 ? 'فاتورتان إلكترونيتان' : `${n} فواتير إلكترونية`} من ${b.ar} رُفضت أو فشل إرسالها بين ${dmy(r.from_day)} و${dmy(r.to_day)}`,
        { rejected: Number(r.rejected), failed: Number(r.failed), from: r.from_day, to: r.to_day });
    }
    if (meta(db, 'lww.einvoice_elsewhere') !== '1' && trading.size && span) {
      if (all === 0) {
        add('EINV_NONE', 'all', 'WARN', null, `LazyWait sent no e-invoices to ZATCA between ${dmy(span.from)} and ${dmy(span.to)}`,
          `لم يرسل LazyWait أي فاتورة إلكترونية إلى هيئة الزكاة والضريبة بين ${dmy(span.from)} و${dmy(span.to)}`, { from: span.from, to: span.to });
      } else {
        for (const id of trading) {
          if (Number(sent.get(id)?.total || 0) > 0) continue;
          const b = name(id);
          add('EINV_BRANCH_NONE', id, 'WARN', id, `No e-invoices from ${b.en} between ${dmy(span.from)} and ${dmy(span.to)}, while other branches sent them`,
            `لا توجد فواتير إلكترونية من ${b.ar} بين ${dmy(span.from)} و${dmy(span.to)} مع أن الفروع الأخرى أرسلت`, { from: span.from, to: span.to });
        }
      }
    }
  }

  // licences: they count down whether LazyWait answers or not
  for (const l of db.prepare('SELECT * FROM lw_licences WHERE removed_at IS NULL').all()) {
    const left = Math.round((Date.parse(`${l.ends_on}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
    if (left > LICENCE_WARN) continue;
    const d = dmy(l.ends_on), sev = left <= LICENCE_HIGH ? 'HIGH' : 'WARN';
    const en = left < 0 ? `Licence “${l.name}” ended ${enDays(-left)} ago (${d})` : left === 0 ? `Licence “${l.name}” ends today (${d})` : `Licence “${l.name}” ends in ${enDays(left)} (${d})`;
    const ar = left < 0 ? `ترخيص «${l.name}» انتهى منذ ${arDays(-left)} (${d})` : left === 0 ? `ترخيص «${l.name}» ينتهي اليوم (${d})` : `ترخيص «${l.name}» ينتهي خلال ${arDays(left)} (${d})`;
    add('LICENCE', l.id, sev, null, en, ar, { days_left: left, ends_on: l.ends_on, licence_id: l.id });
  }
  return { fresh, list: out };
}

const NEEDS_READING = new Set(['BRANCH_DARK', 'TILL_QUIET', 'EINV_FAILED', 'EINV_NONE', 'EINV_BRANCH_NONE']);

/**
 * Opens what is newly true, closes what is no longer true, and tells the administrator and the CFO once about each new one
 * (again when a warning becomes urgent). While the reading is too old to say, the tills' and e-invoices' issues stay as they are.
 */
function evaluate(db, { nowMs = Date.now(), connected = true } = {}) {
  const at = new Date(nowMs).toISOString();
  const { fresh, list } = findings(db, { nowMs, connected });
  return db.tx(() => {
    const open = new Map(db.prepare('SELECT * FROM lw_watch_issues WHERE resolved_at IS NULL').all().map((r) => [r.issue_key, r]));
    let opened = 0, closed = 0;
    for (const f of list) {
      const old = open.get(f.issue_key);
      if (old) {
        const worse = old.severity === 'WARN' && f.severity === 'HIGH';
        db.prepare(`UPDATE lw_watch_issues SET severity=?, lw_branch=?, title_en=?, title_ar=?, facts=?, seen_at=?${worse ? ', notified_at=NULL' : ''} WHERE id=?`)
          .run(f.severity, f.lw_branch, f.title_en, f.title_ar, JSON.stringify(f.facts), at, old.id);
        open.delete(f.issue_key);
      } else {
        db.prepare('INSERT INTO lw_watch_issues (issue_key, rule, severity, lw_branch, title_en, title_ar, facts, first_seen, seen_at) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(f.issue_key, f.rule, f.severity, f.lw_branch, f.title_en, f.title_ar, JSON.stringify(f.facts), at, at);
        opened += 1;
      }
    }
    for (const old of open.values()) {
      if (!fresh && NEEDS_READING.has(old.rule)) continue;   // not known today
      db.prepare('UPDATE lw_watch_issues SET resolved_at=? WHERE id=?').run(at, old.id);
      closed += 1;
    }
    const fresh1 = db.prepare("SELECT * FROM lw_watch_issues WHERE resolved_at IS NULL AND notified_at IS NULL ORDER BY CASE severity WHEN 'HIGH' THEN 0 ELSE 1 END, id").all();
    if (fresh1.length) {
      // the title is fixed wording (the screens translate it); the lines themselves name branches, so they go in the body
      const title = fresh1.length === 1 ? 'Tills & Licences: 1 new thing to look at' : `Tills & Licences: ${fresh1.length} new things to look at`;
      N.notify(db, [...N.roleUsers(db, 'ADMIN'), ...N.roleUsers(db, 'CFO')], { kind: 'DIGEST', title, body: fresh1.slice(0, 3).map((i) => i.title_en).join(' · '), link: '#/lw-watch' });
      db.prepare('UPDATE lw_watch_issues SET notified_at=? WHERE resolved_at IS NULL AND notified_at IS NULL').run(at);
    }
    return { opened, closed, open: Number(db.prepare('SELECT count(*) n FROM lw_watch_issues WHERE resolved_at IS NULL').get().n), told: fresh1.length };
  });
}

/** The open issues, urgent first. Other screens (the home list of things to fix) read this. */
function openIssues(db) {
  return db.prepare("SELECT id, rule, severity, lw_branch, title_en, title_ar, first_seen FROM lw_watch_issues WHERE resolved_at IS NULL ORDER BY CASE severity WHEN 'HIGH' THEN 0 ELSE 1 END, first_seen, id").all();
}

// ───────────────────────── the screen ─────────────────────────

const VIEW = ['ADMIN', 'CFO'];

function overview(db, user, { nowMs = Date.now(), connected = false } = {}) {
  must(user, VIEW, 'Only the administrator and the CFO can open this');
  const names = branchNames(db);
  const today = riyadhDay(nowMs);
  const tills = db.prepare('SELECT terminal_id, lw_branch, name, letter, is_main, kind, platform, app_version, last_login FROM lw_terminals WHERE gone=0').all();
  const newest = Math.max(0, ...tills.filter((t) => t.kind === 'POS').map((t) => versionMonth(t.app_version) || 0));
  const state = (t) => {
    if (t.kind !== 'POS') return 'other';
    const a = t.last_login ? Math.floor((nowMs - Date.parse(t.last_login)) / DAY) : null;
    return a == null || a > IN_USE_DAYS ? 'spare' : a >= QUIET_DAYS ? 'quiet' : 'in_use';
  };
  const byBranch = new Map();
  for (const t of tills) {
    const b = names.get(t.lw_branch);
    if (b?.ignored) continue;
    if (!byBranch.has(t.lw_branch)) byBranch.set(t.lw_branch, { lw_branch: t.lw_branch, name_en: b?.en || t.lw_branch, name_ar: b?.ar || t.lw_branch, tills: [] });
    const vm = versionMonth(t.app_version), st = state(t);
    byBranch.get(t.lw_branch).tills.push({ terminal_id: t.terminal_id, name: t.name, letter: t.letter, is_main: !!t.is_main, kind: t.kind, platform: t.platform, app_version: t.app_version,
      last_login: t.last_login, state: st, old_app: (st === 'in_use' || st === 'quiet') && vm != null && newest - vm >= 2 });
  }
  const rank = { in_use: 0, quiet: 1, spare: 2, other: 3 };
  const branches = [...byBranch.values()].sort((a, b) => String(a.name_en).localeCompare(String(b.name_en)));
  for (const b of branches) b.tills.sort((x, y) => rank[x.state] - rank[y.state] || Number(y.is_main) - Number(x.is_main) || String(x.letter || '').localeCompare(String(y.letter || '')));
  const label = (id) => { const b = names.get(id); return { name_en: b?.en || id, name_ar: b?.ar || id }; };
  const einv = db.prepare('SELECT * FROM lw_einvoices').all().filter((r) => !names.get(r.lw_branch)?.ignored).map((r) => ({ ...r, ...label(r.lw_branch) }))
    .sort((a, b) => String(a.name_en).localeCompare(String(b.name_en)));
  const licences = db.prepare('SELECT id, name, ends_on, notes FROM lw_licences WHERE removed_at IS NULL ORDER BY ends_on, id').all()
    .map((l) => ({ ...l, days_left: Math.round((Date.parse(`${l.ends_on}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY) }));
  const issues = openIssues(db).map((i) => ({ ...i, ...(i.lw_branch ? label(i.lw_branch) : { name_en: null, name_ar: null }) }));
  const pos = branches.flatMap((b) => b.tills).filter((t) => t.kind === 'POS');
  return {
    connected: !!connected, read_at: meta(db, 'lww.read_at'), error: readJson(db, 'lww.error'), can: { edit: user.role === 'ADMIN', read: !!connected },
    issues, branches,
    einvoices: { from: einv[0]?.from_day || null, to: einv[0]?.to_day || null, elsewhere: meta(db, 'lww.einvoice_elsewhere') === '1', rows: einv,
      failures: db.prepare('SELECT lw_branch, invoice_no, kind, status, retries, day FROM lw_einvoice_failures ORDER BY id').all().map((f) => ({ ...f, ...(f.lw_branch ? label(f.lw_branch) : { name_en: null, name_ar: null }) })) },
    licences,
    counts: { issues: issues.length, urgent: issues.filter((i) => i.severity === 'HIGH').length, tills_in_use: pos.filter((t) => t.state === 'in_use').length, tills_quiet: pos.filter((t) => t.state === 'quiet').length,
      einvoices_bad: einv.reduce((s, r) => s + Number(r.rejected) + Number(r.failed), 0), licences_soon: licences.filter((l) => l.days_left <= LICENCE_WARN).length },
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
    const old = lid == null ? null : db.prepare('SELECT * FROM lw_licences WHERE id=? AND removed_at IS NULL').get(S.id(lid, 'licence'));
    if (lid != null && !old) throw notFound('Licence not found');
    const name = text(body.name, 'Licence name', 120, true), notes = text(body.notes, 'Notes', 500);
    if (!isDate(body.ends_on)) throw bad('Choose the day the licence ends');
    if (db.prepare('SELECT 1 FROM lw_licences WHERE removed_at IS NULL AND lower(name)=lower(?) AND id<>?').get(name, old ? old.id : 0)) throw bad('A licence with this name is already on the list');
    let id;
    if (old) {
      db.prepare('UPDATE lw_licences SET name=?, ends_on=?, notes=?, updated_at=? WHERE id=?').run(name, body.ends_on, notes, now(), old.id);
      id = old.id;
      S.audit(db, user, 'LW_LICENCE_EDIT', 'lw_licences', id, `Licence changed: ${name}, ends ${body.ends_on}`, { before: { name: old.name, ends_on: old.ends_on } });
    } else {
      id = Number(db.prepare('INSERT INTO lw_licences (name, ends_on, notes, created_by, created_at) VALUES (?,?,?,?,?)').run(name, body.ends_on, notes, user.id, now()).lastInsertRowid);
      S.audit(db, user, 'LW_LICENCE_ADD', 'lw_licences', id, `Licence added: ${name}, ends ${body.ends_on}`);
    }
    return db.prepare('SELECT id, name, ends_on, notes FROM lw_licences WHERE id=?').get(id);
  });
  evaluate(db, opts);
  return out;
}

function removeLicence(db, user, lid, opts = {}) {
  must(user, ['ADMIN'], 'Only the administrator can change the licences');
  db.tx(() => {
    const old = db.prepare('SELECT * FROM lw_licences WHERE id=? AND removed_at IS NULL').get(S.id(lid, 'licence'));
    if (!old) throw notFound('Licence not found');
    db.prepare('UPDATE lw_licences SET removed_at=? WHERE id=?').run(now(), old.id);
    S.audit(db, user, 'LW_LICENCE_REMOVE', 'lw_licences', old.id, `Licence taken off the list: ${old.name}`);
  });
  evaluate(db, opts);
  return { ok: true };
}

/** e-invoices reported by another system: LazyWait sending none is then not something to look at. */
function saveSettings(db, user, body = {}, opts = {}) {
  must(user, ['ADMIN'], 'Only the administrator can change this');
  if (typeof body.einvoice_elsewhere !== 'boolean') throw bad('Invalid choice');
  db.tx(() => {
    setMeta(db, 'lww.einvoice_elsewhere', body.einvoice_elsewhere ? '1' : null);
    S.audit(db, user, 'LW_WATCH_SETTING', 'app_meta', null, `E-invoices reported by another system: ${body.einvoice_elsewhere ? 'yes' : 'no'}`);
  });
  evaluate(db, opts);
  return { einvoice_elsewhere: body.einvoice_elsewhere };
}

/** "Read now" on the screen. */
async function readNow(db, user, source, opts = {}) {
  must(user, VIEW, 'Only the administrator and the CFO can do this');
  if (!source) throw bad('LazyWait is not connected yet. The administrator connects it in Settings.');
  try { return await read(db, source, opts); } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError(502, 'LazyWait could not be read just now. Try again in a few minutes.');
  }
}

module.exports = { due, read, evaluate, findings, openIssues, overview, saveLicence, removeLicence, saveSettings, readNow,
  internal: { versionMonth, arDays, READ_HOUR, QUIET_DAYS, DARK_DAYS, IN_USE_DAYS, EINV_DAYS, STALE_MS } };
