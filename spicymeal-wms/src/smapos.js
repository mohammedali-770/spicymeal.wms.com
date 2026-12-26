'use strict';
// The app's link to the LazyWait till system (POS), from the ERP: connection settings, getting the POS menu, copying it
// into the app's menu, and matching the app's branches, categories, items and add-ons to their POS twins (so an app
// order reaches the right till with the right items).
// Reads use the app's service key (smaclient.js); every change is the app's own action, made as the app's "ERP"
// administrator account (smaadmin.js), so the app's own rules still decide. The POS keys never leave the server: the
// screen only learns whether each one is set, and the change log names a changed key, never its value.

const S = require('./services');
const A = require('./smaadmin');
const { SmaError, fromEnv, safe } = require('./smaclient');
const { all } = require('./sma');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** What can be matched: the app's own table and column, and the kind of POS record it matches. */
const KINDS = {
  branch: { table: 'branches', col: 'lazywait_branch_id', pos: 'branch', select: 'id,name_en,name_ar,is_active,lazywait_branch_id' },
  category: { table: 'categories', col: 'lazywait_category_id', pos: 'category', select: 'id,name_en,name_ar,is_active,lazywait_category_id' },
  product: { table: 'products', col: 'lazywait_item_id', pos: 'item', select: 'id,name_en,name_ar,is_active,lazywait_item_id,lazywait_price_id' },
  modifier_group: { table: 'modifier_groups', col: 'lazywait_group_id', pos: 'addon_group', select: 'id,name_en,name_ar,lazywait_group_id' },
  modifier: { table: 'modifiers', col: 'lazywait_addon_id', pos: 'addon', select: 'id,name_en,name_ar,is_active,lazywait_addon_id' },
};
const CATALOG = 'id,entity_type,lazywait_id,name_en,name_ar,name_other,parent_id,prices,pulled_at';

function log(db, user, action, summary, details) {
  S.audit(db, user, action, 'sma', null, summary, details);
}

// ───────────── suggested matches (the same name rules as the app's own console) ─────────────
/** A name made comparable: case, accents, Turkish letters, Arabic letter forms and marks, Arabic digits, punctuation. */
function normalizeName(input) {
  if (input == null) return '';
  let s = String(input);
  if (!s.trim()) return '';
  s = s.replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i').replace(/[Şş]/g, 's').replace(/[Ğğ]/g, 'g').replace(/[Çç]/g, 'c').replace(/[Öö]/g, 'o').replace(/[Üü]/g, 'u');
  s = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  s = s.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/g, '').replace(/\u0640/g, '')
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627').replace(/\u0649/g, '\u064a').replace(/\u0629/g, '\u0647')
    .replace(/\u0624/g, '\u0648').replace(/\u0626/g, '\u064a').replace(/\u0621/g, '');
  s = s.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  return s.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}
function pairScore(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A1 = new Set(a.split(' ')), B1 = new Set(b.split(' '));
  let inter = 0;
  for (const x of A1) if (B1.has(x)) inter++;
  const jac = inter / (A1.size + B1.size - inter);
  let sub = 0;
  if (a.length >= 3 && b.length >= 3 && (a.includes(b) || b.includes(a))) sub = 0.6 + 0.3 * (Math.min(a.length, b.length) / Math.max(a.length, b.length));
  return Math.max(jac, sub);
}
/** How sure a suggestion is: "same" (the same name), "close", "weak", or null (nothing alike). */
const levelOf = (score) => (score >= 0.995 ? 'same' : score >= 0.6 ? 'close' : score >= 0.3 ? 'weak' : null);
function suggest(local, candidates) {
  const ln = [local.name_en, local.name_ar].map(normalizeName).filter(Boolean);
  let best = null;
  for (const c of candidates) {
    const cn = [c.name_en, c.name_ar, c.name_other].map(normalizeName).filter(Boolean);
    let score = 0;
    for (const a of ln) for (const b of cn) score = Math.max(score, pairScore(a, b));
    if (!best || score > best.score) best = { id: c.lazywait_id, score };
  }
  const level = best && levelOf(best.score);
  return level ? { id: best.id, level } : null;
}

// ───────────── reads ─────────────
/** Whether each POS key is set, never the key itself. */
const keysSet = (secret) => ({ api_token: !!(secret && secret.api_token), webhook_secret: !!(secret && secret.webhook_secret) });

/** The link's settings, the POS menu last fetched, and every app record with its POS twin and a suggested one. */
async function overview(c = fromEnv()) {
  const [settings, catalog, ...locals] = await Promise.all([
    c.select('integration_settings', { select: 'provider_name,enabled,public_config,secret_config,updated_at', provider_type: 'eq.lazywait' }),
    // Every page: the POS menu and the app's records can each pass PostgREST's 1000-row answer.
    all(c, 'lazywait_catalog_items', { select: CATALOG, order: 'name_en.asc,id.asc' }, 20000, 'The POS menu is too large to show'),
    ...Object.values(KINDS).map((k) => all(c, k.table, { select: k.select, order: 'name_en.asc,id.asc' }, 20000, 'Too many records to show')),
  ]);
  const row = settings[0] || null;
  const pub = (row && row.public_config) || {};
  const byPos = {};
  for (const it of catalog) (byPos[it.entity_type] ||= []).push(it);
  const kinds = {};
  Object.keys(KINDS).forEach((kind, i) => {
    const k = KINDS[kind], cands = byPos[k.pos] || [];
    const name = new Map(cands.map((x) => [x.lazywait_id, x]));
    kinds[kind] = {
      rows: locals[i].map((r) => {
        const cur = r[k.col] || null, twin = cur ? name.get(cur) : null;
        return { id: r.id, name_en: r.name_en, name_ar: r.name_ar, is_active: r.is_active !== false, current: cur,
          current_name: twin ? (twin.name_en || twin.name_ar || twin.name_other) : null, current_missing: !!cur && !twin,
          price_id: kind === 'product' ? r.lazywait_price_id || null : undefined, suggestion: cur ? null : suggest(r, cands) };
      }),
      pos: cands.map((x) => ({ id: x.lazywait_id, name_en: x.name_en, name_ar: x.name_ar, name_other: x.name_other,
        ...(kind === 'product' ? { prices: (x.prices || []).filter((p) => p && p.price_id).map((p) => ({ id: p.price_id, name: p.name || null, price: p.price_with_vat ?? null })) } : {}) })),
    };
  });
  const active = (kind) => kinds[kind].rows.filter((r) => r.is_active);
  return {
    settings: { set_up: !!row, enabled: !!(row && row.enabled), base_url: pub.base_url || '', client_id: pub.client_id || '', keys: keysSet(row && row.secret_config), updated_at: row ? row.updated_at : null },
    last_pull_at: catalog.reduce((m, x) => (x.pulled_at > m ? x.pulled_at : m), '') || null,
    counts: Object.fromEntries(Object.entries(byPos).map(([k, v]) => [k, v.length])),
    ready: {
      keys: !!(row && row.secret_config && row.secret_config.api_token && pub.client_id && pub.base_url),
      branch: active('branch').some((r) => r.current),
      items: active('product').length > 0 && active('product').every((r) => r.current),
    },
    kinds,
  };
}

// ───────────── changes ─────────────
const text = (v, max, what) => {
  const s = String(v ?? '').trim();
  if (s.length > max) throw new SmaError(400, `Too long (${max} characters at most)`);
  if (/[\u0000-\u001f\u007f]/.test(s)) throw new SmaError(400, `The ${what} has a character that is not allowed`); // what: address, client ID, key
  return s;
};

/** Turns the link on or off and changes its address, client ID and keys. A key left empty keeps the one already set. */
async function saveSettings(db, user, body, s = A.fromEnv(), c = fromEnv()) {
  const baseUrl = text(body.base_url, 200, 'address').replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._~\-/]*)?$/i.test(baseUrl)) throw new SmaError(400, 'Enter the POS address, starting with https://');
  const clientId = text(body.client_id, 200, 'client ID');
  if (!clientId) throw new SmaError(400, 'Enter the client ID');
  const enabled = body.enabled === true || body.enabled === 'true' || body.enabled === 'on';
  const secrets = {};
  for (const key of ['api_token', 'webhook_secret']) {
    const v = text(body[key], 500, 'key');
    if (v) secrets[key] = v;
  }
  const now = (await c.select('integration_settings', { select: 'public_config,secret_config,updated_at', provider_type: 'eq.lazywait' }))[0] || null;
  if (body.updated_at !== undefined && (now ? now.updated_at : null) !== (body.updated_at || null)) {
    throw new SmaError(409, 'Someone changed these settings a moment ago. Open them again to see the new values.');
  }
  if (enabled && !secrets.api_token && !(now && now.secret_config && now.secret_config.api_token)) throw new SmaError(400, 'Enter the API token before turning the link on');
  const pub = { ...((now && now.public_config) || {}), base_url: baseUrl, client_id: clientId }; // the app replaces the whole public part: keep what we do not edit
  await s.rpc('upsert_integration_settings', { p_provider_type: 'lazywait', p_provider_name: 'lazywait', p_enabled: enabled,
    p_public_config: pub, p_secret_config: Object.keys(secrets).length ? secrets : null }); // the app adds keys to those already set
  log(db, user, 'sma.pos_settings', `App POS link ${enabled ? 'on' : 'off'}`, { enabled, base_url: baseUrl, client_id: clientId, keys_changed: Object.keys(secrets) });
  return { ok: true };
}

/** Fetches the POS menu (branches, categories, items, add-ons) into the app, for matching and copying. Changes no menu. */
async function pull(db, user, s = A.fromEnv()) {
  const r = await s.fn('lazywait-catalog', { action: 'pull' });
  const counts = (r && r.counts) || {};
  log(db, user, 'sma.pos_pull', 'App POS menu fetched', { status: r && r.status, counts, errors: ((r && r.errors) || []).length });
  return { status: (r && r.status) || 'error', counts, errors: ((r && r.errors) || []).map((e) => ({ endpoint: String(e.endpoint || ''), message: String(e.message || '').slice(0, 200) })), pulled_at: (r && r.pulled_at) || null };
}

/** Copies the fetched POS menu into the app's menu: names and prices from the POS, new rows added, rows the POS no longer
 *  has hidden (never deleted). The app's own action does it. */
async function importMenu(db, user, s = A.fromEnv()) {
  const r = (await s.rpc('import_lazywait_catalog', {})) || {};
  log(db, user, 'sma.pos_import', 'App menu copied from the POS', r);
  return r;
}

function pick(body) {
  const kind = String(body.kind || '');
  if (!KINDS[kind]) throw new SmaError(400, 'Choose what to match');
  const localId = String(body.id || '');
  if (!UUID.test(localId)) throw new SmaError(400, 'Choose a valid record');
  return { kind, localId: localId.toLowerCase(), k: KINDS[kind] };
}

/** Matches one app record to a POS record. An item also takes the POS price it is sold at (the first one when not chosen). */
async function match(db, user, body, s = A.fromEnv(), c = fromEnv()) {
  const { kind, localId, k } = pick(body);
  const posId = String(body.pos_id || '').trim();
  if (!posId || posId.length > 200) throw new SmaError(400, 'Choose the POS record');
  const twin = (await c.select('lazywait_catalog_items', { select: 'lazywait_id,name_en,name_ar,name_other,prices', entity_type: `eq.${k.pos}`, lazywait_id: `eq.${safe(posId)}`, limit: '1' }))[0];
  if (!twin) throw new SmaError(404, 'That POS record is not in the POS menu fetched last. Fetch the POS menu again.');
  let priceRef = null;
  if (kind === 'product') {
    const prices = (twin.prices || []).filter((p) => p && p.price_id);
    if (prices.length) {
      priceRef = body.price_id ? prices.find((p) => p.price_id === body.price_id) : prices[0];
      if (!priceRef) throw new SmaError(400, 'Choose one of the POS prices of this item');
    }
  }
  await s.rpc('set_lazywait_mapping', { p_entity: kind, p_local_id: localId, p_lazywait_id: posId, p_price_ref: priceRef });
  log(db, user, 'sma.pos_match', `App ${kind.replace('_', ' ')} matched to the POS: ${twin.name_en || twin.name_ar || posId}`, { kind, id: localId, pos_id: posId, price_id: priceRef ? priceRef.price_id : null });
  return { ok: true };
}

/** Removes an app record's POS match. */
async function unmatch(db, user, body, s = A.fromEnv()) {
  const { kind, localId } = pick(body);
  await s.rpc('clear_lazywait_mapping', { p_entity: kind, p_local_id: localId });
  log(db, user, 'sma.pos_unmatch', `App ${kind.replace('_', ' ')} POS match removed`, { kind, id: localId });
  return { ok: true };
}

module.exports = { overview, saveSettings, pull, importMenu, match, unmatch, normalizeName, pairScore, suggest, KINDS };
