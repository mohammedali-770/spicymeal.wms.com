'use strict';
// The lines the system writes in the change records (Change Log and the History boxes) read in Arabic too.
// test/fixtures/change-log-lines.json holds one line of every kind the test suite produced on 24 Dec 2026.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PUB = path.join(__dirname, '..', 'public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
const ctx = vm.createContext({ localStorage: { getItem: () => 'ar' }, document: { documentElement: {}, addEventListener() {} }, window: {}, navigator: {} });
vm.runInContext(`${read('i18n.js').split('function translateNode(')[0]}\n${read('i18n-people.js').replace("'use strict';", '')}\n${read('i18n-audit.js').replace("'use strict';", '')}\n;globalThis.__tr = tr;`, ctx);
const tr = ctx.__tr;

test('change log: every kind of line the system writes comes out in Arabic', () => {
  const lines = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'change-log-lines.json'), 'utf8'));
  const still = lines.filter((s) => !/[\u0600-\u06FF]/.test(tr(s)));
  assert.deepEqual(still, []);
});

test('change log: the names, numbers and amounts stay, the words change', () => {
  for (const [en, ar] of [
    ['Accepted order #3 (1 line(s) changed from requested)', 'قُبل الطلب رقم 3 (تغيّر سطر واحد عن المطلوب)'],
    ['PR-2026-0001 paid on 2026-12-24 from Main · Al Rajhi (ref FT-9) — matched to bank line BL-000001', 'دُفع PR-2026-0001 في 2026-12-24 من Main · Al Rajhi (المرجع FT-9) — طابق الحركة البنكية BL-000001'],
    ['DUE-000001 (Rent – Jish): SAR 400.00 paid on 2026-12-24, SAR 600.00 still to pay', 'DUE-000001 (Rent – Jish): دُفع 400.00 ريال في 2026-12-24، ويبقى 600.00 ريال'],
    ['MJ-2026-0001 photo added', 'MJ-2026-0001 أُضيفت صورة'],
    ['video removed', 'حُذف فيديو'],
    ['EQ-0001 IN_SERVICE → OUT_OF_ORDER (MJ-2026-0001)', 'EQ-0001 يعمل ← معطّل (MJ-2026-0001)'],
    ['Branch waste: W0001 5 (expired) — opening stock', 'هدر الفرع: W0001 5 (منتهي الصلاحية) — opening stock'],
    ['Iqama accepted', 'قُبلت الإقامة'],
    ['App branch changed: Olaya (delivery_fee, pickup_enabled)', 'تغيّر الفرع في التطبيق: Olaya (رسوم التوصيل، الاستلام من الفرع)'],
    ['Supplier Alwatania Poultry Co. Ltd updated: name, VAT number', 'تحدّث المورد Alwatania Poultry Co. Ltd: الاسم، الرقم الضريبي'],
    ['W0009 reorder level 10 → —', 'حد إعادة الطلب لـ W0009: 10 ← —'],
    ['Payroll 2026-11: approve', 'رواتب 2026-11: اعتماد'],
  ]) assert.equal(tr(en), ar);
  // notification titles that the generic shapes above must not swallow
  assert.equal(tr('Your order #78 for 2026-12-23 was accepted'), 'تم قبول طلبك رقم 78 ليوم 2026-12-23');
});
