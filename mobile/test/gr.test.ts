import assert from 'node:assert/strict';
import test from 'node:test';
import { amountOk, boardRows, feeCancelable, feeRows, filterBoard, grCan, grLeft, grRoute, grTiles, taskDue, taskFromPaper, taskRows, type GrFee, type GrPaper, type GrTask } from '../src/lib/gr-core.ts';

test('GR: website links open the native screens for each role', () => {
  assert.deepEqual(grRoute('#/home', 'GR_OFFICER'), { pathname: '/gr', params: {} });
  assert.equal(grRoute('#/home', 'ADMIN'), null); // the administrator's overview is the office one
  assert.deepEqual(grRoute('#/gr?status=EXPIRED', 'HR_MANAGER'), { pathname: '/gr', params: { status: 'EXPIRED' } });
  assert.deepEqual(grRoute('#/gr/tasks/12', 'ADMIN'), { pathname: '/gr/task/[id]', params: { id: '12' } });
  assert.deepEqual(grRoute('#/gr/fees?status=RECORDED', 'ACCOUNTANT'), { pathname: '/gr/fees', params: { status: 'RECORDED' } });
  assert.equal(grRoute('#/gr/tasks', 'CFO'), null);
  assert.equal(grRoute('#/gr/fees', 'BRANCH'), null);
  assert.deepEqual(grCan('ACCOUNTANT'), { gro: false, tasks: false, board: false, fees: true, post: true });
});

const paper = (over: Partial<GrPaper>): GrPaper => ({ source: 'HR', id: 1, label: 'Iqama', kind: 'IQAMA', reference: '2345', expires_on: '2027-01-10', remind_days: 60, who: 'Ali', staff_no: 'E1', staff_id: 4,
  place: 'Jish', task_id: null, task_number: null, days_left: 18, status: 'EXPIRING', ...over });

test('GR: the board, its tiles and what a task from a paper starts with', () => {
  const h = { today: '2026-12-23', expired: 2, expiring_30: 0, open_tasks: 3, overdue_tasks: 1, abroad: 0, fees_to_post: 4, fees_to_post_h: 50000, fees_month_h: 123450 };
  const tiles = grTiles(h);
  assert.deepEqual(tiles.map((x) => [x.key, x.value, x.hot]), [['expired', '2', true], ['expiring', '0', false], ['tasks', '3', false], ['overdue', '1', true], ['month', '1,234.50', false], ['topost', '4', false]]);
  assert.equal(tiles[0].href, '#/gr?status=EXPIRED');
  const rows = [paper({}), paper({ id: 2, source: 'MAINT', status: 'EXPIRED', days_left: -3, expires_on: '2026-12-20' })];
  assert.deepEqual(filterBoard(rows, 'EXPIRED', '').map((r) => r.id), [2]);
  assert.deepEqual(filterBoard(rows, '', 'HR').map((r) => r.id), [1]);
  assert.deepEqual(grLeft(-3), ['{n} days ago', { n: 3 }]);
  assert.deepEqual(grLeft(0), ['today', {}]);
  assert.equal(taskDue(rows[1], '2026-12-23'), '2026-12-23'); // already expired: due today
  assert.equal(taskDue(rows[0], '2026-12-23'), '2027-01-10');
  assert.deepEqual(taskFromPaper(rows[1], { due_date: '2026-12-23' }), { due_date: '2026-12-23', maint_document_id: 2 });
  assert.deepEqual(boardRows(rows, (s) => s.toLowerCase())[1], ['Iqama', 'Iqama', 'Ali', 'E1', 'Jish', '2345', '2027-01-10', 18, 'expiring', '']);
});

test('GR: fees and tasks as sheets, who may cancel a fee, and amounts', () => {
  const f = { id: 1, code: 'GF-2026-0001', fee_date: '2026-12-20', category: 'Qiwa', category_ar: null, description: 'Work permit', amount_h: 96900, status: 'RECORDED', receipt_no: null,
    branch_id: null, branch_name: null, task_id: 3, task_number: 'GR-2026-0003', account_name: null, account_name_ar: null, cancel_reason: null } as GrFee;
  assert.deepEqual(feeRows([f])[1], ['GF-2026-0001', '2026-12-20', 'Qiwa', 'Work permit', '', '', 'GR-2026-0003', '969.00', 'Waiting for accounts']);
  assert.equal(feeCancelable(f, 'GR_OFFICER'), true);
  assert.equal(feeCancelable(f, 'CFO'), false);
  assert.equal(feeCancelable({ status: 'POSTED' }, 'ACCOUNTANT'), false);
  const t = { number: 'GR-2026-0003', kind_label: 'Iqama renewal', title: 'Iqama: Ali', staff_name: 'Ali', staff_no: 'E1', branch_name: null, due_date: '2027-01-01', return_by: null, status: 'WAITING', gov_ref: null, fees_h: 96900 } as GrTask;
  assert.deepEqual(taskRows([t])[1], ['GR-2026-0003', 'Iqama renewal', 'Iqama: Ali', 'Ali', 'E1', '', '2027-01-01', '', 'Waiting for the government', '', '969.00']);
  assert.equal(amountOk('1,250.50'), true);
  assert.equal(amountOk('0'), false);
  assert.equal(amountOk('12.345'), false);
});
