'use strict';
// Loads realistic demo activity: opening stock, 10 days of history, and today's Section 24 scenario.
// Usage: npm run demo   (only on an empty/new database)
const path = require('node:path');
const { openDb } = require('../src/db');
const S = require('../src/services');
const F = require('../src/finance');

const dbFile = process.env.DATABASE_URL || process.env.DB_FILE || path.join(__dirname, '..', 'data', 'wms.db');
const { db } = openDb(dbFile);
if (db.prepare('SELECT COUNT(*) n FROM inventory_transactions').get().n > 0) {
  console.error('Database already has transactions — demo not loaded.');
  process.exit(1);
}

const mgr = db.prepare("SELECT * FROM users WHERE email='warehouse'").get();
const fmgr = db.prepare("SELECT * FROM users WHERE email='factory'").get();
const branchUser = (name) => db.prepare('SELECT u.* FROM users u JOIN branches b ON b.id=u.branch_id WHERE b.branch_name=?').get(name);
const items = S.listItems(db, { warehouse_id: 1 });
const fItems = S.listItems(db, { warehouse_id: 2 });
const byCode = Object.fromEntries([...items, ...fItems].map((i) => [i.item_code, i.id]));
const today = S.today();
// DEMO_LANG=ar writes the made-up names, messages and notes in Arabic (the Mac starter asks); item codes,
// branch names and bank statement lines stay as they are, because the real ones are in English too.
const AR = process.env.DEMO_LANG === 'ar';
const t = (en, ar) => (AR ? ar : en);
const SUP = { abc: 'ABC Food' /* seeded by db.js, so the same in both */, rabie: t('Al Rabie Beverages', 'الربيع للمشروبات'), watania: t('Al Watania Poultry', 'دواجن الوطنية'), petromin: t('Petromin Express', 'بترومين إكسبرس') };
const dayOffset = (n) => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Deterministic pseudo-random
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const pick = (n, max) => Array.from({ length: n }, () => Math.ceil(rnd() * max));

// Opening stock (11 days ago) — generous so history accepts cleanly
const start = dayOffset(-11);
S.confirmStockCount(db, mgr, {
  date: start, reason: t('Opening balance', 'رصيد افتتاحي'),
  lines: items.map((i) => ({ item_id: i.id, physical_quantity: i.item_code === 'W0001' ? 900 : 400 })),
});
const rcpt = {};
rcpt.abc1 = S.supplierReceipt(db, mgr, { supplier_name: SUP.abc, date: dayOffset(-9), invoice_no: 'ABC-10412', lines: [
  { item_id: byCode.W0003, quantity: 80, unit_price: '64.00' }, { item_id: byCode.W0011, quantity: 40, unit_price: '38.50' },
] });
rcpt.abc2 = S.supplierReceipt(db, mgr, { supplier_name: SUP.abc, date: dayOffset(-6), invoice_no: 'ABC-10477', lines: [
  { item_id: byCode.W0001, quantity: 300, unit_price: '52.00' }, { item_id: byCode.W0002, quantity: 120, unit_price: '48.75' }, { item_id: byCode.W0009, quantity: 60 },
] });
rcpt.rabie = S.supplierReceipt(db, mgr, { supplier_name: SUP.rabie, date: dayOffset(-4), invoice_no: 'RB-88231', lines: [
  { item_id: byCode.W0014, quantity: 200, unit_price: '21.00' }, { item_id: byCode.W0019, quantity: 240, unit_price: '18.50' }, { item_id: byCode.W0025, quantity: 300, unit_price: '9.25' },
] });

const common = ['W0001', 'W0002', 'W0003', 'W0009', 'W0011', 'W0012', 'W0014', 'W0019', 'W0025', 'W0026', 'W0028', 'W0040', 'W0042', 'W0056', 'W0072'];
const historyBranches = ['Jish', 'Awjam', 'Dhahiyah', 'Safwa', 'Alsaif', 'Qurtuba'];
const drivers = Object.fromEntries(S.listDrivers(db).map((d) => [d.name, d.id]));

for (let off = -10; off <= -1; off++) {
  const date = dayOffset(off);
  const ids = [];
  for (const b of historyBranches) {
    const u = branchUser(b);
    const codes = common.filter(() => rnd() > 0.45);
    const qtys = pick(codes.length, 12);
    const o = S.saveBranchOrder(db, u, { date, source: 1, submit: true, lines: codes.map((c, k) => ({ item_id: byCode[c], quantity: qtys[k] })) });
    S.acceptOrder(db, mgr, o.id, { version: o.version, lines: o.lines.map((l) => ({ item_id: l.item_id, accepted_quantity: rnd() > 0.85 ? Math.max(0, l.requested_quantity - 2) : l.requested_quantity })) });
    ids.push({ o, u });
  }
  S.applyDefaultRoutes(db, mgr, date);
  S.dispatch(db, mgr, { order_ids: ids.map((x) => x.o.id) });
  for (const { o, u } of ids) {
    const full = S.getOrder(db, u, o.id);
    S.confirmReceiving(db, u, o.id, { lines: full.lines.filter((l) => l.accepted_quantity > 0).map((l) => ({ item_id: l.item_id, received_quantity: rnd() > 0.95 ? l.accepted_quantity - 1 : l.accepted_quantity })) });
  }
}

// Today — Section 24: bring French fries to exactly 100 before orders
const ff = byCode.W0001;
S.confirmStockCount(db, mgr, { date: today, reason: t('Morning count', 'جرد الصباح'), lines: [{ item_id: ff, physical_quantity: 100 }] });
const day = [['Jish', 20, 20, 20, 'Driver 1', 1], ['Awjam', 15, 15, 14, 'Driver 1', 2], ['Dhahiyah', 30, 25, 25, 'Driver 2', 1]];
const extra = { Jish: [['W0009', 5, 3], ['W0014', 10, 10]], Awjam: [['W0002', 8, 8]], Dhahiyah: [['W0009', 5, 5]] };
const placed = day.map(([b, req, acc, rec, drv, seq]) => {
  const u = branchUser(b);
  const lines = [{ item_id: ff, quantity: req }, ...extra[b].map(([c, r]) => ({ item_id: byCode[c], quantity: r }))];
  const o = S.saveBranchOrder(db, u, { date: today, source: 1, submit: true, lines });
  S.acceptOrder(db, mgr, o.id, { version: o.version, lines: [{ item_id: ff, accepted_quantity: acc }, ...extra[b].map(([c, , a]) => ({ item_id: byCode[c], accepted_quantity: a }))] });
  S.assignOrder(db, mgr, o.id, { driver_id: drivers[drv], sequence: seq });
  return { o, u, rec, b };
});
S.dispatch(db, mgr, { order_ids: placed.map((p) => p.o.id) });
for (const p of placed) {
  const full = S.getOrder(db, p.u, p.o.id);
  S.confirmReceiving(db, p.u, p.o.id, { lines: full.lines.map((l) => ({ item_id: l.item_id, received_quantity: l.item_id === ff ? p.rec : l.accepted_quantity })) });
}
console.log(`French fries stock after Section 24 day: ${S.stockOf(db, ff)} (expected 40)`);

// Today — more branches waiting for the manager (so the queue isn't empty)
for (const b of ['Safwa', 'Alsaif', 'Qurtuba', 'Murooj', 'Taroot']) {
  const u = branchUser(b);
  const codes = common.filter((c) => c !== 'W0001' && rnd() > 0.5);
  const q = pick(codes.length, 10);
  S.saveBranchOrder(db, u, { date: today, source: 1, submit: true, lines: codes.map((c, k) => ({ item_id: byCode[c], quantity: q[k] })) });
}
S.saveBranchOrder(db, branchUser('Zuhoor'), { date: today, source: 1, submit: false, lines: [{ item_id: byCode.W0003, quantity: 4 }] });
// ───── Factory ─────
const fDay = dayOffset(-3);
S.confirmStockCount(db, fmgr, { date: fDay, reason: t('Opening balance', 'رصيد افتتاحي'),
  lines: fItems.filter((i) => i.orderable).map((i) => ({ item_id: i.id, physical_quantity: i.category === 'Chicken' ? 60 : 40 })) });
rcpt.watania = S.supplierReceipt(db, fmgr, { supplier_name: SUP.watania, date: fDay, invoice_no: 'WP-5521', lines: [{ item_id: byCode.FR001, quantity: 300, unit_price: '11.40' }] });
S.recordProduction(db, fmgr, { date: dayOffset(-2), notes: t('Morning cut', 'تقطيع الصباح'), inputs: [{ item_id: byCode.FR001, quantity: 120 }],
  outputs: [['F0002', 90], ['F0003', 90], ['F0006', 120], ['F0007', 60], ['F0008', 60], ['F0011', 70], ['F0012', 70]].map(([c, q]) => ({ item_id: byCode[c], quantity: q })) });
const fBranches = ['Jish', 'Awjam', 'Dhahiyah', 'Safwa'];
const fCommon = ['F0002', 'F0003', 'F0006', 'F0008', 'F0010', 'F0012', 'F0020', 'F0021', 'F0025', 'F0030', 'F0032'];
for (const off of [-2, -1]) {
  const date = dayOffset(off);
  const placed2 = fBranches.map((b) => {
    const u = branchUser(b);
    const codes = fCommon.filter(() => rnd() > 0.4);
    const q = pick(codes.length, 15);
    const o = S.saveBranchOrder(db, u, { date, source: 2, submit: true, lines: codes.map((c, k) => ({ item_id: byCode[c], quantity: q[k] })) });
    S.acceptOrder(db, fmgr, o.id, { lines: [] });
    return { o, u };
  });
  S.applyDefaultRoutes(db, mgr, date); // the warehouse manager chooses the cars for factory orders too
  S.dispatch(db, fmgr, { order_ids: placed2.map((x) => x.o.id) });
  for (const { o, u } of placed2) {
    const full = S.getOrder(db, u, o.id);
    S.confirmReceiving(db, u, o.id, { lines: full.lines.map((l) => ({ item_id: l.item_id, received_quantity: rnd() > 0.93 ? l.accepted_quantity - 1 : l.accepted_quantity })) });
  }
}
// Today: factory orders waiting for the factory manager
for (const b of ['Jish', 'Awjam', 'Safwa', 'Qurtuba']) {
  const codes = fCommon.filter(() => rnd() > 0.45);
  const q = pick(codes.length, 12);
  S.saveBranchOrder(db, branchUser(b), { date: today, source: 2, submit: true, lines: codes.map((c, k) => ({ item_id: byCode[c], quantity: q[k] })) });
}
// ───── Drivers ─────
// History: mark delivered ~40 minutes after loading (demo only)
db.exec(`UPDATE orders SET dispatched_at = order_date || 'T04:30:00.000Z',
  delivered_at = order_date || 'T05:' || printf('%02d', 10 + (id % 45)) || ':00.000Z',
  delivered_by = (SELECT u.id FROM order_sections s JOIN users u ON u.role='DRIVER' AND u.driver_id=s.driver_id WHERE s.order_id=orders.id LIMIT 1)
  WHERE status='RECEIVED' AND delivered_at IS NULL`);
db.exec(`UPDATE order_sections SET loaded_at = (SELECT dispatched_at FROM orders o WHERE o.id=order_id), delivered_at = (SELECT delivered_at FROM orders o WHERE o.id=order_id)
  WHERE order_id IN (SELECT id FROM orders WHERE status='RECEIVED')`);
// Usual cars by section: frozen and chicken travel together in Driver 3's car; other sections follow the branch's driver.
const drv3 = db.prepare("SELECT id FROM drivers WHERE name='Driver 3'").get().id;
for (const sec of ['Frozen Items', 'Chicken']) S.setSectionDriver(db, mgr, { section: sec, driver_id: drv3 });
// Today: factory accepts Jish + Awjam and routes them → Driver 1 has a factory pickup waiting
const fToday = db.prepare(`SELECT o.id FROM orders o JOIN branches b ON b.id=o.branch_id
  WHERE o.warehouse_id=2 AND o.order_date=? AND b.branch_name IN ('Jish','Awjam')`).all(today);
fToday.forEach((o) => S.acceptOrder(db, fmgr, o.id, { lines: [] }));
S.applyDefaultRoutes(db, mgr, today); // the warehouse manager chooses the cars for factory orders too
const drv = (n) => db.prepare("SELECT * FROM users WHERE role='DRIVER' AND driver_id=?").get(drivers[n]);
const t1 = S.createTask(db, mgr, { driver_id: drivers['Driver 1'], title: t('Pick up paper cups from ABC Food', 'استلام أكواب ورقية من المورد'), details: t('2 cartons — invoice 7781', 'كرتونان — فاتورة 7781'), due_date: dayOffset(-2) });
S.completeTask(db, drv('Driver 1'), t1.id, { note: t('Collected 2 cartons', 'تم استلام كرتونين') });
S.createTask(db, mgr, { driver_id: drivers['Driver 1'], title: t('Take the van for oil change', 'تغيير زيت السيارة'), due_date: dayOffset(-1) });
S.createTask(db, mgr, { driver_id: drivers['Driver 1'], title: t('Return empty crates from Jish', 'إرجاع الصناديق الفارغة من فرع جش'), due_date: today });
const t4 = S.createTask(db, mgr, { driver_id: drivers['Driver 2'], title: t('Deliver cash envelope to accounts', 'تسليم ظرف النقد للحسابات'), due_date: dayOffset(-3) });
S.completeTask(db, drv('Driver 2'), t4.id, {});
S.createTask(db, mgr, { driver_id: drivers['Driver 3'], title: t('Fuel the truck', 'تعبئة وقود الشاحنة'), due_date: today });
// ───── Reorder levels (examples) ─────
[['W0001', 50], ['W0002', 60], ['W0009', 60], ['W0014', 120], ['W0019', 100], ['W0025', 150], ['W0026', 50], ['W0056', 50], ['W0037', 30]]
  .forEach(([c, n]) => S.setReorderLevel(db, mgr, byCode[c], { reorder_level: n }));
['W0014', 'W0026', 'W0042'].forEach((c) => S.setReorderLevel(db, mgr, byCode[c], { reorder_level: S.stockOf(db, byCode[c]) + 5 }));
[['F0011', 150], ['F0006', 30], ['F0015', 25], ['FR001', 100], ['F0019', 20]]
  .forEach(([c, n]) => S.setReorderLevel(db, fmgr, byCode[c], { reorder_level: n }));
// ───── Accounts (finance) ─────
const acc = db.prepare("SELECT * FROM users WHERE email='accounts'").get();
const cfo = db.prepare("SELECT * FROM users WHERE email='cfo'").get();
const base = { 'Frozen Items': [40, 120], 'Dry Items & Cheese': [25, 140], Beverages: [8, 30], Bags: [15, 60], 'Paper Products': [20, 90],
  'Canned / Packaging Items': [12, 70], Cleaning: [10, 55], 'Plastics & Gloves': [12, 45], Miscellaneous: [5, 40],
  Chicken: [16, 32], 'Burgers, Seafood & Prepared': [20, 60], 'Dips & Salads': [6, 25], Flour: [30, 70], 'Staff Meals': [8, 20], Vegetables: [4, 15] };
const costFor = (i) => { const [lo, hi] = base[i.category] || [10, 50]; const v = lo + ((i.id * 37) % 100) / 100 * (hi - lo); return (Math.round(v * 4) / 4).toFixed(2); };
const allItems = [...items, ...fItems];
const noCost = new Set(['W0087', 'W0088']);
F.setItemCosts(db, acc, { effective_from: dayOffset(-40), note: t('Opening price list', 'قائمة الأسعار الافتتاحية'), lines: allItems.filter((i) => !noCost.has(i.item_code)).map((i) => ({ item_id: i.id, unit_cost: i.item_code === 'FR001' ? '11.00' : i.item_code === 'W0001' ? '50.00' : costFor(i) })) });
F.setItemCosts(db, acc, { effective_from: dayOffset(-3), note: t('ABC Food price increase', 'زيادة أسعار المورد'), lines: [{ item_id: byCode.W0001, unit_cost: '52.00' }, { item_id: byCode.FR001, unit_cost: '11.40' }] });
const supId = (n) => db.prepare('SELECT id FROM suppliers WHERE supplier_name=?').get(n).id;
F.saveSupplier(db, acc, supId(SUP.abc), { contact_name: t('Khalid Al-Harbi', 'خالد الحربي'), phone: '+966 13 812 4400', email: 'sales@abcfood.example', address: t('Dammam 2nd Industrial City', 'الدمام – المدينة الصناعية الثانية'), vat_number: '300112233400003', cr_number: '2050011223', bank_name: 'Al Rajhi Bank', iban: 'SA4480000123456789012345', payment_terms_days: 30 });
F.saveSupplier(db, acc, supId(SUP.rabie), { contact_name: t('Faisal Al-Qahtani', 'فيصل القحطاني'), phone: '+966 13 855 1200', address: t('Khobar', 'الخبر'), vat_number: '300998877600003', cr_number: '2051099887', bank_name: 'Saudi National Bank', iban: 'SA0310000001234567890123', payment_terms_days: 15 });
F.saveSupplier(db, acc, supId(SUP.watania), { contact_name: t('Order desk', 'مكتب الطلبات'), phone: '+966 11 400 9000', address: t('Qassim', 'القصيم'), vat_number: '300445566700003', bank_name: 'Riyad Bank', iban: 'SA6520000002480000123456', payment_terms_days: 7 });
// Check the priced invoices (ABC-10477 has one unpriced line → stays "needs details")
for (const k of ['abc1', 'rabie', 'watania']) F.setInvoiceMatched(db, acc, rcpt[k].id, { matched: true, note: t('Matches supplier invoice', 'مطابق لفاتورة المورد') });
// Watania: requested → approved → paid.  ABC: requested, waiting for CFO.  Rabie: checked, ready to request.
const pr1 = F.createPaymentRequest(db, acc, { supplier_id: supId(SUP.watania), receipt_ids: [rcpt.watania.id], add_vat: true, notes: t('Raw chicken for the factory', 'دجاج خام للمصنع') });
F.approveRequest(db, cfo, pr1.id);
F.setCompany(db, acc, { bank_accounts: [{ bank: 'Al Rajhi Bank', iban: 'SA0380000000608010167519' }, { bank: 'Saudi National Bank', iban: 'SA1510000012345678901234' }] });
F.markPaid(db, cfo, pr1.id, { paid_date: today, payment_ref: 'TRF-2026-00871', paid_from: 'Al Rajhi Bank · SA0380000000608010167519' });
F.createPaymentRequest(db, acc, { supplier_id: supId(SUP.abc), receipt_ids: [rcpt.abc1.id], add_vat: true });
// A fresh receipt today with no prices yet (shows up as "needs details")
S.supplierReceipt(db, mgr, { supplier_name: SUP.abc, date: today, lines: [{ item_id: byCode.W0012, quantity: 50 }, { item_id: byCode.W0040, quantity: 30 }] });
// Close last month if it has no activity after this demo
const lastMonth = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
if (start.slice(0, 7) > lastMonth) F.lockPeriod(db, acc, { month: lastMonth });
// ───── Maintenance ─────
const M = require('../src/maintenance');
const sup = db.prepare("SELECT * FROM users WHERE email='maintenance'").get();
const tech1 = db.prepare("SELECT * FROM users WHERE email='tech1'").get();
const tech2 = db.prepare("SELECT * FROM users WHERE email='tech2'").get();
const bid = (n) => db.prepare('SELECT id FROM branches WHERE branch_name=?').get(n).id;
const vans = ['Driver 1', 'Driver 2', 'Driver 3'].map((d, k) => M.saveAsset(db, sup, null, { name: t(`Van ${k + 1}`, `سيارة ${k + 1}`), kind: 'VEHICLE', category: 'VAN', brand: 'Toyota', model: 'Hiace', tag: `DEMO ${1000 + k}`, location_type: 'COMPANY', driver_id: drivers[d], purchase_date: '2024-02-01' }).id);
const freezer = M.saveAsset(db, sup, null, { name: t('Walk-in freezer', 'ثلاجة المستودع الكبيرة'), kind: 'EQUIPMENT', category: 'FREEZER', tag: 'WF-01', location_type: 'WAREHOUSE', purchase_date: '2025-01-15', warranty_until: S.addDays(S.today(), 20) }).id;
const cutter = M.saveAsset(db, sup, null, { name: t('Chicken cutting machine', 'ماكينة تقطيع الدجاج'), kind: 'EQUIPMENT', category: 'PREP', tag: 'CM-02', location_type: 'FACTORY' }).id;
M.saveAsset(db, sup, null, { name: t('Jish POS terminal', 'جهاز البيع – فرع جش'), kind: 'EQUIPMENT', category: 'POS', tag: 'POS-JSH-1', location_type: 'BRANCH', branch_id: bid('Jish') });
// Requests from the field
const r1 = M.createJob(db, branchUser('Jish'), { category: 'LIGHTING', priority: 'HIGH', title: t('Two kitchen lights not working', 'لمبتان في المطبخ لا تعملان'), description: t('Above the fryer station, since yesterday evening.', 'فوق محطة القلي، منذ مساء أمس.') });
const r2 = M.createJob(db, branchUser('Awjam'), { category: 'PLUMBING', priority: 'URGENT', title: t('Sink drain blocked', 'انسداد مصرف الحوض'), description: t('Water not draining in the washing area.', 'الماء لا يصرف في منطقة الغسيل.') });
const r3 = M.createJob(db, branchUser('Safwa'), { category: 'SOFTWARE', title: t('POS printer prints blank receipts', 'طابعة جهاز البيع تطبع فواتير فارغة') });
const r4 = M.createJob(db, mgr, { category: 'HARDWARE', priority: 'HIGH', title: t('Walk-in freezer door seal torn', 'تمزق عازل باب الثلاجة الكبيرة'), asset_id: freezer });
const r5 = M.createJob(db, fmgr, { category: 'ELECTRICAL', title: t('Cutting machine breaker trips', 'قاطع ماكينة التقطيع يفصل'), asset_id: cutter });
const r6 = M.createJob(db, drv('Driver 2'), { category: 'VEHICLE', priority: 'URGENT', title: t('Brakes squeaking', 'صرير في الفرامل'), asset_id: vans[1] });
M.createJob(db, branchUser('Dhahiyah'), { category: 'SWITCHES', title: t('Socket near the counter is loose', 'فيش الكهرباء قرب الكاونتر مرتخٍ') });
M.updateJob(db, sup, r1.id, { tech_id: tech1.id, due_date: dayOffset(-1) });
M.startJob(db, tech1, r1.id);
M.addNote(db, tech1, r1.id, { note: t('Starters replaced — one tube still needed, bringing it tomorrow.', 'تم تبديل الستارتر — ما زال ينقص أنبوب واحد، سأحضره غدًا.') });
M.updateJob(db, sup, r2.id, { contractor_name: t('Al Jazeera Plumbing', 'الجزيرة للسباكة'), due_date: today });
M.finishJob(db, sup, r2.id, { work_note: t('Contractor cleared the drain and replaced the trap.', 'المقاول فتح المصرف وبدّل السيفون.') });
M.setJobCost(db, sup, r2.id, { cost: '350', invoice_no: 'AJP-4410' });
M.closeJob(db, sup, r2.id, { note: t('Branch confirmed', 'الفرع أكّد الإصلاح') });
M.updateJob(db, sup, r4.id, { tech_id: tech2.id, due_date: dayOffset(2) });
M.startJob(db, tech2, r4.id); M.finishJob(db, tech2, r4.id, { work_note: t('New door seal fitted, temperature holding at -18.', 'تم تركيب عازل جديد للباب، والحرارة ثابتة عند -18.') });
M.setJobCost(db, sup, r4.id, { cost: '145.00' });
M.updateJob(db, sup, r5.id, { tech_id: tech2.id, due_date: dayOffset(1) });
M.updateJob(db, sup, r6.id, { contractor_name: SUP.petromin, due_date: dayOffset(1) });
M.finishJob(db, sup, r6.id, { work_note: t('Front brake pads replaced.', 'تم تبديل فحمات الفرامل الأمامية.') });
M.setJobCost(db, sup, r6.id, { cost: '480', invoice_no: 'PX-99812' });
M.closeJob(db, sup, r6.id, {});
F.saveSupplier(db, acc, supId(SUP.petromin), { contact_name: t('Fleet desk', 'قسم الأسطول'), phone: '+966 13 000 0000', bank_name: 'Saudi National Bank', iban: 'SA7710000009876543210987', payment_terms_days: 30 });
M.checkJobBill(db, acc, r6.id, { matched: true });
M.rejectJob(db, sup, r3.id, { reason: t('Printer paper was loaded upside down — shown to the branch.', 'ورق الطابعة كان مركّبًا بالمقلوب — تم توضيحه للفرع.') });
// Mandatory schedules
for (const [k, v] of vans.entries()) M.saveSchedule(db, sup, null, { title: t(`Van ${k + 1} oil change & service`, `تغيير زيت وصيانة سيارة ${k + 1}`), category: 'VEHICLE', location_type: 'COMPANY', asset_id: v, every_n: 3, every_unit: 'MONTH', next_due: dayOffset(4 + k * 20), lead_days: 7, contractor_name: SUP.petromin });
M.saveSchedule(db, sup, null, { title: t('Fire extinguisher check', 'فحص طفايات الحريق'), category: 'GOVERNMENT', location_type: 'BRANCH', branch_id: bid('Jish'), every_n: 6, every_unit: 'MONTH', next_due: dayOffset(3), lead_days: 7, tech_id: tech1.id, details: t('Check pressure gauge, expiry tag and mounting of every extinguisher.', 'افحص عداد الضغط وبطاقة الصلاحية وتثبيت كل طفاية.') });
M.saveSchedule(db, sup, null, { title: t('Walk-in freezer service', 'صيانة الثلاجة الكبيرة'), category: 'HARDWARE', location_type: 'WAREHOUSE', asset_id: freezer, every_n: 1, every_unit: 'MONTH', next_due: dayOffset(20), lead_days: 5, tech_id: tech2.id });
// Licenses & documents
M.saveDocument(db, sup, null, { doc_type: 'Municipality license (Baladiya)', title: t('Jish Baladiya license', 'رخصة بلدية – فرع جش'), reference_no: 'DEMO-B-1', location_type: 'BRANCH', branch_id: bid('Jish'), expires_on: dayOffset(12) });
M.saveDocument(db, sup, null, { doc_type: 'Civil Defense certificate', title: t('Warehouse Civil Defense', 'شهادة الدفاع المدني – المستودع'), reference_no: 'DEMO-CD-7', location_type: 'WAREHOUSE', expires_on: dayOffset(-5) });
M.saveDocument(db, sup, null, { doc_type: 'Vehicle registration (Istimara)', title: t('Van 1 Istimara', 'استمارة سيارة 1'), reference_no: 'DEMO-IS-1', location_type: 'COMPANY', asset_id: vans[0], expires_on: dayOffset(200) });
M.saveDocument(db, sup, null, { doc_type: 'Vehicle insurance', title: t('Fleet insurance', 'تأمين الأسطول'), location_type: 'COMPANY', expires_on: dayOffset(25), remind_days: 45 });
M.saveDocument(db, sup, null, { doc_type: 'Municipality license (Baladiya)', title: t('Awjam Baladiya license', 'رخصة بلدية – فرع العوجم'), location_type: 'BRANCH', branch_id: bid('Awjam'), expires_on: dayOffset(300) });
{ // the rest of the system: each part in its own block
// ───── Purchase orders ─────
const P = require('../src/purchasing');
const admin = db.prepare("SELECT * FROM users WHERE email='admin'").get();
const poA = P.savePO(db, mgr, { supplier_name: SUP.abc, place: true, notes: t('Weekly frozen order', 'طلب المجمدات الأسبوعي'), lines: [{ item_id: byCode.W0001, quantity: 200, unit_price: '52.00' }, { item_id: byCode.W0002, quantity: 80, unit_price: '48.75' }] });
P.approvePO(db, admin, poA.id); P.markSent(db, mgr, poA.id);
P.receivePO(db, mgr, poA.id, { date: today, invoice_no: 'ABC-10530', lines: [{ item_id: byCode.W0001, quantity: 120 }, { item_id: byCode.W0002, quantity: 80 }] });
P.savePO(db, mgr, { supplier_name: SUP.rabie, place: true, lines: [{ item_id: byCode.W0014, quantity: 150, unit_price: '21.00' }, { item_id: byCode.W0019, quantity: 150, unit_price: '18.50' }] });
P.savePO(db, mgr, { supplier_name: SUP.abc, notes: t('Draft — not placed yet', 'مسودة — لم يُرسل بعد'), lines: [{ item_id: byCode.W0003, quantity: 40, unit_price: '64.00' }] });
P.addAdjustment(db, mgr, { kind: 'WRITE_OFF', date: dayOffset(-2), reason: 'EXPIRED', lines: [{ item_id: byCode.W0011, quantity: 3 }] });
P.addAdjustment(db, mgr, { kind: 'BRANCH_RETURN', date: dayOffset(-1), reason: 'NOT_NEEDED', branch_id: bid('Jish'), lines: [{ item_id: byCode.W0014, quantity: 4 }] });
// ───── Branch stock: counts, waste, a transfer between branches ─────
const BS = require('../src/branchstock');
for (const [b, off] of [['Jish', -3], ['Jish', 0], ['Awjam', -1], ['Dhahiyah', 0]]) {
  BS.saveCount(db, branchUser(b), { date: dayOffset(off), note: t('Evening count', 'جرد المساء'), lines: common.slice(0, 8).map((c) => ({ item_id: byCode[c], quantity: Math.ceil(rnd() * 12) })) });
}
BS.addWaste(db, branchUser('Jish'), { date: today, item_id: byCode.W0001, quantity: 2, reason: 'SPILLED' });
BS.addWaste(db, branchUser('Awjam'), { date: dayOffset(-1), item_id: byCode.W0003, quantity: 1, reason: 'EXPIRED' });
// a transfer between branches is sent by the office (branchstock.internal.sendTransfer); the receiving branch confirms it
<<<<<<< HEAD
const trId = BS.internal.sendTransfer(db, mgr, { from: bid('Jish'), to: bid('Awjam'), note: 'Demo transfer', lines: BS.internal.pickLines(db, [{ item_id: byCode.W0001, quantity: 3 }]) });
=======
const trId = BS.internal.sendTransfer(db, mgr, { from: bid('Jish'), to: bid('Awjam'), note: t('Demo transfer', 'تحويل تجريبي'), lines: BS.internal.pickLines(db, [{ item_id: byCode.W0001, quantity: 3 }]) });
>>>>>>> claude/project-thread-dot2uo-demo-arabic
BS.decideTransfer(db, branchUser('Awjam'), trId, { action: 'receive' });
BS.internal.sendTransfer(db, mgr, { from: bid('Safwa'), to: bid('Qurtuba'), lines: BS.internal.pickLines(db, [{ item_id: byCode.W0014, quantity: 2 }]) });
// ───── Factory recipes ─────
const FA = require('../src/factory');
for (const [c, raw, flour] of [['F0002', '1', '0.10'], ['F0003', '0.8', '0.08'], ['F0006', '0.5', '0.20'], ['F0008', '0.6', '0.15'], ['F0011', '0.7', '0.05'], ['F0012', '0.9', '0.05']]) {
  FA.saveRecipe(db, fmgr, byCode[c], { lines: [{ item_id: byCode.FR001, quantity: raw }, { item_id: byCode.F0025, quantity: flour }] });
}
// ───── Cost centers, recurring payments, due payments ─────
const RC = require('../src/recurring');
RC.importCostCenters(db, admin, { file_name: t('TEST cost centers.xlsx', 'تجربة مراكز التكلفة.xlsx'), confirm: true, rows: [
  { code: '0010', name: t('Factory', 'المصنع'), department: t('Production', 'الإنتاج') }, { code: '0020', name: t('Warehouse', 'المستودع'), department: t('Supply', 'الإمداد') },
  { code: '0101', name: t('Jish branch', 'فرع جش'), department: t('Branches', 'الفروع') }, { code: '0102', name: t('Awjam branch', 'فرع العوجم'), department: t('Branches', 'الفروع') }, { code: 'HQ-01', name: t('Head office', 'المكتب الرئيسي'), department: t('Administration', 'الإدارة') }] });
const ccId = (code) => db.prepare('SELECT id FROM cost_centers WHERE code=?').get(code).id;
const cats = RC.listCategories(db, cfo).categories, cat = (n) => cats.find((c) => c.name_en === n), sub = (c, n) => cat(c).subs.find((s) => s.name_en === n).id;
const rentJ = RC.createRecurring(db, cfo, { payment_method: 'BANK_TRANSFER', frequency: 'MONTHLY', start_date: RC.addMonths(today, -2), backfill: true, name: t('TEST Rent – Jish branch', 'تجربة – إيجار فرع جش'), category_id: cat('Administrative').id, subcategory_id: sub('Administrative', 'Rent'), payment_type: 'FIXED', beneficiary: t('TEST Al Noor Real Estate', 'تجربة – النور العقارية'), cost_center_id: ccId('0101'), expected_amount: '12000' });
const power = RC.createRecurring(db, cfo, { payment_method: 'SADAD', frequency: 'MONTHLY', start_date: RC.addMonths(today, -2), backfill: true, name: t('TEST Electricity – Factory', 'تجربة – كهرباء المصنع'), category_id: cat('Utilities').id, subcategory_id: sub('Utilities', 'Electricity'), payment_type: 'VARIABLE', beneficiary: t('Saudi Electricity Company', 'الشركة السعودية للكهرباء'), cost_center_id: ccId('0010'), expected_amount: '3000' });
RC.createRecurring(db, cfo, { payment_method: 'BANK_TRANSFER', frequency: 'QUARTERLY', start_date: dayOffset(20), name: t('TEST Internet – Head office', 'تجربة – إنترنت المكتب الرئيسي'), category_id: cat('Utilities').id, payment_type: 'FIXED', beneficiary: t('TEST Telecom', 'تجربة – شركة الاتصالات'), cost_center_id: ccId('HQ-01'), expected_amount: '1500' });
RC.createRecurring(db, acc, { payment_method: 'BANK_TRANSFER', frequency: 'MONTHLY', start_date: dayOffset(10), name: t('TEST Cleaning contract – Warehouse', 'تجربة – عقد نظافة المستودع'), category_id: cat('Administrative').id, payment_type: 'FIXED', beneficiary: t('TEST Clean Co', 'تجربة – شركة النظافة'), cost_center_id: ccId('0020'), expected_amount: '2200', reason: t('New cleaning contract signed', 'توقيع عقد نظافة جديد') });
const occ = (rid) => RC.getRecurring(db, acc, rid).occurrences.filter((o) => o.due_date <= today).sort((a, b) => a.due_date.localeCompare(b.due_date));
const rentO = occ(rentJ.id), powerO = occ(power.id);
for (const o of rentO.slice(0, -1)) RC.recordPayment(db, acc, o.id, { amount: '12000', paid_date: o.due_date, reference: `TRF-${o.due_date.replace(/-/g, '')}` });
['2875.50', '3120.00', '2990.25'].slice(0, powerO.length).forEach((a, k) => RC.saveInvoice(db, acc, powerO[k].id, { amount: a, invoice_no: `SEC-${700 + k}`, invoice_date: powerO[k].due_date }));
if (powerO[0]) RC.recordPayment(db, acc, powerO[0].id, { amount: '2875.50', paid_date: powerO[0].due_date, reference: 'SADAD-1' });
if (powerO[1]) RC.requestChange(db, acc, { type: 'ADJUSTMENT', occurrence_id: powerO[1].id, direction: 'DOWN', amount: '120', reason: t('Credit note from SEC for a meter reading error', 'إشعار دائن من شركة الكهرباء لخطأ في قراءة العداد') });
// ───── Bank: an account, a statement for this month, one line matched ─────
const BK = require('../src/bank');
const account = BK.saveAccount(db, cfo, null, { name: t('TEST Main account', 'تجربة – الحساب الرئيسي'), bank_name: 'Al Rajhi Bank', last4: '7519' });
const MON = today.slice(0, 7), dmy = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`, inMonth = (n) => `${MON}-${String(Math.min(n, Number(today.slice(8, 10)))).padStart(2, '0')}`;
const lastRent = rentO[rentO.length - 1]; // this month's rent, still open — the bank line below pays it
const stmt = BK.importStatement(db, acc, { account_id: account.id, file_name: t('TEST statement.xlsx', 'تجربة كشف الحساب.xlsx'), options: { amount_mode: 'SEPARATE' }, confirm: true, rows: [
  { row_number: 2, date: dmy(inMonth(1)), description: 'TRF AL NOOR REAL ESTATE RENT', debit: '12,000.00', credit: '', reference: 'FT-1001', balance: '88,000.00' },
  { row_number: 3, date: dmy(inMonth(2)), description: 'POS SETTLEMENT JISH', debit: '', credit: '18,450.00', reference: 'PS-221', balance: '106,450.00' },
  { row_number: 4, date: dmy(inMonth(3)), description: 'BANK CHARGES', debit: '25.00', credit: '', reference: '', balance: '106,425.00' },
  { row_number: 5, date: dmy(inMonth(4)), description: 'SADAD SAUDI ELECTRICITY', debit: '2,875.50', credit: '', reference: 'SD-2002', balance: '103,549.50' }] });
const lines = BK.listLines(db, acc, { account_id: account.id }).rows || [];
const rentLine = lines.find((l) => /RENT/.test(l.description));
if (rentLine && lastRent && lastRent.due_date.startsWith(MON)) { try { BK.matchLine(db, acc, rentLine.id, { occurrence_id: lastRent.id }); } catch { /* left to match by hand */ } }
// Last month's statement too, because the reconciliation page opens on last month.
const prevRent = rentO[rentO.length - 2];
if (prevRent) {
  const PM = prevRent.due_date.slice(0, 7), pd = (n) => dmy(`${PM}-${String(n).padStart(2, '0')}`);
  BK.importStatement(db, acc, { account_id: account.id, file_name: t('TEST statement last month.xlsx', 'تجربة كشف الشهر الماضي.xlsx'), options: { amount_mode: 'SEPARATE' }, confirm: true, rows: [
    { row_number: 2, date: dmy(prevRent.due_date), description: 'TRF AL NOOR REAL ESTATE RENT', debit: '12,000.00', credit: '', reference: 'FT-0961', balance: '64,000.00' },
    { row_number: 3, date: pd(15), description: 'POS SETTLEMENT AWJAM', debit: '', credit: '21,300.00', reference: 'PS-198', balance: '85,300.00' },
    { row_number: 4, date: pd(20), description: 'BANK CHARGES', debit: '25.00', credit: '', reference: '', balance: '85,275.00' },
    { row_number: 5, date: pd(25), description: 'TRF UNKNOWN BENEFICIARY', debit: '450.00', credit: '', reference: 'FT-0990', balance: '84,825.00' }] });
  const prevLines = BK.listLines(db, acc, { account_id: account.id, view: 'ALL' }).rows || [];
  const pay = db.prepare('SELECT id FROM occurrence_payments WHERE occurrence_id=? AND reversed_at IS NULL').get(prevRent.id);
  const pRent = prevLines.find((l) => /RENT/.test(l.description) && l.txn_date.startsWith(PM));
  if (pRent && pay) { try { BK.matchLine(db, acc, pRent.id, { payment_id: pay.id }); } catch { /* left to match by hand */ } }
  const pFee = prevLines.find((l) => /BANK CHARGES/.test(l.description) && l.txn_date.startsWith(PM));
  if (pFee) { try { BK.setAside(db, acc, pFee.id, { reason: t('TEST Bank fee - no payment to match', 'تجربة – رسوم بنكية، لا يوجد دفع لمطابقتها') }); } catch { /* left to match by hand */ } }
}
// ───── Budgets ─────
const PY = require('../src/payables');
PY.setBudgets(db, cfo, { month: MON, lines: [{ area: 'WAREHOUSE', amount: '60000' }, { area: 'FACTORY', amount: '25000' }] });
// ───── Messages and calendar ─────
const IB = require('../src/inbox'), CA = require('../src/calendar');
const r1 = IB.createThread(db, cfo, { kind: 'REQUEST', subject: t('TEST Count the cooking oil today', 'تجربة – جرد زيت الطبخ اليوم'), body: t('Please count the cooking oil before 5 pm and send me the number.', 'الرجاء جرد زيت الطبخ قبل الساعة 5 مساءً وإرسال العدد لي.'), to: [{ user: mgr.id }], due_date: today, priority: 'URGENT', link: '#/inventory' }).id;
IB.reply(db, mgr, r1, { body: t('Counted: 46 cartons. Two damaged, set aside.', 'تم الجرد: 46 كرتونًا. اثنان تالفان وُضعا جانبًا.') });
IB.createThread(db, admin, { kind: 'MESSAGE', subject: t('TEST New opening hours in Ramadan', 'تجربة – أوقات العمل الجديدة في رمضان'), body: t('Branches open at 8 pm and close at 3 am during Ramadan.', 'تفتح الفروع الساعة 8 مساءً وتغلق الساعة 3 فجرًا خلال رمضان.'), to: [{ role: 'BRANCH' }] });
IB.createThread(db, acc, { kind: 'REQUEST', subject: t('TEST Send the supplier statement', 'تجربة – إرسال كشف حساب المورد'), body: t('Please send this month\'s statement from ABC Food.', 'الرجاء إرسال كشف حساب هذا الشهر من المورد.'), to: [{ user: mgr.id }], due_date: dayOffset(3) });
CA.createEvent(db, cfo, { title: t('TEST Month-end stock count', 'تجربة – جرد نهاية الشهر'), starts_at: `${dayOffset(2)}T08:00`, ends_at: `${dayOffset(2)}T11:00`, visibility: 'EVERYONE', location: t('Warehouse', 'المستودع'), remind_minutes: 60 });
CA.createEvent(db, admin, { title: t('TEST Branch managers meeting', 'تجربة – اجتماع مديري الفروع'), starts_at: `${dayOffset(4)}T10:00`, ends_at: `${dayOffset(4)}T11:30`, visibility: 'PEOPLE', share: [{ user: mgr.id }, { role: 'ACCOUNTANT' }, { role: 'CFO' }], location: t('Head office', 'المكتب الرئيسي') });
CA.createEvent(db, mgr, { title: t('TEST Weekly freezer check', 'تجربة – فحص الثلاجات الأسبوعي'), starts_at: `${dayOffset(1)}T07:30`, ends_at: `${dayOffset(1)}T08:00`, repeat: 'WEEKLY', visibility: 'EVERYONE' });
const team = IB.saveTeam(db, admin, null, { name: t('TEST Procurement', 'تجربة – المشتريات'), note: t('Buying and supplier questions', 'أسئلة الشراء والموردين'), members: [mgr.id, acc.id] }).id;
IB.saveTeam(db, admin, null, { name: t('TEST Maintenance desk', 'تجربة – مكتب الصيانة'), members: [sup.id] });
IB.createThread(db, branchUser('Jish'), { kind: 'REQUEST', subject: t('TEST Need a second fryer basket', 'تجربة – نحتاج سلة قلي ثانية'), body: t('One basket broke tonight. Can we order a spare?', 'انكسرت سلة الليلة. هل يمكن طلب واحدة احتياطية؟'), to: [{ team }], due_date: dayOffset(2) });
IB.createThread(db, cfo, { kind: 'REQUEST', subject: t('TEST Approve the new opening-hours poster', 'تجربة – اعتماد ملصق أوقات العمل الجديدة'), body: t('Please check the poster text before we print it for all branches.', 'الرجاء مراجعة نص الملصق قبل طباعته لجميع الفروع.'), to: [{ user: admin.id }], due_date: dayOffset(1) });
CA.createEvent(db, admin, { title: t('TEST Supplier visit - ABC Food', 'تجربة – زيارة المورد'), starts_at: `${today}T14:00`, ends_at: `${today}T15:00`, visibility: 'EVERYONE', location: t('Central warehouse', 'المستودع المركزي') });
CA.createEvent(db, acc, { title: t('TEST VAT return due', 'تجربة – موعد إقرار ضريبة القيمة المضافة'), all_day: true, starts_at: dayOffset(9), visibility: 'PEOPLE', share: [{ role: 'CFO' }] });
// ───── Staff, scheduling facts and schedules (TEST people only) ─────
const ST = require('../src/staff'), SF = require('../src/stafffacts'), SC = require('../src/schedules'), SB = require('../src/schedbuild');
const [b0, b1, b2] = ['Safwa', 'Awamiyah', 'Qudaih'].map((n) => ({ id: bid(n), branch_name: n }));
const people = [['TC-1', 'Cashier', b0], ['TC-2', 'Cashier', b1], ['TC-3', 'Cashier', b0], ['TL-1', 'Cashier', b2], ['TR-1', 'Cashier', b0], ['TN-1', 'Cashier', b1], ['TK-1', 'Kitchen Worker', b2], ['TS-1', 'Support Services', b0], ['TS-2', 'Support Services', b1]]
  .map(([no, j, b], n) => ({ staff_no: no, name: t(`TEST Person ${n + 1}`, `تجربة – ${['أحمد', 'سارة', 'محمد', 'نورة', 'علي', 'فاطمة', 'خالد', 'ريم', 'سلمان'][n]}`), job_title: j, department: t('Branches', 'الفروع'), location: b.branch_name }));
for (let n = 1; n <= 7; n++) people.push({ staff_no: `TA-${n}`, name: t(`TEST Agent ${'ABCDEFG'[n - 1]}`, `تجربة – موظف اتصال ${n}`), job_title: 'Call Center Agent', department: t('Call Center', 'مركز الاتصال'), location: 'Call Center' });
ST.importStaff(db, admin, { file_name: t('TEST staff.json', 'تجربة الموظفين.json'), confirm: true, places: { callcenter: 0 }, rows: people });
const sid = (no) => db.prepare('SELECT id FROM staff WHERE staff_no=?').get(no).id;
const fx = (no, f) => SF.saveFacts(db, admin, sid(no), { scheduling: 'SCHEDULED', daily_hours: 8, ...f });
fx('TC-1', { roles: ['CASHIER'], shifts: ['DAY'], day_off: 'Sat' }); fx('TC-2', { roles: ['CASHIER'], shifts: ['EVENING'], day_off: 'Mon' });
fx('TC-3', { roles: ['CASHIER'], shifts: ['EVENING'], day_off: 'Tue' });
fx('TR-1', { roles: ['CASHIER'], shifts: ['DAY', 'EVENING'], day_off: 'Sun', relief: 'YES', pref: [`b${b0.id}`, `b${b1.id}`], cover: [`b${b0.id}`, `b${b1.id}`], note: t('TEST note: prefers evenings', 'تجربة – يفضّل المساء') });
fx('TN-1', { roles: ['CASHIER'], shifts: ['EVENING'], day_off: null });
SF.saveFacts(db, admin, sid('TK-1'), { roles: ['KITCHEN', 'CASHIER'] });
fx('TS-1', { roles: ['SUPPORT'], shifts: ['EVENING'], day_off: 'Sat', pref: [`b${b0.id}`, `b${b1.id}`] });
fx('TS-2', { scheduling: 'LEAVE', roles: ['SUPPORT'], shifts: ['EVENING'], day_off: 'Sun', pref: [`b${b1.id}`] });
for (let n = 1; n <= 7; n++) fx(`TA-${n}`, { roles: ['AGENT'], shifts: ['DAY', 'EVENING'], day_off: n === 3 ? 'Sat' : 'ROTATING' });
SF.savePlace(db, admin, `b${b0.id}`, { shift_pattern: 'TWO', ss_rank: 1 }); SF.savePlace(db, admin, `b${b1.id}`, { shift_pattern: 'EVENING', ss_rank: 2 });
SF.savePlace(db, admin, 'w:Call Center', { needs: { agent_day: 2 }, busy: { Sun: 3, Mon: 4, Tue: 3, Wed: 2, Sat: 1 } });
SF.saveRules(db, admin, { off_per_week: 1, no_off_days: ['Thu', 'Fri'], min_rest_hours: 8, max_days_in_row: 7, day_before_off: 'NO', fair_day: 'YES', kw_cashier: 'NEED_SS', day_start: '12:00', day_end: '17:00', eve_start: '17:00', eve_end: '01:00' });
SF.addItem(db, admin, { text: t('TEST May one person work two shifts in one day?', 'تجربة – هل يجوز أن يعمل شخص ورديتين في يوم واحد؟') });
// the current schedules: last week and this week (Sunday to Saturday)
const wd = new Date(today + 'T00:00:00Z').getUTCDay(), sStart = dayOffset(-wd - 7);
const sDays = Array.from({ length: 14 }, (_, i) => S.addDays(sStart, i)), Dt = '12:00-17:00', E = '17:00-01:00';
const every = (off, kind, b, t) => Object.fromEntries(sDays.filter((_, i) => i % 7 !== off).map((d) => [d, [[kind, b.branch_name, t, '']]]));
SC.importSchedule(db, admin, { file_name: t('TEST plan.json', 'تجربة الجدول.json'), name: t('TEST Cashiers and support services', 'تجربة – الكاشير وخدمات الدعم'), confirm: true, plan: { days: sDays, version: 3, branches: [{ name: b0.branch_name, two: true }, { name: b1.branch_name, two: false }, { name: b2.branch_name, two: false }],
  jobs: { Cashier: { people: ['TC-1', 'TC-2', 'TC-3', 'TL-1', 'TK-1'].map((no) => ({ no, name: 'x', hours: 8 })),
    cells: { 'TC-1': every(6, 'D', b0, Dt), 'TC-2': every(1, 'N', b1, E), 'TC-3': every(3, 'N', b0, E), 'TL-1': every(0, 'N', b2, E), 'TK-1': { [sDays[0]]: [['N', b2.branch_name, E, t("covers TL-1's day off", 'يغطي إجازة TL-1')]], [sDays[7]]: [['N', b2.branch_name, E, t("covers TL-1's day off", 'يغطي إجازة TL-1')]] } } },
  'Support Services': { people: ['TS-1', 'TS-2'].map((no) => ({ no, name: 'x', hours: 8 })), needed: [b0.branch_name, b1.branch_name], cells: { 'TS-1': every(6, 'N', b0, E), 'TS-2': every(0, 'N', b1, E) } } } } });
const ccRow = (off, ds) => Object.fromEntries(sDays.map((d, i) => [i, d]).filter(([i]) => i % 7 !== off).map(([i, d]) => [d, ds.includes(i % 7) ? 'D' : 'N']));
SC.importSchedule(db, admin, { name: t('TEST Call center', 'تجربة – مركز الاتصال'), confirm: true, agents: { A1: sid('TA-1'), A2: sid('TA-2'), A3: sid('TA-3'), A4: sid('TA-4'), A6: sid('TA-6') },
  plan: { agents: ['A1', 'A2', 'A3', 'A4', 'A6'], days: sDays, plan: { A1: ccRow(1, [2, 6]), A2: ccRow(2, [0, 3]), A3: ccRow(6, [1]), A4: ccRow(3, [4, 6]), A6: ccRow(0, [1, 5]) } } });
ST.markLeft(db, admin, sid('TL-1'), { left_on: S.addDays(sStart, 3), reason: t('TEST resigned', 'تجربة – استقالة') });
ST.markLeft(db, admin, sid('TA-6'), { left_on: S.addDays(sStart, 3), reason: t('TEST resigned', 'تجربة – استقالة') });
// drafts for the next two weeks, made by the schedule builder (not in use until "Start using it")
const ob = SB.buildOptions(db, admin, {}), oc = SB.buildOptions(db, admin, { kind: 'CALLCENTER' });
SB.buildSchedule(db, admin, { kind: 'BRANCH', base_id: ob.base_id, start: ob.start, weeks: 2, name: t('TEST Next two weeks – branches', 'تجربة – الأسبوعان القادمان، الفروع'), confirm: true });
SB.buildSchedule(db, admin, { kind: 'CALLCENTER', base_id: oc.base_id, start: oc.start, weeks: 2, day_need: oc.day_need, name: t('TEST Next two weeks – call center', 'تجربة – الأسبوعان القادمان، مركز الاتصال'), confirm: true,
  agents: oc.agents.filter((a) => !a.left).map((a) => ({ staff_id: a.staff_id, min_day: a.min_day })) });
// ───── The books: TEST customers, invoices, money received, petty cash, fixed assets and journals ─────
// (sample records only; the books themselves are worked out by the system from every record above)
{
  const GL = require('../src/ledger'), PC = require('../src/pettycash'), AR = require('../src/receivables'), FX = require('../src/fixedassets');
  GL.sync(db, { force: true });
  const gl = (k) => db.prepare('SELECT id FROM gl_accounts WHERE sys_key=?').get(k).id;
  const bank = gl(`BANK:${account.id}`);
  const open = (d) => (S.isLocked(db, d) ? `${MON}-01` : d); // nothing is recorded in a closed month
  const catId = (n) => db.prepare('SELECT id FROM expense_categories WHERE name_en=?').get(n).id;
  // money paid in by the owners, so the balance sheet has equity (written by the CFO, so it posts at once)
  GL.createJournal(db, cfo, { kind: 'OPENING', date: `${MON}-01`, memo: t('TEST Capital paid into the bank', 'تجربة – رأس مال مودع في البنك'), lines: [
    { account_id: bank, debit: '250000', memo: 'TEST' }, { account_id: gl('CAPITAL'), credit: '250000', memo: 'TEST' }] });
  // a journal written by accounts, waiting for the CFO
  GL.createJournal(db, acc, { date: open(dayOffset(-1)), memo: t('TEST Electricity used this month, bill not received yet', 'تجربة – كهرباء مستهلكة هذا الشهر ولم تصل الفاتورة بعد'), lines: [
    { account_id: gl(`EXPCAT:${cat('Utilities').id}`), debit: '2900', cost_center_id: ccId('0010'), memo: t('TEST Factory', 'تجربة – المصنع') }, { account_id: gl('ACCRUED'), credit: '2900' }] });
  // customers (catering, events)
  const cA = AR.saveCustomer(db, acc, null, { name: t('TEST Catering Client A', 'تجربة – عميل تموين أ'), vat_number: '300000000000003', contact_name: t('TEST Contact', 'تجربة – جهة الاتصال'), phone: '0500000000', credit_days: '30', credit_limit: '50000', address: t('TEST address', 'تجربة – العنوان') }).id;
  const cB = AR.saveCustomer(db, acc, null, { name: t('TEST Events Company B', 'تجربة – شركة فعاليات ب'), credit_days: '7' }).id;
  AR.createInvoice(db, acc, { customer_id: cA, date: open(dayOffset(-9)), branch_id: bid('Jish'), einvoice_no: 'TEST-EINV-0001', notes: 'TEST',
    lines: [{ description: t('TEST Lunch boxes for 120 staff', 'تجربة – وجبات غداء لـ120 موظفًا'), quantity: '120', unit_price: '35.00' }, { description: t('TEST Delivery', 'تجربة – توصيل'), quantity: '1', unit_price: '150.00' }] });
  const ib = AR.createInvoice(db, acc, { customer_id: cB, date: `${MON}-01`, einvoice_no: 'TEST-EINV-0002', lines: [{ description: t('TEST Event catering, 300 guests', 'تجربة – تموين فعالية، 300 ضيف'), quantity: '300', unit_price: '28.00' }] });
  AR.createInvoice(db, acc, { customer_id: cA, date: open(dayOffset(-2)), lines: [{ description: t('TEST Breakfast trays', 'تجربة – صواني إفطار'), quantity: '40', unit_price: '22.50' }] });
  AR.addReceipt(db, acc, { customer_id: cB, date: open(dayOffset(-3)), amount: '5000', account_id: bank, reference: 'TEST-TRF-0001' });
  AR.createCredit(db, acc, ib.id, { date: open(dayOffset(-3)), reason: t('TEST 10 guests fewer than invoiced', 'تجربة – 10 ضيوف أقل من الفاتورة'), lines: [{ description: t('TEST 10 guests fewer', 'تجربة – 10 ضيوف أقل'), quantity: '10', unit_price: '28.00' }] });
  // petty cash: a head office box (branches keep no petty cash), topped up, two spendings and a count
  const box = PC.saveBox(db, acc, null, { name: t('TEST Head office petty cash', 'تجربة – صندوق المكتب الرئيسي'), float: '2000', low: '500' }).id;
  PC.addMove(db, acc, { box_id: box, kind: 'TOPUP', date: `${MON}-01`, amount: '2000', account_id: bank, description: 'TEST' });
  PC.addMove(db, acc, { box_id: box, kind: 'EXPENSE', date: open(dayOffset(-4)), amount: '230', vat: '30', category_id: catId('Office supplies'), description: t('TEST Cleaning supplies', 'تجربة – مواد تنظيف'), receipt_no: 'TEST-R-11' });
  PC.addMove(db, acc, { box_id: box, kind: 'EXPENSE', date: open(dayOffset(-1)), amount: '85', category_id: catId('Other administrative expenses'), description: t('TEST Gas cylinder refill', 'تجربة – تعبئة أسطوانة غاز'), receipt_no: 'TEST-R-12' });
  PC.addMove(db, acc, { box_id: box, kind: 'COUNT', date: open(dayOffset(-2)), amount: '1750', description: 'TEST' });
  // fixed assets: kitchen equipment bought this month and the delivery van from the maintenance list
  FX.createAsset(db, acc, { name: t('TEST Combi oven – Jish', 'تجربة – فرن كومبي، فرع جش'), category: 'KITCHEN', branch_id: bid('Jish'), acquired_date: `${MON}-01`, cost: '24000', vat: '3600', salvage: '2000', life_months: '84', funding: 'PAID', paid_account_id: bank, invoice_no: 'TEST-INV-77' });
  FX.createAsset(db, acc, { name: t('TEST Delivery van 1', 'تجربة – سيارة توصيل 1'), category: 'VEHICLES', location: 'WAREHOUSE', acquired_date: `${MON}-01`, cost: '92000', vat: '13800', salvage: '15000', life_months: '60', funding: 'PAID', paid_account_id: bank, maint_asset_id: vans[0] });
  // the bank account the CFO paid supplier requests from is this bank in the books
  for (const r of db.prepare("SELECT DISTINCT paid_from FROM payment_requests WHERE status='PAID' AND paid_from IS NOT NULL").all()) GL.setMapping(db, acc, { kind: 'PAIDFROM', ref: r.paid_from, value: bank });
  GL.applyRules(db); GL.sync(db, { force: true });
}
}
console.log('Demo data loaded.');

// Demo starter only (DEMO_LOGIN=1): every account gets the same new random password, so you can sign in
// as anyone and see each role. The list is saved next to the demo database and shown in the window.
if (process.env.DEMO_LOGIN === '1') {
  const A = require('../src/accounts');
  const { hashPassword } = require('../src/crypto');
  const fs = require('node:fs');
  const password = A.tempPassword();
  const users = db.prepare(`SELECT u.id, u.email, u.role, b.branch_name FROM users u LEFT JOIN branches b ON b.id=u.branch_id
    WHERE u.active=1 ORDER BY CASE u.role WHEN 'BRANCH' THEN 1 ELSE 0 END, u.role, u.email`).all();
  const set = db.prepare('UPDATE users SET password_hash=?, must_change_password=0 WHERE id=?');
  const hash = hashPassword(password);
  db.tx(() => users.forEach((u) => set.run(hash, u.id)));
  const ROLE = { ADMIN: 'Admin - everything, including Staff', CFO: 'CFO - approvals, payments, bank', ACCOUNTANT: 'Accounts - payments, suppliers, bank', WAREHOUSE_MANAGER: 'Warehouse / factory manager', MAINT_SUPERVISOR: 'Maintenance supervisor', TECHNICIAN: 'Maintenance technician', DRIVER: 'Driver - deliveries', BRANCH: 'Branch' };
  const w = Math.max(...users.map((u) => u.email.length));
  const sheet = [
    'SpicyMeal ERP - DEMO sign-ins (sample data only, nothing real)', '',
    `Password for every account:  ${password}`, '',
    'Username'.padEnd(w) + '  What they see', ...users.map((u) => `${u.email.padEnd(w)}  ${ROLE[u.role] || u.role}${u.branch_name ? ` (${u.branch_name})` : ''}`), '',
  ].join('\n');
  const file = path.join(path.dirname(dbFile), 'demo-logins.txt');
  fs.writeFileSync(file, sheet, { mode: 0o600 });
  console.log(`Demo sign-ins saved to ${file}`);
}
