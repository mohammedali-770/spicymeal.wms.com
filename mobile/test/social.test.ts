import assert from 'node:assert/strict';
import test from 'node:test';
import { hasArabic } from '../src/lib/i18n.ts';
import { IG_TOPIC } from '../src/lib/mkt-core.ts';
import { SO_ABOUT, SO_FILE, SO_KIND, SO_MODES, SO_PLATFORM, SO_REASON, SO_STATUS, SO_VIEWS, socialRoute, soKind, soNextText, soPreview, soQs, soStars, soStart, soViews, type SoThread } from '../src/lib/social-core.ts';

test('customer inbox: website links open the native screens for the administrator and marketing only', () => {
  assert.deepEqual(socialRoute('#/social', 'MARKETING'), { pathname: '/social' });
  assert.deepEqual(socialRoute('#/social?view=person', 'ADMIN'), { pathname: '/social', params: { view: 'person' } });
  assert.deepEqual(socialRoute('#/social/12', 'MARKETING'), { pathname: '/social/[id]', params: { id: '12' } });
  assert.deepEqual(socialRoute('#/social/connections', 'ADMIN'), { pathname: '/social/settings' });
  assert.equal(socialRoute('#/social/12', 'CFO'), null);
  assert.equal(socialRoute('#/social/x', 'ADMIN'), null);
});

test('customer inbox: the words, stars and views', () => {
  assert.deepEqual(soPreview('[image]'), { text: 'Photo', own: true });
  assert.deepEqual(soPreview('[new] offer'), { text: '[new] offer', own: false });
  assert.equal(soStars(2), '★★☆☆☆');
  assert.equal(soStars(null), '');
  assert.equal(soKind({ platform: 'WEBSITE', kind: 'DM' }), 'Contact form');
  assert.equal(soKind({ platform: 'WHATSAPP', kind: 'DM' }), 'Private chat');
  const none = { open: 1, person: 0, drafts: 0 };
  assert.deepEqual(soViews({ ai_mode: 'OFF', counts: none }, 'open').map((v) => v[0]), ['open', 'answered', 'closed', 'all']);
  assert.deepEqual(soViews({ ai_mode: 'OFF', counts: { ...none, person: 2 } }, 'open')[1], ['person', 'Needs a person', 2]);
  assert.equal(soViews({ ai_mode: 'DRAFT', counts: none }, 'open').length, 6);
  assert.equal(soQs({ view: 'open', platform: '', page: 1 }), 'view=open&page=1');
});

test('customer inbox: the AI’s answer fills the box, and never replaces what the person typed', () => {
  const d = (status: string, ai_draft: string | null) => ({ thread: { status, ai_draft } }) as unknown as SoThread;
  assert.equal(soStart(d('OPEN', 'hello')), 'hello');
  assert.equal(soStart(d('ANSWERED', 'hello')), '');
  assert.equal(soNextText('', '', 'hello'), 'hello');
  assert.equal(soNextText('mine', '', 'hello'), 'mine');
});

test('customer inbox: every label is in Arabic', () => {
  const all = [...[SO_PLATFORM, SO_ABOUT, SO_KIND, SO_REASON, SO_FILE, IG_TOPIC].flatMap((m) => Object.values(m)), ...SO_VIEWS.map((v) => v[1]), ...SO_MODES.flatMap((m) => [m[1], m[2]]), ...Object.values(SO_STATUS).map((s) => s[0])];
  assert.deepEqual(all.filter((x) => !hasArabic(x)), []);
});
