'use strict';
// Reads Moyasar's fee invoice PDF, without any library. The invoice is printed by a browser (Skia/PDF): text is written as glyph numbers,
// and each font carries a table back to letters. Only the plain parts are looked for (the INV number, dates, SAR amounts, VAT numbers),
// so the Arabic around them does not matter. What cannot be found is listed in `missing`; nothing is guessed.
const zlib = require('node:zlib');

const MAX_OBJECTS = 3000, MAX_STREAM = 4e6;
const MOYASAR_VAT = '310098049100003';

function objects(buf) {
  const s = buf.toString('latin1'), out = new Map(), re = /(?:^|[\r\n])(\d+) 0 obj\b/g;
  for (let m; (m = re.exec(s)) && out.size < MAX_OBJECTS;) {
    const from = re.lastIndex, st = s.indexOf('stream', from), end = s.indexOf('endobj', from);
    if (end < 0) break;
    const stream = st >= 0 && st < end;
    const dict = s.slice(from, stream ? st : end);
    let body = null;
    if (stream && !/\/Subtype\s*\/Image|\/Length1/.test(dict)) {            // pictures and font programs are not needed
      const a = st + (s[st + 6] === '\r' ? 8 : 7), z = s.indexOf('endstream', a);
      if (z > a) {
        try { body = (/FlateDecode/.test(dict) ? zlib.inflateSync(buf.subarray(a, z), { maxOutputLength: MAX_STREAM, finishFlush: zlib.constants.Z_SYNC_FLUSH }) : buf.subarray(a, z)).toString('latin1'); } catch { body = null; }
        re.lastIndex = z;
      }
    }
    out.set(m[1], { dict, body });
  }
  return out;
}
const letters = (hex) => (hex.match(/.{4}/g) || []).map((h) => String.fromCharCode(parseInt(h, 16))).join('');
/** A font's table from glyph number to letter. */
function glyphs(cmap) {
  const to = new Map(), wide = !/begincodespacerange\s*<..>/.test(cmap);
  for (const b of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of b[1].matchAll(/<(\w+)>\s*<(\w+)>/g)) to.set(parseInt(m[1], 16), letters(m[2]));
  for (const b of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const m of b[1].matchAll(/<(\w+)>\s*<(\w+)>\s*<(\w+)>/g)) {
    const a = parseInt(m[1], 16), z = Math.min(parseInt(m[2], 16), a + 500), first = parseInt(m[3], 16);
    for (let i = a; i <= z; i += 1) to.set(i, String.fromCharCode(first + i - a));
  }
  return { to, wide };
}
/** The document's pieces of text, one for each paragraph or cell the browser marked. */
function pieces(buf) {
  const objs = objects(buf), out = [];
  for (const { dict } of objs.values()) {
    if (!/\/Type\s*\/Page\b(?!s)/.test(dict)) continue;
    const fonts = new Map();
    for (const m of dict.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
      const uni = /\/ToUnicode (\d+) 0 R/.exec(objs.get(m[2])?.dict || '');
      const cmap = uni && objs.get(uni[1])?.body;
      if (cmap) fonts.set(m[1], glyphs(cmap));
    }
    const body = objs.get(/\/Contents (\d+) 0 R/.exec(dict)?.[1])?.body;
    if (!body) continue;
    let font = null, cur = '';
    const push = () => { const t = cur.replace(/\u0000/g, '').replace(/\s+/g, ' ').trim(); if (t) out.push(t); cur = ''; };
    for (const m of body.matchAll(/\/MCID (\d+)|\/(F\d+) [\d.]+ Tf|<([0-9A-Fa-f]+)> Tj/g)) {
      if (m[1] !== undefined) push();
      else if (m[2]) font = fonts.get(m[2]) || null;
      else if (font) for (const g of m[3].match(font.wide ? /.{4}/g : /.{2}/g) || []) cur += font.to.get(parseInt(g, 16)) ?? '';
    }
    push();
  }
  return out;
}
const iso = (d) => { const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(d); return m && m[2] <= '12' && m[1] <= '31' ? `${m[3]}-${m[2]}-${m[1]}` : null; };

/** { invoice_no, invoice_date, net_h, vat_h, total_h, period_from, period_to, buyer_vat, transfer_id, missing }. Money in halalas. */
function read(buf) {
  const list = pieces(buf), text = list.join('\n');
  const amounts = [...text.matchAll(/SAR ?(\d[\d,]*\.\d{2})\b/g)].map((m) => Math.round(Number(m[1].replace(/,/g, '')) * 100));
  const [net, vat, total] = amounts.slice(-3), sums = amounts.length >= 3 && net + vat === total;
  const days = [...text.matchAll(/(?<!\d)\d{2}-\d{2}-\d{4}(?!\d)/g)].map((m) => iso(m[0])).filter(Boolean);
  const vatNos = [...text.matchAll(/(?<!\d)3\d{13}3(?!\d)/g)].map((m) => m[0]);
  const r = {
    invoice_no: /INV-\d+/.exec(text)?.[0] || null, invoice_date: days[0] || null,
    net_h: sums ? net : null, vat_h: sums ? vat : null, total_h: sums ? total : null,
    period_from: days.length >= 3 ? days.slice(1, 3).sort()[0] : null, period_to: days.length >= 3 ? days.slice(1, 3).sort()[1] : null,
    buyer_vat: vatNos.some((v) => v !== MOYASAR_VAT),
    transfer_id: /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.exec(text)?.[0] || null,
  };
  r.missing = ['invoice_no', 'invoice_date', 'total_h'].filter((k) => r[k] === null);
  return r;
}
module.exports = { read, pieces };
