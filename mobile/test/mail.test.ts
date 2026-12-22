import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addrList, bodyDoc, dataSize, folderWord, forwardHtml, hasRecipient, hasRemotePictures, htmlToText, listsTo, mailRoute, mlSize, mlWhen, outsideLink, pages,
  plainToHtml, prefixed, presetHosts, presetOf, quotedHtml, richSignature, showUnseen, startFields, who, whoFull, type Folder, type Mail,
} from '../src/lib/mail-core.ts';
import { options, type Directory } from '../src/lib/inbox-core.ts';

const mail = (x: Partial<Mail> = {}): Mail => ({
  uid: 7, folder: 'INBOX', subject: 'Prices', date: '2026-12-21T09:30:00.000Z', from: [{ name: 'Supplier', address: 'sales@sup.com' }],
  to: [{ name: 'Me', address: 'me@spicymeal.com.sa' }, { name: '', address: 'buyer@spicymeal.com.sa' }], cc: [{ name: 'Boss', address: 'boss@spicymeal.com.sa' }], bcc: [],
  reply_to: [], html: '<p>Hello</p>', text: 'Hello', attachments: [], message_id: '<a@sup.com>', references: [], flagged: false, draft: false, ...x,
});
const t = (p: string, v: Record<string, string | number> = {}) => p.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));

test('the website addresses open the email screens', () => {
  assert.deepEqual(mailRoute('#/mail'), { pathname: '/mail', params: {} });
  assert.deepEqual(mailRoute('#/mail?acc=3&folder=Sent'), { pathname: '/mail', params: { acc: '3', folder: 'Sent' } });
  assert.deepEqual(mailRoute('#/mail/new?acc=3&to=a@b.com'), { pathname: '/mail/compose', params: { acc: '3', to: 'a@b.com' } });
  assert.deepEqual(mailRoute('#/mail/settings'), { pathname: '/mail/settings' });
  assert.equal(mailRoute('#/inbox'), null);
});

test('folders: known ones get a translated name, counts only where people read', () => {
  const f = (special: Folder['special'], unseen = 2): Folder => ({ path: special ?? 'Projects', name: special ?? 'Projects', special, unseen, total: 10 });
  assert.deepEqual(folderWord(f('trash')), { phrase: 'Deleted', name: 'Deleted' });
  assert.deepEqual(folderWord(f(null)), { name: 'Projects' });
  assert.equal(showUnseen(f('inbox')), true);
  assert.equal(showUnseen(f('sent')), false);
  assert.equal(showUnseen(f('drafts')), false);
  assert.equal(showUnseen(f('inbox', 0)), false);
  assert.equal(listsTo({ folder: 'sent', folders: [f('inbox'), f('sent')] }), true);
  assert.equal(listsTo({ folder: 'inbox', folders: [f('inbox'), f('sent')] }), false);
  assert.equal(pages({ total: 81, page_size: 40 }), 3);
  assert.equal(pages({ total: 0, page_size: 40 }), 1);
});

test('names, sizes and when', () => {
  const m = mail();
  assert.equal(who(m.to), 'Me, buyer@spicymeal.com.sa');
  assert.equal(whoFull(m.from), 'Supplier <sales@sup.com>');
  assert.equal(addrList(m.to), '"Me" <me@spicymeal.com.sa>, buyer@spicymeal.com.sa');
  assert.equal(mlSize(500), '1 KB');
  assert.equal(mlSize(2.5 * 1048576), '2.5 MB');
  // Riyadh time: 09:30 UTC is 12:30
  assert.equal(mlWhen('2026-12-21T09:30:00.000Z', '2026-12-21'), '12:30');
  assert.equal(mlWhen('2026-03-02T09:30:00.000Z', '2026-12-21'), '02/03');
  assert.equal(mlWhen('2025-03-02T09:30:00.000Z', '2026-12-21'), '02/03/2025');
  // 22:30 UTC on the 20th is already the 21st in Riyadh
  assert.equal(mlWhen('2026-12-20T22:30:00.000Z', '2026-12-21'), '01:30');
  assert.equal(mlWhen(null, '2026-12-21'), '');
});

test('reply, reply all, forward and a draft start from the email', () => {
  const m = mail();
  assert.deepEqual(startFields(m, 'reply', ['me@spicymeal.com.sa']), { to: '"Supplier" <sales@sup.com>', cc: '', bcc: '', subject: 'Re: Prices', text: '' });
  // reply all: everyone else, not me, not the sender twice
  const all = startFields(m, 'all', ['ME@spicymeal.com.sa']);
  assert.equal(all.cc, 'buyer@spicymeal.com.sa, "Boss" <boss@spicymeal.com.sa>');
  // a Reply-To address wins over From
  assert.equal(startFields(mail({ reply_to: [{ name: '', address: 'orders@sup.com' }] }), 'reply', []).to, 'orders@sup.com');
  assert.equal(startFields(mail({ subject: 'RE: Prices' }), 'reply', []).subject, 'RE: Prices');
  assert.deepEqual(startFields(m, 'forward', []), { to: '', cc: '', bcc: '', subject: 'Fwd: Prices', text: '' });
  const d = startFields(mail({ html: '<p>Line one</p><p>Line &amp; two<br>three</p>', bcc: [{ name: '', address: 'x@y.com' }] }), 'draft', []);
  assert.equal(d.text, 'Line one\n\nLine & two\nthree'); // paragraphs, as the app writes them
  assert.equal(d.bcc, 'x@y.com');
  assert.deepEqual(startFields(null, null, []), { to: '', cc: '', bcc: '', subject: '', text: '' });
  assert.equal(prefixed('Fwd', ''), 'Fwd: ');
  assert.equal(hasRecipient({ to: ' ', cc: '', bcc: 'a@b.com' }), true);
  assert.equal(hasRecipient({ to: ' ', cc: '', bcc: '' }), false);
});

test('what is typed becomes the email, the answered email goes under it', () => {
  assert.equal(plainToHtml('Hi <team>\nline 2\n\nNew para'), '<p dir="auto">Hi &lt;team&gt;<br>line 2</p><p dir="auto">New para</p>');
  assert.equal(plainToHtml(''), '<p dir="auto"></p>');
  const fmt = () => '21/12/2026, 12:30';
  const q = quotedHtml(mail(), t, fmt);
  assert.match(q, /^<br><blockquote><p>On 21\/12\/2026, 12:30, Supplier &lt;sales@sup.com&gt; wrote:<\/p><p>Hello<\/p><\/blockquote>$/);
  assert.match(quotedHtml(mail({ html: null, text: 'a < b' }), t, fmt), /<pre>a &lt; b<\/pre>/);
  const f = forwardHtml(mail(), t, fmt);
  assert.match(f, /Forwarded message/);
  assert.match(f, /Subject: Prices<br>To: Me &lt;me@spicymeal.com.sa&gt;, buyer@spicymeal.com.sa<\/p><p>Hello<\/p>$/);
  assert.equal(dataSize('data:text/plain;base64,aGVsbG8='), 5);
  assert.equal(dataSize('data:text/plain;base64,aGk='), 2);
});

test('signatures: plain text is fine in the app, formatting is kept unless changed', () => {
  assert.equal(htmlToText('Ali<br>Purchasing<div>050 000</div>'), 'Ali\nPurchasing\n050 000');
  assert.equal(richSignature('Ali<br>Purchasing'), false);
  assert.equal(richSignature('<p dir="auto">Ali</p>'), false);
  assert.equal(richSignature('<b>Ali</b>'), true);
  assert.equal(richSignature('<span style="color:red">Ali</span>'), true);
  assert.equal(richSignature('<img src="data:x">'), true);
});

test('reading: nothing runs or is fetched, links leave the app only for web, mail and phone', () => {
  const doc = bodyDoc(mail({ html: '<p>Hi</p>' }));
  assert.match(doc, /Content-Security-Policy" content="default-src 'none'; img-src data: cid:/);
  assert.match(doc, /<body dir="auto"><p>Hi<\/p><\/body>/);
  assert.match(bodyDoc(mail({ html: null, text: '<x>' })), /<pre>&lt;x&gt;<\/pre>/);
  assert.equal(hasRemotePictures('<img src="https://track.er/p.gif">'), true);
  assert.equal(hasRemotePictures('<img src="data:image/png;base64,AA">'), false);
  assert.equal(hasRemotePictures(null), false);
  assert.equal(outsideLink('https://spicymeal.com.sa'), true);
  assert.equal(outsideLink('mailto:a@b.com'), true);
  assert.equal(outsideLink('javascript:alert(1)'), false);
  assert.equal(outsideLink('file:///etc/passwd'), false);
});

test('mail hosts fill in the servers', () => {
  assert.deepEqual(presetHosts('zoho', 'a@spicymeal.com.sa'), { imap_host: 'imappro.zoho.com', smtp_host: 'smtppro.zoho.com' });
  assert.deepEqual(presetHosts('cpanel', 'a@spicymeal.com.sa'), { imap_host: 'mail.spicymeal.com.sa', smtp_host: 'mail.spicymeal.com.sa' });
  assert.equal(presetHosts('other', 'a@b.com'), null);
  assert.equal(presetOf('imap.hostinger.com'), 'hostinger');
  assert.equal(presetOf('mail.spicymeal.com.sa'), 'other');
});

test('a shared mailbox is opened by people or jobs, not teams', () => {
  const dir: Directory = { me: 1, people: [{ id: 1, name: 'Me', role: 'ADMIN', job: 'Admin' }, { id: 2, name: 'Sara', role: 'ACCOUNTANT', job: 'Accountant' }],
    teams: [{ id: 5, name: 'Office', members: [] }], roles: [{ role: 'ACCOUNTANT', label: 'Accountant', count: 1 }] };
  assert.deepEqual(options(dir, { teams: false }).map((o) => o.key), ['rACCOUNTANT', 'u2']);
  assert.deepEqual(options(dir).map((o) => o.key), ['t5', 'rACCOUNTANT', 'u2']);
  assert.deepEqual(options(dir, { groups: false }).map((o) => o.key), ['u2']);
});
