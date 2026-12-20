#!/usr/bin/env node
'use strict';
// Adds the payment, order-source and order-type split to a LazyWait sales file ("spicymeal.lazywait.v1", see src/sales.js),
// and checks it before it is brought in. Used by the daily collection from LazyWait.
//
//   node scripts/lazywait-file.js <file.json> --date <YYYY-MM-DD> --pay <pay.json> --channels <channels.json> [--total-gross <SAR>] [--out <out.json>]
//
//   pay.json:      { "<branch id>": [[method, kind, amount, orders], …] }                       (LazyWait payment mix of that day)
//   channels.json: { "<branch id>": { "s": [[source, orders, gross, net], …], "t": [[order type, orders, gross, net], …] } }
//   items.json:    { "<branch id>": [[name, units, net sales, refunded units], …] }               (LazyWait top items of that day, --items)
//   --total-gross: gross sales of all branches that day as LazyWait shows it, to check that no branch is missing.
// Gross that is not net plus VAT is only a warning: on Locate orders LazyWait counts part of the gross as neither (see FEATURES.md).
// Every check that fails is listed and nothing is written (exit code 1).
const fs = require('node:fs');

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[++i];
    else out._.push(argv[i]);
  }
  return out;
}
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const near = (a, b) => Math.abs(a - b) < 0.015;
const r2 = (n) => Math.round(n * 100) / 100;

function addDetail(file, date, pay, ch, items) {
  const problems = [];
  const days = file.days.filter((d) => d.date === date);
  if (!days.length) problems.push(`no days in the file for ${date}`);
  for (const d of days) {
    const p = pay?.[d.branch_id], c = ch?.[d.branch_id];
    if (!d.gross_sales) { if (p || c) problems.push(`${date} ${d.branch_id}: detail for a day with no sales`); continue; }
    if (pay && !p) problems.push(`${date} ${d.branch_id}: no payment mix`);
    if (ch && !c) problems.push(`${date} ${d.branch_id}: no order sources / types`);
    if (p) {
      d.payments = p.filter((x) => x[2]).map(([method, kind, amount, orders]) => ({ method, kind, amount, orders }));
      const s = r2(d.payments.reduce((t, x) => t + x.amount, 0));
      if (!near(s, d.gross_sales)) problems.push(`${date} ${d.branch_id}: payments add up to ${s}, gross sales are ${d.gross_sales}`);
    }
    if (c) {
      d.sources = c.s.filter((x) => x[1] || x[2]).map(([source, orders, gross, net]) => ({ source, orders, gross_sales: gross, net_sales: net }));
      d.order_types = c.t.filter((x) => x[1] || x[2]).map(([order_type, orders, gross, net]) => ({ order_type, orders, gross_sales: gross, net_sales: net }));
      for (const [k, list] of [['sources', d.sources], ['order types', d.order_types]]) {
        const s = r2(list.reduce((t, x) => t + x.gross_sales, 0));
        if (!near(s, d.gross_sales)) problems.push(`${date} ${d.branch_id}: ${k} add up to ${s}, gross sales are ${d.gross_sales}`);
      }
    }
  }
  if (items) for (const d of days) {
    const it = items[d.branch_id];
    if (!it) { if (d.gross_sales) problems.push(`${date} ${d.branch_id}: no menu items`); continue; }
    d.items = it.map(([name, units, net, refunded]) => ({ name, units, net_sales: net, refunded_units: refunded || 0 }));
    const s = r2(d.items.reduce((t, x) => t + x.net_sales, 0));
    if (s > d.net_sales + 0.05) problems.push(`${date} ${d.branch_id}: menu items add up to ${s}, more than net sales ${d.net_sales}`);
  }
  for (const id of new Set([...Object.keys(pay || {}), ...Object.keys(ch || {}), ...Object.keys(items || {})])) if (!days.some((d) => d.branch_id === id)) problems.push(`${date} ${id}: detail for a branch that has no day in the file`);
  return problems;
}

function checkFile(file, totalGross, date, warnings = []) {
  const problems = [];
  if (file.format !== 'spicymeal.lazywait.v1') problems.push('not a spicymeal.lazywait.v1 file');
  const ids = new Set((file.branches || []).map((b) => b.id));
  for (const d of file.days || []) {
    if (!ids.has(d.branch_id)) problems.push(`day ${d.date}: branch ${d.branch_id} is not in the branch list`);
    if (!near(r2(d.net_sales + d.vat), d.gross_sales) && Math.abs(d.gross_sales - d.net_sales - d.vat) > 50) warnings.push(`day ${d.date} ${d.branch_id}: gross ${d.gross_sales} is far from net ${d.net_sales} + VAT ${d.vat}`);
  }
  for (const c of file.closings || []) if (!ids.has(c.branch_id)) problems.push(`closing ${c.closing_id}: branch ${c.branch_id} is not in the branch list`);
  if (totalGross != null) {
    const s = r2(file.days.filter((d) => d.date === date).reduce((t, d) => t + d.gross_sales, 0));
    if (Math.abs(s - totalGross) > 0.05) problems.push(`${date}: branches add up to ${s}, LazyWait's total for all branches is ${totalGross}`);
  }
  return problems;
}

if (require.main === module) {
  const a = args(process.argv.slice(2));
  if (!a._[0] || !a.date) { console.error('usage: lazywait-file.js <file.json> --date YYYY-MM-DD [--pay pay.json] [--channels channels.json] [--items items.json] [--total-gross N] [--out out.json]'); process.exit(2); }
  const file = read(a._[0]);
  const warnings = [];
  const problems = [...((a.pay || a.channels || a.items) ? addDetail(file, a.date, a.pay ? read(a.pay) : null, a.channels ? read(a.channels) : null, a.items ? read(a.items) : null) : []),
    ...checkFile(file, a['total-gross'] != null ? Number(a['total-gross']) : null, a.date, warnings)];
  for (const w of warnings.filter((x) => x.startsWith(`day ${a.date}`))) console.warn(`note: ${w}`);
  if (problems.length) { console.error(`${problems.length} problem(s):\n- ${problems.join('\n- ')}`); process.exit(1); }
  fs.writeFileSync(a.out || a._[0], JSON.stringify(file, null, 1));
  const days = file.days.filter((d) => d.date === a.date);
  console.log(`ok: ${a.date}, ${days.length} branch day(s), gross ${r2(days.reduce((t, d) => t + d.gross_sales, 0))} SAR, ${days.filter((d) => d.payments).length} with payment detail`);
}

module.exports = { addDetail, checkFile };
