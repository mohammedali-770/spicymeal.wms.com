'use strict';
// Sales Intelligence: the one-time import of the verified LazyWait order archive (spicymeal-intelligence history/orders).
//
// Each monthly file is checked against MANIFEST.json before anything is written: file SHA-256, rows, exact sum of `total`, rows and
// sums per status, and the order-independent row hash (sum of SHA-256 of each row's fields joined by U+001F, mod 2^256). A file that
// does not match stops the import. Orders are upserted on order_ref, so running it again changes nothing.
// Customer names and phones are not in the archive (only customer_key). Cashier names are; they are kept for CFO and Admin.

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const S = require('./lwstore');

const COLUMNS = ['order_ref', 'order_id', 'order_number', 'branch_id', 'created_utc', 'local_ts', 'local_hour', 'weekday', 'biz_date', 'source',
  'channel_group', 'channel', 'order_type_raw', 'order_type_class', 'driver_name', 'status', 'total', 'tax', 'discount_ex_vat', 'delivery_fee',
  'other_taxes', 'cashier', 'terminal_id', 'customer_key', 'has_customer_name', 'pay_classes', 'pay_methods', 'o2p_min'];

/** RFC 4180 CSV (as Python's csv module writes it) → array of rows (arrays of strings). */
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', i = 0, quoted = false;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i += 2; continue; } quoted = false; i++; continue; }
      field += c; i++; continue;
    }
    if (c === '"') { quoted = true; i++; continue; }
    if (c === ',') { row.push(field); field = ''; i++; continue; }
    if (c === '\r' && text[i + 1] === '\n') { i++; continue; }
    if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
    field += c; i++;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const M256 = 1n << 256n;
const rowHash = (fields) => BigInt(`0x${crypto.createHash('sha256').update(fields.join('\x1f'), 'utf8').digest('hex')}`);

/** Python Decimal(str) sum as exact cents-or-finer → compare with the manifest's decimal string. */
function sameDecimal(units, scale, manifestStr) { return S.toUnits(manifestStr, scale) === units; }

function readPiece(dir, entry) {
  const file = path.join(dir, entry.file);
  const raw = fs.readFileSync(file);
  const sha = crypto.createHash('sha256').update(raw).digest('hex');
  if (sha !== entry.sha256) throw new Error(`${entry.file}: file checksum differs from MANIFEST.json`);
  const rows = parseCsv(zlib.gunzipSync(raw).toString('utf8'));
  const header = rows.shift();
  if (header.join(',') !== COLUMNS.join(',')) throw new Error(`${entry.file}: columns differ from the expected archive columns`);
  let hash = 0n, totalH = 0;
  const byStatus = {};
  const refs = new Set();
  for (const r of rows) {
    if (r.length !== COLUMNS.length) throw new Error(`${entry.file}: a row has ${r.length} fields`);
    hash = (hash + rowHash(r)) % M256;
    const t = S.toH(r[16]);
    totalH += t;
    const s = (byStatus[r[15]] ||= { rows: 0, h: 0 });
    s.rows++; s.h += t;
    refs.add(r[0]);
  }
  const problems = [];
  if (rows.length !== entry.rows) problems.push(`rows ${rows.length} ≠ ${entry.rows}`);
  if (refs.size !== entry.unique_order_refs) problems.push('order_ref not unique');
  if (!sameDecimal(totalH, 2, entry.total)) problems.push('total differs');
  if (hash.toString(16).padStart(64, '0') !== entry.row_hash) problems.push('row hash differs');
  for (const [st, v] of Object.entries(entry.by_status || {})) {
    const got = byStatus[st] || { rows: 0, h: 0 };
    if (got.rows !== v.rows || !sameDecimal(got.h, 2, v.total)) problems.push(`status ${st} differs`);
  }
  if (problems.length) throw new Error(`${entry.file}: ${problems.join('; ')}`);
  return rows;
}

/** Archive row → lw_orders row + payment lines. Business day is recomputed with the ERP's cut-off for the branch. */
function toOrder(r, cutoffOf) {
  const o = Object.fromEntries(COLUMNS.map((c, i) => [c, r[i]]));
  const lp = S.localParts(o.created_utc);
  if (lp.local_ts !== o.local_ts) throw new Error(`${o.order_ref}: local time does not follow from created_utc`);
  const pays = JSON.parse(o.pay_methods || '[]').map(([method, amount, cls]) => ({ method, amount_h: S.toH(amount), pay_class: cls }));
  const row = {
    order_ref: o.order_ref, lw_branch: o.branch_id, order_id: o.order_id || null, order_number: o.order_number || null,
    created_utc: o.created_utc, ...lp, biz_date: S.bizDate(lp.local_ts, cutoffOf(o.branch_id)),
    source: o.source || null, channel_group: o.channel_group, channel: o.channel,
    order_type_raw: o.order_type_raw, order_type_class: o.order_type_class, driver_name: o.driver_name === '' ? null : o.driver_name,
    status: o.status, lw_status: null, fulfillment_status: null,
    total_h: S.toH(o.total), tax_n: S.toN(o.tax), discount_p: S.toP(o.discount_ex_vat),
    subtotal_h: null, tip_h: null, delivery_fee_h: S.toH(o.delivery_fee), other_taxes_h: S.toH(o.other_taxes),
    cashier: o.cashier === '' ? null : o.cashier, terminal_id: o.terminal_id || null,
    customer_key: o.customer_key || null, has_customer_name: o.has_customer_name === 'True' ? 1 : o.has_customer_name === 'False' ? 0 : null,
    staff_present: null, o2p_min: o.o2p_min === '' ? null : Number(o.o2p_min), origin: 'ARCHIVE', detail_at: null,
  };
  if (S.toUnits(o.total, 4) % 100 !== 0) throw new Error(`${o.order_ref}: total has more than 2 decimals`);
  return { row, pays, archiveBiz: o.biz_date };
}

/** Branch master from the archive's data/branches.json (only ids, names, name history, city; nothing else is read). */
function importBranches(db, branchesJson, now) {
  const list = JSON.parse(fs.readFileSync(branchesJson, 'utf8'));
  for (const b of list) {
    if (!b || !b.branch_id) continue;
    S.touchBranch(db, b.branch_id, b.name_lan_p || '', b.name_lan_s || '', now);
    if (b.city) db.prepare('UPDATE lw_branches SET city = ? WHERE lw_id = ?').run(String(b.city).slice(0, 80), b.branch_id);
    for (const h of b.name_history || []) {
      if (!h || !h.seen) continue;
      db.prepare(`INSERT INTO lw_branch_names (lw_id, name_en, name_ar, first_seen, last_seen) VALUES (?,?,?,?,?)
                  ON CONFLICT(lw_id, name_en, name_ar) DO UPDATE SET first_seen = min(lw_branch_names.first_seen, excluded.first_seen), last_seen = max(lw_branch_names.last_seen, excluded.last_seen)`)
        .run(b.branch_id, h.name_lan_p || '', h.name_lan_s || '', h.seen, h.seen);
    }
  }
  if (list.some((b) => b.branch_id === '3zyPEoR9OsbZylNfMfnl')) db.prepare("UPDATE lw_branches SET ignored = 1 WHERE lw_id = '3zyPEoR9OsbZylNfMfnl' AND name_en = '###'").run();
}

/**
 * Import the archive. dir = history/orders (MANIFEST.json + orders_*.csv.gz). Returns a report; throws before writing a file that fails its checks.
 * onFile(progress) is called after each file.
 */
function importArchive(db, dir, { branchesJson = null, onFile = () => {}, nowMs = Date.now() } = {}) {
  const now = new Date(nowMs).toISOString();
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'MANIFEST.json'), 'utf8'));
  if (manifest.all_checks_passed !== true) throw new Error('MANIFEST.json says its own checks did not pass');
  const run = db.prepare("INSERT INTO lw_sync_runs (kind, started_at, status, note) VALUES ('ARCHIVE', ?, 'RUNNING', ?)").run(now, dir.slice(-120)).lastInsertRowid;
  if (branchesJson) importBranches(db, branchesJson, now);
  const w = S.writer(db);
  let total = 0, bizMismatch = 0;
  try {
    for (const entry of manifest.files) {
      const rows = readPiece(dir, entry);
      // every branch seen gets a row (default cut-off 04:00) before business days are computed
      for (const b of new Set(rows.map((r) => r[3]))) if (!db.prepare('SELECT 1 FROM lw_branches WHERE lw_id = ?').get(b)) S.touchBranch(db, b, '', '', now);
      const cutoffOf = S.cutoffs(db);
      db.exec('BEGIN');
      try {
        for (const r of rows) {
          const { row, pays, archiveBiz } = toOrder(r, cutoffOf);
          if (S.bizDate(row.local_ts, S.ARCHIVE_CUTOFF(row.lw_branch)) !== archiveBiz) bizMismatch++;
          w.write(row, pays, undefined, now);
        }
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      total += rows.length;
      onFile({ file: entry.file, rows: rows.length, total });
    }
    S.rebuildDaily(db);
    db.prepare("UPDATE lw_sync_runs SET status = 'OK', finished_at = ?, orders = ?, date_from = ?, date_to = ? WHERE id = ?")
      .run(new Date().toISOString(), total, manifest.archived.first_business_day, manifest.archived.last_business_day, run);
  } catch (e) {
    db.prepare("UPDATE lw_sync_runs SET status = 'FAILED', finished_at = ?, orders = ?, note = ? WHERE id = ?").run(new Date().toISOString(), total, String(e.message).slice(0, 300), run);
    throw e;
  }
  return { rows: total, files: manifest.files.length, biz_date_mismatch_vs_archive_cutoff: bizMismatch };
}

module.exports = { COLUMNS, parseCsv, rowHash, readPiece, toOrder, importArchive, importBranches };
