import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { bytesOf, colName, detect, parseCsv, readSheets } from '../src/lib/sheet-read.ts';
import { BK_FIELDS } from '../src/lib/bank-core.ts';

const FIELDS = { code: ['cc code', 'code'], name: ['cc name', 'name'], department: ['department'], branch: ['branch'], status: ['status'] };

test('an Excel file is read on the phone the way the website reads it', () => {
  const u8 = new Uint8Array(readFileSync(new URL('./fixtures/cost-centers.xlsx', import.meta.url)));
  const sheets = readSheets(u8, 'cost-centers.xlsx');
  assert.deepEqual(sheets.map((s) => [s.name, s.hidden]), [['Cost Centers', false], ['Hidden', true]]);
  const rows = sheets[0].rows;
  assert.deepEqual(rows[1], ['CC Code', 'CC Name', 'Department', 'Branch', 'Status', 'Opened']);
  assert.deepEqual(rows[2], ['0010', 'Factory & Co', 'Production', '', 'Active', '2026-01-05']);
  assert.deepEqual(rows[3].slice(0, 2), ['0101', 'Jish <branch>']); // a number formatted 0000 keeps its zeros
  assert.deepEqual(rows[4].slice(0, 5), ['HQ-01', 'مكتب رئيسي', 'Admin', 'HQ', 'TRUE']);
  const d = detect(rows, FIELDS);
  assert.equal(d.header_row, 1);
  assert.deepEqual(d.mapping, { code: 0, name: 1, department: 2, branch: 3, status: 4 });
  // from a data: address, as the file picker gives it
  const viaData = readSheets(bytesOf(`data:application/octet-stream;base64,${Buffer.from(u8).toString('base64')}`), 'x.xlsx');
  assert.deepEqual(viaData[0].rows, rows);
});

test('a heading over a merged cell: the values sit in the empty-headed column to its right (ANB statements)', () => {
  const rows = [['كشف حساب', '', '', '', ''], ['الوصف', 'الرصيد', ' الإيداع', ' الخصم', 'معرف العملية', 'تاريخ القيمه', 'تاريخ العملية', ''],
    ['Cash Deposit', '206167.29', '47091.75', '', 'DC0040617', '2026-12-01', '', '2026-12-01'], ['Transfer', '202027.29', '', '-4140', 'SD4085695', '2026-12-01', '', '2026-12-01']];
  const d = detect(rows, BK_FIELDS);
  assert.equal(d.header_row, 1);
  assert.deepEqual(d.mapping, { date: 7, description: 0, debit: 3, credit: 2, amount: '', type: '', reference: 4, beneficiary: '', balance: 1 });
});

test('a CSV file: quotes, other separators and a byte-order mark', () => {
  const [s] = parseCsv('\ufeffCode;Name\n"001";"A ""big"" one"\r\n002;B;extra\n');
  assert.deepEqual(s.rows, [['Code', 'Name'], ['001', 'A "big" one'], ['002', 'B', 'extra']]);
  const sq = readSheets(new TextEncoder().encode('a,b\n1\n\n'), 'x.csv')[0];
  assert.deepEqual(sq.rows, [['a', 'b'], ['1', '']]);
  assert.throws(() => readSheets(new Uint8Array([0xd0, 0xcf, 0x11]), 'old.xls'), /Old .xls files/);
  assert.equal(colName(0), 'A');
  assert.equal(colName(27), 'AB');
});
