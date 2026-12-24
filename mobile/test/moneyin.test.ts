import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { hasArabic, translate } from '../src/lib/i18n.ts';
import { canPlace, MI_BY, MI_CHANNEL, MI_STATE, miAgainst, miNotes, moneyInCsv, moneyInRoute, type MiChannel, type MiRow } from '../src/lib/moneyin-core.ts';
import { nativeRoute } from '../src/lib/route-core.ts';

const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
const row = (channel: MiChannel, x: Partial<MiRow> = {}): MiRow => ({ channel, tills_h: 1000, sold_h: 1000, fees_h: 10, expected_h: 990, banked_h: 500, left_h: 490, up_to: null, loose_h: 0, late: false, ...x });

test('Money Received: website links open the native screen for accounts, the CFO and the administrator only', () => {
  for (const r of ['ACCOUNTANT', 'CFO', 'ADMIN']) {
    assert.deepEqual(nativeRoute('#/money-received', r), { pathname: '/money-received', params: {} });
    assert.deepEqual(nativeRoute('#/money-received?month=2026-11&lines=placed', r), { pathname: '/money-received', params: { month: '2026-11', lines: 'placed' } });
  }
  for (const r of ['BRANCH', 'CASH_COLLECTOR', 'HR_MANAGER', undefined]) assert.equal(moneyInRoute('#/money-received', r), null);
});

test('Money Received: the names are those of the website, and every phrase of the screen is in Arabic', () => {
  const web = src('../../spicymeal-wms/public/moneyin.js');
  const table = (name: string) => new Function(`return ${web.match(new RegExp(`const ${name} = (\\{.*?\\});`))![1]}`)();
  assert.deepEqual(MI_CHANNEL, table('MI_CHANNEL'));
  assert.deepEqual(MI_BY, table('MI_BY'));
  assert.deepEqual(Object.values(MI_STATE).map((s) => s[0]), Object.values(table('MI_STATE') as Record<string, string[]>).map((s) => s[0]));
  const phrases = [...src('../src/lib/moneyin-core.ts').matchAll(/'([A-Z][^'\n]*[a-z][^'\n]*)'/g), ...src('../src/app/(app)/money-received.tsx').matchAll(/'([A-Z][^'\n]*[a-z][^'\n]*)'/g)].map((m) => m[1]);
  assert.ok(phrases.length > 70);
  assert.deepEqual(phrases.filter((p) => !hasArabic(p)), []);
});

test('Money Received: the remarks under each way of paying', () => {
  const says = (r: MiRow) => miNotes(r).map((n) => [n.text, n.h ?? n.n ?? n.day ?? null, !!n.warn]);
  assert.deepEqual(says(row('ANB', { sold_h: null })), [['The bank’s card machine report is not here for this month', null, true]]);
  assert.deepEqual(says(row('CASH', { sold_h: null, tills_h: 0 })), [['No till closings in this month', null, false]]);
  assert.deepEqual(says(row('ANB', { fee_bp: 80, banked_h: null, taken_h: 800, up_to: '2026-11-30' })), [['Fees the bank took in lines of their own', 800, false], ['No bank lines are placed here yet. Place them below.', null, true], ['Files here up to', '2026-11-30', false]]);
  assert.deepEqual(miNotes(row('HALA', { held_h: 1853, held_at: '2026-11-21 14:00:00' })), [{ text: 'Still in our Hala account on', day: '2026-11-21 14:00:00', h: 1853, warn: true }]);
  assert.deepEqual(says(row('MOYASAR', { unseen_h: 500 })), [['Transferred by Moyasar, not seen at the bank', 500, false]]);
  assert.deepEqual(says(row('MOYASAR', { unseen_h: 500, late: true })), [['Transferred by Moyasar, not seen at the bank', 500, true]]);
  assert.deepEqual(says(row('LOCATE', { branches: 3, not_sent_h: 7000 })), [['Branches with an invoice', 3, false], ['Not transferred by Locate, by its own invoices', 7000, true]]);
  assert.deepEqual(says(row('CASH', { at_branch_h: 3000, diff_h: -2000, loose_h: 100 })), [['Still at the branches', 3000, false], ['Short when the collector counted it', 2000, true], ['Also reached the bank, but fits no transfer here', 100, true]]);
  assert.deepEqual([miAgainst(-100), miAgainst(-500), miAgainst(500)], [{ text: 'Same' }, { text: 'Provider has less', h: 500 }, { text: 'Provider has more', h: 500 }]);
});

test('Money Received: which lines can be placed, and the table for Excel', () => {
  assert.deepEqual([canPlace({ by: null, direction: 'CREDIT' }), canPlace({ by: 'WORDS', direction: 'CREDIT' }), canPlace({ by: 'TRANSFER', direction: 'CREDIT' }), canPlace({ by: 'WORDS', direction: 'DEBIT' })], [true, true, false, false]);
  const [head, line] = moneyInCsv({ rows: [row('CASH', { fees_h: null })] }, (p) => translate('en', p)).replace('\ufeff', '').split('\r\n');
  assert.equal(head, 'Paid by,On the tills SAR,Paid by customers SAR,Fees SAR,Should arrive SAR,Reached the bank SAR,Still to arrive SAR');
  assert.equal(line, 'Cash,10.00,10.00,,9.90,5.00,4.90');
});
