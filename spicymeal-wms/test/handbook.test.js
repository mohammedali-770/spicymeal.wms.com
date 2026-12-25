'use strict';
// The staff handbook: who writes, publishes and reads, versions, and "Ask the handbook" with a made-up Claude client (no real call).
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const AI = require('../src/ai');
const AIA = require('../src/aiassist');
const H = require('../src/handbook');

const ENV = { ANTHROPIC_API_KEY: 'test-key-not-real' };
const role = (db, r) => db.prepare('SELECT * FROM users WHERE role=? AND active=1').get(r);
const page = (o = {}) => ({ topic: 'FOOD', title_en: 'Washing hands', title_ar: 'غسل اليدين', body_en: 'Wash your hands for 20 seconds.\n- before a shift\n- after the toilet', body_ar: 'اغسل يديك لمدة 20 ثانية.\n- قبل الوردية', ...o });
const bell = (db, u) => db.prepare('SELECT title, body, link FROM notifications WHERE user_id=? ORDER BY id DESC').all(u.id);
const fresh = () => { const { db } = openDb(':memory:'); db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST HR','test.hr','x','HR_MANAGER')").run(); return { db, adm: role(db, 'ADMIN'), hr: role(db, 'HR_MANAGER'), cfo: role(db, 'CFO'), br: role(db, 'BRANCH'), drv: role(db, 'DRIVER') }; };
const is = (status, re) => (e) => e.status === status && (!re || re.test(e.message));

test('handbook: a manager writes, the administrator publishes, everyone reads', () => {
  const { db, adm, hr, br, drv } = fresh();
  assert.throws(() => H.save(db, br, null, page()), is(403), 'a branch does not write');
  assert.throws(() => H.save(db, hr, null, page({ topic: 'X' })), is(400));
  assert.throws(() => H.save(db, hr, null, page({ title_en: ' ', title_ar: '' })), is(400));
  const d = H.save(db, hr, null, page({ title_ar: '', body_ar: '' }));
  assert.equal(d.working.status, 'DRAFT');
  assert.equal(H.list(db, br).pages.length, 0);
  assert.throws(() => H.getPage(db, br, d.id), is(404), 'staff do not see a draft');
  assert.throws(() => H.save(db, hr, d.id, page({ title_ar: '', action: 'send', stamp: d.working.stamp })), is(400, /English and Arabic/));
  assert.throws(() => H.save(db, hr, d.id, page({ action: 'publish', stamp: d.working.stamp })), is(403), 'only the administrator publishes');
  const w = H.save(db, hr, d.id, page({ action: 'send', stamp: d.working.stamp }));
  assert.equal(w.working.status, 'WAITING');
  assert.match(bell(db, adm)[0].title, /Handbook page to publish: Washing hands/);
  // sent back with a reason, changed, and published
  assert.throws(() => H.giveBack(db, hr, d.id, { reason: 'x' }), is(403));
  assert.throws(() => H.giveBack(db, adm, d.id, {}), is(400));
  const back = H.giveBack(db, adm, d.id, { reason: 'Add the tablecloth rule' });
  assert.equal(back.working.status, 'RETURNED');
  assert.equal(bell(db, hr)[0].body, 'Add the tablecloth rule');
  assert.throws(() => H.giveBack(db, adm, d.id, { reason: 'again' }), is(409));
  const again = H.save(db, hr, d.id, page({ action: 'send', stamp: back.working.stamp }));
  assert.equal(again.working.return_reason, null);
  const pub = H.save(db, adm, d.id, page({ action: 'publish', stamp: again.working.stamp }));
  assert.equal(pub.live.version, 1);
  assert.equal(pub.working, null);
  assert.match(bell(db, hr)[0].title, /is published/);
  for (const u of [br, drv, hr]) {
    const l = H.list(db, u);
    assert.deepEqual(l.pages.map((p) => [p.title_en, p.version, p.is_new]), [['Washing hands', 1, true]]);
    assert.equal(H.getPage(db, u, d.id).live.body_en, page().body_en);
  }
  const seen = H.getPage(db, br, d.id);
  assert.equal(seen.versions, undefined, 'staff see the page, not who wrote what');
  assert.equal(seen.live.published_by, null);
  assert.equal(H.list(db, br).working, undefined);
  assert.throws(() => H.getVersion(db, br, d.id, 1), is(403));
});

test('handbook: a change is a new version and the published text stays until it is replaced', () => {
  const { db, adm, hr, cfo, br } = fresh();
  const p = H.save(db, adm, null, page({ action: 'publish' }));
  assert.throws(() => H.save(db, adm, p.id, page({ action: 'publish' })), is(400, /Nothing changed/));
  const d = H.save(db, hr, p.id, page({ body_en: 'Wash for 30 seconds.', note: 'Longer' }));
  assert.equal(H.getPage(db, br, p.id).live.body_en, page().body_en, 'the draft is not shown to staff');
  // someone who opened the page before the draft was written is told
  assert.throws(() => H.save(db, cfo, p.id, page({ body_en: 'Other' })), is(409));
  assert.throws(() => H.save(db, cfo, p.id, page({ body_en: 'Other', stamp: d.working.stamp + 5 })), is(409));
  const v2 = H.save(db, adm, p.id, page({ body_en: 'Wash for 30 seconds.', note: 'Longer', action: 'publish', stamp: d.working.stamp }));
  assert.equal(v2.live.version, 2);
  assert.deepEqual(v2.versions.map((v) => [v.n, v.status, v.note]), [[2, 'PUBLISHED', 'Longer'], [1, 'REPLACED', null]]);
  assert.equal(v2.versions[0].written_by, hr.name, 'publishing keeps the writer');
  assert.equal(H.getVersion(db, hr, p.id, v2.versions[1].id).body_en, page().body_en);
  assert.throws(() => H.save(db, hr, p.id, page({ body_en: 'late', stamp: d.working.stamp })), is(409), 'a draft that was published meanwhile');
  // a draft is dropped without touching the published page; a page that was never published goes with its draft
  const d3 = H.save(db, hr, p.id, page({ body_en: 'Third' }));
  assert.throws(() => H.dropDraft(db, cfo, p.id), is(403));
  assert.deepEqual(H.dropDraft(db, hr, p.id), { ok: true, page_left: true });
  assert.ok(d3.working);
  assert.equal(H.getPage(db, br, p.id).live.version, 2);
  // a form still open on the dropped draft cannot save over the draft that took its place
  const d4 = H.save(db, cfo, p.id, page({ body_en: 'Fourth' }));
  assert.throws(() => H.save(db, hr, p.id, page({ body_en: 'Third again', stamp: d3.working.stamp })), is(409));
  assert.equal(H.getPage(db, cfo, p.id).working.body_en, 'Fourth');
  H.save(db, cfo, p.id, page({ body_en: 'Fourth, better', stamp: d4.working.stamp }));
  H.dropDraft(db, cfo, p.id);
  const only = H.save(db, hr, null, page({ title_en: 'New one' }));
  assert.deepEqual(H.dropDraft(db, adm, only.id), { ok: true, page_left: false });
  assert.throws(() => H.getPage(db, hr, only.id), is(404));
});

test('handbook: taken out and put back; search in both languages', () => {
  const { db, adm, hr, br } = fresh();
  const a = H.save(db, adm, null, page({ action: 'publish' }));
  const b = H.save(db, adm, null, page({ topic: 'WORK', title_en: 'Uniform', title_ar: 'الزي الموحد', body_en: 'Wear the cap.', body_ar: 'ارتدِ القبعة.', action: 'publish' }));
  assert.deepEqual(H.list(db, br).pages.map((p) => p.id), [b.id, a.id], 'in the order of the topics');
  assert.deepEqual(H.list(db, br, { q: 'CAP' }).pages.map((p) => p.id), [b.id]);
  assert.deepEqual(H.list(db, br, { q: 'ارتد القبعه' }).pages.map((p) => p.id), [b.id], 'marks and letter forms do not matter');
  assert.equal(H.list(db, br, { q: 'nothing here' }).pages.length, 0);
  assert.equal(H.list(db, br, { q: 'nothing here' }).total, 2);
  assert.throws(() => H.setArchived(db, hr, a.id, { archived: true }), is(403));
  H.setArchived(db, adm, a.id, { archived: true });
  assert.throws(() => H.getPage(db, br, a.id), is(404));
  assert.deepEqual(H.list(db, hr).taken_out.map((p) => p.id), [a.id]);
  assert.throws(() => H.save(db, hr, a.id, page({ body_en: 'x' })), is(409, /Put it back/));
  H.setArchived(db, adm, a.id, { archived: false });
  assert.equal(H.getPage(db, br, a.id).live.version, 1);
  const leave = H.save(db, adm, null, page({ topic: 'WORK', title_ar: 'الإجازة والآداب', action: 'publish' }));
  assert.deepEqual(H.list(db, br, { q: 'الاجازة' }).pages.map((p) => p.id), [leave.id], 'the hamza and the madda do not matter either');
  assert.deepEqual(H.list(db, br, { q: 'الأداب' }).pages.map((p) => p.id), [leave.id]);
});

test('handbook: a draft keeps its own topic and its writer, and waits while the page is taken out', () => {
  const { db, adm, hr, cfo } = fresh();
  const p = H.save(db, adm, null, page({ action: 'publish' }));
  const d = H.save(db, hr, p.id, page({ topic: 'KITCHEN', action: 'send' }));
  assert.deepEqual([d.topic, d.working.topic], ['FOOD', 'KITCHEN'], 'the published page keeps its topic until the change is published');
  assert.equal(H.list(db, cfo).working[0].topic, 'KITCHEN');
  assert.deepEqual([hr, cfo, adm].map((u) => H.getPage(db, u, p.id).working.can_drop), [true, false, true]);
  const k = H.save(db, adm, p.id, page({ topic: 'KITCHEN', body_en: 'Corrected.', stamp: d.working.stamp }));
  assert.deepEqual([k.working.status, k.working.written_by], ['DRAFT', hr.name], 'a correction by the administrator does not take the page from its writer');
  H.setArchived(db, adm, p.id, { archived: true });
  assert.equal(H.list(db, hr).working.length, 0);
  H.setArchived(db, adm, p.id, { archived: false });
  assert.equal(H.list(db, hr).working.length, 1);
  assert.equal(H.save(db, adm, p.id, page({ topic: 'KITCHEN', body_en: 'Corrected.', action: 'publish', stamp: k.working.stamp })).topic, 'KITCHEN');
  assert.match(bell(db, hr)[0].title, /is published/);
});

test('ask the handbook: answers from the pages, names them, and says when the handbook does not know', async () => {
  const { db, adm, br } = fresh();
  AI.setSettings(db, adm, { enabled: true });
  let reply = null; const calls = [];
  const create = async (req) => { calls.push(JSON.parse(JSON.stringify(req))); return { model: req.model, stop_reason: 'end_turn', usage: { input_tokens: 500, output_tokens: 50 }, content: [{ type: 'text', text: JSON.stringify(reply) }] }; };
  AI.setClient({ messages: { create }, beta: { messages: { create } } });
  try {
    await assert.rejects(() => H.ask(db, br, { question: ' ' }, ENV), is(400));
    await assert.rejects(() => H.ask(db, br, { question: 'How long do I wash?' }, ENV), is(409, /no pages/));
    assert.equal(H.list(db, br).ask_ready, false);
    const a = H.save(db, adm, null, page({ action: 'publish' }));
    H.save(db, adm, null, page({ topic: 'WORK', title_en: 'Uniform', title_ar: 'الزي', body_en: 'Wear the cap.', body_ar: 'ارتد القبعة.', action: 'publish' }));
    const draft = H.save(db, adm, null, page({ title_en: 'Secret plan', body_en: 'not published' }));
    assert.equal(H.list(db, br).ask_ready, true);
    reply = { found: true, answer: '20 seconds.', pages: [a.id, a.id, 9999, draft.id] };
    const r = await H.ask(db, br, { question: 'How long do I wash my hands?', history: [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'hello' }] }, ENV);
    assert.deepEqual(r, { found: true, answer: '20 seconds.', pages: [{ id: a.id, title_en: 'Washing hands', title_ar: 'غسل اليدين' }] });
    assert.equal(calls[0].tools, undefined, 'no tools: it cannot read a figure');
    assert.match(calls[0].system, /Wash your hands for 20 seconds/);
    assert.doesNotMatch(calls[0].system, /not published|Secret plan/, 'a draft is never used');
    assert.equal(calls[0].messages.length, 3);
    await H.ask(db, br, { question: 'كم ثانية أغسل يدي؟' }, ENV);
    assert.match(calls[1].system, /اغسل يديك/, 'an Arabic question gets the Arabic text');
    // an answer that names no real page is not shown as the handbook's word
    reply = { found: true, answer: 'I think 5 minutes.', pages: [777] };
    assert.deepEqual(await H.ask(db, br, { question: 'How long is the break?' }, ENV), { found: false, answer: null, pages: [] });
    reply = { found: false, answer: 'sales were 5000', pages: [] };
    assert.deepEqual(await H.ask(db, br, { question: 'What were the sales yesterday?' }, ENV), { found: false, answer: null, pages: [] });
    // the daily limit is per person
    const ins = db.prepare("INSERT INTO ai_usage (at, feature, user_id, model, input_tokens, output_tokens, cost_micro, status) VALUES (?, 'handbook', ?, 'x', 0, 0, 0, 'OK')");
    for (let i = 0; i < H.internal.ASK_PER_DAY; i++) ins.run(new Date().toISOString(), br.id);
    await assert.rejects(() => H.ask(db, br, { question: 'Again?' }, ENV), is(429));
    reply = { found: false, answer: '', pages: [] };
    assert.equal((await H.ask(db, role(db, 'DRIVER'), { question: 'Again?' }, ENV)).found, false);
    AI.setSettings(db, adm, { handbook_enabled: false });
    assert.equal(H.list(db, br).ask_ready, false);
    await assert.rejects(() => H.ask(db, role(db, 'DRIVER'), { question: 'Again?' }, ENV), is(409));
  } finally { AI.setClient(null); }
});

test('ask the handbook: the page that fits best comes first and the text sent is limited', () => {
  const { db, adm } = fresh();
  for (let i = 0; i < 12; i++) H.save(db, adm, null, page({ topic: 'OTHER', title_en: `Filler ${i}`, title_ar: `حشو ${i}`, body_en: 'lorem ipsum '.repeat(500), body_ar: 'نص '.repeat(1000), action: 'publish' }));
  const hit = H.save(db, adm, null, page({ topic: 'PEOPLE', title_en: 'Annual leave', title_ar: 'الإجازة السنوية', body_en: 'Ask 30 days before.', body_ar: 'اطلبها قبل 30 يوما.', action: 'publish' }));
  for (const q of ['When do I ask for annual leaves?', 'متى أطلب إجازة سنوية؟']) {
    const r = H.internal.pick(db, q);
    assert.equal(r.pages[0].id, hit.id, q);
    assert.ok(r.pages.reduce((n, p) => n + p.text.length, 0) <= 24100);
    assert.equal(r.titles.length, 13, 'every title is named');
  }
  const t = AIA.RUN.handbook(db, { question: 'annual leave' });
  assert.equal(t.best_matches[0].title, 'Annual leave');
});
