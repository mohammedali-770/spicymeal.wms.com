'use strict';
/* SpicyMeal ERP — Sales Intelligence: sales, branches, products, discounts, delivery, customers, orders, payments, alerts
   and data quality, read from the shared LazyWait orders store (lw_orders and its daily summary). CFO, administrator and accountants.
   Rules kept here (DASHBOARD_SPEC §7 defects fixed, not copied):
   - every figure comes from the server; a day, branch or product with no data shows as missing (—), never as zero;
   - the last day of every preset is the last COMPLETE business day (04:00 to 04:00 Riyadh), and a lag in LazyWait data is shown;
   - partial first or last weeks and months are marked, and their growth is marked too;
   - driver names, order types, payment names and cashier names are shown exactly as recorded (spaces marked, never merged);
   - customers are counted by key only: no name or phone number reaches this screen;
   - alerts state facts and clearly labelled possible explanations; they never point at a person.
   CSV files: UTF-8 with a BOM, headers in the screen's language, raw numbers (SAR with 2 decimals, rates as fractions),
   and the period in every file name. "Print / A4" prints the section on screen, with its own heading. */

const SI_TABS = [['overview', 'Overview'], ['sales', 'Sales'], ['branches', 'Branches'], ['products', 'Products'], ['menu_profit', 'Menu profit'], ['discounts', 'Discounts'], ['losses', 'Losses'], ['delivery', 'Delivery'],
  ['customers', 'Customers'], ['orders', 'Orders'], ['payments', 'Payments'], ['alerts', 'Alerts'], ['quality', 'Data quality']];
const SI_PRESETS = [['p_last_day', 'Last complete day'], ['p_7', 'Last 7 days'], ['p_30', 'Last 30 days'], ['p_mtd', 'Month to date'], ['p_last_month', 'Last month'],
  ['p_90', 'Last 90 days'], ['p_ytd', 'Year to date'], ['p_12m', 'Last 12 months'], ['p_all', 'All history'], ['p_custom', 'Custom dates']];
const SI_CMP = [['c_prev', 'The period before'], ['c_yoy', 'Same days last year'], ['c_none', 'No comparison']];
const SI_GRAN = [['day', 'Day'], ['week', 'Week'], ['month', 'Month']];
const SI_GRAN_TABS = ['sales', 'discounts', 'losses', 'orders'];
const SI_KEEP = ['preset', 'from', 'to', 'compare', 'gran', 'branches'];
const SI_WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
let siMeta = null;
const siTables = new Map();

// ───────────────────────── formatting ─────────────────────────
const siFmt = (v, d = 0) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
const siS = (t, cls = '') => (t == null ? '<span class="muted">—</span>' : `<span data-noi18n${cls ? ` class="${cls}"` : ''}>${t}</span>`);
const siSarT = (h) => (h == null ? null : siFmt(h / 100, Math.abs(h) >= 100000 ? 0 : 2));
const siSar = (h) => siS(siSarT(h), h < 0 ? 'neg' : '');
const siN = (v) => siS(siFmt(v));
const siP = (x) => siS(x == null ? null : `${siFmt(x * 100, 1)}%`);
const siMin = (v) => siS(siFmt(v, 1));
const siLoc = () => (LANG === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB');
const siDay = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(siLoc(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');
const siDayS = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString(siLoc(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
const siD = (d) => siS(d ? esc(siDay(d)) : null);
const siRange = (a, b) => (a === b ? siDay(a) : `${siDay(a)} – ${siDay(b)}`);
const siCut = () => `Business day ends at ${String(siMeta?.branches?.[0]?.cutoff_hour ?? 4).padStart(2, '0')}:00`;
/** Leading, trailing and doubled inner spaces shown, never trimmed: ␣ at the ends, ⎵ inside. */
function siWs(s) {
  const m = String(s ?? '').match(/^(\s*)([\s\S]*?)(\s*)$/);
  const mk = (n, ch) => (n ? `<mark class="si-ws">${ch.repeat(n)}</mark>` : '');
  return `<span data-noi18n dir="auto" class="si-name">${mk(m[1].length, '␣')}${esc(m[2]).replace(/ {2,}/g, (x) => mk(x.length, '⎵'))}${mk(m[3].length, '␣')}</span>`;
}
const siBr = (id) => siMeta?.branches?.find((b) => b.lw_id === id);
const siBName = (id) => { const b = siBr(id); return (LANG === 'ar' && b?.name_ar) || b?.name_en || id; };
function siB(id) {
  const b = siBr(id), prev = b?.previous_names || [];
  return `<span data-noi18n>${esc(siBName(id))}</span>${prev.length ? ` <span class="badge" title="${esc(prev.map((p) => [p.name_en, p.name_ar].filter(Boolean).join(' / ')).join('; '))}">Renamed</span>` : ''}`;
}
/** A change against the comparison: a % of the earlier figure, or points (pp) for rates. invert = a rise is bad. */
function siDelta(cur, prev, { pp = false, invert = false } = {}) {
  if (cur == null || prev == null) return '';
  const d = pp ? (cur - prev) * 100 : prev ? (cur - prev) / Math.abs(prev) * 100 : null;
  if (d == null || !Number.isFinite(d)) return '';
  const flat = Math.abs(d) < 0.05;
  const cls = flat ? 'muted' : (d > 0) !== invert ? 'pos' : 'neg';
  return `<span data-noi18n dir="ltr" class="${cls}">${d > 0 ? '+' : ''}${siFmt(d, 1)}${pp ? ' pp' : '%'}</span>`;
}

// ───────────────────────── tables and CSV ─────────────────────────
const SI_FMT = { sar: siSar, n: siN, pct: siP, min: siMin, date: siD, branch: siB, name: siWs, text: (v) => (v == null || v === '' ? siS(null) : `<span data-noi18n dir="auto">${esc(v)}</span>`), label: (v) => esc(v ?? '') };
function siCsvVal(c, r) {
  const v = c.v ? c.v(r) : r[c.k];
  if (c.csv) return c.csv(r);
  if (v == null) return '';
  if (c.t === 'sar') return (v / 100).toFixed(2);
  if (c.t === 'pct') return +Number(v).toFixed(6);
  if (c.t === 'branch') return siBName(v);
  if (c.t === 'min') return +Number(v).toFixed(1);
  return v;
}
/** cols: [{k, l, t, v?(row), f?(row) html, csv?(row)}]. opts: {name (CSV file stem), foot (row), open(row) on click, empty}.
    Sorting, find, paging and the Excel export come from the shared table tool (tables.js); the CSV here is the spec's raw file. */
function siTable(id, cols, rows, opts = {}) {
  siTables.set(id, { cols, rows, opts });
  const csv = opts.name ? `<button class="btn small no-print" type="button" data-si-csv="${id}">Download CSV</button>` : '';
  return `<div class="si-tbl" id="${id}"><div class="row si-tbl-h">${opts.title ? `<h3>${opts.title}</h3>` : ''}<div class="grow"></div>${csv}</div>
    <div class="tbl-wrap"><table class="t"${opts.nosort ? ' data-nosort' : ''}><thead><tr>${cols.map((c, i) => `<th class="${c.t && !['text', 'name', 'branch', 'label', 'date'].includes(c.t) ? 'num' : ''}">${c.l}</th>`).join('')}</tr></thead>
    <tbody>${siRows(id)}</tbody>${opts.foot ? `<tfoot><tr>${cols.map((c, i) => `<td class="${c.t && !['text', 'name', 'branch', 'label', 'date'].includes(c.t) ? 'num' : ''}">${i === 0 ? '<b>Total</b>' : siCell(c, opts.foot, true)}</td>`).join('')}</tr></tfoot>` : ''}</table></div></div>`;
}
function siCell(c, r, foot) {
  if (c.f) return c.f(r, foot);
  const v = c.v ? c.v(r) : r[c.k];
  return foot && v === undefined ? '' : (SI_FMT[c.t] || SI_FMT.text)(v);
}
function siRows(id) {
  const T = siTables.get(id);
  if (!T.rows.length) return `<tr><td colspan="${T.cols.length}" class="muted">${T.opts.empty || 'No data for this period.'}</td></tr>`;
  return T.rows.map((_, i) => i).map((i) => `<tr${T.opts.open ? ` class="click" tabindex="0" data-si-row="${i}"` : ''}>${T.cols.map((c) => `<td class="${c.t && !['text', 'name', 'branch', 'label', 'date'].includes(c.t) ? 'num' : ''}">${siCell(c, T.rows[i])}</td>`).join('')}</tr>`).join('');
}
function siCsv(id) {
  const T = siTables.get(id), p = siState.period;
  // a text that starts like a formula gets an apostrophe, so a spreadsheet shows it instead of running it
  const q = (v) => { const s = typeof v === 'string' && /^\s*[=+\-@\t\r]/.test(v) && !/^\s*[+-]?[\d.,]+%?$/.test(v) ? `'${v}` : String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const cols = [...T.cols, ...(T.opts.csv || [])];   // opts.csv: columns only the file has
  const lines = [cols.map((c) => q(tr(c.l.replace(/<[^>]+>/g, '')))).join(','), ...T.rows.map((r) => cols.map((c) => q(siCsvVal(c, r))).join(','))];
  const stem = `${T.opts.name}${p ? `_${p.from}_${p.to}` : ''}`.replace(/[^A-Za-z0-9_.-]+/g, '_');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = `${stem}.csv`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function siWireTables(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-si-csv]');
    if (b) return siCsv(b.dataset.siCsv);
    const tr0 = e.target.closest('tr[data-si-row]');
    if (tr0) { const T = siTables.get(tr0.closest('.si-tbl').id); T.opts.open(T.rows[Number(tr0.dataset.siRow)]); }
  });
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const tr0 = e.target.closest('tr[data-si-row]');
    if (tr0) tr0.click();
  });
}

// ───────────────────────── small pieces ─────────────────────────
const siTile = (label, value, sub = '', hot = false, def = '') => `<div class="card tile${hot ? ' hot' : ''}"${def ? ` title="${esc(tr(def))}"` : ''}><div class="v">${value}</div><div class="l">${label}</div>${sub ? `<div class="delta">${sub}</div>` : ''}</div>`;
const siVs = (k, key, fmt, opts) => (k.prev ? `${siDelta(k.cur[key], k.prev[key], opts)} <span>vs</span> ${fmt(k.prev[key])}` : '');
function siKpis(k) {
  const c = k.cur;
  return `<div class="tiles si-tiles">
    ${siTile('Net sales (SAR)', siSar(c.net_h), siVs(k, 'net_h', siSar), false, 'Paid orders, less refunds and void reversals, VAT included.')}
    ${siTile('Paid orders', siN(c.paid_n), siVs(k, 'paid_n', siN))}
    ${siTile('Average order value', siSar(c.aov_h), siVs(k, 'aov_h', siSar), false, 'Gross sales of paid orders divided by paid orders.')}
    ${siTile('Discount rate', siP(c.disc_rate), siVs(k, 'disc_rate', siP, { pp: true, invert: true }), false, 'Discounts including VAT over gross sales before discount.')}
    ${siTile('Refunds (SAR)', siSar(c.refunds_h == null ? null : Math.abs(c.refunds_h)), k.prev ? `${siDelta(Math.abs(c.refunds_h), Math.abs(k.prev.refunds_h), { invert: true })} <span>vs</span> ${siSar(Math.abs(k.prev.refunds_h))}` : `${siN(c.refund_records)} <span>records</span>`)}
    ${siTile('Cancellation rate', siP(c.cancel_rate), siVs(k, 'cancel_rate', siP, { pp: true, invert: true }), false, 'Cancelled orders over paid plus cancelled orders.')}
    ${siTile('Delivery apps share', siP(c.apps_share), siVs(k, 'apps_share', siP, { pp: true }), false, 'Gross sales from delivery apps over all gross sales.')}
    ${siTile('Net sales ex VAT (SAR)', siSar(c.net_ex_vat_h), siVs(k, 'net_ex_vat_h', siSar))}</div>`;
}
/** A heat table: rows × columns, a cell's colour follows its value against the largest one. */
function siHeat(rows, cols, val, fmt, { max, title = '', rowHead = '' } = {}) {
  let m = max;
  if (m == null) { m = 0; rows.forEach((_, ri) => cols.forEach((__, ci) => { const v = val(ri, ci); if (v != null && v > m) m = v; })); }
  return `<div class="tbl-wrap"><table class="t si-heat" data-nosort data-nocards>${title ? `<caption>${title}</caption>` : ''}<thead><tr><th>${rowHead}</th>${cols.map((c) => `<th class="num">${c}</th>`).join('')}</tr></thead><tbody>
    ${rows.map((r, ri) => `<tr><th>${r}</th>${cols.map((_, ci) => { const v = val(ri, ci); return v == null ? '<td class="num muted">—</td>' : `<td class="num" style="--a:${m ? Math.min(1, v / m).toFixed(3) : 0}">${fmt(v)}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const siCard = (title, body, sub = '', actions = '') => `<div class="card si-card"><div class="card-h"><div><h2>${title}</h2>${sub ? `<div class="sub muted">${sub}</div>` : ''}</div>${actions}</div><div class="card-b">${body}</div></div>`;
const siBucketLabel = (b, gran) => (gran === 'month' ? vizMonth(b.key, true) : gran === 'week' ? { short: siDayS(b.from), full: `${tr('Week of')} ${siDay(b.from)}` } : { short: b.key.slice(8), full: siDay(b.key) });
/** A trend: the period as columns, the comparison as a line matched by position. */
// A sales day tag (set in the calendar by the administrator or marketing): the kind of day, and the name it was given when that says more.
const siTagName = (x) => (x.name && x.name.trim().toLowerCase() !== (DAY_TAG[x.kind] || '').toLowerCase() ? x.name : '');
const siTagText = (x) => `${tr(DAY_TAG[x.kind] || 'Other')}${siTagName(x) ? ` (${siTagName(x)})` : ''}${x.branch ? ` · ${siBName(x.branch)}` : ''}`;
const siTagBadge = (x) => ` <span class="badge" title="${esc(tr('Sales day tag'))}"><span>${DAY_TAG[x.kind] || 'Other'}</span>${siTagName(x) ? ` <span data-noi18n>(${esc(siTagName(x))})</span>` : ''}${x.branch ? ` <span data-noi18n>· ${esc(siBName(x.branch))}</span>` : ''}</span>`;
function siTrend(host, P, cur, prev, { key = 'net_h', name = 'Net sales', label = 'Trend', fmt, money = true, dayHref } = {}) {
  if (!host || !cur.length) return;
  const gran = cur.length > 1 && cur[0].from !== cur[0].to ? (cur[0].key.length === 7 ? 'month' : 'week') : 'day';
  const conv = (v) => (v == null ? null : money ? v / 100 : v);
  vizColumns(host, {
    label, fmt,
    cats: cur.map((b) => { const t = siBucketLabel(b, gran); return { label: t.full, short: t.short, href: dayHref && gran === 'day' ? dayHref(b.key) : undefined, notes: [...(b.partial ? [['Partial period', tr('Yes')]] : []), ...(b.tags || []).map((x) => ['Sales day tag', siTagText(x)])] }; }),
    bars: [{ name, values: cur.map((b) => conv(b[key])) }],
    line: prev ? { name: 'Comparison period', values: cur.map((_, i) => conv(prev[i]?.[key] ?? null)) } : undefined,
  });
}

// ───────────────────────── page state, filters, drawer ─────────────────────────
const siState = { q: {}, period: null };
const siHref = (q, extra = {}) => `#/sales-intel?${qs({ ...Object.fromEntries(SI_KEEP.map((k) => [k, q[k] || ''])), ...extra })}`;
function siFilters(q, P, tab) {
  const R = P.range, sel = new Set(P.branches || []);
  const list = (siMeta.branches || []).filter((b) => !b.ignored);
  return `<form class="card no-print filters" id="si-f">
    <label class="f">Period<select class="input" name="preset">${SI_PRESETS.map(([v, l]) => opt(v, l, P.preset)).join('')}</select></label>
    <label class="f">From<input class="input" type="date" name="from" value="${esc(P.from)}" min="${esc(R.data_from || '')}" max="${esc(R.last_complete_biz_date || '')}"></label>
    <label class="f">To<input class="input" type="date" name="to" value="${esc(P.to)}" min="${esc(R.data_from || '')}" max="${esc(R.last_complete_biz_date || '')}"></label>
    <label class="f">Compare with<select class="input" name="compare">${SI_CMP.map(([v, l]) => opt(v, l, P.compare)).join('')}</select></label>
    ${SI_GRAN_TABS.includes(tab) ? `<label class="f">Group by<select class="input" name="gran">${SI_GRAN.map(([v, l]) => opt(v, l, P.gran)).join('')}</select></label>` : ''}
    <div class="f si-bf"><span>Branches</span><details class="si-bsel"><summary class="input">${sel.size ? `<span data-noi18n>${sel.size}</span> <span>branches</span>` : '<span>All branches</span>'}</summary>
      <div class="si-bsel-list"><label class="si-chk"><input type="checkbox" data-si-all ${sel.size ? '' : 'checked'}> <span>All branches</span></label>
      ${list.map((b) => `<label class="si-chk"><input type="checkbox" name="b" value="${esc(b.lw_id)}" ${sel.has(b.lw_id) ? 'checked' : ''}> ${siB(b.lw_id)}</label>`).join('')}</div></details></div>
  <button class="btn primary">Show</button></form>`;
}
function siPeriodNote(P) {
  const R = P.range;
  const lag = R.lagging ? `<div class="note warn"><span>LazyWait data reaches only</span> ${siD(R.last_complete_biz_date)}<span>. The days after it are missing, not zero.</span></div>` : '';
  const cuts = new Set((siMeta.branches || []).filter((b) => !b.ignored).map((b) => b.cutoff_hour));
  return `<div class="si-period muted"><span>Period:</span> <b data-noi18n>${esc(siRange(P.from, P.to))}</b> (<span data-noi18n>${P.days}</span> <span>days</span>)
    ${P.cmp ? ` · <span>compared with</span> <span data-noi18n>${esc(siRange(P.cmp.from, P.cmp.to))}</span>` : ''}
    · <span>${cuts.size > 1 ? 'Business day cut-off differs by branch' : siCut()}</span> · <span>Last complete business day:</span> ${siD(R.last_complete_biz_date)}
    ${P.branches ? ` · <span>Branches:</span> ${P.branches.map(siB).join(', ')}` : ''}</div>${lag}`;
}
function siWireFilters(main, tab) {
  const f = $('#si-f', main);
  if (!f) return;
  const all = $('[data-si-all]', f), boxes = [...f.querySelectorAll('input[name="b"]')];
  if (all) all.onchange = () => { if (all.checked) boxes.forEach((b) => { b.checked = false; }); };
  boxes.forEach((b) => { b.onchange = () => { if (all) all.checked = !boxes.some((x) => x.checked); }; });
  f.from.onchange = f.to.onchange = () => { f.preset.value = 'p_custom'; };
  f.onsubmit = (e) => {
    e.preventDefault();
    const custom = f.preset.value === 'p_custom';
    const q = { tab, preset: f.preset.value, from: custom ? f.from.value : '', to: custom ? f.to.value : '', compare: f.compare.value, gran: f.gran?.value || siState.q.gran || '',
      branches: boxes.filter((b) => b.checked).map((b) => b.value).join(',') };
    location.hash = `#/sales-intel?${qs(q)}`;
  };
}
function siDrawer(title, html) {
  document.querySelector('.si-drawer-bg')?.remove();
  const bg = document.createElement('div');
  bg.className = 'si-drawer-bg';
  bg.innerHTML = `<aside class="si-drawer" role="dialog" aria-modal="true"><div class="si-drawer-h"><h2>${title}</h2><button class="btn small" type="button" data-close>Close</button></div><div class="si-drawer-b">${html}</div></aside>`;
  const close = () => { bg.remove(); document.removeEventListener('keydown', esc0); };
  const esc0 = (e) => { if (e.key === 'Escape') close(); };
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', esc0);
  document.body.append(bg);
  siWireTables(bg);
  bg.querySelector('[data-close]').focus();
  return bg.querySelector('.si-drawer-b');
}
/** One branch's orders on one business day, with payments and the user who rang them up (staff names: CFO, Admin and accountants). */
async function siOrdersDrawer(branch, date, filter = {}, label = '') {
  const body = siDrawer(`<span>Orders</span> · ${siB(branch)} · ${siD(date)}${label ? ` · ${label}` : ''}`, '<div class="skel"></div>');
  try {
    const r = await GET('/api/si/day-orders?' + qs({ branch, date, ...filter }));
    const pays = (o) => o.payments.map((x) => `${x.method} ${(x.amount_h / 100).toFixed(2)}`).join(' + ');
    body.innerHTML = `<div class="tiles">${siTile('Records', siN(r.records))}${siTile('Paid orders', siN(r.paid))}${siTile('Gross sales (SAR)', siSar(r.gross_h))}</div>
      ${siTable('si-t-day', [
        { k: 'local_ts', l: 'Time', t: 'text', f: (o) => siS(esc(String(o.local_ts).slice(11, 16))) },
        { k: 'order_id', l: 'Invoice', t: 'text' },
        { k: 'status', l: 'Status', t: 'text', f: (o) => `<span class="badge ${o.status === 'PAID' ? 'b-DONE' : o.status === 'CANCELLED' ? 'b-REJECTED' : ''}" data-noi18n>${esc(o.status)}</span>` },
        { k: 'channel', l: 'Channel', t: 'label' },
        { k: 'order_type_raw', l: 'Order type (as recorded)', t: 'name' },
        { k: 'total_h', l: 'Total (SAR)', t: 'sar' },
        { k: 'disc_ex_h', l: 'Discount ex VAT (SAR)', t: 'sar' },
        { k: 'payments', l: 'Payments', t: 'text', v: pays, f: (o) => (o.payments.length ? o.payments.map((x) => `${siWs(x.method)} ${siSar(x.amount_h)}`).join(' + ') : siS(null)) },
        { k: 'cashier', l: 'User', t: 'name' },
        { k: 'o2p_min', l: 'Order to payment (min)', t: 'min' },
        { k: 'order_ref', l: 'LazyWait reference', t: 'text' },
      ], r.orders, { name: `orders_${siBr(branch)?.name_en || branch}_${date}`, empty: 'No orders recorded for this day.' })}`;
  } catch (e) { body.innerHTML = `<div class="note bad">${esc(e.message)}</div>`; }
}

// ───────────────────────── the screen ─────────────────────────
const SI_MAIL = { branches: 'sales-branches', losses: 'sales-losses' };   // the tabs the ERP can also send by email
async function SalesIntel(main, _p, q) {
  const tab = SI_TABS.some(([k]) => k === q.tab) ? q.tab : 'overview';
  siState.q = q;
  siTables.clear();
  siMeta = await GET('/api/si/meta');
  const tabs = `<div class="seg seg-scroll no-print">${SI_TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="${siHref(q, { tab: k })}">${l}</a>`).join('')}</div>`;
  const title = SI_TABS.find(([k]) => k === tab)[1];
  const top = head('Sales Intelligence', 'From LazyWait (read only). Figures per business day; missing data shows as —, never as zero.', (SI_MAIL[tab] ? mailButton(SI_MAIL[tab]) : '') + '<button class="btn" type="button" data-print>Print / A4</button>') + tabs;
  if (!siMeta.range?.data_to && tab !== 'quality') {
    main.innerHTML = top + `<div class="empty">No LazyWait orders yet. Bring in the archive or wait for the first sync (see Data quality).</div>`;
    return siWirePage(main, tab);
  }
  const fn = { overview: siOverview, sales: siSales, branches: siBranches, products: siProducts, menu_profit: siMenuProfit, discounts: siDiscounts, losses: siLosses, delivery: siDelivery,
    customers: siCustomers, orders: siOrders, payments: siPayments, alerts: siAlerts, quality: siQuality }[tab];
  const out = await fn(q, tab);
  siState.period = out.period || null;
  const P = out.period;
  const printHead = `<div class="print-only">${docHead({}, `<span>Sales Intelligence</span>: <span>${title}</span>`, P ? `<div data-noi18n>${esc(siRange(P.from, P.to))}</div><div>${P.branches ? P.branches.map(siB).join(', ') : '<span>All branches</span>'}</div><div class="muted"><span>Source: LazyWait (read only), printed</span> <span data-noi18n>${esc(fmtTime(new Date().toISOString()))}</span></div>` : '')}</div>`;
  main.innerHTML = top + printHead + `<div class="stack">${P && tab !== 'alerts' && tab !== 'quality' ? siFilters(q, P, tab) + siPeriodNote(P) : ''}${out.html}</div>`;
  siWirePage(main, tab);
  out.after?.(main);
  if (q.day && P?.branches?.length === 1) siOrdersDrawer(P.branches[0], q.day);
}
function siWirePage(main, tab) {
  siWireFilters(main, tab);
  siWireTables(main);
  const p = $('[data-print]', main);
  if (p) p.onclick = () => window.print();
}
const siApi = (path, q, extra = {}) => GET(`/api/si/${path}?` + qs({ ...Object.fromEntries(SI_KEEP.map((k) => [k, q[k] || ''])), ...extra }));
const siOneBranchDay = (q, P) => (P.branches?.length === 1 ? (d) => siHref(q, { tab: q.tab || 'overview', day: d }) : (d) => siHref(q, { tab: 'branches', preset: 'p_custom', from: d, to: d }));
const SI_RANK_COLS = (P) => [
  { k: 'rank', l: '#', t: 'n', v: (r) => r._rank },
  { k: 'lw_branch', l: 'Branch', t: 'branch' },
  { k: 'net_h', l: 'Net sales (SAR)', t: 'sar' },
  ...(P.cmp ? [{ k: 'chg', l: 'Change', t: 'pct', v: (r) => (r.prev_net_h ? (r.net_h - r.prev_net_h) / Math.abs(r.prev_net_h) : null), f: (r) => siDelta(r.net_h, r.prev_net_h) || siS(null) }] : []),
  { k: 'paid_n', l: 'Paid orders', t: 'n' },
  { k: 'aov_h', l: 'Average order value (SAR)', t: 'sar' },
  { k: 'disc_rate', l: 'Discount rate', t: 'pct' },
  { k: 'cancel_rate', l: 'Cancellation rate', t: 'pct' },
  { k: 'refunds_h', l: 'Refunds (SAR)', t: 'sar', v: (r) => (r.refunds_h == null ? null : Math.abs(r.refunds_h)) },
  { k: 'apps_share', l: 'Delivery apps share', t: 'pct' },
  { k: 'cc_share', l: 'Call center share', t: 'pct' },
  { k: 'days', l: 'Trading days', t: 'n' },
];
const siRankRows = (rows) => rows.map((r, i) => ({ ...r, _rank: i + 1 }));

// ── Overview ──
async function siOverview(q) {
  const [r, al] = await Promise.all([siApi('overview', q), GET('/api/si/alerts?' + qs({ status: 'active', branches: q.branches || '' })).catch(() => null)]);
  const P = r.period;
  const tot = r.channels.reduce((s, c) => s + c.v, 0);
  const mix = r.kpis.cur;
  const alerts = al?.alerts?.slice(0, 6) || [];
  const html = `${siKpis(r.kpis)}
    ${siCard('Trend: net sales', '<div id="si-trend"></div>', P.days > 120 ? 'By week (Sunday to Saturday)' : 'By business day')}
    ${al ? siCard('Top alerts', alerts.length ? `<div class="si-alerts">${alerts.map(siAlertCard).join('')}</div>` : '<div class="muted">No open alerts.</div>',
      al.target_biz_date ? `<span data-noi18n>${al.counts?.active ?? alerts.length}</span> <span>open</span> · <span>business day</span> ${siD(al.target_biz_date)}` : '', `<a class="btn small no-print" href="${siHref(q, { tab: 'alerts' })}">See all</a>`) : ''}
    ${siCard('Branch ranking', siTable('si-t-rank', SI_RANK_COLS(P), siRankRows(r.ranking), { name: 'branch_ranking', foot: { ...r.kpis.cur, lw_branch: undefined, rank: undefined, chg: undefined, days: undefined, _rank: undefined }, open: (b) => { location.hash = siHref(q, { tab: 'branches', focus: b.lw_branch }); } }), 'Click a branch for its detail.')}
    <div class="grid2">
      ${siCard('Channel mix', siTable('si-t-ch', [{ k: 'channel', l: 'Channel', t: 'label' }, { k: 'channel_group', l: 'Group', t: 'label' }, { k: 'n', l: 'Paid orders', t: 'n' }, { k: 'v', l: 'Gross sales (SAR)', t: 'sar' }, { k: 'share', l: 'Share of sales', t: 'pct', v: (c) => (tot ? c.v / tot : null) }], r.channels, { name: 'channel_mix' }), 'Paid orders only')}
      ${siCard('Order type mix', '<div id="si-otype"></div>', 'Paid orders by order type. A driver-named order is one whose order type is a driver’s name.')}
    </div>`;
  return { period: P, html, after: (main) => {
    siTrend($('#si-trend', main), P, r.trend, r.trend_prev, { label: 'Net sales', dayHref: siOneBranchDay(q, P) });
    vizRanked($('#si-otype', main), { label: 'Order type mix', fmt: (v) => v.toLocaleString('en-US'), rows: [{ label: tr('Pickup and in store'), value: mix.pickup_n }, { label: tr('Delivery (apps and generic)'), value: mix.delivery_n }, { label: tr('Driver-named'), value: mix.driver_n }] });
    siWireAlertCards(main, al);
  } };
}

// ── Sales ──
async function siSales(q) {
  const r = await siApi('sales', q);
  const P = r.period, cs = r.channel_share, prevShare = new Map((cs.prev?.groups || []).flatMap((g) => [[`g:${g.channel}`, g.share_v], ...g.apps.map((a) => [`a:${a.channel}`, a.share_v])]));
  const chRows = cs.cur.groups.sort((a, b) => b.v - a.v).flatMap((g) => [{ ...g, key: `g:${g.channel}` }, ...g.apps.map((a) => ({ ...a, key: `a:${a.channel}` }))]);
  const chCols = [
    { k: 'channel', l: 'Channel', t: 'text', f: (x) => (x.level === 'app' ? `<span class="si-indent">${SI_FMT.text(x.channel)}</span>` : `<b>${esc(tr(x.channel))}</b>`), csv: (x) => x.channel },
    { k: 'level', l: 'Level', t: 'label', f: (x) => (x.level === 'app' ? 'Delivery app' : 'Channel group') },
    { k: 'share_v', l: 'Share of sales', t: 'pct' },
    ...(cs.prev ? [{ k: 'share_cmp', l: 'Share of sales (comparison)', t: 'pct', v: (x) => prevShare.get(x.key) ?? null },
      { k: 'pp', l: 'Change (pp)', t: 'pct', v: (x) => (prevShare.has(x.key) ? x.share_v - prevShare.get(x.key) : null), f: (x) => siDelta(x.share_v, prevShare.get(x.key) ?? null, { pp: true }) || siS(null), csv: (x) => (prevShare.has(x.key) ? +((x.share_v - prevShare.get(x.key)) * 100).toFixed(3) : '') }] : []),
    { k: 'v', l: 'Gross sales (SAR)', t: 'sar' },
    { k: 'share_n', l: 'Share of orders', t: 'pct' },
    { k: 'n', l: 'Paid orders', t: 'n' },
  ];
  const gl = { day: 'Day', week: 'Week', month: 'Month' }[P.gran];
  const perCols = [
    { k: 'key', l: gl, t: 'text', f: (b) => `${siS(esc(P.gran === 'month' ? vizMonth(b.key, true).full : P.gran === 'week' ? siRange(b.from, b.to) : siDay(b.key)))}${b.partial ? ' <span class="badge">Partial</span>' : ''}${(b.tags || []).map(siTagBadge).join('')}` },
    { k: 'paid_n', l: 'Paid orders', t: 'n' }, { k: 'gross_h', l: 'Gross sales (SAR)', t: 'sar' }, { k: 'disc_incl_h', l: 'Discounts incl. VAT (SAR)', t: 'sar' },
    { k: 'refunds_h', l: 'Refunds (SAR)', t: 'sar', v: (b) => Math.abs(b.refunds_h) }, { k: 'net_h', l: 'Net sales (SAR)', t: 'sar' }, { k: 'vat_h', l: 'VAT (SAR)', t: 'sar' },
    { k: 'net_ex_vat_h', l: 'Net sales ex VAT (SAR)', t: 'sar' }, { k: 'aov_h', l: 'Average order value (SAR)', t: 'sar' },
    { k: 'growth', l: 'Change on the row before', t: 'pct', f: (b) => (b.growth == null ? siS(null) : `${siDelta(b.net_h, b.net_h / (1 + b.growth))}${b.growth_partial ? ' <span class="badge">Partial</span>' : ''}`) },
    { k: 'pos_share', l: 'In-store POS share', t: 'pct' }, { k: 'cc_share', l: 'Call center share', t: 'pct' }, { k: 'apps_share', l: 'Delivery apps share', t: 'pct' }, { k: 'api_share', l: 'LazyWait API (other) share', t: 'pct' },
  ];
  const rc = r.reconciliation;
  const html = `${siKpis(r.kpis)}
    ${siCard('Trend: net sales', '<div id="si-trend"></div>', `<span>By</span> <span>${gl.toLowerCase()}</span>`)}
    ${siCard('Sales by channel', '<div id="si-chan"></div>', 'Gross sales of paid orders, by channel group')}
    ${siCard('Channel share', siTable('si-t-cs', chCols, chRows, { name: 'channel_share', nosort: true }), 'Paid orders only. Delivery apps are listed one by one under their group.')}
    ${siCard(`<span>Sales by</span> <span>${gl.toLowerCase()}</span>`, siTable('si-t-per', perCols, r.trend, { name: `sales_${P.gran}` }), 'A partial first or last period is marked, and so is its change.')}
    ${siCard('Growth: complete months against the same month last year', '<div id="si-growth"></div>', 'The last 14 complete months, for the branches chosen; the period filter does not apply. Branches that did not trade last year make growth look larger.')}
    ${siCard('Definitions', `<ul class="si-defs"><li>Net sales = paid orders, less refunds and void reversals, VAT included.</li><li>Gross sales = the total of paid orders.</li>
      <li>Discounts incl. VAT = the recorded discount (before VAT) × 1.15.</li><li>VAT = the VAT recorded on paid, refunded and void-reversal orders.</li>
      <li><span>Reconciliation:</span> ${rc.branch_days ? `<span data-noi18n>${siFmt(rc.exact)}</span> <span>of</span> <span data-noi18n>${siFmt(rc.branch_days)}</span> <span>branch-days match LazyWait’s own daily totals exactly</span> (<span data-noi18n>${esc(siRange(rc.from, rc.to))}</span>).` : '<span>No day has been checked against LazyWait’s own totals yet.</span>'}</li></ul>`)}`;
  return { period: P, html, after: (main) => {
    siTrend($('#si-trend', main), P, r.trend, r.trend_prev, { label: 'Net sales', dayHref: siOneBranchDay(q, P) });
    const t = siBucketLabel;
    vizColumns($('#si-chan', main), { label: 'Sales by channel', cats: r.trend.map((b) => { const x = t(b, P.gran); return { label: x.full, short: x.short }; }),
      bars: [{ name: 'In-store POS', values: r.trend.map((b) => b.pos_h / 100) }, { name: 'Call center', values: r.trend.map((b) => b.cc_h / 100) }, { name: 'Delivery apps', values: r.trend.map((b) => b.apps_h / 100) }, { name: 'LazyWait API (other)', values: r.trend.map((b) => b.api_h / 100) }] });
    vizColumns($('#si-growth', main), { label: 'Growth: complete months', cats: r.growth.map((g) => { const x = vizMonth(g.month, true); return { label: x.full, short: x.short, notes: g.ly_net_h ? [['Growth', `${siFmt((g.net_h - g.ly_net_h) / Math.abs(g.ly_net_h) * 100, 1)}%`]] : [] }; }),
      bars: [{ name: 'Net sales', values: r.growth.map((g) => (g.net_h == null ? null : g.net_h / 100)) }, { name: 'Same month last year', values: r.growth.map((g) => (g.ly_net_h == null ? null : g.ly_net_h / 100)) }] });
  } };
}

// ── Branches ──
async function siBranches(q) {
  const r = await siApi('branches', q, { focus: q.focus || '' });
  const P = r.period, F = r.focus;
  const weeks = [];
  for (let d = r.weeks.from; d <= r.weeks.to; d = addDays(d, 7)) weeks.push(d);
  const ids = Object.keys(r.weeks.net_h).filter((id) => siBr(id) && !siBr(id).ignored).sort((a, b) => siBName(a).localeCompare(siBName(b)));
  const heat = siHeat(ids.map(siB), weeks.map((w, i) => `<span data-noi18n>${esc(siDayS(w))}</span>${i === weeks.length - 1 && r.weeks.last_week_partial ? '*' : ''}`),
    (ri, ci) => r.weeks.net_h[ids[ri]]?.[weeks[ci]] ?? null, (v) => siS(siFmt(v / 100)), { rowHead: '<span>Branch</span>' });
  let focus = '';
  if (F) {
    const b = siBr(F.lw_branch) || {};
    const hours = siHourGrid(F.hours);
    focus = `<div class="card si-focus"><div class="card-h"><div><h2>${siB(F.lw_branch)}</h2><div class="sub muted"><span data-noi18n dir="auto">${esc(b.name_ar || '')}</span>${b.city ? ` · <span data-noi18n>${esc(b.city)}</span>` : ''}
      · <span>Trading since</span> ${siD(b.first_biz_date)} · <span>Business day ends at</span> <span data-noi18n>${String(b.cutoff_hour).padStart(2, '0')}:00</span></div></div>
      <a class="btn small no-print" href="${siHref(q, { tab: 'branches' })}">Close</a></div><div class="card-b stack">
      ${b.previous_names?.length ? `<div class="note"><span>This branch was renamed. Earlier names:</span> <span data-noi18n>${esc(b.previous_names.map((p) => [p.name_en, p.name_ar].filter(Boolean).join(' / ')).join('; '))}</span></div>` : ''}
      ${siKpis(F.kpis)}<div id="si-ftrend"></div>
      <div class="grid2">${siTable('si-t-fch', [{ k: 'channel', l: 'Channel', t: 'label' }, { k: 'n', l: 'Paid orders', t: 'n' }, { k: 'v', l: 'Gross sales (SAR)', t: 'sar' }], F.channels, { title: 'Channel mix', name: `channels_${b.name_en || F.lw_branch}` })}
      ${siTable('si-t-fdr', [{ k: 'driver_name', l: 'Driver (exact name)', t: 'name' }, { k: 'n', l: 'Paid orders', t: 'n' }, { k: 'v', l: 'Sales (SAR)', t: 'sar' }], F.drivers, { title: 'Drivers', name: `drivers_${b.name_en || F.lw_branch}`, empty: 'No driver-named orders in this period.' })}</div>
      ${siTable('si-t-fpr', SI_PROD_COLS.slice(0, 5), F.products, { title: 'Best-selling products', name: `products_${b.name_en || F.lw_branch}`, empty: 'No menu lines read for this period yet.' })}
      <h3>Orders by weekday and hour</h3><div class="muted">${hours.note}</div>${hours.html}</div></div>`;
  }
  const mixCols = [{ k: 'lw_branch', l: 'Branch', t: 'branch' }, { k: 'pickup_n', l: 'Pickup and in store', t: 'n' }, { k: 'delivery_n', l: 'Delivery (apps and generic)', t: 'n' }, { k: 'driver_n', l: 'Driver-named', t: 'n' },
    { k: 'dshare', l: 'Delivery share', t: 'pct', v: (m) => { const t = m.pickup_n + m.delivery_n + m.driver_n; return t ? (m.delivery_n + m.driver_n) / t : null; } }];
  const html = `${focus}
    ${siCard('Branch ranking', siTable('si-t-rank', SI_RANK_COLS(P), siRankRows(r.ranking), { name: 'branch_ranking', open: (x) => { location.hash = siHref(q, { tab: 'branches', focus: x.lw_branch }); } }), 'Click a branch for its detail.')}
    ${siCard('Branch comparison: the last 8 weeks', heat, `<span>Net sales (SAR) per week, Sunday to Saturday, up to</span> ${siD(r.weeks.to)}. ${r.weeks.last_week_partial ? '<span>* The last week is not complete.</span>' : ''} <span>The period filter does not apply.</span>`)}
    ${siCard('Order type mix by branch', siTable('si-t-mix', mixCols, r.mix.sort((a, b) => (b.pickup_n + b.delivery_n + b.driver_n) - (a.pickup_n + a.delivery_n + a.driver_n)), { name: 'order_type_mix' }), 'Paid orders by order type')}`;
  return { period: P, html, after: (main) => { if (F) siTrend($('#si-ftrend', main), P, F.trend, null, { label: 'Net sales', dayHref: (d) => siHref(q, { tab: 'branches', focus: F.lw_branch, branches: F.lw_branch, day: d }) }); } };
}
/** Weekday × hour, business-day weekday, hours in business-day order (cut-off first). Average paid orders per such weekday. */
function siHourGrid(h) {
  const cut = siMeta.branches?.[0]?.cutoff_hour ?? 4;
  const hours = Array.from({ length: 24 }, (_, i) => (cut + i) % 24);
  const cell = new Map(h.cells.map((c) => [`${c.weekday}:${c.hour}`, c]));
  return { note: `<span>Average paid orders per weekday,</span> <span data-noi18n>${esc(siRange(h.from, h.to))}</span>. <span>A night order after midnight counts on the business day it belongs to.</span>`,
    html: siHeat(SI_WD.map((d) => `<span>${d}</span>`), hours.map((x) => `<span data-noi18n>${String(x).padStart(2, '0')}</span>`), (ri, ci) => { const c = cell.get(`${ri}:${hours[ci]}`); return c ? c.avg_n : (h.weekday_days[ri] ? 0 : null); }, (v) => siS(siFmt(v, 1))) };
}

// ── Products ──
const SI_PROD_COLS = [
  { k: 'name', l: 'Product', t: 'text', f: (x) => `<span data-noi18n dir="auto">${esc(LANG === 'ar' ? (x.name_ar || x.name) : x.name)}</span>${x.name_ar && LANG !== 'ar' ? `<div class="ar muted" data-noi18n>${esc(x.name_ar)}</div>` : ''}` },
  { k: 'qty_m', l: 'Units', t: 'n', v: (x) => x.qty_m / 1000 },
  { k: 'sales_ex_vat_h', l: 'Sales ex VAT (SAR)', t: 'sar' },
  { k: 'share', l: 'Share', t: 'pct' },
  { k: 'orders', l: 'Orders', t: 'n' },
  { k: 'branches', l: 'Branches', t: 'n' },
  { k: 'category_en', l: 'Category', t: 'text', v: (x) => (LANG === 'ar' ? x.category_ar || x.category_en : x.category_en) },
];
/** How many paid orders of the period have their menu lines read; `tail` says what that means for the tab. */
function siLinesNote(cov, tail) {
  const pct = cov.paid ? cov.with_items / cov.paid : null;
  return `<div class="note ${pct != null && pct < 0.99 ? 'warn' : ''}"><span>Menu lines are read from LazyWait order by order (the night pass). In this period</span> <span data-noi18n>${siFmt(cov.with_items)}</span> <span>of</span> <span data-noi18n>${siFmt(cov.paid)}</span> <span>paid orders have their lines</span> (${siP(pct)}). ${tail}</div>`;
}
async function siProducts(q) {
  const r = await siApi('products', q, { item: q.item || '' });
  const P = r.period, cov = r.coverage;
  const covNote = siLinesNote(cov, `<span>Products figures cover only those orders. The archive before December 2026 has no menu lines. For cost and profit see</span> <a href="${siHref(q, { tab: 'menu_profit' })}">Menu profit</a>`);
  if (!cov.with_items) return { period: P, html: covNote + '<div class="empty">No menu lines for this period yet.</div>' };
  const top = r.top.rows.slice(0, 12);
  const brIds = [...new Set(r.by_branch.map((x) => x.lw_branch))].sort((a, b) => siBName(a).localeCompare(siBName(b)));
  const bb = new Map(r.by_branch.map((x) => [`${x.item}|${x.lw_branch}`, x.qty_m / 1000]));
  const months = [...new Set(r.categories.map((c) => c.m))].sort();
  const catTot = new Map();
  r.categories.forEach((c) => catTot.set(c.cat, (catTot.get(c.cat) || 0) + c.v));
  const cats = [...catTot.keys()].sort((a, b) => catTot.get(b) - catTot.get(a));
  const cm = new Map(r.categories.map((c) => [`${c.m}|${c.cat}`, c.v]));
  const partial = P.to.slice(0, 7) === P.range.last_complete_biz_date.slice(0, 7) && addDays(P.to, 1).slice(0, 7) === P.to.slice(0, 7) ? P.to.slice(0, 7) : null;
  const types = ['Pickup', 'Delivery', 'Driver-named', 'Unspecified'];
  const bt = new Map(r.by_type.map((x) => [`${x.item}|${x.t}`, x.qty_m / 1000]));
  const nm = (x) => `<span data-noi18n dir="auto">${esc(LANG === 'ar' ? (x.name_ar || x.name) : x.name)}</span>`;
  const html = `${covNote}
    ${siCard('Best-selling products', siTable('si-t-top', SI_PROD_COLS, r.top.rows, { name: 'top_products' }), 'By sales before VAT; refunded lines left out')}
    ${siCard('Lowest-selling products', siTable('si-t-low', SI_PROD_COLS, r.lowest.rows, { name: 'lowest_products' }), 'Fewest units, among products sold in at least 3 of the branches chosen (or all of them, if fewer)')}
    ${siCard('Units by branch', siHeat(top.map(nm), brIds.map(siB), (ri, ci) => bb.get(`${top[ri].item}|${brIds[ci]}`) ?? null, (v) => siS(siFmt(v))), 'The top 12 products')}
    ${siCard('Category mix by month', siHeat(cats.map((c) => `<span data-noi18n>${esc(c)}</span>`), months.map((m) => `<span data-noi18n>${esc(vizMonth(m, true).short)}</span>${m === partial ? '*' : ''}`), (ri, ci) => { const v = cm.get(`${months[ci]}|${cats[ri]}`); return v == null ? null : v / 100; }, (v) => siS(siFmt(v))), `<span>Sales before VAT (SAR).</span> ${partial ? '<span>* Month in progress.</span>' : ''}`)}
    ${siCard('Daily units of one product', `<form class="row no-print" id="si-item"><select class="input" name="item">${r.top.rows.map((x) => opt(x.item, LANG === 'ar' ? (x.name_ar || x.name) : x.name, r.item)).join('')}</select></form><div id="si-itemd"></div>`)}
    ${siCard('Products by order type', siHeat(top.slice(0, 10).map(nm), types.map((t) => `<span>${t}</span>`), (ri, ci) => bt.get(`${top[ri].item}|${types[ci]}`) ?? null, (v) => siS(siFmt(v))), 'Units, top 10 products')}`;
  return { period: P, html, after: (main) => {
    const f = $('#si-item', main);
    f.item.onchange = () => { location.hash = siHref(q, { tab: 'products', item: f.item.value }); };
    vizColumns($('#si-itemd', main), { label: 'Daily units', fmt: (v) => v.toLocaleString('en-US'), cats: r.item_daily.map((d) => ({ label: siDay(d.d), short: d.d.slice(8) })), bars: [{ name: 'Units', values: r.item_daily.map((d) => d.qty_m / 1000) }] });
  } };
}

// ── Menu profit ──
// The four groups: [name, what to do]. The order is the map's: popular first, profitable on top.
const SI_MP = {
  BOTH: ['Popular and profitable', 'Keep it as it is, and never run out of it.'],
  PROFITABLE: ['Profitable, sells little', 'Show it more: photos, offers, a better place on the menu.'],
  POPULAR: ['Popular, low profit', 'Raise the price a little, or lower what its ingredients cost.'],
  NEITHER: ['Sells little, low profit', 'Change it, or take it off the menu.'],
};
const SI_MP_LEFT = { NO_RECIPE: 'No recipe', NO_COST: 'A stock item has no cost price', NOT_ON_MENU: 'Not found on the till’s menu' };
const siMpName = (x) => `<span data-noi18n dir="auto">${esc(((LANG === 'ar' ? x.name_ar || x.name : x.name) || '—') + (x.size ? ` (${x.size})` : ''))}</span>`;
const SI_MP_ITEM = { k: 'name', l: 'Menu item', t: 'text', v: (x) => `${x.name || ''}${x.size ? ` (${x.size})` : ''}`, f: (x) => `${siMpName(x)}${x.name_ar && LANG !== 'ar' ? `<div class="ar muted" data-noi18n>${esc(x.name_ar)}</div>` : ''}` };
const SI_MP_CAT = { k: 'category_en', l: 'Category', t: 'text', v: (x) => (LANG === 'ar' ? x.category_ar || x.category_en : x.category_en) };
const SI_MP_COLS = [
  { ...SI_MP_ITEM, f: (x) => `${SI_MP_ITEM.f(x)}${SI_MP_CAT.v(x) ? `<div class="muted" data-noi18n dir="auto">${esc(SI_MP_CAT.v(x))}</div>` : ''}` },   // its category: the items it is compared with
  { k: 'group', l: 'Group', t: 'label', v: (x) => (x.group ? SI_MP[x.group][0] : ''), csv: (x) => (x.group ? tr(SI_MP[x.group][0]) : ''), f: (x) => (x.group ? `<span class="badge">${SI_MP[x.group][0]}</span>` : siS(null)) },
  { k: 'portions', l: 'Portions', t: 'n' },
  { k: 'unit_price_h', l: 'Price (SAR)', t: 'sar' },
  { k: 'unit_cost_h', l: 'Ingredients (SAR)', t: 'sar' },
  { k: 'unit_commission_h', l: 'Commission (SAR)', t: 'sar' },
  { k: 'unit_profit_h', l: 'Profit (SAR)', t: 'sar' },
  { k: 'cost_share', l: 'Ingredients %', t: 'pct' },
  { k: 'profit_h', l: 'Total profit (SAR)', t: 'sar' },
];
const SI_MP_SALES = { k: 'sales_h', l: 'Sales ex VAT (SAR)', t: 'sar' };
const SI_MP_SHOW = 8;
function siMpMap(r) {
  const cell = (g) => {
    const t = r.groups.find((x) => x.group === g), list = r.rows.filter((x) => x.group === g);
    return `<td><b>${SI_MP[g][0]}</b><div class="muted">${SI_MP[g][1]}</div>
      ${list.length ? `<div><span>Items:</span> ${siN(t.items)} · <span>profit</span> ${siSar(t.profit_h)} <span>SAR</span></div>
        <ul>${list.slice(0, SI_MP_SHOW).map((x) => `<li>${siMpName(x)}: ${siSar(x.unit_profit_h)}</li>`).join('')}</ul>
        ${list.length > SI_MP_SHOW ? `<div class="muted">${siN(list.length - SI_MP_SHOW)} <span>more in the table below</span></div>` : ''}` : '<div class="muted">No item</div>'}</td>`;
  };
  return `<div class="tbl-wrap"><table class="t si-map" data-nosort data-nocards><thead><tr><th></th><th>Popular</th><th>Sells little</th></tr></thead><tbody>
    <tr><th>Profitable</th>${cell('BOTH')}${cell('PROFITABLE')}</tr><tr><th>Low profit</th>${cell('POPULAR')}${cell('NEITHER')}</tr></tbody></table></div>`;
}
/** Where Locate's commission comes from, in one sentence. */
function siMpCommission(c) {
  if (c.rate == null) return '';
  const months = !c.month_to ? '' : c.month_from === c.month_to ? vizMonth(c.month_to, true).full : `${vizMonth(c.month_from, true).full} – ${vizMonth(c.month_to, true).full}`;
  return `<span>Locate’s commission is counted on its own orders, at</span> ${siP(c.rate)} <span>of sales before VAT:</span> ${c.from === 'DEAL' ? '<span>the agreed deal, because no invoice is saved yet.</span>' : `<span>what its invoices took in</span> <span data-noi18n>${esc(months)}</span>.`}`;
}
async function siMenuProfit(q) {
  const r = await siApi('menu-profit', q);
  const P = r.period, t = r.total;
  const covNote = siLinesNote(r.coverage, '<span>Menu profit covers only those orders.</span>');
  if (!r.coverage.with_items) return { period: P, html: covNote + '<div class="empty">No menu lines for this period yet.</div>' };
  const some = r.rows.length > 0;
  const noRate = some && r.commission.rate == null && t.commission_h == null;   // Locate orders in the figures, and no share to take off
  const html = `${covNote}${noRate ? '<div class="note warn"><span>No Locate invoice or deal is saved, so its commission is not taken off and shows as a dash.</span> <a href="#/locate">Locate Invoices</a></div>' : ''}
    <div class="tiles si-tiles">
      ${siTile('Profit after ingredients and commission (SAR)', some ? siSar(t.profit_h) : siS(null), some ? `${siP(t.margin)} <span>of sales</span>` : '', false, 'Sales before VAT, less the ingredients and Locate’s commission. Salaries, rent and other costs are not taken off.')}
      ${siTile('Ingredients (SAR)', some ? siSar(t.cost_h) : siS(null), some ? `${siP(t.cost_share)} <span>of sales</span>` : '')}
      ${siTile('Locate’s commission (SAR)', some ? siSar(t.commission_h) : siS(null))}
      ${siTile('Sales with a known profit', siP(r.sales_share), `${siSar(t.sales_h)} <span>of</span> ${siSar(r.all_sales_h)} <span>SAR ex VAT</span>`)}</div>
    ${siCard('Popular against profitable', r.rows.some((x) => x.group) ? siMpMap(r) : `<div class="empty">${some ? 'At least 3 menu items need a recipe and cost prices before they can be compared.' : 'No menu item can be worked out yet. Start with the best sellers in the list below: each needs a recipe, and its stock items a cost price.'}</div>`,
      'Next to each item: its profit per portion (SAR). An item is compared with its own category, or with the whole menu when fewer than 3 items of its category have a result. Popular: at least 70% of the average number of portions. Profitable: at least the average profit per portion, and not a loss.')}
    ${some ? siCard('Profit by menu item', siTable('si-t-mp', SI_MP_COLS, r.rows, { name: 'menu_profit', csv: [SI_MP_SALES, SI_MP_CAT] }), `<span>Average per portion, before VAT; the totals are for the period. Ingredients % is their share of the price. Recipes and cost prices are those of the last day of the period, or the first one entered after it. Not counted: ingredients of add-ons, Locate’s other charges, and other delivery apps’ commission.</span> ${siMpCommission(r.commission)}`) : ''}
    ${r.left.length ? siCard('Menu items without a result', siTable('si-t-mpl', [SI_MP_ITEM,
      { k: 'reason', l: 'Why', t: 'label', v: (x) => SI_MP_LEFT[x.reason], csv: (x) => `${tr(SI_MP_LEFT[x.reason])}${x.uncosted.length ? `: ${x.uncosted.map((i) => i.item_code).join(' ')}` : ''}`,
        f: (x) => `${x.reason === 'NO_RECIPE' ? `<span>No recipe</span> · <a href="${menuRecipeHref(x, x)}">Set recipe</a>` : x.reason === 'NO_COST' ? `<span>${SI_MP_LEFT[x.reason]}</span>: ${x.uncosted.map((i) => `<a href="#/costs?missing=1" data-noi18n dir="auto">${esc((LANG === 'ar' && i.item_name_ar) || i.item_name || i.item_code)}</a>`).join(', ')}` : `<span>${SI_MP_LEFT[x.reason]}</span>`}` },
      { k: 'portions', l: 'Portions', t: 'n' }, SI_MP_SALES, SI_MP_CAT], r.left, { name: 'menu_items_without_profit' }), 'Best sellers first: a recipe or a cost price here adds the most to the figures above') : ''}`;
  return { period: P, html };
}

// ── Discounts ──
async function siDiscounts(q) {
  const r = await siApi('discounts', q);
  const P = r.period, k = r.kpis, c = k.cur;
  const avg = (x) => (x.discounted_n ? x.disc_incl_h / x.discounted_n : null);
  const html = `<div class="tiles si-tiles">
      ${siTile('Discounts incl. VAT (SAR)', siSar(c.disc_incl_h), siVs(k, 'disc_incl_h', siSar, { invert: true }))}
      ${siTile('Discount rate', siP(c.disc_rate), siVs(k, 'disc_rate', siP, { pp: true, invert: true }))}
      ${siTile('Discounted orders', siN(c.discounted_n), `${siP(c.paid_n ? c.discounted_n / c.paid_n : null)} <span>of paid orders</span>`)}
      ${siTile('Average discount per discounted order (SAR)', siSar(avg(c)), k.prev ? `<span>vs</span> ${siSar(avg(k.prev))}` : '')}
      ${siTile('Zero-total orders', siN(c.zero_n), siVs(k, 'zero_n', siN, { invert: true }))}</div>
    ${siCard('Trend: discounts', '<div id="si-dtrend"></div>', 'Discounts including VAT (SAR)')}
    ${siCard('By branch', siTable('si-t-db', [{ k: 'lw_branch', l: 'Branch', t: 'branch' }, { k: 'disc_incl_h', l: 'Discounts incl. VAT (SAR)', t: 'sar' }, { k: 'disc_rate', l: 'Discount rate', t: 'pct' },
      ...(P.cmp ? [{ k: 'prev_disc_rate', l: 'Discount rate (comparison)', t: 'pct' }] : []), { k: 'discounted_n', l: 'Discounted orders', t: 'n' },
      { k: 'pctd', l: 'Share of paid orders', t: 'pct', v: (x) => (x.paid_n ? x.discounted_n / x.paid_n : null) }, { k: 'avg', l: 'Average per discounted order (SAR)', t: 'sar', v: avg }, { k: 'zero_n', l: 'Zero-total orders', t: 'n' }], r.by_branch, { name: 'discounts_by_branch' }))}
    ${siCard('By channel', siTable('si-t-dc', [{ k: 'channel', l: 'Channel', t: 'label' }, { k: 'channel_group', l: 'Group', t: 'label' }, { k: 'discounted', l: 'Discounted orders', t: 'n' }, { k: 'paid', l: 'Paid orders', t: 'n' }, { k: 'disc_incl_h', l: 'Discounts incl. VAT (SAR)', t: 'sar' }], r.by_channel, { name: 'discounts_by_channel' }))}
    ${siCard('Discounts by till or call-center user', `<div class="note"><span>User names as recorded in LazyWait. A high figure can have many causes (promotions, app orders, a branch’s customers); it is not evidence of misuse.</span></div>
      ${siTable('si-t-du', [{ k: 'cashier', l: 'User (as recorded)', t: 'name' }, { k: 'lw_branch', l: 'Branch', t: 'branch' }, { k: 'paid', l: 'Paid orders', t: 'n' }, { k: 'discounted', l: 'Discounted orders', t: 'n' }, { k: 'disc_incl_h', l: 'Discounts incl. VAT (SAR)', t: 'sar' }, { k: 'pct_discounted', l: 'Share discounted', t: 'pct' }], r.by_user, { name: 'discounts_by_user', empty: 'No user names read for this period (they come with the order detail).' })}`, 'Paid orders only')}
    <div class="note"><span>Discount names are not part of the LazyWait order data the ERP reads, so they are not shown.</span></div>`;
  return { period: P, html, after: (main) => siTrend($('#si-dtrend', main), P, r.trend, r.trend_prev, { key: 'disc_incl_h', name: 'Discounts incl. VAT', label: 'Discounts' }) };
}

// ── Losses: cancelled orders, refunds and zero-total (free) orders ──
async function siLosses(q) {
  const r = await siApi('losses', q);
  const P = r.period, k = r.kpis, c = k.cur;
  const html = `<div class="tiles si-tiles">
      ${siTile('Cancelled, refunded and zero-total orders', siN(c.loss_n), siVs(k, 'loss_n', siN, { invert: true }))}
      ${siTile('Value of these orders (SAR)', siSar(c.loss_h), siVs(k, 'loss_h', siSar, { invert: true }))}
      ${siTile('Share of all orders', siP(c.loss_rate), siVs(k, 'loss_rate', siP, { pp: true, invert: true }))}
      ${siTile('Cancelled orders', siN(c.cancel_n), `${siSar(c.cancel_h)} <span>SAR</span> ${siDelta(c.cancel_n, k.prev?.cancel_n, { invert: true })}`)}
      ${siTile('Refund records', siN(c.refund_n), `${siSar(c.refund_h)} <span>SAR</span> ${siDelta(c.refund_n, k.prev?.refund_n, { invert: true })}`)}
      ${siTile('Zero-total orders', siN(c.free_n), `${siSar(c.free_h)} <span>SAR</span> ${siDelta(c.free_n, k.prev?.free_n, { invert: true })}`, false, 'Paid orders with a total of zero after discounts: given free. Their value is the menu value including VAT.')}</div>
    ${siCard('Trend: cancelled and refunded value', '<div id="si-ltrend"></div>', 'Cancelled and refunded value (SAR)')}
    ${siCard('By branch', siTable('si-t-lb', [{ k: 'lw_branch', l: 'Branch', t: 'branch' }, { k: 'paid_n', l: 'Paid orders', t: 'n' }, { k: 'cancel_n', l: 'Cancelled', t: 'n' }, { k: 'cancel_h', l: 'Cancelled value (SAR)', t: 'sar' },
      { k: 'refund_n', l: 'Refund records', t: 'n' }, { k: 'refund_h', l: 'Refunds (SAR)', t: 'sar' }, { k: 'free_n', l: 'Zero-total orders', t: 'n' }, { k: 'free_h', l: 'Zero-total orders: menu value incl. VAT (SAR)', t: 'sar' },
      { k: 'loss_rate', l: 'Share of all orders', t: 'pct' }, ...(P.cmp ? [{ k: 'prev_loss_rate', l: 'Share of all orders (comparison)', t: 'pct' }] : [])], r.by_branch, { name: 'losses_by_branch' }))}
    ${siCard('By till or call-center user', `<div class="note"><span>User names as recorded in LazyWait. A user is marked when their share of the branch’s cancelled, refunded and zero-total orders is at least twice their share of its orders. A mark is a reason to look, with many possible causes (a shift leader who processes every cancellation, a till that takes the app orders); it is not evidence of misuse.</span></div>
      ${siTable('si-t-lu', [{ k: 'cashier', l: 'User (as recorded)', t: 'name' }, { k: 'stands_out', l: 'Mark', t: 'label', v: (x) => (x.stands_out ? 'Stands out' : ''), f: (x) => (x.stands_out ? '<span class="badge">Stands out</span>' : siS(null)) },
        { k: 'lw_branch', l: 'Branch', t: 'branch' }, { k: 'orders', l: 'Orders', t: 'n' }, { k: 'cancel_n', l: 'Cancelled', t: 'n' }, { k: 'refund_n', l: 'Refund records', t: 'n' }, { k: 'free_n', l: 'Zero-total orders', t: 'n' },
        { k: 'loss_h', l: 'Value of these orders (SAR)', t: 'sar' }, { k: 'order_share', l: 'Share of the branch’s orders', t: 'pct' }, { k: 'loss_share', l: 'Share of the branch’s cancelled, refunded and zero-total orders', t: 'pct' }], r.by_user, { name: 'losses_by_user', empty: 'No user names read for this period (they come with the order detail).' })}
      ${r.orders_without_user ? `<div class="muted">${siN(r.orders_without_user)} <span>of these orders have no user name yet (it comes with the order detail).</span></div>` : ''}`, 'The user on the order, as LazyWait recorded it')}
    ${siCard('Zero-total orders', `${siTable('si-t-lf', [{ k: 'biz_date', l: 'Business day', t: 'date' }, { k: 'local_ts', l: 'Time', t: 'text', v: (o) => String(o.local_ts || '').slice(11, 16) }, { k: 'order_id', l: 'Invoice', t: 'text' }, { k: 'lw_branch', l: 'Branch', t: 'branch' },
        { k: 'channel', l: 'Channel', t: 'label' }, { k: 'order_type_raw', l: 'Order type (as recorded)', t: 'name' }, { k: 'cashier', l: 'User (as recorded)', t: 'name' }, { k: 'disc_incl_h', l: 'Menu value incl. VAT (SAR)', t: 'sar' }], r.free_orders,
        { name: 'zero_total_orders', empty: 'No zero-total orders in this period.', open: (o) => siOrdersDrawer(o.lw_branch, o.biz_date, { free: 1 }, tr('Zero-total orders')) })}
      ${r.free_total > r.free_orders.length ? `<div class="muted"><span>Showing the latest</span> ${siN(r.free_orders.length)} <span>of</span> ${siN(r.free_total)}</div>` : ''}`, 'Paid orders with a total of zero after discounts: given free. Click an order for the zero-total orders of its branch that day.')}`;
  return { period: P, html, after: (main) => siTrend($('#si-ltrend', main), P, r.trend, r.trend_prev, { key: 'lost_h', name: 'Cancelled and refunded value', label: 'Cancelled and refunded value', dayHref: siOneBranchDay(q, P) }) };
}

// ── Delivery ──
async function siDelivery(q) {
  const r = await siApi('delivery', q);
  const P = r.period, c = r.kpis.cur;
  const appsN = r.apps.reduce((s, a) => s + a.paid, 0);
  const html = `<div class="tiles si-tiles">
      ${siTile('Driver-named orders', siN(c.driver_n), siVs(r.kpis, 'driver_n', siN))}
      ${siTile('Delivery (apps and generic) orders', siN(c.delivery_n), siVs(r.kpis, 'delivery_n', siN))}
      ${siTile('Pickup and in-store orders', siN(c.pickup_n), siVs(r.kpis, 'pickup_n', siN))}
      ${siTile('Delivery share', siP(c.delivery_share), siVs(r.kpis, 'delivery_share', siP, { pp: true }), false, 'Driver-named plus delivery orders over paid orders, by order type.')}
      ${siTile('Delivery-app orders (by channel)', siN(appsN))}</div>
    <div class="note"><span>The first four tiles count by order type; delivery-app orders count by channel, so they overlap with delivery orders.</span></div>
    ${siCard('Drivers', `${r.whitespace_variant_groups ? `<div class="note warn"><span data-noi18n>${r.whitespace_variant_groups}</span> <span>names differ only by spaces. They are kept apart, exactly as typed in LazyWait (␣ marks a space at the start or end, ⎵ a doubled space).</span></div>` : ''}
      ${siTable('si-t-drv', [{ k: 'driver_name', l: 'Driver (exact name)', t: 'name' }, { k: 'branches', l: 'Branches', t: 'text', v: (d) => d.branches.map(siBName).join(', '), f: (d) => d.branches.map(siB).join(', ') },
        { k: 'paid', l: 'Paid orders', t: 'n' }, { k: 'v', l: 'Sales (SAR)', t: 'sar' }, { k: 'cash_h', l: 'Cash collected (SAR)', t: 'sar' }, { k: 'days', l: 'Active days', t: 'n' },
        { k: 'o2p_med', l: 'Median order to payment (min)', t: 'min' }, { k: 'refunds', l: 'Refund records', t: 'n' }, { k: 'cancelled', l: 'Cancelled', t: 'n' },
        { k: 'first_seen', l: 'First seen', t: 'date' }, { k: 'last_seen', l: 'Last seen', t: 'date' }], r.drivers, { name: 'drivers', open: (d) => siDriverDrawer(q, d.driver_name), empty: 'No driver-named orders in this period.' })}`,
      'Paid orders whose order type is a driver’s name. First and last seen cover all history. Click a driver for the days.')}
    <div class="grid2">
      ${siCard('Delivery apps', siTable('si-t-apps', [{ k: 'channel', l: 'App', t: 'text' }, { k: 'paid', l: 'Paid orders', t: 'n' }, { k: 'v', l: 'Gross sales (SAR)', t: 'sar' }, { k: 'branches', l: 'Branches', t: 'n' }], r.apps, { name: 'delivery_apps' }))}
      ${siCard('Where orders came from', siTable('si-t-src', [{ k: 'source', l: 'LazyWait source', t: 'text' }, { k: 'n', l: 'Paid orders', t: 'n' }], r.sources, { name: 'order_sources' }), 'LAZYWAITPOS = till; LWAPI = LazyWait app and call center; DELIVERECT = delivery apps; Spicy Meal App = our own app')}
    </div>
    <div class="note"><span>Not available: delivery times, routes and driver ratings. LazyWait’s order list has no driver ID, timeline or location.</span></div>`;
  return { period: P, html };
}
async function siDriverDrawer(q, name) {
  const body = siDrawer(`<span>Driver</span> · ${siWs(name)}`, '<div class="skel"></div>');
  try {
    const r = await siApi('delivery/driver', q, { driver: name });
    body.innerHTML = `<div id="si-drvc"></div>${siTable('si-t-drvd', [{ k: 'biz_date', l: 'Business day', t: 'date' }, { k: 'lw_branch', l: 'Branch', t: 'branch' }, { k: 'paid', l: 'Paid orders', t: 'n' }, { k: 'v', l: 'Sales (SAR)', t: 'sar' }, { k: 'cash_h', l: 'Cash collected (SAR)', t: 'sar' }],
      r.days, { name: 'driver_days', open: (d) => siOrdersDrawer(d.lw_branch, d.biz_date, { driver: name }, siWs(name)) })}<div class="muted">Click a day for its orders.</div>`;
    const days = [...new Set(r.days.map((d) => d.biz_date))];
    const brs = [...new Set(r.days.map((d) => d.lw_branch))];
    vizColumns($('#si-drvc', body), { label: 'Paid orders per day', fmt: (v) => v.toLocaleString('en-US'), cats: days.map((d) => ({ label: siDay(d), short: d.slice(8) })),
      bars: brs.map((b) => ({ name: siBName(b), values: days.map((d) => r.days.find((x) => x.biz_date === d && x.lw_branch === b)?.paid ?? 0) })) });
  } catch (e) { body.innerHTML = `<div class="note bad">${esc(e.message)}</div>`; }
}

// ── Customers ──
async function siCustomers(q) {
  const r = await siApi('customers', q);
  const P = r.period, t = r.tiles;
  const fms = [...new Set(r.cohorts.map((c) => c.fm))].sort().slice(-12);
  const ch = new Map(r.cohorts.map((c) => [`${c.fm}|${c.m}`, c.n]));
  const mAdd = (m, n) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const last = P.range.last_complete_biz_date.slice(0, 7);
  const html = `<div class="note"><span>Customers are counted only by a key made from their mobile number on the server (a one-way code). No names or phone numbers are stored in these figures or shown here. Orders without a valid Saudi mobile have no key; one test number sent by a delivery app is left out.</span></div>
    <div class="tiles si-tiles">
      ${siTile('Phone coverage', siP(t.coverage), '', false, 'Paid orders with a customer key over all paid orders.')}
      ${siTile('Customers', siN(t.customers), '', false, 'Different customer keys with a paid order in the period.')}
      ${siTile('New customers', siN(t.new_customers), '', false, 'First paid order anywhere in the chain fell in the period.')}
      ${siTile('Repeat rate', siP(t.repeat_rate), '', false, 'Customers with two or more paid orders in the period.')}
      ${siTile('Average spend per customer (SAR)', siSar(t.avg_spend_h))}
      ${siTile('Orders per customer', siS(siFmt(t.orders_per_customer, 2)))}</div>
    ${siCard('Customers by month', '<div id="si-cm"></div>', `<span>New and returning, the last 18 months.</span> ${r.partial_month ? '<span>* Month in progress.</span>' : ''}`)}
    ${siCard('Retention by first-order month', siHeat(fms.map((m) => `<span data-noi18n>${esc(vizMonth(m, true).short)}</span>`), Array.from({ length: 12 }, (_, i) => `<span data-noi18n>M${i}</span>`),
      (ri, ci) => { const m = mAdd(fms[ri], ci); if (m > last) return null; const base = ch.get(`${fms[ri]}|${fms[ri]}`); return base ? (ch.get(`${fms[ri]}|${m}`) || 0) / base : null; }, (v) => siS(`${siFmt(v * 100, 0)}%`), { max: 0.6 }),
      'Share of each month’s new customers who bought again in later months (M0 = the first month), in the branches chosen')}
    ${siCard('By branch', siTable('si-t-cb', [{ k: 'lw_branch', l: 'Branch', t: 'branch' }, { k: 'customers', l: 'Customers', t: 'n' }, { k: 'avg_spend_h', l: 'Average spend (SAR)', t: 'sar' }, { k: 'identified', l: 'Orders with a customer key', t: 'n' }, { k: 'coverage', l: 'Phone coverage', t: 'pct' }], r.by_branch, { name: 'customers_by_branch' }))}`;
  return { period: P, html, after: (main) => {
    vizColumns($('#si-cm', main), { label: 'Customers by month', fmt: (v) => v.toLocaleString('en-US'), cats: r.monthly.map((m) => { const x = vizMonth(m.m, true); return { label: x.full + (m.m === r.partial_month ? ' *' : ''), short: x.short + (m.m === r.partial_month ? '*' : '') }; }),
      bars: [{ name: 'New customers', values: r.monthly.map((m) => m.new_customers) }, { name: 'Returning customers', values: r.monthly.map((m) => m.customers - m.new_customers) }] });
  } };
}

// ── Orders ──
async function siOrders(q) {
  const r = await siApi('orders', q);
  const P = r.period, k = r.kpis, c = k.cur;
  const hg = siHourGrid(r.hours);
  const html = `<div class="tiles si-tiles">
      ${siTile('Paid orders', siN(c.paid_n), siVs(k, 'paid_n', siN))}
      ${siTile('Orders per day', siS(siFmt(c.paid_n / P.days, 1)), k.prev ? `${siDelta(c.paid_n / P.days, k.prev.paid_n / P.days)}` : '')}
      ${siTile('Cancelled orders', siN(c.cancel_n), `${siSar(c.cancel_h)} <span>SAR</span> ${siDelta(c.cancel_n, k.prev?.cancel_n, { invert: true })}`)}
      ${siTile('Cancellation rate', siP(c.cancel_rate), siVs(k, 'cancel_rate', siP, { pp: true, invert: true }))}
      ${siTile('Refund records', siN(c.refund_records), siVs(k, 'refund_records', siN, { invert: true }))}
      ${siTile('Zero-total orders', siN(c.zero_n), siVs(k, 'zero_n', siN, { invert: true }))}</div>
    ${siCard('Trend: paid orders', '<div id="si-otrend"></div>')}
    ${siCard('Cancelled orders and refund records', '<div id="si-ocanc"></div>')}
    ${siCard('Orders by weekday and hour', hg.html, hg.note)}
    ${siCard('Cancellations, refunds and order-to-payment time by branch', siTable('si-t-ob', [{ k: 'lw_branch', l: 'Branch', t: 'branch' }, { k: 'paid_n', l: 'Paid orders', t: 'n' }, { k: 'cancel_n', l: 'Cancelled', t: 'n' }, { k: 'cancel_rate', l: 'Cancellation rate', t: 'pct' },
      { k: 'cancel_h', l: 'Cancelled value (SAR)', t: 'sar' }, { k: 'refund_records', l: 'Refund records', t: 'n' }, { k: 'zero_n', l: 'Zero-total orders', t: 'n' },
      { k: 'o2p_driver_med', l: 'Driver orders: order to payment (min)', t: 'min' }, { k: 'o2p_ccpick_med', l: 'Call-center pickups: order to payment (min)', t: 'min' }], r.by_branch, { name: 'orders_by_branch' }),
      'Order to payment is the minutes between the order and its payment, a stand-in for how long an order takes. Kitchen preparation time is not available.')}`;
  return { period: P, html, after: (main) => {
    siTrend($('#si-otrend', main), P, r.trend, null, { key: 'paid_n', name: 'Paid orders', label: 'Paid orders', money: false, fmt: (v) => v.toLocaleString('en-US'), dayHref: siOneBranchDay(q, P) });
    const lab = r.trend.map((b) => { const x = siBucketLabel(b, P.gran); return { label: x.full, short: x.short }; });
    vizColumns($('#si-ocanc', main), { label: 'Cancelled orders and refund records', fmt: (v) => v.toLocaleString('en-US'), cats: lab, bars: [{ name: 'Cancelled orders', values: r.trend.map((b) => b.cancel_n) }, { name: 'Refund records', values: r.trend.map((b) => b.refund_records) }] });
  } };
}

// ── Payments ──
const SI_STATUS = { PAID: ['Paid', 'A completed sale'], REFUND: ['Refunded', 'Money given back after a sale'], VOID_REVERSAL: ['Void reversal', 'A paid order taken back (negative total)'], CANCELLED: ['Cancelled', 'Voided before payment; not a sale'] };
async function siPayments(q) {
  const r = await siApi('payments', q);
  const P = r.period, k = r.kpis, c = k.cur;
  const tot = (x) => x.pay_cash_h + x.pay_card_h + x.pay_online_h + x.pay_coupon_h;
  const sh = (x, key) => (tot(x) ? x[key] / tot(x) : null);
  const t = (l, key) => siTile(l, siSar(c[key]), `${siP(sh(c, key))} <span>of payments</span>${k.prev ? ` ${siDelta(sh(c, key), sh(k.prev, key), { pp: true })}` : ''}`);
  const html = `<div class="tiles si-tiles">${t('Cash (SAR)', 'pay_cash_h')}${t('Card / terminal (SAR)', 'pay_card_h')}${t('Online, paid ahead (SAR)', 'pay_online_h')}${t('Coupons (SAR)', 'pay_coupon_h')}</div>
    ${siCard('Payment mix', '<div id="si-pmix"></div>', P.days > 120 ? 'By week' : 'By business day')}
    ${siCard('Order status', siTable('si-t-st', [{ k: 'status', l: 'Status', t: 'label', f: (s) => esc(SI_STATUS[s.status]?.[0] || s.status), csv: (s) => s.status }, { k: 'n', l: 'Records', t: 'n' }, { k: 'v', l: 'Amount (SAR)', t: 'sar' }, { k: 'm', l: 'Meaning', t: 'label', v: (s) => SI_STATUS[s.status]?.[1] || '' }], r.status, { name: 'order_status' }), 'Orders left unpaid in LazyWait are kept but not shown here.')}
    ${siCard('Payment methods (as recorded)', siTable('si-t-pm', [{ k: 'method', l: 'Method', t: 'name' }, { k: 'pay_class', l: 'Class', t: 'label' }, { k: 'lines', l: 'Payment lines', t: 'n' }, { k: 'v', l: 'Amount (SAR)', t: 'sar' }, { k: 'branches', l: 'Branches', t: 'n' }], r.methods, { name: 'payment_methods' }), 'Names exactly as typed in LazyWait, never merged.')}
    ${siCard('Till closings', siTable('si-t-cl', [{ k: 'business_date', l: 'Business day', t: 'date' }, { k: 'closed_at', l: 'Closed at', t: 'text', f: (x) => siS(esc(fmtTime(x.closed_at))) }, { k: 'lw_branch', l: 'Branch', t: 'branch' }, { k: 'closed_by', l: 'User', t: 'name' },
      { k: 'sales_h', l: 'Sales (SAR)', t: 'sar' }, { k: 'cash_system_h', l: 'Cash expected (SAR)', t: 'sar' }, { k: 'cash_counted_h', l: 'Cash counted (SAR)', t: 'sar' }, { k: 'difference_h', l: 'Difference (SAR)', t: 'sar', f: (x) => (x.difference_h ? `<b>${siSar(x.difference_h)}</b>` : siSar(x.difference_h)) },
      { k: 'app_h', l: 'Paid in our app (SAR)', t: 'sar' }, { k: 'left_h', l: 'Difference without it (SAR)', t: 'sar' }],
      r.closings, { name: 'closings', empty: 'No till closings brought in for this period (Till Sales screen).' }), 'By business day, from the Till Sales (LazyWait) screen')}`;
  return { period: P, html, after: (main) => {
    const lab = r.trend.map((b) => { const x = siBucketLabel(b, P.days > 120 ? 'week' : 'day'); return { label: x.full, short: x.short }; });
    vizColumns($('#si-pmix', main), { label: 'Payment mix', cats: lab, bars: [['Cash', 'pay_cash_h'], ['Card / terminal', 'pay_card_h'], ['Online', 'pay_online_h'], ['Coupons', 'pay_coupon_h']].map(([n, key]) => ({ name: n, values: r.trend.map((b) => b[key] / 100) })) });
  } };
}

// ── Alerts ──
const SI_TRIAGE = [['open', 'Open'], ['investigating', 'Investigating'], ['resolved', 'Resolved'], ['dismissed', 'Dismissed']];
const SI_SEV = { High: 'b-REJECTED', Medium: '', Low: 'b-DONE' };
function siAlertCard(a) {
  return `<button type="button" class="card si-alert" data-alert="${esc(a.alert_key)}"><div class="row"><span class="badge ${SI_SEV[a.severity] || ''}">${esc(a.severity)}</span>
    <span class="badge">${esc(a.category)}</span>${a.lw_branch ? siB(a.lw_branch) : ''}<div class="grow"></div><span class="badge">${esc((SI_TRIAGE.find(([k]) => k === a.triage.status) || [, 'Open'])[1])}</span></div>
    <div class="si-alert-t" data-noi18n dir="auto">${esc(LANG === 'ar' ? a.title_ar || a.title_en : a.title_en)}</div></button>`;
}
function siWireAlertCards(root, data) {
  if (!data) return;
  root.querySelectorAll('[data-alert]').forEach((b) => { b.onclick = () => siAlertDrawer(data.alerts.find((a) => a.alert_key === b.dataset.alert)); });
}
function siAlertDrawer(a) {
  const ar = LANG === 'ar';
  const L = (x) => (x == null ? siS(null) : siS(esc(`${siFmt(x, Math.abs(x) < 100 ? 2 : 0)}`)));
  const body = siDrawer(`<span class="badge ${SI_SEV[a.severity] || ''}">${esc(a.severity)}</span> <span data-noi18n dir="auto">${esc(ar ? a.title_ar || a.title_en : a.title_en)}</span>`, `
    <div class="note"><span>An alert is a statistical signal to look at, not a finding about any person.</span></div>
    <dl class="si-dl"><dt>Category</dt><dd>${esc(a.category)}</dd><dt>Branch</dt><dd>${a.lw_branch ? siB(a.lw_branch) : siS(null)}</dd>
      <dt>Period</dt><dd>${siS(esc(siRange(a.period_from, a.period_to)))}</dd><dt>Compared with</dt><dd data-noi18n dir="auto">${esc(a.baseline || '')}</dd>
      <dt>Observed</dt><dd>${L(a.observed?.value)} <span data-noi18n>${esc(a.observed?.unit || '')}</span></dd>
      <dt>Expected</dt><dd>${L(a.expected?.value)}${a.expected?.n_obs ? ` (<span>from</span> <span data-noi18n>${a.expected.n_obs}</span> <span>earlier periods</span>)` : ''}</dd>
      ${a.expected?.range ? `<dt>Normal range</dt><dd>${L(a.expected.range[0])} – ${L(a.expected.range[1])}</dd>` : ''}
      <dt>Difference</dt><dd>${L(a.variance?.abs)}${a.variance?.pct != null ? ` · ${siS(`${siFmt(a.variance.pct, 1)}%`)}` : ''}${a.variance?.z != null ? ` · <span>z</span> ${siS(siFmt(a.variance.z, 1))}` : ''}</dd>
      <dt>First detected</dt><dd>${siS(esc(fmtTime(a.first_detected_at)))}</dd><dt>Last detected</dt><dd>${siS(esc(fmtTime(a.detected_at)))}</dd></dl>
    <h3>Facts</h3><ul>${(a.facts || []).map((f) => `<li data-noi18n dir="auto">${esc(f)}</li>`).join('')}</ul>
    ${a.hypotheses?.length ? `<h3>Possible explanations (not checked)</h3><ul>${a.hypotheses.map((f) => `<li data-noi18n dir="auto">${esc(f)}</li>`).join('')}</ul>` : ''}
    ${a.recommended?.length ? `<h3>What to look at</h3><ul>${a.recommended.map((f) => `<li data-noi18n dir="auto">${esc(f)}</li>`).join('')}</ul>` : ''}
    ${a.lw_branch && a.period_to ? `<button class="btn" type="button" data-si-day>Open the orders of the last day</button>` : ''}
    <h3>Follow-up</h3><form class="stack" id="si-tri"><label class="f">Status<select class="input" name="status">${SI_TRIAGE.map(([v, l]) => opt(v, l, a.triage.status)).join('')}</select></label>
      <label class="f">Note<textarea class="input" name="note" rows="3">${esc(a.triage.note || '')}</textarea></label>
      ${a.triage.by ? `<div class="muted"><span>Last change:</span> <span data-noi18n>${esc(a.triage.by)} · ${esc(fmtTime(a.triage.at))}</span></div>` : ''}
      <div class="row"><div class="grow"></div><button class="btn primary">Save</button></div></form>
    ${a.history?.length > 1 ? `<h3>Follow-up history</h3><ul>${a.history.map((h) => `<li><span data-noi18n>${esc(fmtTime(h.at))} · ${esc(h.by || '')}</span> · ${esc((SI_TRIAGE.find(([k]) => k === h.status) || [, h.status])[1])}${h.note ? ` · <span data-noi18n dir="auto">${esc(h.note)}</span>` : ''}</li>`).join('')}</ul>` : ''}`);
  const d = body.querySelector('[data-si-day]');
  if (d) d.onclick = () => siOrdersDrawer(a.lw_branch, a.period_to);
  const f = body.querySelector('#si-tri');
  f.onsubmit = (e) => {
    e.preventDefault();
    busy(f.querySelector('.btn.primary'), async () => {
      await api('PUT', `/api/si/alerts/${encodeURIComponent(a.alert_key)}/triage`, { status: f.status.value, note: f.note.value });
      toast('Saved');
      document.querySelector('.si-drawer-bg')?.remove();
      router(true);
    });
  };
}
async function siAlerts(q) {
  const r = await GET('/api/si/alerts?' + qs({ status: q.status || 'active', severity: q.severity || '', category: q.category || '', branches: q.branches || '' }));
  const cats = r.categories || [];
  const html = `<div class="note"><span>Alerts are checked every night after the night sync, for the last complete business day. Each compares a figure with the same branch’s own history (same weekday of the previous 8 weeks, or the previous weeks). They are signals to look at, not findings about any person.</span>
      ${r.target_biz_date ? `<div><span>Last check:</span> ${siD(r.target_biz_date)} · <span data-noi18n>${esc(fmtTime(r.generated_at))}</span></div>` : '<div>No check has run yet.</div>'}</div>
    <form class="card no-print filters" id="si-af">
      <label class="f">Status<select class="input" name="status">${[['active', 'Open and investigating'], ['all', 'All'], ...SI_TRIAGE].map(([v, l]) => opt(v, l, q.status || 'active')).join('')}</select></label>
      <label class="f">Severity<select class="input" name="severity"><option value="">All</option>${['High', 'Medium', 'Low'].map((s) => opt(s, s, q.severity)).join('')}</select></label>
      <label class="f">Category<select class="input" name="category"><option value="">All</option>${cats.map((s) => opt(s, s, q.category)).join('')}</select></label>
      <button class="btn primary">Show</button><span class="muted"><span data-noi18n>${r.alerts.length}</span> <span>shown</span> · <span data-noi18n>${r.counts?.total ?? 0}</span> <span>detected</span></span></form>
    <div class="tiles si-tiles">${['High', 'Medium', 'Low'].map((s) => siTile(s, siN(r.counts?.[s] ?? 0), '', s === 'High' && r.counts?.High > 0)).join('')}</div>
    ${r.backtest?.length ? siCard('Alert rate check', '<div id="si-bt"></div>', 'The same rules run on each of the previous 14 business days, to show how many alerts a normal day raises.') : ''}
    <div class="si-alerts">${r.alerts.length ? r.alerts.map(siAlertCard).join('') : '<div class="empty">No alerts match.</div>'}</div>`;
  return { period: null, html, after: (main) => {
    const f = $('#si-af', main);
    f.onsubmit = (e) => { e.preventDefault(); location.hash = siHref(q, { tab: 'alerts', ...Object.fromEntries(new FormData(f)) }); };
    siWireAlertCards(main, r);
    if (r.backtest?.length) vizColumns($('#si-bt', main), { label: 'Alerts per day', fmt: (v) => v.toLocaleString('en-US'), cats: r.backtest.map((b) => ({ label: siDay(b.date), short: b.date.slice(8) })), bars: ['High', 'Medium', 'Low'].map((s) => ({ name: s, values: r.backtest.map((b) => b[s] || 0) })) });
  } };
}

// ── Data quality ──
async function siQuality(q) {
  const r = await GET('/api/si/quality');
  const admin = state.me?.role === 'ADMIN';
  const R = siMeta.range;
  const runCols = [{ k: 'started_at', l: 'Started', t: 'text', f: (x) => siS(esc(fmtTime(x.started_at))) }, { k: 'kind', l: 'Run', t: 'text' }, { k: 'status', l: 'Result', t: 'text', f: (x) => `<span class="badge ${x.status === 'OK' ? 'b-DONE' : x.status === 'FAILED' || x.status === 'PARTIAL' ? 'b-REJECTED' : ''}" data-noi18n>${esc(x.status)}</span>` },
    { k: 'date_from', l: 'From', t: 'date' }, { k: 'date_to', l: 'To', t: 'date' }, { k: 'orders', l: 'Orders', t: 'n' }, { k: 'details', l: 'Order details', t: 'n' }, { k: 'requests', l: 'LazyWait requests', t: 'n' },
    { k: 'failed', l: 'Branches that did not answer', t: 'text', v: (x) => (x.failed_branches || []).map(siBName).join(', '), f: (x) => ((x.failed_branches || []).length ? x.failed_branches.map(siB).join(', ') : siS(null)) }, { k: 'note', l: 'Note', t: 'text' }];
  const covCols = [{ k: 'lw_id', l: 'Branch', t: 'branch' }, { k: 'city', l: 'City', t: 'text' }, { k: 'first_biz_date', l: 'First trading day', t: 'date' }, { k: 'last_biz_date', l: 'Last trading day', t: 'date' },
    { k: 'paid_orders', l: 'Paid orders', t: 'n' }, { k: 'detail_share', l: 'Orders with detail (since detail start)', t: 'pct', v: (b) => r.detail[b.lw_id] ?? null },
    { k: 'cutoff_hour', l: 'Business day ends', t: 'n', f: (b) => (admin ? `<select class="input small no-print" data-cut="${esc(b.lw_id)}">${[0, 1, 2, 3, 4, 5, 6].map((h) => opt(h, `${String(h).padStart(2, '0')}:00`, b.cutoff_hour)).join('')}</select><span class="print-only" data-noi18n>${String(b.cutoff_hour).padStart(2, '0')}:00</span>` : siS(`${String(b.cutoff_hour).padStart(2, '0')}:00`)) }];
  const golden = r.golden;
  const html = `<div class="tiles si-tiles">
      ${siTile('History available', siS(R.data_from ? esc(siRange(R.data_from, R.data_to)) : null))}
      ${siTile('Order records', siN(r.orders))}
      ${siTile('Branch-days checked against LazyWait', siN(r.reconcile.branch_days), `${siN(r.reconcile.exact)} <span>match exactly</span>`, r.reconcile.branch_days > r.reconcile.exact)}
      ${siTile('Branches', siN((siMeta.branches || []).filter((b) => !b.ignored).length))}
      ${siTile('LazyWait link', siMeta.lazywait_connected ? '<span>Connected</span>' : '<span>Not set up</span>', '', !siMeta.lazywait_connected)}</div>
    ${!siMeta.lazywait_connected ? '<div class="note warn"><span>LazyWait is not connected yet. Until the administrator connects it in Settings, only the archive is shown and nothing new arrives.</span></div>' : ''}
    ${siCard('How the data arrives', `<ol class="si-defs"><li>Archive: LazyWait orders from 11 Sep 2023 to 30 Nov 2026, brought in once and checked against its manifest (row counts, totals, checksums).</li>
      <li>Every hour (at :05): LazyWait’s order list for yesterday and today, all branches, read only.</li>
      <li>Every night (from 05:30): each new order’s detail (menu lines, payments, user), a check of the last 3 days against LazyWait’s own daily totals, the menu, then the alerts.</li>
      <li>The same orders feed Delivery Drivers and Customer insights; nothing is read twice.</li>
      <li>Customer names and phone numbers are never stored here; the phone becomes a one-way key on arrival.</li></ol>`)}
    ${siCard('Branches and coverage', siTable('si-t-cov', covCols, (siMeta.branches || []).filter((b) => !b.ignored), { name: 'branch_coverage' }), admin ? 'Changing a branch’s cut-off recalculates its business days and every figure.' : '')}
    ${siCard('Days that do not match LazyWait’s own totals', siTable('si-t-rec', [{ k: 'cal_date', l: 'Calendar day', t: 'date' }, { k: 'lw_branch', l: 'Branch', t: 'branch' }, { k: 'lw_orders', l: 'LazyWait orders', t: 'n' }, { k: 'our_orders', l: 'Our orders', t: 'n' },
      { k: 'lw_gross_h', l: 'LazyWait gross (SAR)', t: 'sar' }, { k: 'our_gross_h', l: 'Our gross (SAR)', t: 'sar' }, { k: 'lw_vat_h', l: 'LazyWait VAT (SAR)', t: 'sar' }, { k: 'our_vat_h', l: 'Our VAT (SAR)', t: 'sar' }, { k: 'checked_at', l: 'Checked', t: 'text', f: (x) => siS(esc(fmtTime(x.checked_at))) }],
      r.mismatches, { name: 'reconciliation_mismatches', empty: r.reconcile.branch_days ? 'None: every checked day matches.' : 'No day has been checked against LazyWait yet.' }), 'Paid orders by calendar day (LazyWait’s own day), the last 120 days')}
    ${siCard('Control figures', golden ? `<div class="note ${golden.ok ? 'ok' : 'bad'}">${golden.ok ? '<span>The archive reproduces the control figures exactly (04:00 cut-off).</span>' : `<span>Differences found:</span> <span data-noi18n>${golden.diffs}</span>`} <span>Checked</span> <span data-noi18n>${esc(fmtTime(golden.at))}</span></div>` : '<div class="muted">The control check (rows, sums per status, months, branches, channels) runs with the automated tests; it has not been run on this server.</div>')}
    ${siCard('Sync runs', `${admin ? `<form class="row no-print" id="si-sync"><label class="f">From<input class="input" type="date" name="from" value="${esc(addDays(R.last_complete_biz_date || new Date().toISOString().slice(0, 10), -1))}"></label><label class="f">To<input class="input" type="date" name="to" value="${esc(R.open_biz_date || '')}"></label><button class="btn">Read again from LazyWait</button></form>` : ''}
      ${siTable('si-t-runs', runCols, r.runs, { name: 'sync_runs' })}`, 'The latest 50')}`;
  return { period: null, html, after: (main) => {
    main.querySelectorAll('[data-cut]').forEach((s) => { s.onchange = () => busy(s, async () => { await api('PUT', `/api/si/branches/${encodeURIComponent(s.dataset.cut)}/cutoff`, { hour: Number(s.value) }); toast('Saved'); router(true); }); });
    const f = $('#si-sync', main);
    if (f) f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector('.btn'), async () => { await api('POST', '/api/si/sync', { from: f.from.value, to: f.to.value }); toast('Started. It runs in the background.'); }); };
  } };
}
