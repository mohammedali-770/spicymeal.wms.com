'use strict';
// Spicy Meal App: the legal pages customers see in the app (feature 17): privacy policy, terms and the other policies.
// Each has English and Arabic title and text, a version, an effective date, whether it is shown in the app, and whether
// customers must accept it. Saving writes the app's legal_documents row as the app's ERP account (only admins may).
// The app keeps no earlier text, so the ERP log keeps the text as it was before each save: a published page can always
// be put back from App Legal Pages' history.

const S = require('./services');
const A = require('./smaadmin');
const SC = require('./smaclient');
const { SmaError } = SC;

const COLS = 'id,document_type,title_en,title_ar,content_en,content_ar,version,effective_date,is_active,requires_acceptance,updated_at';
const one = (rows) => { if (!Array.isArray(rows) || !rows[0]) throw new SmaError(404, 'Legal page not found'); return rows[0]; };
const isId = (v) => /^[0-9a-f-]{36}$/i.test(String(v || ''));

/** Every legal page, without its text (the list). Reading needs only the app connection, not the ERP account. */
async function list(c = SC.fromEnv()) {
  const rows = await c.select('legal_documents', { select: 'id,document_type,title_en,title_ar,version,effective_date,is_active,requires_acceptance,updated_at', order: 'document_type' });
  return { pages: rows || [] };
}

/** One legal page with its text, and the earlier versions the ERP kept. */
async function get(db, id, c = SC.fromEnv()) {
  if (!isId(id)) throw new SmaError(404, 'Legal page not found');
  const page = one(await c.select('legal_documents', { select: COLS, id: `eq.${id}` }));
  const history = db.prepare("SELECT a.id, a.at, a.details, u.name AS by_name FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE a.action='sma.legal_save' AND a.details LIKE ? ORDER BY a.id DESC LIMIT 20").all(`%${id}%`)
    .map((h) => { const d = JSON.parse(h.details || '{}'); return { id: h.id, at: h.at, by: h.by_name || '', doc: d.id, before: d.before || null }; })
    .filter((h) => h.doc === id && h.before);
  return { page, history };
}

const text = (v, max, what) => {
  const t = String(v ?? '').replace(/\r\n/g, '\n').trim();
  if (!t) throw new SmaError(400, 'The title and text are required in both languages');
  if (t.length > max) throw new SmaError(400, `The ${what} is too long`);
  return t;
};

/** Saves a legal page. It shows in the app at once, so every save is confirmed; switching a page off is confirmed again. */
async function save(db, user, id, body, s = A.fromEnv()) {
  if (!isId(id)) throw new SmaError(404, 'Legal page not found');
  const b = body || {};
  const next = {
    title_en: text(b.title_en, 200, 'title'), title_ar: text(b.title_ar, 200, 'title'),
    content_en: text(b.content_en, 100000, 'text'), content_ar: text(b.content_ar, 100000, 'text'),
    version: String(b.version ?? '').trim() || '1.0',
    effective_date: String(b.effective_date ?? '').trim() || null,
    is_active: b.is_active === true || b.is_active === 'true' || b.is_active === 'on',
    requires_acceptance: b.requires_acceptance === true || b.requires_acceptance === 'true' || b.requires_acceptance === 'on',
  };
  if (!/^[0-9A-Za-z.\-]{1,20}$/.test(next.version)) throw new SmaError(400, 'Enter the version like 2.1');
  if (next.effective_date && !/^\d{4}-\d{2}-\d{2}$/.test(next.effective_date)) throw new SmaError(400, 'Enter a valid effective date');
  const before = one(await s.rest('GET', 'legal_documents', { query: { select: COLS, id: `eq.${id}` } }));
  if (b.updated_at !== undefined && before.updated_at !== b.updated_at) {
    throw new SmaError(409, 'Someone changed this page a moment ago. Open it again to see the new text.');
  }
  const changed = Object.fromEntries(Object.entries(next).filter(([k, v]) => (before[k] ?? null) !== v));
  if (!Object.keys(changed).length) return { ok: true, page: before, unchanged: true };
  if (!(b.confirm === true || b.confirm === 'true')) throw new SmaError(409, 'Confirm the save first: the page changes in the app at once.');
  if (before.is_active && !next.is_active && !(b.confirm_off === true || b.confirm_off === 'true')) {
    throw new SmaError(409, 'Confirm switching this page off first: it leaves the app at once.');
  }
  // The write names the time we read: if someone saved in between, no row matches and nothing is overwritten.
  const rows = await s.rest('PATCH', 'legal_documents', { query: { id: `eq.${id}`, updated_at: `eq.${before.updated_at}`, select: COLS }, body: changed });
  if (!Array.isArray(rows) || !rows[0]) throw new SmaError(409, 'Someone changed this page a moment ago. Open it again to see the new text.');
  const page = rows[0];
  const keep = Object.fromEntries(['title_en', 'title_ar', 'content_en', 'content_ar', 'version', 'effective_date', 'is_active', 'requires_acceptance'].map((k) => [k, before[k]]));
  S.audit(db, user, 'sma.legal_save', 'sma', null, `App legal page ${before.document_type} saved${changed.version ? ` (version ${changed.version})` : ''}${'is_active' in changed ? (next.is_active ? ', shown in the app' : ', hidden from the app') : ''}`,
    { id, document_type: before.document_type, changed: Object.keys(changed), before: keep });
  return { ok: true, page };
}

module.exports = { list, get, save };
