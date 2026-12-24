'use strict';
// "Ask the ERP": the administrator and the CFO ask questions in plain words and Claude answers from the ERP's own
// figures. Claude can only call the read-only tools below; each tool reads through the same code the screens use.
// It never changes anything and never sees customer or cashier names. The conversation is kept in the browser and
// sent back with each question (the last few turns, text only).
const S = require('./services');
const AI = require('./ai');
const { AppError, bad, addDays } = S;

const SEE = ['ADMIN', 'CFO'];
const MAX_TURNS = 6, TIME_BUDGET_MS = 40e3, MAX_HISTORY = 12, MAX_RANGE_DAYS = 400;
const sar = (h) => Math.round(h || 0) / 100;
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const share = (x) => (x == null ? null : Math.round(x * 1000) / 10);

const TOOLS = [
  { name: 'sales', description: 'Restaurant sales from the till system (LazyWait), by business day. Gives net sales with VAT in SAR, paid orders, average order, cancelled orders, refunds, discounts and shares (delivery, delivery apps, cash). group_by "total" for one line, "branch" per branch, "day" per day (at most 62 days).',
    input_schema: { type: 'object', additionalProperties: false, required: ['from', 'to', 'group_by'], properties: {
      from: { type: 'string', description: 'first business day, YYYY-MM-DD' }, to: { type: 'string', description: 'last business day, YYYY-MM-DD' },
      group_by: { type: 'string', enum: ['total', 'branch', 'day'] }, branch: { type: 'string', description: 'optional branch name to limit to one branch' } } } },
  { name: 'menu_items', description: 'Best or worst selling menu items between two business days: quantity, sales before VAT in SAR, share of sales.',
    input_schema: { type: 'object', additionalProperties: false, required: ['from', 'to', 'order'], properties: {
      from: { type: 'string' }, to: { type: 'string' }, order: { type: 'string', enum: ['top', 'bottom'] }, branch: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 20 } } } },
  { name: 'waiting_and_operations', description: 'What is waiting now: purchase orders waiting for approval, payment requests waiting for the CFO, approved payments not yet paid, open maintenance jobs, stock lots expired or expiring in 3 days.',
    input_schema: { type: 'object', additionalProperties: false, properties: {} } },
  { name: 'sales_alerts', description: 'The active Sales Intelligence alerts for the last complete business day (unusual sales, cancellations, refunds, discounts).',
    input_schema: { type: 'object', additionalProperties: false, properties: {} } },
  { name: 'supplier_balances', description: 'What the company owes suppliers: approved payment requests not yet paid, by supplier, with due dates; and overdue totals.',
    input_schema: { type: 'object', additionalProperties: false, properties: {} } },
];

function branchIds(db, name) {
  const SIM = require('./simetrics');
  const all = SIM.branches(db).filter((b) => !b.ignored);
  if (!name) return { all, ids: null };
  const q = String(name).toLowerCase();
  const hit = all.filter((b) => [b.name_en, b.name_ar, b.lw_id].some((x) => x && String(x).toLowerCase().includes(q)));
  if (!hit.length) throw bad(`No branch matches "${name}". Branches: ${all.map((b) => b.name_en).join(', ')}`);
  return { all, ids: hit.map((b) => b.lw_id) };
}
function range(from, to) {
  if (!isDay(from) || !isDay(to) || from > to) throw bad('Use dates YYYY-MM-DD with from on or before to');
  if ((Date.parse(to) - Date.parse(from)) / 864e5 > MAX_RANGE_DAYS) throw bad(`At most ${MAX_RANGE_DAYS} days at a time`);
}

const RUN = {
  sales(db, { from, to, group_by, branch }) {
    range(from, to);
    const SIM = require('./simetrics');
    const p = SIM.period(db, { preset: 'p_custom', from, to, compare: 'c_none' });
    const { all, ids } = branchIds(db, branch);
    const line = (k) => ({ net_sales_sar: sar(k.net_h), paid_orders: k.paid_n, average_order_sar: sar(k.aov_h), cancelled_orders: k.cancel_n, refunds_sar: sar(-k.refunds_h),
      discounts_sar: sar(k.disc_incl_h), delivery_share_pct: share(k.delivery_share), delivery_apps_share_pct: share(k.apps_share), cash_share_pct: share(k.cash_share) });
    const sum = (f, t, list) => SIM.totals(db, { ...p, branches: list }, f, t);
    const range_ = SIM.dataRange(db);
    const note = { data_from: range_.data_from, last_complete_business_day: range_.last_complete_biz_date };
    if (group_by === 'branch') return { ...note, branches: (ids || all.map((b) => b.lw_id)).map((id) => ({ branch: all.find((b) => b.lw_id === id)?.name_en || id, ...line(SIM.totals(db, p, from, to, id)) })).sort((a, b) => b.net_sales_sar - a.net_sales_sar) };
    if (group_by === 'day') {
      if ((Date.parse(to) - Date.parse(from)) / 864e5 > 61) throw bad('At most 62 days when grouped by day');
      const out = [];
      for (let d = from; d <= to; d = addDays(d, 1)) out.push({ day: d, ...line(sum(d, d, ids)) });
      return { ...note, days: out };
    }
    return { ...note, from, to, branch: branch || 'all branches', ...line(sum(from, to, ids)) };
  },
  menu_items(db, { from, to, order, branch, limit }) {
    range(from, to);
    const { ids } = branchIds(db, branch);
    const r = require('./simetrics').topItems(db, from, to, ids, Math.min(20, limit || 10), order === 'bottom' ? 'bottom' : 'top');
    return { total_sales_before_vat_sar: sar(r.total_ex_vat_h), items: r.rows.map((x) => ({ item: x.name, item_ar: x.name_ar, category: x.category_en, quantity: Math.round(x.qty_m / 1000), sales_before_vat_sar: sar(x.sales_ex_vat_h), share_pct: share(x.share), branches: x.branches })) };
  },
  waiting_and_operations(db) {
    const B = require('./aibrief');
    const q = (sql) => { try { return db.prepare(sql).all(); } catch { return []; } };
    return { ...B.operationsFacts(db),
      purchase_orders_waiting: q("SELECT p.number, s.supplier_name supplier, p.total_h FROM purchase_orders p JOIN suppliers s ON s.id=p.supplier_id WHERE p.status='PENDING_APPROVAL' ORDER BY p.id LIMIT 20").map((r) => ({ ...r, total_sar: sar(r.total_h), total_h: undefined })),
      payment_requests_waiting: q("SELECT p.number, s.supplier_name supplier, p.total_h, p.due_date FROM payment_requests p JOIN suppliers s ON s.id=p.supplier_id WHERE p.status='SUBMITTED' ORDER BY p.id LIMIT 20").map((r) => ({ ...r, total_sar: sar(r.total_h), total_h: undefined })) };
  },
  sales_alerts(db) {
    const SIM = require('./simetrics');
    const D = SIM.dataRange(db).last_complete_biz_date;
    return { business_day: D, alerts: require('./aibrief').alertFacts(db, D) };
  },
  supplier_balances(db) {
    const t = S.today();
    const rows = db.prepare(`SELECT s.supplier_name supplier, COUNT(*) requests, SUM(p.total_h) total_h, MIN(p.due_date) first_due,
        SUM(CASE WHEN p.due_date < ? THEN p.total_h ELSE 0 END) overdue_h FROM payment_requests p JOIN suppliers s ON s.id=p.supplier_id
      WHERE p.status='APPROVED' GROUP BY s.id ORDER BY total_h DESC LIMIT 30`).all(t);
    return { today: t, approved_not_paid: rows.map((r) => ({ supplier: r.supplier, requests: r.requests, total_sar: sar(r.total_h), overdue_sar: sar(r.overdue_h), first_due: r.first_due })) };
  },
};

function systemPrompt(db, user) {
  const SIM = require('./simetrics');
  let R = {};
  try { R = SIM.dataRange(db); } catch { /* no sales yet */ }
  const lang = db.prepare('SELECT value FROM app_meta WHERE key=?').get(`lang.user.${user.id}`)?.value === 'ar' ? 'Arabic' : 'English';
  return `You are the assistant inside the ERP of Spicy Meal, a Saudi restaurant company. You answer ${user.name} (${user.role === 'CFO' ? 'the CFO' : 'the administrator'}).
Today in Riyadh is ${S.today()}. Sales data runs from ${R.data_from || 'unknown'} to the last complete business day ${R.last_complete_biz_date || 'unknown'}; a business day ends at the branch's cut-off hour, not midnight.
Answer only from what the tools return. Never guess or invent a number; if the tools cannot answer, say so plainly and say which screen of the ERP may help.
Amounts are SAR. Be short: a few sentences or a short list. Answer in the language of the question (default ${lang}). No markdown headings or tables; simple lines are fine.
You can only read; you cannot change, approve or send anything.`;
}

async function askErp(db, user, { question, history } = {}, env = process.env) {
  if (!SEE.includes(user.role)) throw new AppError(403, 'Only the administrator and the CFO can use the assistant');
  const q = String(question || '').trim().slice(0, 2000);
  if (!q) throw bad('Type a question');
  const past = (Array.isArray(history) ? history : []).slice(-MAX_HISTORY)
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
    .map((m) => ({ role: m.role, content: m.text.slice(0, 4000) }));
  while (past.length && past[0].role !== 'user') past.shift();
  // keep turns alternating: drop a user turn left without an answer
  const clean = [];
  for (const m of past) { if (clean.length && clean[clean.length - 1].role === m.role) clean.pop(); clean.push(m); }
  if (clean.length && clean[clean.length - 1].role === 'user') clean.pop();
  const messages = [...clean, { role: 'user', content: q }];
  const system = systemPrompt(db, user), started = Date.now(), used = [];
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const r = await AI.ask(db, { feature: 'assistant', user, system, messages, tools: TOOLS, maxTokens: 4000, effort: 'low' }, env);
    const calls = r.content.filter((b) => b.type === 'tool_use');
    if (r.stop_reason !== 'tool_use' || !calls.length) return { answer: r.text.trim() || '…', tools_used: used };
    if (Date.now() - started > TIME_BUDGET_MS) break;
    messages.push({ role: 'assistant', content: r.content });
    messages.push({ role: 'user', content: calls.map((c) => {
      used.push(c.name);
      let out, isError = false;
      try {
        if (!RUN[c.name]) throw bad('Unknown tool');
        out = JSON.stringify(RUN[c.name](db, c.input || {}));
      } catch (e) { out = e instanceof AppError ? e.message : 'The ERP could not read this.'; isError = true; }
      return { type: 'tool_result', tool_use_id: c.id, content: out.slice(0, 30000), ...(isError ? { is_error: true } : {}) };
    }) });
  }
  return { answer: 'This question needs more steps than allowed in one go. Ask something narrower, for example one month or one branch.', tools_used: used, incomplete: true };
}

module.exports = { askErp, TOOLS, RUN };
