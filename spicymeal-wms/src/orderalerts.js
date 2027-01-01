'use strict';
// The bell for branch orders and deliveries (Ahmed's choices of 24 Dec 2026):
// - a new order tells the manager of its source at once, and reminds them once if it still waits after WAIT_HOURS;
// - a branch is told when its accepted order changes and when the car leaves (services.js), and reminded in the evening
//   while a delivery is still not confirmed;
// - branches count their stock once a month: the branch is reminded in the last COUNT_WARN_DAYS days of the month,
//   and on the 1st the warehouse manager and the administrator are told which branches did not count.
// The reminders run from the hourly job. Each goes out once: the order or the day remembers it.
const S = require('./services');
const N = require('./notify');

const WAIT_HOURS = 2;        // a sent order nobody decided on after this long: remind the manager (the coordinator's choice, not Ahmed's)
const EVENING = '18:00';     // Riyadh time of the evening reminder to the branch
const EVENING_DAYS = 3;      // an older delivery still not confirmed is left alone: no burst about old orders the first evening this runs
const COUNT_WARN_DAYS = 3;   // the branch is reminded on the last 3 days of the month
const COUNT_HOUR = '09:00';  // not before this hour

const riyadh = (at) => N.internal.riyadh(at);
const daysInMonth = (day) => new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).getUTCDate();
const monthName = (ym) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// The managers of the order's source hear that a branch sent an order.
function newOrder(db, user, orderId) {
  const o = db.prepare('SELECT o.id, o.order_date, o.warehouse_id, o.urgent, o.urgent_reason, b.branch_name FROM orders o JOIN branches b ON b.id=o.branch_id WHERE o.id=?').get(orderId);
  const n = db.prepare('SELECT COUNT(*) n, COALESCE(SUM(requested_quantity),0) q FROM order_items WHERE order_id=?').get(orderId);
  N.notify(db, N.roleUsers(db, 'WAREHOUSE_MANAGER', { warehouse_id: o.warehouse_id }), { kind: 'REQUEST', link: `#/orders/${o.id}`,
    title: o.urgent ? `Urgent order from ${o.branch_name} for ${o.order_date}` : `New order from ${o.branch_name} for ${o.order_date}`,
    body: o.urgent ? `${o.urgent_reason} — ${n.n} item(s), ${n.q} units. Accept or reject it.` : `${n.n} item(s), ${n.q} units. Accept or reject it.` }, user);
}

// Every hour.
function run(db, at = new Date()) {
  const out = { waiting: 0, evening: 0, count_branches: 0, count_managers: 0 };
  const local = riyadh(at), day = local.slice(0, 10), hm = local.slice(11, 16);
  // orders that still wait for a decision
  const since = new Date(at.getTime() - WAIT_HOURS * 3600e3).toISOString();
  for (const o of db.prepare(`SELECT o.id, o.order_date, o.warehouse_id, o.urgent, b.branch_name FROM orders o JOIN branches b ON b.id=o.branch_id
      WHERE o.status='SUBMITTED' AND o.reminded_at IS NULL AND o.submitted_at<=? AND o.order_date>=?`).all(since, day)) {
    db.tx(() => {
      db.prepare('UPDATE orders SET reminded_at=? WHERE id=?').run(S.now(), o.id);
      N.notify(db, N.roleUsers(db, 'WAREHOUSE_MANAGER', { warehouse_id: o.warehouse_id }), { kind: 'REQUEST', link: `#/orders/${o.id}`,
        title: `${o.urgent ? 'Urgent order' : 'Order'} from ${o.branch_name} for ${o.order_date} is still waiting for your decision`, body: `Sent more than ${WAIT_HOURS} hours ago. Accept or reject it.` });
    });
    out.waiting++;
  }
  // deliveries on the way that the branch has not confirmed, in the evening
  if (hm >= EVENING) {
    const cutoff = new Date(Date.parse(`${day}T${EVENING}:00+03:00`)).toISOString(), oldest = new Date(Date.parse(cutoff) - EVENING_DAYS * 864e5).toISOString();
    for (const o of db.prepare(`SELECT id, order_date, branch_id FROM orders WHERE status='DISPATCHED' AND evening_reminded_at IS NULL AND dispatched_at<=? AND dispatched_at>?`).all(cutoff, oldest)) {
      db.tx(() => {
        db.prepare('UPDATE orders SET evening_reminded_at=? WHERE id=?').run(S.now(), o.id);
        S.tellOrderBranch(db, null, o.branch_id, o.id, `Delivery of order #${o.id} for ${o.order_date} is not confirmed yet`, 'Count what arrived and confirm receiving before you close.');
      });
      out.evening++;
    }
  }
  // the monthly stock count of each branch
  if (hm >= COUNT_HOUR) {
    const ym = day.slice(0, 7), dom = Number(day.slice(8, 10)), last = daysInMonth(day);
    const once = (key) => { if (db.prepare('SELECT 1 FROM app_meta WHERE key=?').get(key)) return false; db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)').run(key, S.now()); return true; };
    if (dom > last - COUNT_WARN_DAYS) {
      for (const b of notCounted(db, ym)) {
        if (!once(`count.remind.${b.id}.${day}`)) continue;
        const left = last - dom;
        N.notify(db, N.roleUsers(db, 'BRANCH', { branch_id: b.id }), { kind: 'REQUEST', link: '#/stock?tab=count',
          title: left === 0 ? `Monthly stock count: today is the last day of ${monthName(ym)}` : `Monthly stock count: ${left} day(s) left in ${monthName(ym)}`, body: 'Count the stock in the branch and save the count.' });
        out.count_branches++;
      }
    }
    if (dom === 1) {
      const prev = S.addDays(day, -1).slice(0, 7), missed = notCounted(db, prev);
      if (missed.length && once(`count.missed.${prev}`)) {
        const to = [...N.roleUsers(db, 'WAREHOUSE_MANAGER', { warehouse_id: 1 }), ...N.roleUsers(db, 'ADMIN')];
        N.notify(db, to, { kind: 'REQUEST', link: `#/branch-stock?tab=counts&month=${prev}`, title: `${missed.length} branch(es) did not count stock in ${monthName(prev)}`, body: missed.map((b) => b.branch_name).join(', ') });
        out.count_managers++;
      }
    }
  }
  return out;
}

// Branches with no stock count dated in the month.
function notCounted(db, ym) {
  return db.prepare(`SELECT b.id, b.branch_name FROM branches b WHERE b.active=1 AND NOT EXISTS (SELECT 1 FROM branch_counts c WHERE c.branch_id=b.id AND c.count_date LIKE ?) ORDER BY b.branch_name`).all(`${ym}-%`);
}

// For the managers' page: every branch and whether it counted in the month, with the date and size of its last count there.
function countBoard(db, month) {
  const ym = /^\d{4}-\d{2}$/.test(String(month || '')) ? month : S.today().slice(0, 7);
  const rows = db.prepare(`SELECT b.id, b.branch_name, c.count_date, c.id AS count_id, (SELECT COUNT(*) FROM branch_count_items ci WHERE ci.count_id=c.id) AS items, u.name AS created_by_name
    FROM branches b LEFT JOIN branch_counts c ON c.id=(SELECT id FROM branch_counts x WHERE x.branch_id=b.id AND x.count_date LIKE ? ORDER BY x.count_date DESC LIMIT 1)
    LEFT JOIN users u ON u.id=c.created_by WHERE b.active=1 ORDER BY (c.id IS NULL) DESC, b.branch_name`).all(`${ym}-%`);
  return { month: ym, branches: rows, counted: rows.filter((r) => r.count_id).length, missing: rows.filter((r) => !r.count_id).length };
}

module.exports = { newOrder, run, notCounted, countBoard, WAIT_HOURS, EVENING, COUNT_WARN_DAYS };
