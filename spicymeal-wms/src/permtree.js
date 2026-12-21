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

const { bad, notFound, conflict, id, audit } = S;

// The features a task can switch on. `routes` are "METHOD /pattern" strings exactly as written in server.js.
const FEATURES = {
  po_view: { en: 'Purchase orders: view', ar: 'أوامر الشراء: عرض', as: 'ACCOUNTANT',
    routes: ['GET /api/po', 'GET /api/po/:id'] },
  po_approve: { en: 'Purchase orders: approve or reject', ar: 'أوامر الشراء: الموافقة أو الرفض', as: 'ADMIN',
    routes: ['GET /api/po', 'GET /api/po/:id', 'POST /api/po/:id/approve', 'POST /api/po/:id/reject'] },
  customers: { en: 'Customers, campaigns and Instagram', ar: 'العملاء والحملات وإنستغرام', as: 'MARKETING',
    routes: (key) => /^[A-Z]+ \/api\/(crm|instagram|marketing)(\/|$)/.test(key) },
};
const FEATURE_KEYS = Object.keys(FEATURES);
const covers = (f, key) => (typeof f.routes === 'function' ? f.routes(key) : f.routes.includes(key));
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

// The role a person may act as on a route their own role cannot use, or null. Called by the router only when
// the person's role is not in the route's list.
function actingRole(db, user, method, pattern, roles) {
  const key = `${method} ${pattern}`;
  const fits = FEATURE_KEYS.filter((k) => roles.includes(FEATURES[k].as) && covers(FEATURES[k], key));
  if (!fits.length) return null;
  const has = new Set(userFeatures(db, user.id).map((f) => f.key));
  const k = fits.find((x) => has.has(x));
  return k ? FEATURES[k].as : null;
}

// ───────────────────────── the tree ─────────────────────────
function tree(db) {
  const nodes = db.prepare(`SELECT n.id, n.parent_id, n.name, n.name_ar, n.feature, n.active, n.sort_order
    FROM perm_nodes n ORDER BY n.sort_order, n.id`).all();
  const members = db.prepare(`SELECT m.node_id, m.user_id, u.name, u.email AS username, u.role, u.active
    FROM perm_members m JOIN users u ON u.id=m.user_id ORDER BY u.name`).all();
  const people = db.prepare(`SELECT u.id, u.name, u.email AS username, u.role, b.branch_name
    FROM users u LEFT JOIN branches b ON b.id=u.branch_id WHERE u.active=1 ORDER BY u.name`).all();
  return { nodes, members, people, features: FEATURE_KEYS.map((k) => ({ key: k, en: FEATURES[k].en, ar: FEATURES[k].ar, as: FEATURES[k].as })) };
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
    const had = new Set(db.prepare('SELECT user_id FROM perm_members WHERE node_id=?').all(n.id).map((r) => r.user_id));
    const added = want.filter((u) => !had.has(u)), removed = [...had].filter((u) => !want.includes(u));
    const ins = db.prepare('INSERT INTO perm_members (node_id, user_id, added_by, added_at) VALUES (?,?,?,?)');
    for (const u of added) ins.run(n.id, u, admin.id, S.now());
    const del = db.prepare('DELETE FROM perm_members WHERE node_id=? AND user_id=?');
    for (const u of removed) del.run(n.id, u);
    const names = (ids) => ids.map((u) => db.prepare('SELECT email FROM users WHERE id=?').get(u).email).join(', ');
    if (added.length) audit(db, admin, 'PERM_PEOPLE_ADDED', 'perm_node', n.id, `Permissions tree: ${names(added)} added to ${n.name}`);
    if (removed.length) audit(db, admin, 'PERM_PEOPLE_REMOVED', 'perm_node', n.id, `Permissions tree: ${names(removed)} taken off ${n.name}`);
    return { added: added.length, removed: removed.length };
  });
}

module.exports = { FEATURES, userFeatures, actingRole, tree, addNode, updateNode, setMembers };
