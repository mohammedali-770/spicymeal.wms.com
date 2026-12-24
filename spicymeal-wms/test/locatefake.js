'use strict';
// A made-up Locate invoice PDF, written the way Locate's invoices are (mPDF: UTF-16 text pieces with their position, Arabic stored as drawn).
const zlib = require('node:zlib');

const drawn = (t) => (/[\u0600-\u06ff]/.test(t) ? [...t].reverse().join('') : t);
function piece(x, y, t) {
  const bytes = [...drawn(t)].flatMap((c) => [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 255]);
  const s = bytes.map((b) => (b === 0x28 || b === 0x29 || b === 0x5c ? `\\${String.fromCharCode(b)}` : String.fromCharCode(b))).join('');
  return `q 0 Tr BT ${x.toFixed(3)} ${y.toFixed(3)} Td  (${s}) Tj ET Q\n`;
}
const f2 = (h) => { const s = (Math.abs(h) / 100).toLocaleString('en-US', { minimumFractionDigits: 2 }); return h < 0 ? `${s}-` : s; };
/** o: {no, branch, month: 'November 2026', date, orders, lines: [[label, base, rate, amount]], subtotal, vat, total, charges, transactions} in halalas. */
function locatePdf(o) {
  const sum = o.lines.reduce((a, l) => a + l[3], 0), subtotal = o.subtotal ?? sum, vat = o.vat ?? Math.round(subtotal * 0.15), total = o.total ?? subtotal + vat;
  const sent = o.orders - total;
  const pages = [
    [[50, 700, 'Branch Name'], [350, 702, o.branch], [500, 701, 'اسم الفرع'], [50, 500, 'Order Number'], [400, 502, `${o.no}#`], [50, 470, 'Order Date'], [400, 472, o.date], [50, 440, 'Order Period'], [350, 442, o.month],
      [90, 400, 'Total'], [170, 400, '%'], [230, 400, 'Amount'], [400, 400, 'Description'],
      ...o.lines.flatMap(([label, base, rate, amount], i) => [[100, 370 - i * 25, f2(amount)], ...(rate ? [[170, 370 - i * 25, `%${rate}`]] : []), [220, 370 - i * 25, f2(base)], [430, 370 - i * 25, `${label} /`]]),
      [100, 200, f2(subtotal)], [500, 200, 'Sub Total'], [100, 175, f2(vat)], [500, 175, 'Tax %15'], [100, 150, f2(total)], [520, 150, 'Total']],
    [[50, 780, 'Cash paid orders'], [240, 780, 'Online paid orders'], [450, 780, 'Total orders value'], [150, 750, '0.00'], [300, 750, f2(o.orders)], [500, 750, f2(o.orders)]],
    [[450, 800, ' / Balance Statement'], [100, 780, '0.00'], [450, 780, 'Previous Balance /'], [100, 755, f2(total)], [450, 755, 'Invoice Amount /'], [100, 730, f2(total)], [200, 730, '0.00'], [450, 730, 'Codes /'], [100, 705, f2(total)], [200, 705, '0.00'], [450, 705, 'Offers /'],
      [100, 680, f2(total - o.orders)], [200, 680, f2(o.orders)], [450, 680, 'Paid Orders /'], [100, 655, '0.00'], [200, 655, f2(sent)], [450, 655, 'Transfer to Restaurant /'], [100, 610, '0.00'], [450, 610, 'Account Payable /']],
    [[450, 800, ' / Charge list'], [100, 780, '0.00'], [150, 780, '0'], [300, 780, 'Charges - Device'], ...(o.charges || []).flatMap(([label, n, h], i) => [[100, 755 - i * 25, f2(h)], [150, 755 - i * 25, String(n)], [300, 755 - i * 25, label]])],
    [[450, 800, ' / Transaction list'], [50, 780, 'Type'], [250, 780, 'Amount'], [450, 780, 'Ref#'], ...(o.transactions || [['transfer', sent, '9001']]).flatMap(([t, h, ref], i) => [[180, 755 - i * 25, t], [300, 755 - i * 25, f2(h)], [500, 755 - i * 25, ref]])],
  ];
  const parts = [Buffer.from('%PDF-1.4\n', 'latin1')];
  pages.forEach((p, i) => {
    const z = zlib.deflateSync(Buffer.from(p.map((x) => piece(...x)).join(''), 'latin1'));
    parts.push(Buffer.from(`${i + 1} 0 obj\n<</Filter /FlateDecode /Length ${z.length}>>\nstream\n`, 'latin1'), z, Buffer.from('\nendstream\nendobj\n', 'latin1'));
  });
  parts.push(Buffer.from('%%EOF', 'latin1'));
  return Buffer.concat(parts);
}
/** An invoice with the usual four charges. sales and paid: the rates in percent; delivery and other in halalas. */
function usual({ no, branch, month = 'November 2026', date = '2026-11-30', orders = 1150000, sales = 6, paid = 2.5, delivery = 100000, other = 0, ...rest }) {
  const net = Math.round(orders / 1.15);
  return locatePdf({ no, branch, month, date, orders, lines: [['Sales commission', net, sales.toFixed(2), Math.round(net * sales / 100)], ['Paid orders commission', orders, paid.toFixed(2), Math.round(orders * paid / 100)],
    ['Delivery Offers', delivery, null, delivery], ['Other charges', other, null, other]], charges: other ? [['Charges - Deduct', 2, other]] : [], ...rest });
}
module.exports = { locatePdf, usual };
