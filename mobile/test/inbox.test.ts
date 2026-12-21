// Messages and requests: the rows, the request's due words, the conversation and the "To" picker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, BOXES, chatItems, dayWord, due, EMPTY, lastLine, options, rowWho, search, systemLine, type Directory, type Post, type ThreadRow } from '../src/lib/inbox-core.ts';
import { hasArabic, translate } from '../src/lib/i18n.ts';

const row = (x: Partial<ThreadRow>): ThreadRow => ({ id: 1, kind: 'REQUEST', subject: 'Oil', status: 'OPEN', priority: 'NORMAL', due_date: null, late: false, to_label: 'Procurement', created_by: 2, created_by_name: 'Ali',
  assignee_id: null, assignee_name: null, updated_at: '2026-12-21T05:00:00Z', unread: 0, archived: false, last: null, ...x });

test('due words', () => {
  assert.deepEqual(due('2026-12-21', false, '2026-12-21'), { word: 'Due today', showDate: false, tone: 'warn' });
  assert.deepEqual(due('2026-12-22', false, '2026-12-21'), { word: 'Due tomorrow', showDate: false, tone: 'warn' });
  assert.deepEqual(due('2026-12-30', false, '2026-12-21'), { word: 'Due', showDate: true, tone: 'plain' });
  assert.deepEqual(due('2026-12-19', true, '2026-12-21'), { word: 'Late', showDate: true, tone: 'bad' });
});

test('who a row is about', () => {
  assert.deepEqual(rowWho(row({}), 9), { dir: 'From', name: 'Ali', with: { phrase: 'Anyone can take it' } });
  assert.deepEqual(rowWho(row({ created_by: 9 }), 9).dir, 'To');
  assert.equal(rowWho(row({ created_by: 9 }), 9).name, 'Procurement');
  assert.deepEqual(rowWho(row({ assignee_id: 9 }), 9).with, { phrase: 'With you' });
  assert.deepEqual(rowWho(row({ assignee_id: 4, assignee_name: 'Sara' }), 9).with, { phrase: 'With {name}', name: 'Sara' });
  assert.equal(rowWho(row({ kind: 'MESSAGE' }), 9).with, undefined);
  assert.equal(lastLine(row({ last: { by: 'Ali', kind: 'TEXT', text: 'hi', at: '' } })), 'Ali: hi');
  assert.equal(lastLine(row({ last: { by: 'Ali', kind: 'STATUS', text: 'x', at: '' } })), '');
});

test('the conversation: days, the New line and system lines', () => {
  const p = (id: number, user_id: number | null, at: string, kind = 'TEXT', details: Record<string, unknown> | null = null): Post => ({ id, user_id, name: 'Ali', kind, body: 'x', created_at: at, details });
  const items = chatItems({ posts: [p(1, 2, '2026-12-20T08:00:00Z'), p(2, 9, '2026-12-21T06:00:00Z'), p(3, 2, '2026-12-21T07:00:00Z')], last_read: 1 }, 9);
  assert.deepEqual(items.map((x) => (x.type === 'day' ? x.day : `${x.post.id}${x.firstNew ? '*' : ''}`)), ['2026-12-20', '1', '2026-12-21', '2', '3*']);
  assert.equal(dayWord('2026-12-21', '2026-12-21'), 'Today');
  assert.equal(dayWord('2026-12-20', '2026-12-21'), 'Yesterday');
  const f = systemLine(p(4, 2, '', 'FORWARD', { to: 'Procurement', assignee: 'Sara' }));
  assert.equal(translate('ar', f.phrase, f.vars), 'Ali حوّله إلى Procurement (الآن عند Sara)');
  assert.equal(systemLine(p(5, 2, '', 'STATUS', { status: 'DONE' })).tone, 'ok');
  assert.equal(systemLine(p(6, 2, '', 'STATUS', { took: true })).phrase, '{who} is on it');
});

test('the To picker', () => {
  const dir: Directory = { me: 1, people: [{ id: 1, name: 'Me', role: 'ADMIN', job: 'Administrator' }, { id: 2, name: 'Ali Hassan', role: 'BRANCH', job: 'Branch', branch_name: 'Olaya' }],
    teams: [{ id: 5, name: 'Kitchen', members: [{ id: 2, name: 'Ali Hassan' }] }], roles: [{ role: 'CFO', label: 'CFO', count: 1 }] };
  const o = options(dir);
  assert.deepEqual(o.map((x) => x.key), ['t5', 'rCFO', 'u2'], 'teams, jobs, then people, never me');
  assert.deepEqual(search(o, 'olaya').map((x) => x.key), ['u2']);
  assert.deepEqual(search(o, 'hassan kitchen').map((x) => x.key), ['t5']);
  assert.deepEqual(options(dir, { groups: false }).map((x) => x.key), ['u2']);
});

test('every word on these screens has Arabic', () => {
  for (const [, l] of BOXES) assert.ok(hasArabic(l), l);
  for (const [a, b] of Object.values(EMPTY)) { assert.ok(hasArabic(a), a); assert.ok(hasArabic(b), b); }
  const t = (p: string, v?: Record<string, string | number>) => translate('ar', p, v);
  assert.equal(ago('2026-12-21T06:55:00Z', t, Date.parse('2026-12-21T07:00:00Z')), '5 د');
  assert.equal(ago('2026-12-18T07:00:00Z', t, Date.parse('2026-12-21T07:00:00Z')), '18/12/2026');
});
