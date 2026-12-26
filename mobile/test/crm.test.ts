import assert from 'node:assert/strict';
import test from 'node:test';
import { backActions, backWho, campaignNow, crmCanNumbers, crmNum, crmPct, crmRoute, crmSar, crmSay, fileNameOf, levelActions, liftText, optOutLines, sentDay, verdictText } from '../src/lib/crm-core.ts';

test('crm: website links open the native screens for the right roles', () => {
  assert.deepEqual(crmRoute('#/customers?tab=campaigns', 'CFO'), { pathname: '/crm', params: { tab: 'campaigns' } });
  assert.deepEqual(crmRoute('#/customers/campaign/7', 'MARKETING'), { pathname: '/crm/campaign/[id]', params: { id: '7' } });
  assert.deepEqual(crmRoute('#/home', 'MARKETING'), { pathname: '/crm', params: {} });
  assert.equal(crmRoute('#/home', 'CFO'), null);
  assert.equal(crmRoute('#/customers', 'ACCOUNTANT'), null);
  assert.equal(crmRoute('#/books/customers', 'ADMIN'), null);
});

test('crm: only the administrator and marketing get numbers and files', () => {
  assert.equal(crmCanNumbers('ADMIN'), true);
  assert.equal(crmCanNumbers('MARKETING'), true);
  assert.equal(crmCanNumbers('CFO'), false);
  assert.deepEqual(levelActions({ status: 'next' }, true), ['file']);
  assert.deepEqual(levelActions({ status: 'next' }, false), []);
  assert.deepEqual(levelActions({ status: 'file_ready', released_at: 'x' }, true), ['again', 'sent']);
  assert.deepEqual(levelActions({ status: 'sent', released_at: 'x' }, false), ['measure']);
  assert.deepEqual(levelActions({ status: 'measured', released_at: 'x' }, true), ['again', 'measure', 'decide']);
  assert.deepEqual(levelActions({ status: 'waiting' }, true), []);
  // sent from the ERP: Send first, the file stays possible; while it goes out only stopping, pausing or going on
  assert.deepEqual(levelActions({ status: 'next' }, true, true), ['file', 'send']);
  assert.deepEqual(levelActions({ status: 'next' }, false, true), []);
  assert.deepEqual(levelActions({ status: 'sending', released_at: 'x', send: { state: 'sending' } }, true, true), ['stop', 'pause']);
  assert.deepEqual(levelActions({ status: 'sending', released_at: 'x', send: { state: 'paused' } }, true, true), ['stop', 'continue']);
  assert.deepEqual(levelActions({ status: 'sending', released_at: 'x', send: { state: 'sending' } }, false, true), []);
  assert.deepEqual(levelActions({ status: 'sent', released_at: 'x', send: { state: 'done' } }, true, true), ['measure']);
  const send = { state: 'sending' as const, pause_reason: null, next_day: null, full: false, waiting: 5, sent: 0, delivered: 0, read: 0, replied: 0, failed: 0, skipped: 0, reasons: [] };
  assert.equal(sentDay({ send_day: '2026-12-25', send }), null);
  assert.equal(sentDay({ send_day: '2026-12-25', send: { ...send, sent: 1 } }), '2026-12-25');
  assert.equal(sentDay({ send_day: '2026-12-25' }), '2026-12-25');
  assert.deepEqual(campaignNow({ status: 'active', levels: [{ level: 2, status: 'sending', sending: 'paused' }] }), ['Level {n}: {s}', { n: 2, s: 'Sending paused' }]);
  assert.equal(crmSay((x) => x.toUpperCase(), 'The test did not go out. WhatsApp answered: no such name'), 'THE TEST DID NOT GO OUT. WHATSAPP ANSWERED: no such name');
});

test('crm: figures, campaign state and results read like the website', () => {
  assert.equal(crmNum(12345.4), '12,345');
  assert.equal(crmNum(null), '—');
  assert.equal(crmSar(1234567.5), '1,234,567.50');
  assert.equal(crmSar(-3), '-3.00');
  assert.equal(crmPct(12.345), '12.3%');
  assert.deepEqual(campaignNow({ status: 'active', levels: [{ level: 1, status: 'done' }, { level: 2, status: 'file_ready' }] }), ['Level {n}: {s}', { n: 2, s: 'File ready' }]);
  assert.deepEqual(campaignNow({ status: 'active', levels: [{ level: 1, status: 'sending' }] }), ['Level {n}: {s}', { n: 1, s: 'Being sent' }]);
  assert.deepEqual(campaignNow({ status: 'active', levels: [{ level: 1, status: 'done' }] }), ['All levels done']);
  assert.deepEqual(campaignNow({ status: 'replaced', levels: [] }), ['Replaced by a newer version']);
  assert.equal(liftText({ lift: 2.04, low: -0.5, high: 4.6 } as never), '+2.0 (-0.5 … 4.6)');
  assert.equal(verdictText('more'), 'Clearly more came back');
  assert.equal(verdictText('x'), 'Unclear');
});

test('crm: the file name and the typed opt-out numbers', () => {
  assert.equal(fileNameOf("attachment; filename=\"x.xlsx\"; filename*=UTF-8''SM-C1-L01%20contacts.xlsx"), 'SM-C1-L01 contacts.xlsx');
  assert.equal(fileNameOf(null), 'contacts.xlsx');
  assert.deepEqual(optOutLines('0501234567\n\n 0559876543 ,0561112223;'), ['0501234567', '0559876543', '0561112223']);
});

test('crm: come-back messages offer the right buttons and say who gets them', () => {
  const m = { template: 'x', lang: 'ar', tested_at: null }, ok = { ...m, tested_at: '2026-12-24' }, admin = { can_edit: true, can_switch: true }, mkt = { can_edit: true, can_switch: false };
  assert.deepEqual(backActions({ state: 'off', message: null }, admin, true), ['edit']);
  assert.deepEqual(backActions({ state: 'off', message: m }, admin, true), ['edit', 'test']);
  assert.deepEqual(backActions({ state: 'off', message: ok }, admin, true), ['edit', 'test', 'on']);
  assert.deepEqual(backActions({ state: 'off', message: ok }, mkt, true), ['edit', 'test']);
  assert.deepEqual(backActions({ state: 'off', message: ok }, admin, false), ['edit']);
  assert.deepEqual(backActions({ state: 'on', message: ok }, mkt, true), ['see', 'off']);
  assert.deepEqual(backActions({ state: 'paused', message: m }, mkt, true), ['off', 'edit', 'test']);
  assert.deepEqual(backActions({ state: 'paused', message: ok }, mkt, true), ['off', 'edit', 'test', 'continue']);
  assert.deepEqual(backActions({ state: 'on', message: ok }, { can_edit: false, can_switch: false }, true), ['see']);
  assert.deepEqual(backActions({ state: 'off', message: null }, { can_edit: false, can_switch: false }, true), []);
  assert.deepEqual(backWho({ key: 'second_visit', days: 21, max_away: 180 }), ['Came once for pickup, {a} to {b} days ago', { a: 21, b: 180 }]);
  assert.deepEqual(backWho({ key: 'miss_you', days: null, max_away: 365 })[1], { n: 365 });
});
