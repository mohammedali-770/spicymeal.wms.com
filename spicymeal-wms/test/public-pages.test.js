'use strict';
// /privacy and /support: open to anyone, in Arabic and English (the App Store listing and the app link to them).
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');

test('the privacy and support pages open without signing in, in both languages', async () => {
  const { server } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const [p, en, ar] of [['/privacy', 'privacy policy', 'سياسة الخصوصية'], ['/support', 'Contact us', 'تواصل معنا']]) {
      for (const url of [p, `${p}/`]) {
        const r = await fetch(base + url);
        const html = await r.text();
        assert.equal(r.status, 200);
        assert.match(r.headers.get('content-type'), /^text\/html/);
        assert.ok(html.includes(en) && html.includes(ar), `${url} has both languages`);
        assert.ok(html.includes('id="ar"') && html.includes('id="en"'), 'the app opens the page at #ar or #en');
        assert.ok(html.includes('mailto:') && html.includes('tel:'), 'a way to reach the company');
        assert.ok(!html.includes('<script'), 'no code on the page');
      }
    }
    assert.match(await (await fetch(`${base}/anything-else`)).text(), /<div id="app">/, 'other addresses still open the system');
  } finally { server.close(); }
});

test('the privacy page names every use of location and the customer and supplier details staff handle', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../public/privacy.html'), 'utf8');
  for (const words of ['Use where I am', 'استخدم موقعي', 'Customers’ names, phone numbers', 'أسماء العملاء وأرقام جوالاتهم', 'message a supplier on WhatsApp', 'نراسل موردًا عبر واتساب',
    'the AI system Claude may read what you wrote', 'فقد يقرأ نظام الذكاء الاصطناعي Claude ما كتبته', 'Instagram, Google Maps and WhatsApp', 'إنستغرام وخرائط جوجل وواتساب', 'our website’s contact form', 'نموذج التواصل في موقعنا']) {
    assert.ok(html.includes(words), words);
  }
});

test('the TV app page has a short address, one download button in each language, and sends the TV to the install file', async () => {
  const { server } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const url of ['/tv', '/tv/', '/TV', '/Tv']) {
      const r = await fetch(base + url), html = await r.text();
      assert.equal(r.status, 200);
      assert.ok(html.includes('Download the app') && html.includes('تحميل التطبيق'), `${url} has both languages`);
      assert.equal(html.match(/href="\/tv\.apk"/g).length, 2);
      assert.equal(html.match(/autofocus/g).length, 1, 'the remote starts on the first button');
      assert.equal(html.match(/>[^<]*Safety Guard[^<]*Auto Launch Permission/g).length, 2, 'the extra step of a TCL TV, in each language');
      assert.ok(!html.includes('<script'), 'no code on the page');
    }
    for (const url of ['/tv.apk', '/Tv.apk']) {
      const r = await fetch(base + url, { redirect: 'manual' });
      assert.equal(r.status, 302);
      assert.match(r.headers.get('location'), /^https:\/\/github\.com\/mohammedali-770\/spicymeal\.wms\.com\/releases\/download\/tvapk-[\w.-]+\/[\w.-]+\.apk$/);
    }
    assert.equal((await fetch(`${base}/tv.apk`, { method: 'POST', redirect: 'manual' })).status, 405);
  } finally { server.close(); }
});
