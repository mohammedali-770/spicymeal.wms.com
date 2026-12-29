'use strict';
// The Arabic review of 23 Dec 2026: meaning, half-English sentences and the word after a number.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PUB = path.join(__dirname, '..', 'public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
const ctx = vm.createContext({ localStorage: { getItem: () => 'ar' }, document: { documentElement: {}, addEventListener() {} }, window: {}, navigator: {} });
vm.runInContext(`${read('i18n.js').split('function translateNode(')[0]}\n${read('i18n-people.js').replace("'use strict';", '')}\n${read('i18n-audit.js').replace("'use strict';", '')}\n;globalThis.__tr = tr; globalThis.__AR = AR;`, ctx);
const tr = ctx.__tr;

test('arabic: the fixed text of every screen is translated in full', () => {
  // names that stay as they are, and pieces of code the pattern below picks up
  const SAME = /^(LazyWait|ERP|XML|Meta Business|Meta for Developers|WhatsApp Business|WhatsApp|Phone number ID|App secret|Utility|Webhooks|tech3|English)$/;
  const CODE = /\w[.(\[]\w|&&/;
  const missing = [];
  for (const f of fs.readdirSync(PUB).filter((x) => x.endsWith('.js') && !/^(i18n|sw|fx|charts|xlsx)/.test(x))) {
    let src = read(f).replace(/<[^<>]*data-noi18n[^<>]*>[^<]*/g, '');
    if (f === 'comms.js') src = src.replace(/const en = \[[\s\S]*?const ar = \[[\s\S]*?\];/, '');   // written out in both languages there
    for (const m of src.matchAll(/>([^<>{}$`'"=;|\n]*[A-Za-z]{3}[^<>{}$`'"=;|\n]*)</g)) {
      const t = m[1].replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
      if (!t || SAME.test(t) || CODE.test(t.replace(/\be\.g\./, ''))) continue;
      const ar = tr(t);
      if (!/[\u0600-\u06FF]/.test(ar)) missing.push(`${f}: ${t}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('arabic: sentences that came out half in English', () => {
  for (const [en, ar] of [
    ['Your order #78 for 2026-12-23 was accepted', 'تم قبول طلبك رقم 78 ليوم 2026-12-23'],
    ['Your order #78 for 2026-12-23 was rejected', 'رُفض طلبك رقم 78 ليوم 2026-12-23'],
    ['Your Iqama was accepted', 'قُبل مستندك: الإقامة'],
    ['From warehouse (SAR)', 'من المستودع (ريال)'],
    ['From the records', 'من السجلات'],
    ['Done — check & close', 'منجز — دقّق وأغلق'],
    ['due 2026-12-24, technician → Ali Hassan, priority NORMAL→URGENT', 'الاستحقاق: 2026-12-24، الفني: Ali Hassan، الأولوية: عادية ← عاجل'],
    ['PR-2026-0001 sent to CFO: ABC Food, 1 invoice(s), SAR 7659.00', 'أُرسل PR-2026-0001 إلى المدير المالي: ABC Food، فاتورة واحدة، 7659.00 ريال'],
    ['Nobody will be able to add or change anything dated in October 2026 until it is reopened.', 'لن يتمكن أحد من إضافة أو تغيير أي شيء بتاريخ أكتوبر 2026 حتى يُعاد فتحه.'],
  ]) assert.equal(tr(en), ar);
  for (const en of ['From now on, priced deliveries and batches set cost prices by themselves. You can still set a price by hand.',
    '4 sections will be marked as loaded and on the way. Their accepted quantities are locked after that.', 'Saved. Your workplace is not on the map yet; HR will check this punch.', 'lines · 3 changes'])
    assert.doesNotMatch(tr(en), /[A-Za-z]{2}/, en);
});

test('arabic: the word after a number agrees with it', () => {
  for (const [en, ar] of [
    ['0 items', '0 صنف'], ['1 item', 'صنف واحد'], ['2 items', 'صنفان'], ['3 items', '3 أصناف'], ['10 items', '10 أصناف'], ['11 items', '11 صنفًا'], ['30 items', '30 صنفًا'], ['100 items', '100 صنف'], ['103 items', '103 أصناف'],
    ['Every 2 months', 'كل شهرين'], ['Every 3 months', 'كل 3 أشهر'], ['You have 2 open tasks', 'لديك مهمتان مفتوحتان'], ['You have 5 open tasks', 'لديك 5 مهام مفتوحة'],
    ['2 purchase orders waiting for your approval', 'أمرا شراء بانتظار موافقتك'], ['12 purchase orders waiting for your approval', '12 أمر شراء بانتظار موافقتك'],
    ['2.5 days', '2.5 يوم'], ['Password must be at least 8 characters', 'كلمة المرور يجب ألا تقل عن 8 أحرف'],
  ]) assert.equal(tr(en), ar);
});

test('arabic: one name for each thing', () => {
  for (const [en, ar] of [['Day', 'اليوم'], ['Day shift', 'الوردية النهارية'], ['Till', 'جهاز البيع'], ['Administrator', 'مدير النظام'], ['Balance Sheet', 'قائمة المركز المالي'], ['Close the month', 'إقفال الشهر']]) assert.equal(tr(en), ar);
  // "المدير العام" is the General Manager (a login of its own since Dec 2026), never the administrator (مدير النظام)
  const old = Object.entries(ctx.__AR).filter(([k, v]) => !/General Manager/.test(k) && /زاتكا|المدير العام|مسؤول النظام|الميزانية العمومية|إتلاف|كاشيرات|ر\.س/.test(v)).map(([k]) => k);
  assert.deepEqual(old, []);
});

test('arabic: the boxes on a supplier payment request', () => {
  for (const [en, ar] of [
    ['Approve PR-2026-0002?', 'الموافقة على PR-2026-0002؟'],
    ['Return PR-2026-0002 to accounts?', 'إعادة PR-2026-0002 إلى الحسابات؟'],
    ['Cancel PR-2026-0002?', 'إلغاء PR-2026-0002؟'],
    ['Record payment for PR-2026-0002', 'تسجيل دفع PR-2026-0002'],
    ['Payment to ', 'دفعة إلى '],
    ['Pay', 'الراتب'],   // the HR word stays a salary, so a payment must not be worded as "Pay" alone
  ]) assert.equal(tr(en), ar);
  assert.doesNotMatch(read('finance.js'), /`Pay <b>/);
});
