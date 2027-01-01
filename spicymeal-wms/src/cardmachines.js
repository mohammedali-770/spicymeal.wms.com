'use strict';
// The branches' card machines: what the bank says each machine settled, against the card sales the cashiers entered at closing.
//
//   • What comes in: the bank's "ReconciliationDetails" report (Excel). It has a row per card scheme for each time a machine
//     settled: the machine's own totals ("Ter.") and the bank's ("Host"). The rows of one settlement are kept as one.
//     The same settlement brought in again replaces what was there, so files may overlap without counting twice.
//   • The report has machine numbers only, so each machine is placed at a branch here. A machine can move: a place holds from a day on.
//   • A settlement belongs to the business day it was made on (04:00 to 04:00, as LazyWait counts days): shifts settle after midnight.
//   • Some machines are Hala's. Hala gives a statement of payments, not settlements, each after its fee. Per machine the payments are
//     summed into two rows a date (before and after 04:00) and the fee is added back, since the cashiers enter what the customer paid.
//     Card digits and references of payments are not kept. Hala holds the money until someone transfers it to our bank, so those transfers
//     (card_payouts) and the balance left at Hala are kept for the Money Received page (moneyin.js).
//   • Nothing is booked from here. It only shows where the bank and the tills do not say the same.
const S = require('./services');
const GL = require('./ledger');
const SL = require('./sales');

const { AppError, bad, audit, now, reqDate, addDays } = S;
const { str } = GL.internal;
const { closedDay, defaultGroup } = SL.internal;
const ROLES = ['CFO', 'ADMIN', 'ACCOUNTANT'];
const SAME_H = 100;         // a riyal or less apart counts as the same
const only = (u) => { if (!u || !ROLES.includes(u.role)) throw new AppError(403, 'Only the accountants, the CFO and the administrator can see card machines'); };

// Where each machine is, as Ahmed listed them on 28 Dec 2026 (LazyWait branch ids). Only offered as a suggestion on the
// machine list; nothing is compared until someone saves it. Ahmed's list has 64338518 at both Safwa and Shebaily; up to 17 Dec
// 2026 its settlements fill the gap in Shebaily's closings to the riyal, so it is suggested there.
// Hala's machines: Ahmed's list writes them with extra digits (16805948875, 168059759, 16835156656); Hala's statement names
// them 16805948 and 16805975, so the first eight digits are used. The list puts 16805975 at Alsaif, which is closed and not in
// LazyWait, so it is suggested as not in use. The other two are placed at Safwa by assumption (Ahmed, 24 Dec 2026: assume what
// is good): Safwa's closings hold card sales no ANB machine settled. Change it on the machine list if it is wrong.
const UNUSED = 'UNUSED';
const SUGGESTED = {
  '0dDRHGE1hSBZjDvgg1bN': ['64333728', '64335339', '64335871', '64338380'],               // Nasserah
  FT4jSQkd1Bjs18Mwasdq: ['64334815', '64334887', '64336334', '64338205', '16805948', '16835156'],   // Safwa; the last two are Hala's (assumed)
  vREqCNv7pV9KqEEk1QdK: ['64333452', '64335100', '64335147', '64335340'],                 // Tarout
  DXXGvXgc2E1OGw0JCTfR: ['64334312', '64334396', '64334699', '64334842'],                 // Majedeyah
  FOlfWiFR1ExvST94Ym6t: ['64335215'],                                                     // Qudaih
  Cr4hEOhH8HKmIyXlFINO: ['64332522', '64335683', '64338579'],                             // Al-Zuhur
  qgLTPtEqqU3H8g9W7Mjc: ['64334590', '64334702', '64335315'],                             // Jarodeyah
  YfdXHOM24VcGS2LnEnR1: ['64335830'],                                                     // City Mall
  Kzsd1vnRAODFCqBf1Req: ['64335414'],                                                     // Malath
  MDGFQJjZTqpK7xUZDi6L: ['64332154', '64332927', '64335404', '64337349'],                 // Murooj
  cr92fJzA6u84PCt99JE4: ['64333731', '64334219', '64334221', '64334309', '64335314'],     // Awamiyah
  wvml5L1v3V2SEGnfruHG: ['64332831', '64335025'],                                         // Al-Awjam
  q9Lim8EfPL2K8tOyLLwr: ['64335436'],                                                     // Al-Dhahya
  c4VekhDyDgfODocDWe0i: ['64333676', '64336089'],                                         // Qurtoba
  oNPSzkYdbs9Vc51Rl5x6: ['64331951', '64338631', '64338697'],                             // Al Jesh
  xB0DiZVhAIxigh2GTAPC: ['64335392', '64336026', '64338518'],                             // Alshebaily
  [UNUSED]: ['64338310', '16805975'],                                                     // 16805975 is Hala's, at the closed Alsaif branch
};
const suggestedPlace = new Map(Object.entries(SUGGESTED).flatMap(([lw, ts]) => ts.map((t) => [t, lw])));

// ───────────────────────── reading the bank's report ─────────────────────────
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const COLS = {
  terminal: 'terminal', date: 'reconciliationdate', time: 'reconciliationtime', stan: 'stan', scheme: 'cardname', status: 'status',
  m_sales_n: 'terdebit', m_sales_h: 'tertotaldebit', m_refund_n: 'tercredit', m_refund_h: 'tertotalcredit', m_net_h: 'tertotaldebitcredit',
  b_sales_n: 'hostdebit', b_sales_h: 'hosttotaldebit', b_refund_n: 'hostcredit', b_refund_h: 'hosttotalcredit', b_net_h: 'hosttotaldebitcredit',
};
const MONEY = ['m_sales_n', 'm_sales_h', 'm_refund_n', 'm_refund_h', 'm_net_h', 'b_sales_n', 'b_sales_h', 'b_refund_n', 'b_refund_h', 'b_net_h'];
function dayOf(v) {
  const s = String(v ?? '').trim();
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s), iso = /^(\d{4}-\d{2}-\d{2})(?:[ T].*)?$/.exec(s);
  const d = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : iso ? iso[1] : null;
  const t = d && Date.parse(`${d}T00:00:00Z`);
  return d && !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d ? d : null;
}
function timeOf(v) {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(v ?? '').trim());
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 && Number(m[3] || 0) < 60 ? `${m[1].padStart(2, '0')}:${m[2]}:${m[3] || '00'}` : null;
}

/** The report's rows (cells as text, the headings among the first rows) turned into settlements. Problems in a row are listed. */
function readReport(rows) {
  if (!Array.isArray(rows) || !rows.length) throw bad('There is nothing to import in this file');
  let at = -1, col = {};
  for (let i = 0; i < Math.min(rows.length, 20) && at < 0; i++) {
    if (!Array.isArray(rows[i])) continue;
    const heads = rows[i].map(norm);
    const found = Object.fromEntries(Object.entries(COLS).map(([k, h]) => [k, heads.indexOf(h)]));
    if (found.terminal >= 0 && found.date >= 0 && found.b_net_h >= 0) { at = i; col = found; }
  }
  if (at < 0) throw bad('This is neither the bank’s card machine report (ReconciliationDetails) nor Hala’s statement');
  const gone = Object.entries(col).filter(([, i]) => i < 0).map(([k]) => COLS[k]);
  if (gone.length) throw bad(`The report has no column for: ${gone.join(', ')}`);
  const out = new Map(), problems = [], seen = new Map();
  rows.slice(at + 1).forEach((r, i) => {
    if (!Array.isArray(r) || r.every((c) => c === '' || c == null)) return;
    const where = `Row ${at + i + 2}`, cell = (k) => r[col[k]];
    const terminal = String(cell('terminal') ?? '').trim(), day = dayOf(cell('date')), time = timeOf(cell('time'));
    if (!/^[A-Za-z0-9-]{3,30}$/.test(terminal)) return problems.push(`${where}: no machine number`);
    if (!day || !time) return problems.push(`${where}: no date and time of the settlement`);
    const v = {};
    for (const k of MONEY) {
      const raw = String(cell(k) ?? '').replace(/,/g, '').trim(), n = raw === '' ? 0 : Number(raw);
      if (!Number.isFinite(n) || Math.abs(n) > 1e9) return problems.push(`${where}: “${raw.slice(0, 20)}” is not an amount`);
      v[k] = k.endsWith('_h') ? Math.round(n * 100) : Math.round(n);
    }
    const settled_at = `${day} ${time}`, stan = str(cell('stan'), 20) || '', key = `${terminal}|${settled_at}|${stan}`;
    const scheme = str(cell('scheme'), 40) || '', line = JSON.stringify([scheme, v]);
    // the same line twice in one file is one line
    if (!seen.has(key)) seen.set(key, new Set());
    if (seen.get(key).has(line)) return;
    seen.get(key).add(line);
    const s = out.get(key) || { terminal_no: terminal, provider: 'ANB', settled_at, business_date: closedDay(settled_at), stan, agreed: 1, received_h: null, ...Object.fromEntries(MONEY.map((k) => [k, 0])) };
    for (const k of MONEY) s[k] += v[k];
    if (/not/i.test(String(cell('status') ?? '')) || v.m_net_h !== v.b_net_h) s.agreed = 0;
    out.set(key, s);
  });
  const list = [...out.values()].sort((a, b) => (a.settled_at < b.settled_at ? -1 : 1));
  if (!list.length && !problems.length) throw bad('There is nothing to import in this file');
  return { provider: 'ANB', list, problems, first: list[0]?.settled_at || '', last: list[list.length - 1]?.settled_at || '' };
}

// Hala keeps 0.8% of a Mada payment, plus VAT on that: SAR 26.00 arrives as 25.76. Prices are whole riyals, so an amount
// that comes back within two halalas of one is that riyal. Other cards' fee is not known here: they count as they arrived.
const HALA_FEE = 0.008 * 1.15;
function beforeFee(h) { const g = Math.round(h / (1 - HALA_FEE)), whole = Math.round(g / 100) * 100; return Math.abs(g - whole) <= 2 ? whole : g; }

/** Hala's statement ("Transactions": a line per payment, with transfers to the bank between them), or null when the file is something else. */
function readHala(rows) {
  if (!Array.isArray(rows)) return null;
  const at = rows.slice(0, 20).findIndex((r) => Array.isArray(r) && ['trxdate', 'trxreference', 'credit', 'debit', 'trxdescription'].every((h) => r.map(norm).includes(h)));
  if (at < 0) return null;
  const heads = rows[at].map(norm), col = (h) => heads.indexOf(h);
  const [cAt, cRef, cIn, cOut, cText, cBalance] = ['trxdate', 'trxreference', 'credit', 'debit', 'trxdescription', 'balance'].map(col);
  const out = new Map(), problems = [], payouts = [], refs = new Set(), info = { payments: 0, received_h: 0, other_cards: 0, left_out: 0, left_out_h: 0 };
  let last = '', first = '', balance_h = null;
  rows.slice(at + 1).forEach((r, i) => {
    if (!Array.isArray(r) || r.every((c) => c === '' || c == null)) return;
    const where = `Row ${at + i + 2}`, [d, t] = String(r[cAt] ?? '').trim().split(/[ T]+/), day = dayOf(d), time = timeOf(String(t ?? '').slice(0, 8));
    if (!day || !time) return problems.push(`${where}: no date and time of the payment`);
    const amount = {};
    for (const [k, c] of [['in', cIn], ['out', cOut]]) {
      const raw = String(r[c] ?? '').replace(/,/g, '').trim(), n = raw === '' ? 0 : Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > 1e9) return problems.push(`${where}: “${raw.slice(0, 20)}” is not an amount`);
      amount[k] = Math.round(n * 100);
    }
    const ref = String(r[cRef] ?? '').trim();
    if (ref && refs.has(ref)) return;
    refs.add(ref);
    const when = `${day} ${time}`;
    if (!first || when < first) first = when;
    if (when >= last) {
      last = when;
      const left = cBalance < 0 ? '' : String(r[cBalance] ?? '').replace(/,/g, '').trim();
      balance_h = left !== '' && Number.isFinite(Number(left)) ? Math.round(Number(left) * 100) : null;
    }
    const text = String(r[cText] ?? ''), terminal = /\bTerminal\s+([A-Za-z0-9-]{3,30})\b/i.exec(text)?.[1];
    if (!terminal) {      // not a sale
      info.left_out++; info.left_out_h += amount.in - amount.out;
      if (amount.out && /transfer|تحويل/i.test(text)) payouts.push({ paid_at: when, ref: ref.slice(0, 40), amount_h: amount.out });
      return;
    }
    const mada = /\bmada\b/i.test(text), gross = (h) => (mada ? beforeFee(h) : h);
    if (!mada) info.other_cards++;
    info.payments++; info.received_h += amount.in - amount.out;
    const settled_at = `${day} ${time < '04:00:00' ? '03:59:59' : '23:59:59'}`, key = `${terminal}|${settled_at}`;
    const s = out.get(key) || { terminal_no: terminal, provider: 'HALA', settled_at, business_date: closedDay(settled_at), stan: '', agreed: 1, received_h: 0, ...Object.fromEntries(MONEY.map((k) => [k, 0])) };
    if (amount.in) { s.b_sales_n++; s.b_sales_h += gross(amount.in); }
    if (amount.out) { s.b_refund_n++; s.b_refund_h += gross(amount.out); }
    s.b_net_h = s.b_sales_h - s.b_refund_h; s.received_h += amount.in - amount.out;
    for (const k of ['sales_n', 'sales_h', 'refund_n', 'refund_h', 'net_h']) s[`m_${k}`] = s[`b_${k}`];
    out.set(key, s);
  });
  const list = [...out.values()].sort((a, b) => (a.settled_at < b.settled_at ? -1 : 1));
  if (!list.length && !problems.length) throw bad('There is nothing to import in this file');
  // the statement starts at midnight of its first day, whenever that day's first payment was
  if (first) first = `${first.slice(0, 10)} 00:00:00`;
  return { provider: 'HALA', list, problems, first, last, payouts, balance_h, info: { ...info, fee_h: list.reduce((t, s) => t + s.b_net_h, 0) - info.received_h } };
}

const FIELDS = ['terminal_no', 'provider', 'settled_at', 'stan', 'business_date', ...MONEY, 'agreed', 'received_h'];
/** Upload. Without confirm: what the file holds and what it would change. With confirm: true, saved. */
function importReport(db, user, body = {}) {
  only(user);
  return db.tx(() => {
    const { provider, list, problems, first, last, info, payouts = [], balance_h = null } = readHala(body.rows) || readReport(body.rows);
    const old = new Map(db.prepare('SELECT * FROM card_settlements WHERE settled_at BETWEEN ? AND ?').all(list[0]?.settled_at || '', list[list.length - 1]?.settled_at || '').map((r) => [`${r.terminal_no}|${r.settled_at}|${r.stan}`, r]));
    const known = new Set(terminals(db).map((t) => t.terminal_no));
    const fresh = [], changed = [];
    for (const s of list) {
      const o = old.get(`${s.terminal_no}|${s.settled_at}|${s.stan}`);
      if (!o) fresh.push(s);
      else if (provider === 'HALA' && o.b_sales_n > s.b_sales_n) continue;     // a statement taken before the day was over does not undo a fuller one
      else if (FIELDS.some((k) => (o[k] ?? null) !== s[k])) changed.push(s);
    }
    const machines = [...new Set(list.map((s) => s.terminal_no))];
    const summary = { provider, info: info || null, settlements: list.length, machines: machines.length, new_machines: machines.filter((t) => !known.has(t)), first: first || null, last: last || null,
      bank_h: list.reduce((t, s) => t + s.b_net_h, 0), disagreed: list.filter((s) => !s.agreed).length, added: fresh.length, changed: changed.length, same: list.length - fresh.length - changed.length, problems };
    if (body.confirm !== true) return { saved: false, summary };
    if (problems.length) throw bad(`The file has ${problems.length} problem(s). Fix the file and try again: ${problems.slice(0, 3).join('; ')}`);
    const impId = Number(db.prepare('INSERT INTO card_imports (provider, file_name, first_at, last_at, settlement_count, added_count, changed_count, imported_by, imported_at, balance_h) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(provider, str(body.file_name, 200) || 'Card machine report', first, last, list.length, fresh.length, changed.length, user.id, now(), balance_h).lastInsertRowid);
    const save = [...fresh, ...changed];
    for (let i = 0; i < save.length; i += 100) {      // a month is some 1,600 settlements: written a hundred at a time
      const part = save.slice(i, i + 100);
      db.prepare(`INSERT INTO card_settlements (${FIELDS.join(', ')}, import_id) VALUES ${part.map(() => `(${FIELDS.map(() => '?').join(',')},?)`).join(',')}
        ON CONFLICT(terminal_no, settled_at, stan) DO UPDATE SET ${['provider', 'business_date', ...MONEY, 'agreed', 'received_h', 'import_id'].map((c) => `${c}=excluded.${c}`).join(', ')}`)
        .run(...part.flatMap((s) => [...FIELDS.map((k) => s[k]), impId]));
    }
    const sent = db.prepare('INSERT INTO card_payouts (provider, paid_at, ref, amount_h, import_id) VALUES (?,?,?,?,?) ON CONFLICT(provider, paid_at, ref, amount_h) DO NOTHING');
    for (const p of payouts) sent.run(provider, p.paid_at, p.ref, p.amount_h, impId);
    audit(db, user, 'CARD_IMPORTED', 'card_import', impId, `${provider === 'HALA' ? 'Hala card payments' : 'Card machine settlements'} brought in: ${list.length} from ${first.slice(0, 10)} to ${last.slice(0, 10)}`, { added: fresh.length, changed: changed.length, same: summary.same });
    return { saved: true, import_id: impId, summary };
  });
}

// ───────────────────────── where each machine is ─────────────────────────
const terminals = (db) => db.prepare('SELECT terminal_no, MAX(provider) AS provider, COUNT(*) AS n, MIN(settled_at) AS first_at, MAX(settled_at) AS last_at, SUM(b_net_h) AS bank_h FROM card_settlements GROUP BY terminal_no ORDER BY terminal_no').all();
const branchList = (db) => db.prepare(`SELECT l.lw_id, l.name_en, b.branch_name FROM lw_branches l LEFT JOIN branches b ON b.id=l.branch_id WHERE l.ignored=0 ORDER BY COALESCE(b.branch_name, l.name_en)`).all();
/** For each machine its places, newest first. A place without a day ('') holds from the beginning. */
function places(db) {
  const out = new Map();
  for (const p of db.prepare('SELECT * FROM card_machine_places ORDER BY terminal_no, since DESC').all()) { if (!out.has(p.terminal_no)) out.set(p.terminal_no, []); out.get(p.terminal_no).push(p); }
  return out;
}
const placeOn = (list, day) => (list || []).find((p) => p.since <= day) || null;

function machineList(db, user) {
  only(user);
  const pl = places(db), brs = branchList(db), have = new Set(brs.map((b) => b.lw_id));
  const seen = new Map(terminals(db).map((t) => [t.terminal_no, t]));
  for (const t of pl.keys()) if (!seen.has(t)) seen.set(t, { terminal_no: t, n: 0, first_at: null, last_at: null, bank_h: 0 });
  const machines = [...seen.values()].map((t) => {
    const list = pl.get(t.terminal_no) || [], cur = list[0] || null, s = suggestedPlace.get(t.terminal_no);
    return { ...t, saved: !!cur, place: cur ? cur.lw_branch || UNUSED : '', since: cur?.since || '', suggested: !cur && s && (s === UNUSED || have.has(s)) ? s : null,
      before: list.slice(1).map((p) => ({ place: p.lw_branch || UNUSED, since: p.since })) };
  }).sort((a, b) => a.terminal_no.localeCompare(b.terminal_no));
  return { machines, branches: brs };
}

/** rows: [{ terminal_no, place: a LazyWait branch id | 'UNUSED' | '', since: day or '' }]. With a day, the machine moved then and stays where it
 *  was before; without one, it has always been there. An empty place forgets where the machine is. */
function saveMachines(db, user, body = {}) {
  only(user);
  if (!Array.isArray(body.rows) || !body.rows.length) throw bad('Nothing to save');
  return db.tx(() => {
    const have = new Set(branchList(db).map((b) => b.lw_id)), pl = places(db), done = [];
    for (const r of body.rows) {
      const t = String(r?.terminal_no ?? '').trim(), place = str(r?.place, 64) || '', since = r?.since ? reqDate(r.since, 'Since') : '';
      if (!/^[A-Za-z0-9-]{3,30}$/.test(t)) throw bad('A machine number is letters and digits only');
      if (place && place !== UNUSED && !have.has(place)) throw bad('Choose a branch from the list');
      const cur = pl.get(t)?.[0];
      if (cur ? (cur.lw_branch || UNUSED) === place && cur.since === since : !place) continue;
      if (!place || !since) db.prepare('DELETE FROM card_machine_places WHERE terminal_no=?').run(t);
      else db.prepare('DELETE FROM card_machine_places WHERE terminal_no=? AND since>=?').run(t, since);
      if (place) db.prepare('INSERT INTO card_machine_places (terminal_no, since, lw_branch, set_by, set_at) VALUES (?,?,?,?,?)').run(t, since, place === UNUSED ? null : place, user.id, now());
      done.push(`${t} → ${place || '—'}${since ? ` (${since})` : ''}`);
    }
    if (done.length) audit(db, user, 'CARD_MACHINES', 'card_machine', null, `Card machines placed: ${done.length}`, { machines: done });
    return { changed: done.length, ...machineList(db, user) };
  });
}

// ───────────────────────── the bank against the cashiers ─────────────────────────
const isMachine = (kind, name) => kind === 'CARD' || ['Geidea', 'Card terminal'].includes(defaultGroup('pay', name, kind));
const hours = (at, n) => new Date(Date.parse(`${at.replace(' ', 'T')}Z`) + n * 3600e3).toISOString().slice(0, 16).replace('T', ' ');

/** The stretches of time the files brought in hold, per provider. Files that follow each other closely are one stretch. */
function covered(db) {
  const out = { ANB: [], HALA: [] };
  for (const i of db.prepare('SELECT provider, first_at, last_at FROM card_imports ORDER BY first_at').all()) {
    const list = out[i.provider], prev = list[list.length - 1], to = i.last_at.slice(0, 16), from = i.first_at.slice(0, 16);
    if (prev && from <= hours(`${prev.to}:00`, i.provider === 'HALA' ? 6 : 24)) { if (to > prev.to) prev.to = to; } else list.push({ from, to });
  }
  return out;
}
/** Is a shift inside a provider's files? A bank settlement is made at closing, so the closing decides. Hala's payments run through the day,
 *  so the whole business day up to the closing must be there. */
function inFiles(ranges, provider, day, at) {
  return ranges[provider].some((r) => (provider === 'HALA' ? r.from <= `${day} 04:00` : at ? at >= hours(`${r.from}:00`, -1) : day >= closedDay(`${r.from}:00`))
    && (at ? at <= hours(`${r.to}:00`, 1) : day <= closedDay(`${r.to}:00`)));
}

/** Each branch and business day: what the bank settled, what the cashiers entered for card machines at closing and, for the CFO and the
 *  administrator (the accountants do not see sales), what the orders say was paid by card. */
function compare(db, user, q = {}) {
  only(user);
  const span = db.prepare('SELECT MIN(settled_at) AS first, MAX(settled_at) AS last FROM card_settlements').get();
  const all_branches = branchList(db), byId = new Map(all_branches.map((b) => [b.lw_id, b]));
  const imports = db.prepare('SELECT i.*, u.name AS by_name FROM card_imports i LEFT JOIN users u ON u.id=i.imported_by ORDER BY i.id DESC LIMIT 20').all();
  if (!span.last) return { empty: true, all_branches, imports };
  const to = q.to ? reqDate(q.to, 'to') : closedDay(span.last), from = q.from ? reqDate(q.from, 'from') : addDays(to, -6);
  if (from > to) throw bad('The period ends before it starts');
  const lw = str(q.branch, 64) || null, sales = user.role !== 'ACCOUNTANT', pl = places(db);
  const rows = new Map();
  const row = (b, d) => {
    const k = `${b}|${d}`;
    if (!rows.has(k)) rows.set(k, { lw_branch: b, branch_name: byId.get(b).branch_name || byId.get(b).name_en, business_date: d, bank_h: 0, cashier_h: 0, orders_h: null, closings: 0, settlements: 0, machines: [], waiting: [] });
    return rows.get(k);
  };
  const unplaced = new Map(), disagreed = [];
  for (const s of db.prepare('SELECT * FROM card_settlements WHERE business_date BETWEEN ? AND ? ORDER BY settled_at').all(from, to)) {
    const p = placeOn(pl.get(s.terminal_no), s.business_date), known = p?.lw_branch && byId.has(p.lw_branch);
    if (!known) {
      if (s.b_net_h || s.m_net_h) { const u = unplaced.get(s.terminal_no) || { terminal_no: s.terminal_no, unused: !!p && !p.lw_branch, bank_h: 0 }; u.bank_h += s.b_net_h; unplaced.set(s.terminal_no, u); }
    }
    if (lw && p?.lw_branch !== lw) continue;
    if (!s.agreed) disagreed.push({ terminal_no: s.terminal_no, settled_at: s.settled_at, branch_name: known ? byId.get(p.lw_branch).branch_name || byId.get(p.lw_branch).name_en : null, machine_h: s.m_net_h, bank_h: s.b_net_h });
    if (!known) continue;
    const r = row(p.lw_branch, s.business_date);
    r.bank_h += s.b_net_h; r.settlements++;
    let m = r.machines.find((x) => x.terminal_no === s.terminal_no);
    if (!m) r.machines.push(m = { terminal_no: s.terminal_no, provider: s.provider, bank_h: 0, times: [], payments: 0 });
    m.bank_h += s.b_net_h;
    if (s.provider === 'HALA') m.payments += s.b_sales_n; else m.times.push(s.settled_at.slice(11, 16));
  }
  // only shifts the files hold: a shift closed after the last settlement is not missing, it is not in a file yet. A branch with
  // machines of both providers needs both files; with only one of them the day is shown as waiting for the other.
  const ranges = covered(db), owner = new Map(terminals(db).map((t) => [t.terminal_no, t.provider]));
  const providersAt = (b, day) => {
    const set = new Set();
    for (const [t, l] of pl) if (owner.has(t) && placeOn(l, day)?.lw_branch === b) set.add(owner.get(t));
    return set.size ? [...set] : ['ANB'];
  };
  for (const c of db.prepare('SELECT lw_branch, business_date, closed_at, tenders FROM lw_closings WHERE sales_h IS NOT NULL AND business_date BETWEEN ? AND ?').all(from, to)) {
    if (!byId.has(c.lw_branch) || (lw && c.lw_branch !== lw)) continue;
    const at = String(c.closed_at || '').slice(0, 16).replace('T', ' ');
    const need = providersAt(c.lw_branch, c.business_date), gone = need.filter((p) => !inFiles(ranges, p, c.business_date, at));
    if (gone.length === need.length) continue;
    const r = row(c.lw_branch, c.business_date);
    r.closings++;
    for (const p of gone) if (!r.waiting.includes(p)) r.waiting.push(p);
    for (const t of JSON.parse(c.tenders || '[]')) if (isMachine(t.kind, t.name)) r.cashier_h += t.amount_h;
  }
  if (sales) for (const d of db.prepare('SELECT lw_branch, business_date, payments FROM lw_days WHERE payments IS NOT NULL AND business_date BETWEEN ? AND ?').all(from, to)) {
    const r = rows.get(`${d.lw_branch}|${d.business_date}`);
    if (r) r.orders_h = JSON.parse(d.payments).reduce((s, p) => s + (isMachine(p.kind === 'card' ? 'CARD' : p.kind, p.name) ? p.amount_h : 0), 0);
  }
  const list = [...rows.values()].filter((r) => r.bank_h || r.cashier_h || r.settlements).map((r) => {
    const diff_h = r.bank_h - r.cashier_h;
    // a day without closings here cannot be compared: it is not a difference
    const state = !r.closings ? 'NO_CLOSING' : r.waiting.length ? 'WAITING' : Math.abs(diff_h) <= SAME_H ? 'SAME' : !r.settlements ? 'NO_BANK' : diff_h < 0 ? 'LESS' : 'MORE';
    return { ...r, diff_h: r.closings ? diff_h : null, state };
  }).sort((a, b) => b.business_date.localeCompare(a.business_date) || a.branch_name.localeCompare(b.branch_name));
  const blank = () => ({ days: 0, same: 0, bank_h: 0, cashier_h: 0, diff_h: 0, no_closing: 0, waiting: 0 });
  const add = (t, r) => { if (r.state === 'NO_CLOSING') { t.no_closing++; return; } if (r.state === 'WAITING') { t.waiting++; return; } t.days++; if (r.state === 'SAME') t.same++; t.bank_h += r.bank_h; t.cashier_h += r.cashier_h; t.diff_h += r.diff_h; };
  const totals = blank(), per = new Map(), days = new Map();
  for (const r of list) {
    add(totals, r);
    if (!per.has(r.lw_branch)) per.set(r.lw_branch, { lw_branch: r.lw_branch, branch_name: r.branch_name, ...blank() });
    add(per.get(r.lw_branch), r);
    if (!days.has(r.business_date)) days.set(r.business_date, { date: r.business_date, branches: 0, low: 0, ...blank() });
    const d = days.get(r.business_date);
    add(d, r);
    if (r.cashier_h > 0 && r.state !== 'WAITING') { d.branches++; if (r.bank_h < r.cashier_h / 2) d.low++; }
  }
  // most branches far below the cashiers on one day: the settlements are missing from the bank's file, not from a branch
  const missing_days = [...days.values()].filter((d) => d.branches >= 3 && d.low > d.branches / 2).map((d) => ({ date: d.date, bank_h: d.bank_h, cashier_h: d.cashier_h }));
  return { from, to, branch: lw, all_branches, files: ranges, rows: list, totals, branches: [...per.values()].sort((a, b) => a.diff_h - b.diff_h), missing_days,
    unplaced: [...unplaced.values()], disagreed, imports, can: { sales } };
}

module.exports = { importReport, machineList, saveMachines, compare, internal: { isMachine, readReport, readHala, beforeFee, SUGGESTED, UNUSED, suggestedPlace, places, placeOn, branchList } };
