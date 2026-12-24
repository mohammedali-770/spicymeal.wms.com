'use strict';
// The daily business brief: each morning Claude writes a short summary of the last complete business day, in English and
// Arabic, for the administrator and the CFO. It is written only from figures the ERP already has (the LazyWait sales store,
// Sales Intelligence alerts, approvals waiting, open maintenance, stock near expiry); Claude is told never to add numbers.
// It runs from the hourly job once the hour set on the AI screen has passed, once per business day, at most 3 tries.
// Cashier and customer names never enter the facts.
const S = require('./services');
const AI = require('./ai');
const { AppError, bad, now, addDays } = S;

const SEE = ['ADMIN', 'CFO'];
const MAX_TRIES = 3, STALE_MS = 10 * 60e3;
const sar = (h) => Math.round(h || 0) / 100;
const pct = (a, b) => (b ? Math.round(((a - b) / Math.abs(b)) * 1000) / 10 : null);
const share = (x) => (x == null ? null : Math.round(x * 1000) / 10);
const riyadhNow = (ms) => new Date(ms + 3 * 3600e3).toISOString();

// ───────────────────────── the facts ─────────────────────────
function salesFacts(db, D) {
  const SIM = require('./simetrics');
  const p = SIM.period(db, { preset: 'p_custom', from: D, to: D, compare: 'c_none' });
  const tot = (from, to, b) => SIM.totals(db, p, from, to, b);
  const brief = (k) => ({ net_sales_sar: sar(k.net_h), paid_orders: k.paid_n, average_order_sar: sar(k.aov_h), cancelled_orders: k.cancel_n,
    refunds_sar: sar(-k.refunds_h), discounts_sar: sar(k.disc_incl_h), delivery_share_pct: share(k.delivery_share), delivery_apps_share_pct: share(k.apps_share), cash_share_pct: share(k.cash_share) });
  const day = tot(D, D), wk = tot(addDays(D, -7), addDays(D, -7));
  if (!day.paid_n) return null;
  const last7 = tot(addDays(D, -6), D), prev7 = tot(addDays(D, -13), addDays(D, -7));
  const mtdFrom = `${D.slice(0, 7)}-01`, n = Math.round((Date.parse(D) - Date.parse(mtdFrom)) / 864e5);
  const lmEnd = addDays(mtdFrom, -1), lmFrom = `${lmEnd.slice(0, 7)}-01`, mtd = tot(mtdFrom, D);
  // the same days last month, never past its last day (31 March compares with 1-28/29 February)
  const lmTo = addDays(lmFrom, n) < lmEnd ? addDays(lmFrom, n) : lmEnd, lm = tot(lmFrom, lmTo);
  const names = new Map(SIM.branches(db).map((b) => [b.lw_id, { en: b.name_en, ar: b.name_ar || b.name_en, ignored: !!b.ignored }]));
  const ids = db.prepare('SELECT DISTINCT lw_branch FROM si_daily WHERE biz_date BETWEEN ? AND ? AND paid_n > 0').all(addDays(D, -7), D).map((r) => r.lw_branch);
  const branches = ids.filter((id) => !names.get(id)?.ignored).map((id) => {
    const a = tot(D, D, id), b = tot(addDays(D, -7), addDays(D, -7), id);
    return { branch_en: names.get(id)?.en || id, branch_ar: names.get(id)?.ar || id, net_sales_sar: sar(a.net_h), same_day_last_week_sar: sar(b.net_h),
      change_pct: pct(a.net_h, b.net_h), paid_orders: a.paid_n, average_order_sar: sar(a.aov_h), cancelled_orders: a.cancel_n };
  }).sort((x, y) => y.net_sales_sar - x.net_sales_sar);
  return {
    business_day: D, weekday: new Date(`${D}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }),
    day: brief(day), same_day_last_week: brief(wk), change_vs_last_week_pct: pct(day.net_h, wk.net_h),
    last_7_days_sar: sar(last7.net_h), previous_7_days_sar: sar(prev7.net_h), change_7_days_pct: pct(last7.net_h, prev7.net_h),
    month_to_date_sar: sar(mtd.net_h), same_days_last_month_sar: sar(lm.net_h), change_month_to_date_pct: pct(mtd.net_h, lm.net_h),
    branches,
  };
}
function alertFacts(db, D) {
  let r;
  try { r = require('./sialerts').list(db, { status: 'active' }); } catch { return []; }
  if (r.target_biz_date !== D) return [];
  // titles and figures only; possible explanations are labelled as such by Sales Intelligence and stay there
  return r.alerts.slice(0, 15).map((a) => ({ severity: a.severity, category: a.category, title_en: a.title_en, title_ar: a.title_ar, observed: a.observed, expected: a.expected, status: a.triage.status }));
}
function operationsFacts(db) {
  const n = (sql, ...a) => { try { return db.prepare(sql).get(...a).n; } catch { return null; } };
  let expired = 0, soon = 0;
  try {
    const t = S.today(), limit = addDays(t, 3);
    for (const w of db.prepare('SELECT id FROM warehouses WHERE active=1').all()) for (const l of S.lotsOnHand(db, w.id, { awaiting: true })) {
      if (l.expiry_date < t) expired++; else if (l.expiry_date <= limit) soon++;
    }
  } catch { expired = soon = null; }
  return {
    purchase_orders_waiting_approval: n("SELECT COUNT(*) n FROM purchase_orders WHERE status='PENDING_APPROVAL'"),
    payment_requests_waiting_approval: n("SELECT COUNT(*) n FROM payment_requests WHERE status='SUBMITTED'"),
    maintenance_jobs_open: n("SELECT COUNT(*) n FROM maint_jobs WHERE status IN ('OPEN','ASSIGNED','IN_PROGRESS')"),
    stock_lots_expired_on_hand: expired, stock_lots_expiring_in_3_days: soon,
  };
}
function facts(db, D) {
  const sales = salesFacts(db, D);
  if (!sales) return null;
  return { company: 'SpicyMeal (restaurant chain, Saudi Arabia)', currency: 'SAR', sales, sales_alerts: alertFacts(db, D), operations: operationsFacts(db) };
}

// ───────────────────────── writing it ─────────────────────────
const LANG_PART = { type: 'object', additionalProperties: false, required: ['headline', 'highlights', 'concerns', 'actions'],
  properties: { headline: { type: 'string' }, highlights: { type: 'array', items: { type: 'string' } }, concerns: { type: 'array', items: { type: 'string' } }, actions: { type: 'array', items: { type: 'string' } } } };
const SCHEMA = { type: 'object', additionalProperties: false, required: ['en', 'ar'], properties: { en: LANG_PART, ar: LANG_PART } };
const SYSTEM = `You write the daily business brief for the management of SpicyMeal, a restaurant chain in Saudi Arabia.
You are given the facts of the last complete business day as JSON. Write the brief twice: in English, and in natural Saudi business Arabic (not a word-for-word translation).
Rules:
- Use only the facts given. Never invent or estimate a number, a cause or a name. When a reason is not in the facts, say it needs checking.
- Amounts are in SAR; write them rounded (e.g. "SAR 48,200" / "48,200 ريال"). Compare with the same weekday last week first.
- headline: one sentence on how the day went.
- highlights: 2 to 4 short points on what went well or the main movements, naming branches.
- concerns: 0 to 4 short points on what needs attention (falls, cancellations, refunds, alerts, waiting approvals, expired stock). Empty if nothing stands out.
- actions: 0 to 3 short, concrete next steps for management that follow directly from the concerns.
- Each point is one sentence. No greetings, no sign-off, no markdown.`;

async function write(db, D, user = null) {
  const f = facts(db, D);
  if (!f) throw new AppError(409, `There are no sales for ${D} in the system yet, so there is nothing to write about.`);
  const r = await AI.ask(db, { feature: 'brief', user, system: SYSTEM, prompt: `Facts for business day ${D}:\n${JSON.stringify(f)}`, schema: SCHEMA, maxTokens: 6000, effort: 'low' });
  const clean = (x) => ({ headline: String(x.headline || '').slice(0, 400), highlights: (x.highlights || []).slice(0, 6).map((s) => String(s).slice(0, 400)),
    concerns: (x.concerns || []).slice(0, 6).map((s) => String(s).slice(0, 400)), actions: (x.actions || []).slice(0, 5).map((s) => String(s).slice(0, 400)) });
  return { content: { en: clean(r.data.en || {}), ar: clean(r.data.ar || {}) }, facts: f, model: r.model, cost_micro: r.cost_micro };
}
// Claims the day so two servers never write the same brief; a claim older than 10 minutes is taken over.
function claim(db, D, force) {
  const t = now(), row = db.prepare('SELECT * FROM ai_briefs WHERE biz_date=?').get(D);
  if (!row) return db.prepare("INSERT INTO ai_briefs (biz_date, status, tries, created_at, updated_at) VALUES (?,'RUNNING',1,?,?) ON CONFLICT(biz_date) DO NOTHING").run(D, t, t).changes > 0;
  if (row.status === 'RUNNING' && Date.now() - Date.parse(row.updated_at) < STALE_MS) return false;
  if (!force && (row.status === 'DONE' || row.tries >= MAX_TRIES)) return false;
  return db.prepare("UPDATE ai_briefs SET status='RUNNING', tries=tries+1, updated_at=? WHERE biz_date=? AND updated_at=?").run(t, D, row.updated_at).changes > 0;
}
async function produce(db, D, user = null, force = false) {
  if (!claim(db, D, force)) return null;
  try {
    const r = await write(db, D, user);
    db.prepare("UPDATE ai_briefs SET status='DONE', content=?, facts=?, model=?, cost_micro=?, error=NULL, by_user=?, updated_at=? WHERE biz_date=?")
      .run(JSON.stringify(r.content), JSON.stringify(r.facts), r.model, r.cost_micro, user?.id ?? null, now(), D);
    const N = require('./notify');
    N.notify(db, [...N.roleUsers(db, 'ADMIN'), ...N.roleUsers(db, 'CFO')], { kind: 'DIGEST', title: `Daily business brief for ${D} is ready`, body: r.content.en.headline, link: `#/brief?day=${D}` }, user);
    return 'DONE';
  } catch (e) {
    db.prepare("UPDATE ai_briefs SET status='FAILED', error=?, updated_at=? WHERE biz_date=?").run(String(e.message || 'error').slice(0, 300), now(), D);
    if (user) throw e;
    console.error('Daily brief failed:', e.message);
    return 'FAILED';
  }
}
// Called by the hourly job. Does nothing until AI is on, the brief is on and the hour has passed.
async function runDue(db, nowMs = Date.now(), env = process.env) {
  const s = AI.settings(db);
  if (!s.enabled || !s.brief_enabled || !AI.keySet(env)) return null;
  if (riyadhNow(nowMs).slice(11, 13) < s.brief_hour) return null;
  let D;
  try { D = require('./simetrics').dataRange(db, nowMs).last_complete_biz_date; } catch { return null; }
  if (!D || !db.prepare('SELECT 1 FROM si_daily WHERE biz_date=? AND paid_n > 0').get(D)) return null;
  return produce(db, D);
}

// ───────────────────────── reading it ─────────────────────────
const canSee = (u) => { if (!SEE.includes(u.role)) throw new AppError(403, 'Only the administrator and the CFO can see the daily brief'); };
function get(db, user, q = {}) {
  canSee(user);
  const days = db.prepare("SELECT biz_date, status FROM ai_briefs ORDER BY biz_date DESC LIMIT 60").all();
  const day = q.day ? String(q.day) : days.find((d) => d.status === 'DONE')?.biz_date || days[0]?.biz_date;
  if (q.day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw bad('Invalid day');
  const row = day ? db.prepare('SELECT b.*, u.name by_name FROM ai_briefs b LEFT JOIN users u ON u.id=b.by_user WHERE biz_date=?').get(day) : null;
  const P = (x) => { try { return x ? JSON.parse(x) : null; } catch { return null; } };
  const s = AI.settings(db);
  return { days, ai_ready: AI.ready(db), brief_enabled: s.brief_enabled, brief_hour: s.brief_hour, can_write: user.role === 'ADMIN',
    brief: row ? { biz_date: row.biz_date, status: row.status, content: P(row.content), facts: P(row.facts), model: row.model, cost_micro: row.cost_micro, error: row.error, by_name: row.by_name, updated_at: row.updated_at } : null };
}
// The administrator's "Write it now": the last complete business day, written again if it exists.
async function writeNow(db, user) {
  if (user.role !== 'ADMIN') throw new AppError(403, 'Only the administrator can do this');
  const D = require('./simetrics').dataRange(db).last_complete_biz_date;
  if (!D) throw new AppError(409, 'There are no sales in the system yet.');
  const r = await produce(db, D, user, true);
  if (!r) throw new AppError(409, 'The brief is being written right now. Try again in a minute.');
  return get(db, user, { day: D });
}

module.exports = { facts, salesFacts, alertFacts, operationsFacts, runDue, produce, get, writeNow, SYSTEM, SCHEMA };
