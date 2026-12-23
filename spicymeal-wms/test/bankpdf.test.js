'use strict';
// Bank statement PDFs: the reader (public/pdfstatement.js) and the rule that a PDF is imported whole or not at all.
// The statement is drawn here with made-up lines marked TEST. It is no real bank's layout.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { openDb } = require('../src/db');
const { addDays, today } = require('../src/services');
const B = require('../src/bank');
const PS = require('../public/pdfstatement');

// ── a small PDF: pages of [x, y, text] in Helvetica 9 ──
function pdf(pages) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  pages.forEach((texts, i) => {
    const c = texts.map(([x, y, t]) => `BT /F1 9 Tf ${x} ${y} Td (${t.replace(/[\\()]/g, '\\$&')}) Tj ET`).join('\n');
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
  });
  let out = '%PDF-1.4\n'; const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return new Uint8Array(Buffer.from(out, 'latin1'));
}
const FIELDS = { date: ['transaction date', 'date'], description: ['description'], debit: ['debit'], credit: ['credit'], amount: ['amount'], type: ['type'], reference: ['reference'], beneficiary: ['beneficiary'], balance: ['balance'] };
const X = { date: 40, description: 110, reference: 300, debit: 370, credit: 440, balance: 510 };
const HEAD = (y) => [[X.date, y, 'Date'], [X.description, y, 'Description'], [X.reference, y, 'Reference'], [X.debit, y, 'Debit'], [X.credit, y, 'Credit'], [X.balance, y, 'Balance']];
const d = (n) => { const [y, m, day] = addDays(today(), -n).split('-'); return `${day}/${m}/${y}`; };
const line = (y, [date, desc, ref, deb, cre, bal]) => [[X.date, y, date], [X.description, y, desc], [X.reference, y, ref], deb && [X.debit, y, deb], cre && [X.credit, y, cre], [X.balance, y, bal]].filter(Boolean);
// opening 10,000.00 → closing 12,349.50, over two pages
const L = [[d(9), 'TEST transfer to a supplier with a long name', 'T-1', '1,250.00', '', '8,750.00'], [d(8), 'TEST card sales', 'T-2', '', '3,600.50', '12,350.50'], [d(7), 'TEST bank fee', 'T-3', '1.00', '', '12,349.50']];
const statement = (l = L) => pdf([
  [[40, 800, 'TEST BANK - statement of account'], [40, 780, `Printed ${d(0)}`], ...HEAD(740), [X.description, 722, 'Opening balance'], [X.balance, 722, '10,000.00'], ...line(700, l[0]), [X.description, 689, 'second line of the text'], ...line(670, l[1]), [40, 60, 'Page 1 of 2']],
  [...HEAD(800), ...line(780, l[2]), [X.description, 740, 'Total'], [X.debit, 740, '1,251.00'], [X.credit, 740, '3,600.50'], [40, 60, 'Page 2 of 2']]]);

let lib;
const read = async (u8) => {
  if (!lib) { lib = await import(pathToFileURL(path.join(__dirname, '../public/vendor/pdfjs/pdf.min.js'))); lib.GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(__dirname, '../public/vendor/pdfjs/pdf.worker.min.js')).href; }
  return PS.table(await PS.words(lib, u8), FIELDS);
};
const toRows = (t) => t.rows.slice(1).map((r, i) => ({ row_number: i + 2, ...Object.fromEntries(Object.entries(t.map).map(([k, c]) => [k, r[c]])) }));
function setup() {
  const { db } = openDb(':memory:');
  const user = (e) => db.prepare('SELECT * FROM users WHERE email=?').get(e);
  const cfo = user('cfo'), acc = user('accounts');
  return { db, cfo, acc, account: B.saveAccount(db, cfo, null, { name: 'TEST account' }).id };
}
const send = (c, rows, over = {}) => B.importStatement(c.db, c.acc, { account_id: c.account, file_name: 'test.pdf', source: 'PDF', rows, options: { opening_balance: '10,000.00', closing_balance: '12,349.50' }, ...over });

test('a PDF statement is read into columns, over its pages, without the text around the table', async () => {
  const u8 = statement();
  assert.equal(PS.isPdf(u8), true);
  assert.equal(PS.isPdf(new TextEncoder().encode('Date,Debit,Credit')), false);
  const t = await read(u8);
  assert.deepEqual(t.rows[0], ['Date', 'Description', 'Reference', 'Debit', 'Credit', 'Balance']);
  assert.equal(t.rows.length, 4);
  assert.deepEqual(t.rows[1], [L[0][0], 'TEST transfer to a supplier with a long name second line of the text', 'T-1', '1,250.00', '', '8,750.00']);
  assert.deepEqual(t.rows[2], L[1]);
  assert.deepEqual(t.rows[3], L[2]);
});

test('a scan, or a PDF without the table, is refused with the reason', async () => {
  await assert.rejects(read(pdf([[]])), /picture/);
  await assert.rejects(read(pdf([[[40, 700, 'TEST letter from the bank']]])), /headings/);
  await assert.rejects(read(new TextEncoder().encode('%PDF-1.4 broken')), /damaged/);
});

test('a PDF whose balance runs from opening to closing is imported, in either order of its lines', async () => {
  const c = setup(), rows = toRows(await read(statement()));
  const seen = send(c, rows);
  assert.deepEqual(seen.summary.pdf_check, { ok: true, reason: null, rows: [] });
  assert.equal(send(c, [...rows].reverse()).summary.pdf_check.ok, true);
  const r = send(c, rows, { confirm: true });
  assert.equal(r.summary.imported, 3);
  assert.deepEqual(c.db.prepare('SELECT direction, amount_h, balance_h FROM bank_lines ORDER BY id').all().map((x) => ({ ...x })),
    [{ direction: 'DEBIT', amount_h: 125000, balance_h: 875000 }, { direction: 'CREDIT', amount_h: 360050, balance_h: 1235050 }, { direction: 'DEBIT', amount_h: 100, balance_h: 1234950 }]);
});

test('a PDF with anything misread or missing imports nothing', () => {
  const c = setup();
  const rows = () => L.map(([date, description, reference, debit, credit, balance], i) => ({ row_number: i + 2, date, description, reference, debit, credit, balance }));
  const refused = (change, reason, over) => {
    const list = change(rows());
    const seen = send(c, list, over);
    assert.equal(seen.summary.pdf_check.ok, false);
    assert.equal(seen.summary.pdf_check.reason, reason);
    assert.throws(() => send(c, list, { ...over, confirm: true }), /Nothing was imported|exactly as the statement/);
  };
  refused((r) => { r[0].debit = '1,260.00'; return r; }, 'BALANCE');                                        // the first row, which no earlier balance covers
  refused((r) => { r[1].debit = r[1].credit; r[1].credit = ''; return r; }, 'BALANCE');                      // money in read as money out
  refused((r) => [r[0], r[2]], 'BALANCE');                                                                  // a line left out in the middle
  refused((r) => r.slice(0, 2), 'CLOSING');                                                                  // a line left out at the end
  refused((r) => { r[1].balance = ''; return r; }, 'UNREAD');
  refused((r) => { r[1].date = 'x'; return r; }, 'UNREAD');
  refused((r) => { r[0].debit = '1,260.00'; r[0].decision = 'skip'; return r; }, 'BALANCE');                  // skipping the bad row does not hide it
  refused((r) => r, 'BALANCES', { options: {} });
  refused((r) => r, 'BALANCES', { options: {}, source: undefined, file_name: 'Statement.PDF' });              // a PDF by name is held to the same rule
  assert.equal(c.db.prepare('SELECT COUNT(*) n FROM bank_lines').get().n, 0);
  // Excel and CSV files are not held to it
  assert.equal(send(c, rows().slice(0, 2), { options: {}, source: undefined, file_name: 'a.csv', confirm: true }).summary.imported, 2);
});
