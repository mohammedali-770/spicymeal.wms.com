'use strict';
// Reads the figures out of a Locate invoice PDF, without any library. Locate makes its invoices with mPDF, which writes each piece of text
// as plain UTF-16 with its position on the page, so the text can be picked up directly. Any other PDF (a scan, a photo, a new
// layout) is not guessed at: read() returns what it could not find in `missing`, and the person types the invoice instead.
const zlib = require('node:zlib');

const MAX_STREAMS = 200, MAX_STREAM_BYTES = 4e6, MAX_TEXTS = 20000;

// "(…)" of a PDF content stream → text. Returns [text, position after the closing bracket].
function pdfString(s, i) {
  let out = '', depth = 1;
  for (i += 1; i < s.length; i += 1) {
    let c = s[i];
    if (c === '\\') {
      c = s[++i];
      const oct = /^[0-7]{1,3}/.exec(s.slice(i, i + 3));
      if (oct) { out += String.fromCharCode(parseInt(oct[0], 8) & 255); i += oct[0].length - 1; } else if (c === '\n') { /* a broken line */ } else out += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[c] ?? c;
    } else if (c === '(') { depth += 1; out += c; } else if (c === ')') { depth -= 1; if (!depth) break; out += c; } else out += c;
  }
  let t = '';
  for (let k = 0; k + 1 < out.length; k += 2) t += String.fromCharCode((out.charCodeAt(k) << 8) | out.charCodeAt(k + 1));
  return [t, i + 1];
}
const ARABIC = /[\u0600-\u06ff\ufb50-\ufdff\ufe70-\ufeff]/;
// Arabic is stored as drawn (last letter first, joined shapes): put it back in reading order with ordinary letters.
const readable = (t) => (ARABIC.test(t) ? [...t].reverse().join('').normalize('NFKC') : t).replace(/[\ue000-\uf8ff]/g, '').replace(/ﬀ/g, 'ff').replace(/ﬁ/g, 'fi').replace(/\s+/g, ' ').trim();

/** The pages of the PDF, each a list of {x, y, t}. */
function pages(buf) {
  const s = buf.toString('latin1');
  const out = [];
  let n = 0, total = 0;
  for (const m of s.matchAll(/\/Filter\s*\/FlateDecode[^>]*>>\s*stream\r?\n/g)) {
    if (++n > MAX_STREAMS || total > MAX_TEXTS) break;
    const from = m.index + m[0].length, to = s.indexOf('endstream', from);
    if (to < 0) break;
    let c;
    try { c = zlib.inflateSync(buf.subarray(from, to), { maxOutputLength: MAX_STREAM_BYTES, finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString('latin1'); } catch { continue; }
    const texts = [];
    const at = /BT\s+(-?[\d.]+)\s+(-?[\d.]+)\s+Td/g;
    for (let b; (b = at.exec(c)) && total <= MAX_TEXTS;) {
      let i = at.lastIndex, t = '';
      while (i < c.length) {
        if (c[i] === '(') { const [part, next] = pdfString(c, i); t += part; i = next; } else if (c.startsWith('ET', i)) break; else i += 1;
      }
      at.lastIndex = i;
      t = readable(t);
      if (t) { texts.push({ x: Number(b[1]), y: Number(b[2]), t }); total += 1; }
    }
    if (texts.length) out.push(texts);
  }
  return out;
}
/** A page's rows, top to bottom; each row's texts left to right. */
function rows(texts) {
  const out = [];
  for (const w of [...texts].sort((a, b) => b.y - a.y)) {
    const r = out[out.length - 1];
    if (r && r.y - w.y <= 5) r.cells.push(w); else out.push({ y: w.y, cells: [w] });
  }
  return out.map((r) => r.cells.sort((a, b) => a.x - b.x).map((c) => c.t));
}

const NUM = /^-?\d[\d,]*(\.\d+)?-?$/;
const toH = (t) => { const neg = /^-|-$/.test(t); const h = Math.round(Number(t.replace(/[,-]/g, '')) * 100); return neg ? -h : h; };
const nums = (row) => row.filter((t) => NUM.test(t));
const rowText = (row) => row.join(' ').toLowerCase();
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const KINDS = [['PAID', /paid orders commission/], ['SALES', /sales commission/], ['DELIVERY', /delivery offers/], ['OTHER', /other charges/]];
const label = (row) => row.filter((t) => !NUM.test(t) && !/%/.test(t)).map((t) => t.replace(/^\/|\/$/g, '').trim()).filter(Boolean).sort((a, b) => ARABIC.test(a) - ARABIC.test(b)).join(' / ');

/** The invoice's fields, or `missing` with the names of what was not found. Money in halalas, rates in hundredths of a percent. */
function read(buf) {
  const all = pages(buf).map(rows);
  const flat = all.flat();
  const inv = { lines: [], charges: [], transactions: [] };
  const value = (re) => { const r = flat.find((x) => re.test(rowText(x))); return r ? r.filter((t) => !re.test(t.toLowerCase())) : []; };
  inv.locate_no = value(/^order number|\border number\b/).map((t) => /R\d{3,}/.exec(t)?.[0]).find(Boolean) || null;
  inv.issue_date = value(/\border date\b/).map((t) => /\d{4}-\d{2}-\d{2}/.exec(t)?.[0]).find(Boolean) || null;
  const per = value(/\border period\b/).map((t) => /^([a-z]+) (\d{4})$/i.exec(t)).find((m) => m && MONTHS.includes(m[1].toLowerCase()));
  inv.period = per ? `${per[2]}-${String(MONTHS.indexOf(per[1].toLowerCase()) + 1).padStart(2, '0')}` : null;
  inv.locate_branch = value(/\bbranch name\b/)[0] || null;

  // the charges: everything between the table's heading and "Sub Total"
  for (const page of all) {
    const start = page.findIndex((r) => r.includes('Description')), end = page.findIndex((r) => /sub total/.test(rowText(r)));
    if (start < 0 || end < start) continue;
    for (const r of page.slice(start + 1, end)) {
      const n = nums(r);
      if (!n.length) continue;
      const rate = r.map((t) => /^%?(\d+(?:\.\d+)?)%?$/.exec(t.includes('%') ? t.replace(/\s/g, '') : '')).find(Boolean);
      inv.lines.push({ kind: KINDS.find(([, re]) => re.test(rowText(r)))?.[0] || 'UNKNOWN', label: label(r).slice(0, 150), base_h: n.length > 1 ? toH(n[1]) : null,
        rate_bp: rate ? Math.round(Number(rate[1]) * 100) : null, amount_h: toH(n[0]) });
    }
    const amount = (re) => { const r = page.slice(end).find((x) => re.test(rowText(x)) && nums(x).length); return r ? toH(nums(r)[0]) : null; };
    inv.subtotal_h = amount(/sub total/); inv.vat_h = amount(/\btax\b/); inv.total_h = amount(/^[\d,.\s-]*total$/);
    break;
  }
  for (const page of all) {
    const head = page.findIndex((r) => r.includes('Total orders value'));
    if (head >= 0) {
      const n = nums(page.slice(head).find((r) => nums(r).length >= 3) || []);
      if (n.length >= 3) { inv.online_h = toH(n[1]); inv.orders_h = toH(n[2]); }
    }
    if (page.some((r) => /balance statement/.test(rowText(r)))) {
      const st = (re, i) => { const r = page.find((x) => re.test(rowText(x)) && nums(x).length); return r ? toH(nums(r)[Math.min(i, nums(r).length - 1)]) : 0; };
      inv.statement = { previous_h: st(/previous balance/, 0), codes_h: st(/\bcodes\b/, 1), offers_h: st(/\boffers\b/, 1), paid_orders_h: st(/paid orders/, 1), transferred_h: st(/transfer to restaurant/, 1), payable_h: st(/account payable/, 0) };
    }
    if (page.some((r) => /charge list/.test(rowText(r)))) {
      for (const r of page) { const n = nums(r); if (n.length === 2 && toH(n[0]) !== 0) inv.charges.push({ label: label(r).slice(0, 150), count: Number(n[1].replace(/,/g, '')), amount_h: toH(n[0]) }); }
    }
    if (page.some((r) => /transaction list/.test(rowText(r)))) {
      for (const r of page) { const n = nums(r); if (n.length === 2 && /^[a-z ]+$/i.test(r[0])) inv.transactions.push({ type: r[0].toLowerCase().slice(0, 40), amount_h: toH(n[0]), ref: n[1].slice(0, 30) }); }
    }
  }
  inv.missing = ['locate_no', 'period', 'subtotal_h', 'vat_h', 'total_h', 'orders_h'].filter((k) => inv[k] === null || inv[k] === undefined);
  if (!inv.lines.length) inv.missing.push('lines');
  return inv;
}

module.exports = { read, _pages: pages, _rows: rows };
