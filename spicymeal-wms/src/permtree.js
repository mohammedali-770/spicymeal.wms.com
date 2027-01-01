'use strict';
// Permissions tree (administrator only). The administrator builds a tree of tasks (Purchasing, Contracts, …),
// with sub-tasks under them, and hangs people on it as leaves. A task can be linked to a feature of the app;
// everyone under that task, or under any task below it, then gets that feature when they sign in, on top of
// what their own role already gives them.
//
// A feature lets its members use a fixed list of server routes "as" one existing role (for example the
// purchase-order screens as the accountant reads them). It never gives more than that role already has on
// those routes: a route is only opened when its own role list includes the feature's role. Everything a
// member does is still recorded under their own name.
const S = require('./services');
const MFA = require('./mfa');

const { bad, notFound, conflict, id, audit } = S;

// The features a task can switch on: every head-office area of the ERP. `paths` are /api prefixes (a route
// matches its prefix or anything under it); `methods` limits a feature to some methods. The first feature in
// this list that a person has and that fits a route decides the role they act as there, so stronger ones come first.
// Not here on purpose: users, the permissions tree, teams and WhatsApp (they would let someone give themselves
// everything), the customer app's own logins, keys and settings, and work tied to one place (a branch, the warehouse, the factory, a driver, a technician).
// lists the screens look things up in (read only); "GET /api/x" limits a path to reading
const SHARED = ['/api/sources', '/api/items', '/api/branches', '/api/branch-list', '/api/orders', '/api/scan', '/api/photos'].map((p) => 'GET ' + p);
const ACCOUNTING = ['/api/gl', '/api/finance/audit', '/api/finance/company', '/api/finance/costs', '/api/finance/home', '/api/finance/periods',
  '/api/finance/statement', '/api/finance/statement-check', '/api/finance/stock-value', '/api/finance/summary', '/api/finance/yield',
  '/api/finance/invoices', '/api/finance/suppliers', '/api/petty', '/api/ar', '/api/assets', '/api/vat', '/api/costing', '/api/transfer-prices',
  '/api/food-cost', '/api/finance-files', '/api/reports', '/api/scorecard', '/api/adjustments', '/api/factory', '/api/branch-stock', '/api/maint',
  '/api/supplier-accounts', '/api/gr/fees', 'GET /api/gr/meta', '/api/direct-sales', '/api/company-sales', '/api/selling-prices', '/api/menu-recipes', '/api/branch-invoices', '/api/claims',
  '/api/finance/opening-invoices', '/api/finance/opening-date', '/api/finance/opening-import', '/api/finance/payable-opening', '/api/finance/suppliers-import',
  '/api/ai/read/petty', '/api/ai/read/invoice', '/api/history', 'GET /api/po', ...SHARED];
const PAYMENTS = ['/api/finance/requests', '/api/finance/payable', '/api/finance/payable-jobs', '/api/finance/payables', '/api/finance/budgets',
  '/api/finance/invoices', '/api/finance/suppliers', '/api/recurring', '/api/due-payments', '/api/due-payment-entries', '/api/pay', '/api/bank',
  '/api/cost-centers', '/api/expense-categories', '/api/change-requests', '/api/supplier-accounts', '/api/gl', '/api/finance/payable-more',
  '/api/branch-invoices', '/api/claims', '/api/ai/read/invoice', '/api/history', ...SHARED];
// each way customers pay, from the sale to the bank
const MONEY_IN = ['/api/money-received', '/api/card-machines', '/api/app-payments', '/api/locate'];
const FEATURES = {
  po_approve: { en: 'Purchase orders: approve or reject', ar: 'أوامر الشراء: الموافقة أو الرفض', as: 'ADMIN', paths: ['/api/po'] },
  payments_owner: { en: 'Payments: owner approval (second approval)', ar: 'المدفوعات: موافقة المالك (الموافقة الثانية)', as: 'ADMIN', paths: ['/api/finance/requests', ...SHARED] },
  po_view: { en: 'Purchase orders: view', ar: 'أوامر الشراء: عرض', as: 'ACCOUNTANT', paths: ['/api/po'], methods: ['GET'] },
  finance_cfo: { en: 'Finance: CFO sign-off (mark paid, VAT, month-end)', ar: 'المالية: اعتماد المدير المالي (السداد، الضريبة، إقفال الشهر)', as: 'CFO',
    paths: [...ACCOUNTING, ...PAYMENTS, ...MONEY_IN, '/api/dashboard'] },
  accounting: { en: 'Accounting and books', ar: 'المحاسبة والدفاتر', as: 'ACCOUNTANT', paths: ACCOUNTING },
  payments: { en: 'Payments, bank and budgets', ar: 'المدفوعات والبنك والميزانيات', as: 'ACCOUNTANT', paths: PAYMENTS },
  tills: { en: 'Till sales and cash (LazyWait)', ar: 'مبيعات الصناديق والنقد (ليزي ويت)', as: 'CFO', paths: ['/api/lazywait', '/api/cash', '/api/till-watch', ...SHARED] },
  money_in: { en: 'Money received, card machines and delivery apps', ar: 'الأموال المستلمة وأجهزة البطاقات وتطبيقات التوصيل', as: 'ACCOUNTANT', paths: [...MONEY_IN, ...SHARED] },
  cash_collection: { en: 'Cash collection rounds', ar: 'جولات تحصيل النقد', as: 'CASH_COLLECTOR', paths: ['/api/cash', ...SHARED] },
  pos_office: { en: 'Branch POS office', ar: 'مكتب نقاط البيع للفروع', as: 'CFO', paths: ['/api/pos', ...SHARED] },
  reports: { en: 'Company dashboard, branch scorecard and scheduled reports', ar: 'لوحة الشركة وبطاقة أداء الفروع والتقارير المجدولة', as: 'CFO', paths: ['/api/dashboard', '/api/scorecard', '/api/report-mail', '/api/fix-first', ...SHARED] },
  ai_brief: { en: 'Daily brief and Ask the ERP', ar: 'الملخص اليومي واسأل النظام', as: 'CFO', paths: ['/api/ai/brief', '/api/ai/ask'] },
  menu_recipes: { en: 'Menu recipes and selling prices', ar: 'وصفات القائمة وأسعار البيع', as: 'CFO', paths: ['/api/menu-recipes', '/api/selling-prices', 'GET /api/factory', ...SHARED] },
  checklists: { en: 'Branch checklists', ar: 'قوائم فحص الفروع', as: 'ADMIN', paths: ['/api/checklists', ...SHARED] },
  sales_intel: { en: 'Sales intelligence', ar: 'ذكاء المبيعات', as: 'CFO', paths: ['/api/si', ...SHARED] },
  delivery_drivers: { en: 'Delivery drivers (LazyWait)', ar: 'سائقو التوصيل (ليزي ويت)', as: 'CFO', paths: ['/api/drivers', ...SHARED] },
  menu_screens: { en: 'Menu screens (branch TVs)', ar: 'شاشات القائمة (شاشات الفروع)', as: 'MARKETING', paths: ['/api/menu-screens', 'GET /api/screen'] },
  gr: { en: 'Government relations (GR tasks, documents and fees)', ar: 'العلاقات الحكومية (مهام ومستندات ورسوم)', as: 'GR_OFFICER', paths: ['/api/gr', ...SHARED] },
  supplier_quotes: { en: 'Item suppliers, and supplier quotations to read', ar: 'موردو الأصناف، وعروض أسعار الموردين للاطلاع', as: 'ADMIN',
    paths: ['/api/quotes', '/api/item-suppliers', '/api/supplier-contacts', '/api/supplier-scores', ...SHARED] },
  customers: { en: 'Customers and campaigns', ar: 'العملاء والحملات', as: 'MARKETING', paths: ['/api/crm'] },
  loyalty_cards: { en: 'Loyalty cards', ar: 'بطاقات الولاء', as: 'MARKETING', paths: ['/api/stamps'] },
  instagram: { en: 'Instagram, marketing, complaints and ratings', ar: 'إنستغرام والتسويق والشكاوى والتقييمات', as: 'MARKETING', paths: ['/api/instagram', '/api/marketing', '/api/complaints', '/api/ratings', '/api/social', ...SHARED] },
  customer_inbox: { en: 'Customer inbox (comments and messages)', ar: 'صندوق رسائل العملاء (التعليقات والرسائل)', as: 'MARKETING', paths: ['/api/social'] },
  company_sales: { en: 'Company sales: leads and quotes', ar: 'مبيعات الشركات: العملاء المحتملون وعروض الأسعار', as: 'MARKETING', paths: ['/api/company-sales'] },
  price_check: { en: 'Price check (competitor prices)', ar: 'فحص الأسعار (أسعار المنافسين)', as: 'MARKETING', paths: ['/api/price-check'] },
  call_centre: { en: 'Call centre and phone orders', ar: 'مركز الاتصال والطلبات الهاتفية', as: 'CALL_CENTER', paths: ['/api/calls', '/api/callers', '/api/phone-orders', ...SHARED] },
  hr: { en: 'HR (employees, attendance, leave, payroll)', ar: 'الموارد البشرية (الموظفون، الحضور، الإجازات، الرواتب)', as: 'HR_MANAGER', paths: ['/api/hr', ...SHARED], except: ['/api/hr/me'] }, // a person's own clocking and payslips stay theirs
  staff_scheduling: { en: 'Staff scheduling', ar: 'جدولة الموظفين', as: 'ADMIN', paths: ['/api/staff', '/api/schedules', ...SHARED] },
  maintenance: { en: 'Maintenance supervision', ar: 'الإشراف على الصيانة', as: 'MAINT_SUPERVISOR', paths: ['/api/maint', '/api/drivers', '/api/history', ...SHARED] },
  spicy_app: { en: 'Spicy Meal App (customer app)', ar: 'تطبيق سبايسي ميل (تطبيق العملاء)', as: 'ADMIN', paths: ['/api/sma', ...SHARED],
    except: ['/api/sma/staff', '/api/sma/settings', '/api/sma/payment', '/api/sma/messaging', '/api/sma/pos'] }, // logins, keys and set-up stay with the administrator
  items: { en: 'Items list', ar: 'قائمة الأصناف', as: 'ADMIN', paths: ['/api/admin/items', '/api/items', ...SHARED] },
  branches: { en: 'Branches list', ar: 'قائمة الفروع', as: 'ADMIN', paths: ['/api/admin/branches', ...SHARED] },
};
const FEATURE_KEYS = Object.keys(FEATURES);
// Features that act as a role whose own logins need the authenticator code (MFA.ROLES: the administrator, the CFO, HR,
// accounts, ...). Their people need the code too, so nobody reaches money, pay or settings with a password alone.
const ADMIN_LEVEL = new Set(FEATURE_KEYS.filter((k) => MFA.ROLES.includes(FEATURES[k].as)));
// Features that open salaries and payroll: the screen warns before one is given.
const SENSITIVE = { hr: 'Opens salaries, payroll and every employee file.', finance_cfo: 'Lets them mark payments paid and close the month.' };
const under = (pattern, p) => pattern === p || pattern.startsWith(p + '/');
const covers = (f, method, pattern) => (!f.methods || f.methods.includes(method)) && !(f.except || []).some((p) => under(pattern, p)) && f.paths.some((x) => {
  const [m, p] = x.includes(' ') ? x.split(' ') : [null, x];
  return (!m || m === method) && under(pattern, p);
});
const MAX_DEPTH = 6;

const text = (v, max, field) => { const t = String(v ?? '').trim(); if (t.length > max) throw bad(`${field} is too long`); return t; };
const flag = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);

function feature(v) {
  const f = v == null || v === '' ? null : String(v);
  if (f !== null && !FEATURES[f]) throw bad('Choose a feature from the list');
  return f;
}

// ───────────────────────── who has what ─────────────────────────
// The features of one person: from every switched-on task they hang under, and every task above it.
// A switched-off task switches off everything under it.
function userFeatures(db, userId) {
  const mine = db.prepare('SELECT node_id FROM perm_members WHERE user_id=?').all(userId).map((r) => r.node_id);
  if (!mine.length) return [];
  const nodes = new Map(db.prepare('SELECT id, parent_id, feature, active FROM perm_nodes').all().map((n) => [n.id, n]));
  const out = new Set();
  for (const start of mine) {
    const chain = [];
    let n = nodes.get(start), off = false;
    for (let i = 0; n && i <= MAX_DEPTH + 1; i++) {
      if (!n.active) { off = true; break; }
      chain.push(n);
      n = n.parent_id == null ? null : nodes.get(n.parent_id);
    }
    if (!off) for (const c of chain) if (c.feature && FEATURES[c.feature]) out.add(c.feature);
  }
  return FEATURE_KEYS.filter((k) => out.has(k)).map((k) => ({ key: k, as: FEATURES[k].as }));
}

// The role a person acts as on a route (`r`: method, pattern, roles), or null for their own. The website says which role
// the open screen is shown as (`wanted`, the X-Acts-As header); it only chooses between roles the person really has:
//   • their own role, where the route is open to it;
//   • the role of a feature they hold that covers the route.
// Without it (the phone app, pictures and files): their own role where the route's list names it, else the first feature
// that fits. Routes open to everyone, whose checks are inside the module (most of HR), act as the feature's role too.
function roleFor(db, user, r, wanted) {
  const own = r.roles.includes(user.role);
  if (wanted === user.role && (own || !r.roles.length)) return null;
  const fits = FEATURE_KEYS.filter((k) => (!r.roles.length || r.roles.includes(FEATURES[k].as)) && covers(FEATURES[k], r.method, r.pattern));
  if (!fits.length || (own && !fits.some((k) => FEATURES[k].as === wanted))) return null;
  const has = new Set(userFeatures(db, user.id).map((f) => f.key)), mine = fits.filter((k) => has.has(k));
  if (mine.some((k) => FEATURES[k].as === wanted)) return wanted;
  return own || !mine.length ? null : FEATURES[mine[0]].as;
}

// Does this person hold any feature that needs the authenticator code?
const adminLevel = (db, userId) => userFeatures(db, userId).some((f) => ADMIN_LEVEL.has(f.key));
// Everyone who holds such a feature now. A tree change that gives someone one for the first time signs them out, so
// they come back through the authenticator (not those whose own role already made them use it).
function adminLevelUsers(db) {
  const ids = db.prepare('SELECT DISTINCT user_id FROM perm_members').all().map((r) => r.user_id);
  return new Set(ids.filter((u) => adminLevel(db, u)));
}
function signOutNewAdminLevel(db, before) {
  for (const u of adminLevelUsers(db)) {
    if (before.has(u) || MFA.ROLES.includes(db.prepare('SELECT role FROM users WHERE id=?').get(u)?.role)) continue;
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(u);
  }
}

// ───────────────────────── the tree ─────────────────────────
function tree(db) {
  const nodes = db.prepare(`SELECT n.id, n.parent_id, n.name, n.name_ar, n.feature, n.active, n.sort_order
    FROM perm_nodes n ORDER BY n.sort_order, n.id`).all();
  const members = db.prepare(`SELECT m.node_id, m.user_id, u.name, u.email AS username, u.role, u.active
    FROM perm_members m JOIN users u ON u.id=m.user_id ORDER BY u.name`).all();
  const people = db.prepare(`SELECT u.id, u.name, u.email AS username, u.role, b.branch_name
    FROM users u LEFT JOIN branches b ON b.id=u.branch_id WHERE u.active=1 AND u.role NOT IN ('SCREEN', 'GENERAL_MANAGER') ORDER BY u.name`).all(); // a menu screen has no pages; the General Manager only looks
  return { nodes, members, people, features: FEATURE_KEYS.map((k) => ({ key: k, en: FEATURES[k].en, ar: FEATURES[k].ar, as: FEATURES[k].as, admin_level: ADMIN_LEVEL.has(k), warning: SENSITIVE[k] || null })) };
}

function depthOf(db, nodeId) {
  let d = 0;
  for (let n = db.prepare('SELECT parent_id FROM perm_nodes WHERE id=?').get(nodeId); n && n.parent_id != null && d <= MAX_DEPTH; d++) {
    n = db.prepare('SELECT parent_id FROM perm_nodes WHERE id=?').get(n.parent_id);
  }
  return d;
}

function parentOf(db, v) {
  if (v == null || v === '') return null;
  const pid = id(v, 'parent');
  if (!db.prepare('SELECT 1 FROM perm_nodes WHERE id=?').get(pid)) throw bad('The task above was not found');
  if (depthOf(db, pid) + 1 >= MAX_DEPTH) throw bad(`The tree can be at most ${MAX_DEPTH} levels deep`);
  return pid;
}

function addNode(db, admin, body) {
  const name = text(body.name, 60, 'Name');
  if (!name) throw bad('Name is required');
  const nameAr = text(body.name_ar, 60, 'Arabic name') || null;
  const f = feature(body.feature);
  return db.tx(() => {
    const parent = parentOf(db, body.parent_id);
    if (db.prepare('SELECT 1 FROM perm_nodes WHERE name=? COLLATE NOCASE AND COALESCE(parent_id, 0)=?').get(name, parent ?? 0)) throw conflict('A task with that name is already there');
    const sort = db.prepare('SELECT COALESCE(MAX(sort_order), 0) n FROM perm_nodes WHERE COALESCE(parent_id, 0)=?').get(parent ?? 0).n + 1;
    const nid = Number(db.prepare('INSERT INTO perm_nodes (parent_id, name, name_ar, feature, active, sort_order, created_by, created_at) VALUES (?,?,?,?,1,?,?,?)')
      .run(parent, name, nameAr, f, sort, admin.id, S.now()).lastInsertRowid);
    audit(db, admin, 'PERM_TASK_ADDED', 'perm_node', nid, `Permissions tree: task ${name} added${f ? ` (gives ${FEATURES[f].en})` : ''}`);
    return { id: nid };
  });
}

function updateNode(db, admin, nodeId, body) {
  const n = db.prepare('SELECT * FROM perm_nodes WHERE id=?').get(id(nodeId));
  if (!n) throw notFound('Task not found');
  const name = body.name === undefined ? n.name : text(body.name, 60, 'Name');
  if (!name) throw bad('Name is required');
  const nameAr = body.name_ar === undefined ? n.name_ar : (text(body.name_ar, 60, 'Arabic name') || null);
  const f = body.feature === undefined ? n.feature : feature(body.feature);
  const active = body.active === undefined ? n.active : flag(body.active);
  return db.tx(() => {
    const before = adminLevelUsers(db);
    let parent = n.parent_id;
    if (body.parent_id !== undefined) {
      parent = body.parent_id == null || body.parent_id === '' ? null : id(body.parent_id, 'parent');
      // a task cannot move under itself or under one of its own sub-tasks
      for (let p = parent, i = 0; p != null; i++) {
        if (p === n.id || i > MAX_DEPTH) throw bad('A task cannot go under itself or one of its own sub-tasks');
        const row = db.prepare('SELECT parent_id FROM perm_nodes WHERE id=?').get(p);
        if (!row) throw bad('The task above was not found');
        p = row.parent_id;
      }
      if (parent != null && depthOf(db, parent) + 1 >= MAX_DEPTH) throw bad(`The tree can be at most ${MAX_DEPTH} levels deep`);
    }
    if ((name.toLowerCase() !== n.name.toLowerCase() || parent !== n.parent_id)
      && db.prepare('SELECT 1 FROM perm_nodes WHERE name=? COLLATE NOCASE AND COALESCE(parent_id, 0)=? AND id<>?').get(name, parent ?? 0, n.id)) throw conflict('A task with that name is already there');
    db.prepare('UPDATE perm_nodes SET parent_id=?, name=?, name_ar=?, feature=?, active=? WHERE id=?').run(parent, name, nameAr, f, active, n.id);
    const ch = [];
    if (name !== n.name) ch.push(`renamed to ${name}`);
    if ((nameAr || '') !== (n.name_ar || '')) ch.push('Arabic name changed');
    if (f !== n.feature) ch.push(f ? `now gives ${FEATURES[f].en}` : 'gives no feature now');
    if (parent !== n.parent_id) ch.push('moved');
    if (active !== n.active) ch.push(active ? 'switched on' : 'switched off');
    if (ch.length) audit(db, admin, 'PERM_TASK_CHANGED', 'perm_node', n.id, `Permissions tree: task ${n.name}: ${ch.join(', ')}`);
    signOutNewAdminLevel(db, before);
    return { ok: true };
  });
}

// Sets the people hanging directly on a task (the leaves). Admins can be added to show where they sit, but they
// already have every screen.
function setMembers(db, admin, nodeId, body) {
  const n = db.prepare('SELECT * FROM perm_nodes WHERE id=?').get(id(nodeId));
  if (!n) throw notFound('Task not found');
  if (!Array.isArray(body.user_ids)) throw bad('Choose the people');
  const want = [...new Set(body.user_ids.map((u) => id(u, 'person')))];
  if (want.length > 500) throw bad('Too many people');
  return db.tx(() => {
    for (const u of want) if (!db.prepare('SELECT 1 FROM users WHERE id=?').get(u)) throw bad('A person was not found');
    const before = adminLevelUsers(db);
    const had = new Set(db.prepare('SELECT user_id FROM perm_members WHERE node_id=?').all(n.id).map((r) => r.user_id));
    const added = want.filter((u) => !had.has(u)), removed = [...had].filter((u) => !want.includes(u));
    const ins = db.prepare('INSERT INTO perm_members (node_id, user_id, added_by, added_at) VALUES (?,?,?,?)');
    for (const u of added) ins.run(n.id, u, admin.id, S.now());
    const del = db.prepare('DELETE FROM perm_members WHERE node_id=? AND user_id=?');
    for (const u of removed) del.run(n.id, u);
    const names = (ids) => ids.map((u) => db.prepare('SELECT email FROM users WHERE id=?').get(u).email).join(', ');
    if (added.length) audit(db, admin, 'PERM_PEOPLE_ADDED', 'perm_node', n.id, `Permissions tree: ${names(added)} added to ${n.name}`);
    if (removed.length) audit(db, admin, 'PERM_PEOPLE_REMOVED', 'perm_node', n.id, `Permissions tree: ${names(removed)} taken off ${n.name}`);
    signOutNewAdminLevel(db, before);
    return { added: added.length, removed: removed.length };
  });
}

module.exports = { FEATURES, ADMIN_LEVEL, adminLevel, covers, userFeatures, roleFor, tree, addNode, updateNode, setMembers };
