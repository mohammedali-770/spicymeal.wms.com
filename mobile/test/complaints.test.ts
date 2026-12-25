import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CP_COMP, CP_FAULT, CP_SETTLED, complaintRoute, followBody, followLines, followState, reportLine, type Follow } from '../src/lib/complaints-core.ts';
import { lostPoints, type ScoreRow } from '../src/lib/report-core.ts';
import { nativeRoute } from '../src/lib/route-core.ts';
import { hasArabic, translate } from '../src/lib/i18n.ts';

const follow = (o: Partial<Follow> = {}): Follow => ({ started: true, state: 'OPEN', owner_id: 4, owner_name: 'Sara', due_day: '2026-12-27', late: false, days_left: 3, order_ref: null, customer_phone: null,
  fault: 'UNKNOWN', comp_kind: 'NONE', comp_cost_h: 0, comp_note: null, branch_note: null, branch_note_by_name: null, branch_note_at: null, outcome: null, settled_day: null, settled_by_name: null, ...o });
const t = (s: string) => s;
const day = (d: string | null) => d ?? '—';

test('the branch opens its complaints natively; marketing follows them up inside Marketing', () => {
  assert.deepEqual(complaintRoute('#/complaints', 'BRANCH'), { pathname: '/complaints' });
  assert.equal(complaintRoute('#/complaints', 'ADMIN'), null);
  assert.equal(complaintRoute('#/complaints', 'MARKETING'), null);
  assert.equal(complaintRoute('#/instagram', 'BRANCH'), null);
  assert.equal(nativeRoute('#/complaints', 'BRANCH')?.pathname, '/complaints');
  assert.equal(nativeRoute('#/instagram?tab=complaints&status=FOLLOW', 'MARKETING')?.pathname, '/mkt');
});

test('the state of a follow-up and the lines under it', () => {
  assert.deepEqual(followState(follow()), ['To settle', 'warn']);
  assert.deepEqual(followState(follow({ late: true })), ['Past the deadline', 'bad']);
  assert.deepEqual(followState(follow({ state: 'SETTLED', late: true })), [CP_SETTLED, 'ok']);
  assert.deepEqual(followLines(follow(), t, day), ['Deadline: 2026-12-27', 'Person responsible: Sara']);
  assert.deepEqual(followLines(follow({ owner_name: null, order_ref: 'A-17', comp_kind: 'REFUND', comp_cost_h: 123450 }), t, day),
    ['Deadline: 2026-12-27', 'Person responsible: Nobody yet', 'Order: A-17', 'Money back · 1,234.50 SAR']);
  assert.deepEqual(followLines(follow({ state: 'SETTLED', settled_day: '2026-12-29', late: true }), t, day), ['Settled on 2026-12-29 · After the deadline', 'Person responsible: Sara']);
});

test('what the follow-up form sends', () => {
  assert.deepEqual(followBody({ owner_id: '4', due_day: '2026-12-27', comp_kind: 'NONE', comp_cost: '12', comp_note: 'x', fault: 'BRANCH', outcome: 'called', settle: '1' }),
    { owner_id: '4', due_day: '2026-12-27', order_ref: '', customer_phone: '', comp_kind: 'NONE', fault: 'BRANCH', outcome: 'called', settle: true });
  assert.deepEqual(followBody({ comp_kind: 'VOUCHER', comp_cost: '25', settle: '0' }),
    { owner_id: '', due_day: '', order_ref: '', customer_phone: '', comp_kind: 'VOUCHER', comp_cost: '25', comp_note: '', fault: 'UNKNOWN', outcome: '', settle: false });
});

test('the report line of a branch, and the points on the scorecard', () => {
  assert.equal(reportLine({ branch_id: 1, branch_name: 'A', complaints: 4, open: 2, late: 1, fault: 3, compensated: 2, cost_h: 6525 }, t), 'To settle 2 · Past the deadline 1 · Branch at fault 3 · Compensated 2 · 65.25 SAR');
  assert.equal(reportLine({ branch_id: 1, branch_name: 'A', complaints: 1, open: 0, late: 0, fault: 0, compensated: 0, cost_h: 0 }, t), 'To settle 0');
  const row = { lost: { waste: 0, differences: 0, no_count: 0, complaints: 4 } } as ScoreRow;
  assert.deepEqual(lostPoints(row), [['Complaints at fault', 4]]);
});

test('every complaint word has its Arabic', () => {
  const words = [...Object.values(CP_COMP), ...Object.values(CP_FAULT), CP_SETTLED, 'To settle', 'Past the deadline', 'After the deadline', 'Settled on', 'Deadline', 'Person responsible', 'Nobody yet', 'Order', 'SAR',
    'Branch at fault', 'Compensated', 'Complaints at fault', 'Complaint follow-up', 'Our answer', 'Write our answer', 'Change our answer', 'No complaints about your branch', 'No complaints to settle',
    'This complaint is settled and cannot be changed', 'Write what was done before settling the complaint'];
  for (const w of words) assert.equal(hasArabic(w), true, w);
  assert.equal(translate('ar', CP_SETTLED), 'تمت تسويتها');
  assert.equal(translate('en', CP_SETTLED), 'Settled');
});
