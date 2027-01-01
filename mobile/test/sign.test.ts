// Signatures: the rules the phone screens share with the website (public/esign.js, src/esign.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jsonForScript, markKind, partyState, SG_STATUS, shortHash, signActions, signCount, signedPdfName, signFileProblem, signRoute, titleFromName, type SignParty } from '../src/lib/sign-core.ts';
import { padHtml, viewerHtml } from '../src/lib/sign-view.ts';
import { nativeRoute } from '../src/lib/route-core.ts';
import { hasArabic } from '../src/lib/i18n.ts';

test('the Signatures links open natively for every role (the website puts them in every menu)', () => {
  for (const role of ['BRANCH', 'DRIVER', 'EMPLOYEE', 'ADMIN', 'CFO', 'HR_MANAGER', 'GR_OFFICER', 'TECHNICIAN', undefined]) {
    assert.deepEqual(signRoute('#/sign', role), { pathname: '/sign' }, String(role));
    assert.deepEqual(signRoute('#/sign/12', role), { pathname: '/sign/[id]', params: { id: '12' } }, String(role));
  }
  assert.equal(signRoute('#/sign/abc', 'ADMIN'), null);
  assert.equal(signRoute('#/signatures', 'ADMIN'), null);
  assert.equal(nativeRoute('#/sign', 'DRIVER')?.pathname, '/sign');
  assert.equal(nativeRoute('#/sign/3', 'BRANCH')?.params?.id, '3'); // the link in a "Please sign" notification
});

test('the file to upload: a PDF or a picture of at most 3 MB', () => {
  assert.equal(signFileProblem('data:application/pdf;base64,JVBERi0='), null);
  assert.equal(signFileProblem('data:image/jpeg;base64,/9j/'), null);
  assert.equal(signFileProblem('data:image/png;base64,iVBORw0KGgo='), null);
  assert.equal(signFileProblem('data:text/plain;base64,aGVsbG8='), 'The file must be a PDF or a picture (JPEG or PNG)');
  assert.equal(signFileProblem('data:application/pdf;base64,' + 'A'.repeat(4.2e6)), 'The file is too large (at most 3 MB)');
  assert.equal(titleFromName('Lease agreement 2027.PDF'), 'Lease agreement 2027');
  assert.equal(titleFromName(' photo.jpeg '), 'photo');
});

test('what the list says under a document, and what each person did', () => {
  assert.deepEqual(signCount({ parties: 3, signed: 1, marks: 2 }), ['{a}/{b} signed', { a: 1, b: 3 }]);
  assert.deepEqual(signCount({ parties: 0, signed: 0, marks: 1 }), ['1 signature', {}]);
  assert.deepEqual(signCount({ parties: 0, signed: 0, marks: 4 }), ['{n} signatures', { n: 4 }]);
  assert.equal(signCount({ parties: 0, signed: 0, marks: 0 }), null);
  const p = (o: Partial<SignParty>): SignParty => ({ id: 1, user_id: 2, name: 'TEST', role: 'CFO', asked_at: '2026-12-24T10:00:00Z', signed_at: null, declined_at: null, decline_reason: null, ...o });
  assert.deepEqual(partyState(p({})), ['Waiting', 'plain']);
  assert.deepEqual(partyState(p({ signed_at: '2026-12-24T11:00:00Z' })), ['Signed', 'ok']);
  assert.deepEqual(partyState(p({ declined_at: '2026-12-24T11:00:00Z', decline_reason: 'wrong amount' })), ['Declined', 'bad']);
  assert.equal(SG_STATUS.DONE[0], 'Finished');
  assert.equal(shortHash('0123456789abcdef0123'), '0123456789ab…');
  assert.equal(signedPdfName('Lease: 2027 / Riyadh?'), 'Lease 2027 Riyadh - signed.pdf');
  assert.equal(signedPdfName('???'), 'document - signed.pdf');
});

test('the buttons follow the website: who may sign, ask, finish, decline, cancel', () => {
  const party: SignParty = { id: 1, user_id: 2, name: 'TEST', role: 'CFO', asked_at: '', signed_at: null, declined_at: null, decline_reason: null };
  const mark = { id: 1, user_id: 1, name: 'TEST', kind: 'SIGNATURE' as const, page: 1, x: 0.1, y: 0.1, w: 0.3, h: 0.1, text: null, sha256: 'x', signed_at: '', ip: null };
  // the uploader, nothing signed yet
  assert.deepEqual(signActions({ status: 'OPEN', can_sign: true, can_manage: true, marks: [], my_party: null }), { sign: true, download: false, ask: true, finish: false, decline: false, cancel: true });
  // someone asked to sign, open
  assert.deepEqual(signActions({ status: 'OPEN', can_sign: true, can_manage: false, marks: [mark], my_party: party }), { sign: true, download: true, ask: false, finish: false, decline: true, cancel: false });
  // the same person after signing
  assert.deepEqual(signActions({ status: 'OPEN', can_sign: true, can_manage: false, marks: [mark], my_party: { ...party, signed_at: 'x' } }).decline, false);
  // finished: only the download is left for the uploader (the server sends can_manage false once closed)
  assert.deepEqual(signActions({ status: 'DONE', can_sign: false, can_manage: false, marks: [mark], my_party: null }), { sign: false, download: true, ask: false, finish: false, decline: false, cancel: false });
  // the administrator reading: no signing, but can finish and cancel
  assert.deepEqual(signActions({ status: 'OPEN', can_sign: false, can_manage: true, marks: [mark], my_party: null }), { sign: false, download: true, ask: true, finish: true, decline: false, cancel: true });
});

test('the viewer page carries the document safely and talks to the screen', () => {
  const html = viewerHtml({ api: 'https://example.test', token: 'tok', id: 5, mime: 'application/pdf', canSign: true, lang: 'ar',
    marks: [{ id: 9, user_id: 1, name: 'TEST </script><b>', kind: 'TEXT', page: 1, x: 0.1, y: 0.2, w: 0.3, h: 0.05, text: '24/12/2026', sha256: 'abc', signed_at: '2026-12-24T10:00:00Z', ip: null }],
    labels: { load: 'Loading', broken: 'Broken', remove: 'Remove', page: 'page' } });
  assert.ok(!html.includes('</script><b>'), 'a name cannot close the script');
  assert.ok(html.includes('\\u003c/script>'));
  assert.ok(html.includes('"api":"https://example.test"') && html.includes("C.api + '/vendor/pdfjs/pdf.min.mjs'"), 'pdf.js comes from the server, like the website');
  assert.ok(html.includes("'Bearer ' + C.token"));
  for (const fn of ['window.sgAdd', 'window.sgSave', 'window.sgExport', 'window.sgClearPending']) assert.ok(html.includes(fn + ' ='), fn);
  for (const type of ["type: 'pages'", "type: 'pending'", "type: 'save'", "type: 'pdf'", "type: 'error'", "type: 'ready'"]) assert.ok(html.includes(type), type);
  assert.ok(html.includes('<html lang="ar">') && html.includes('direction: ltr'), 'a PDF page is always drawn left to right');
  const pad = padHtml('en');
  for (const fn of ['window.sgClear', 'window.sgPng']) assert.ok(pad.includes(fn + ' ='), fn);
  assert.ok(pad.includes("type: 'png'") && pad.includes("type: 'strokes'"));
  assert.equal(jsonForScript({ a: '</x>\u2028' }), '{"a":"\\u003c/x>\\u2028"}');
});

test('the Signatures wording is in Arabic', () => {
  for (const k of ['Signatures', 'Upload a document', 'My signature', 'Add my signature', 'Use this signature', 'Download the signed PDF', 'Ask someone to sign', '{a}/{b} signed', '{n} signatures to save']) assert.ok(hasArabic(k), k);
});

test('the company stamp: named in the record, placed through the viewer without sending its picture back', () => {
  const base = { id: 1, kind: 'SIGNATURE' as const };
  assert.equal(markKind({ ...base, stamp_id: 3 }), 'company stamp');
  assert.equal(markKind({ ...base, stamp_id: null }), 'signature');
  assert.equal(markKind({ id: 2, kind: 'TEXT', stamp_id: undefined }), 'stamp');
  const html = viewerHtml({ api: 'https://example.test', token: 'tok', id: 5, mime: 'image/png', canSign: true, lang: 'en', marks: [], labels: { load: 'L', broken: 'B', remove: 'R', page: 'p' } });
  assert.ok(html.includes('window.sgAdd = async (kind, imageOrText, stampId)'), 'the screen passes the stamp id');
  assert.ok(html.includes('stamp_id: m.stamp_id, image: m.stamp_id ? undefined : m.image'), 'a stamp mark carries its id, not the picture');
  for (const k of ['Stamp', 'Which stamp?', 'company stamp']) assert.ok(hasArabic(k), k);
});
