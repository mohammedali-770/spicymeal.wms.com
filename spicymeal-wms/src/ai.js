'use strict';
// Claude (Anthropic) inside the ERP: the one place the system talks to the Claude API.
//
// - The key is ANTHROPIC_API_KEY in the server's settings (Vercel), never in the code or the database.
// - Every call is written to ai_usage: when, which feature, who asked, the model, the tokens and what it cost.
// - A monthly spend cap (Riyadh calendar month, in US dollars) stops all AI calls once it is reached, until the next
//   month or until the administrator raises it. The administrator is told once when it is reached.
// - The administrator switches AI on or off and chooses the model on the AI screen (role ADMIN).
// Features call ai.ask(); they never create their own client.
const S = require('./services');
const { AppError, bad, now } = S;

// US dollars per million tokens (Anthropic's list prices, December 2026). Used only to log the cost and keep the cap.
// A fallback answer (see ask) may come from an older model; its price is close enough for the cap.
const MODELS = {
  'claude-opus-5-5': { label: 'Claude Opus 5.5', in: 4, out: 20 },
  'claude-sonnet-5-5': { label: 'Claude Sonnet 5.5', in: 2, out: 10 },
  'claude-haiku-5-5': { label: 'Claude Haiku 5.5', in: 0.1, out: 0.5 },
};
const DEFAULTS = { enabled: false, model: 'claude-opus-5-5', monthly_cap_usd: 50, brief_enabled: true, brief_hour: '07',
  receipts_enabled: true, email_enabled: true, assistant_enabled: true, social_enabled: true, handbook_enabled: true, branch_invoices_enabled: true };
// Each feature can be switched off on its own on the AI screen.
const FEATURE_KEY = { brief: 'brief_enabled', receipts: 'receipts_enabled', claims: 'receipts_enabled', email: 'email_enabled', assistant: 'assistant_enabled', social: 'social_enabled', handbook: 'handbook_enabled', branch_invoices: 'branch_invoices_enabled' };
const KEY = 'ai.settings';

function settings(db) {
  let s = {};
  try { s = JSON.parse(db.prepare('SELECT value FROM app_meta WHERE key=?').get(KEY)?.value || '{}'); } catch { s = {}; }
  const out = { ...DEFAULTS, ...s };
  if (!MODELS[out.model]) out.model = DEFAULTS.model;
  return out;
}
const keySet = (env = process.env) => !!String(env.ANTHROPIC_API_KEY || '').trim();
const ready = (db, env = process.env) => settings(db).enabled && keySet(env);

// Riyadh is UTC+3 all year.
const riyadhMonth = (ms = Date.now()) => new Date(ms + 3 * 3600e3).toISOString().slice(0, 7);
const monthStartUtc = (month) => new Date(Date.parse(`${month}-01T00:00:00Z`) - 3 * 3600e3).toISOString();
const nextMonth = (month) => { const [y, m] = month.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
// cost is kept in millionths of a dollar so sums stay whole numbers
function costMicro(model, inTok, outTok) {
  const p = MODELS[model] || MODELS[DEFAULTS.model];
  return Math.round((inTok || 0) * p.in + (outTok || 0) * p.out);
}
function monthSpendMicro(db, month = riyadhMonth()) {
  return db.prepare('SELECT COALESCE(SUM(cost_micro),0) n FROM ai_usage WHERE at >= ? AND at < ?').get(monthStartUtc(month), monthStartUtc(nextMonth(month))).n;
}
const capMicro = (s) => Math.round(Number(s.monthly_cap_usd) * 1e6);

// The client is made on first use. Tests replace it with setClient().
let client = null, clientKey = null;
function getClient(env = process.env) {
  if (client && clientKey === 'test') return client;
  const key = String(env.ANTHROPIC_API_KEY || '').trim();
  if (!client || clientKey !== key) {
    const { Anthropic } = require('@anthropic-ai/sdk');
    // a call must finish inside the server's 60 seconds; one retry only for a quick failure
    client = new Anthropic({ apiKey: key, timeout: 50e3, maxRetries: 1 });
    clientKey = key;
  }
  return client;
}
function setClient(c) { client = c; clientKey = c ? 'test' : null; }

function log(db, row) {
  db.prepare(`INSERT INTO ai_usage (at, feature, user_id, model, input_tokens, output_tokens, cost_micro, status, error)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(now(), row.feature, row.user_id ?? null, row.model, row.input_tokens || 0, row.output_tokens || 0, row.cost_micro || 0, row.status, row.error ? String(row.error).slice(0, 300) : null);
}
function capReachedOnce(db, s, month) {
  const k = `ai.cap_notified.${month}`;
  if (!db.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING").run(k, now()).changes) return;
  const N = require('./notify');
  N.notify(db, N.roleUsers(db, 'ADMIN'), { kind: 'DIGEST', title: `AI spend cap of $${s.monthly_cap_usd} reached for ${month}`,
    body: 'AI features are paused until next month or until the cap is raised on the AI screen.', link: '#/ai' });
}

/**
 * One request to Claude. Returns { data } when a JSON schema is given (the reply checked against it), else { text }.
 * feature: a short name for the usage log ('brief', …). user: who asked, or null for a scheduled job.
 */
// prompt is text, or a list of content blocks (text, image, document) for reading a photo or a PDF.
// messages, when given, is a whole conversation and replaces prompt. With tools, the caller runs the tools and calls again.
async function ask(db, { feature, user = null, system, prompt, messages = null, schema = null, tools = null, maxTokens = 8000, effort = 'medium' }, env = process.env) {
  const s = settings(db);
  if (!s.enabled) throw new AppError(409, 'AI is switched off. The administrator can switch it on under AI.');
  if (FEATURE_KEY[feature] && s[FEATURE_KEY[feature]] === false) throw new AppError(409, 'This AI feature is switched off. The administrator can switch it on under AI.');
  if (!keySet(env) && clientKey !== 'test') throw new AppError(409, 'The AI key (ANTHROPIC_API_KEY) is not set on the server yet.');
  const month = riyadhMonth();
  if (monthSpendMicro(db, month) >= capMicro(s)) { capReachedOnce(db, s, month); throw new AppError(409, `The monthly AI spend cap ($${s.monthly_cap_usd}) is reached. AI is paused until next month or until the administrator raises the cap.`); }
  const req = { model: s.model, max_tokens: maxTokens, system, messages: messages || [{ role: 'user', content: prompt }], output_config: { effort } };
  if (schema) req.output_config.format = require('@anthropic-ai/sdk/helpers/json-schema').jsonSchemaOutputFormat(schema);
  // with tools the conversation grows turn by turn: cache what was already sent
  if (tools) { req.tools = tools; req.cache_control = { type: 'ephemeral' }; }
  let res;
  try {
    const c = getClient(env);
    // Opus and Sonnet 5.5: if a safety check declines, the API answers with a fallback model in the same call
    res = s.model === 'claude-haiku-5-5' ? await c.messages.create(req)
      : await c.beta.messages.create({ ...req, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  } catch (e) {
    log(db, { feature, user_id: user?.id, model: s.model, status: 'ERROR', error: e.status ? `${e.status} ${e.name || ''}`.trim() : (e.name || 'error') });
    const status = e.status;
    throw new AppError(502, status === 401 ? 'The AI key was not accepted. Check ANTHROPIC_API_KEY on the server.'
      : status === 429 ? 'The AI service is busy or the account limit is reached. Try again later.'
        : status === 400 && /credit|balance/i.test(String(e.message)) ? 'The Claude account has no credit left.'
          : 'The AI service could not answer. Try again later.');
  }
  const u = res.usage || {};
  const inTok = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
  const cost = costMicro(res.model || s.model, inTok, u.output_tokens);
  const text = (res.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  const failed = res.stop_reason === 'refusal' ? 'declined' : res.stop_reason === 'max_tokens' ? 'too long' : null;
  log(db, { feature, user_id: user?.id, model: res.model || s.model, input_tokens: inTok, output_tokens: u.output_tokens, cost_micro: cost, status: failed ? 'ERROR' : 'OK', error: failed });
  if (failed) throw new AppError(502, failed === 'declined' ? 'The AI declined to answer this.' : 'The AI answer was too long and was cut off.');
  if (!schema) return { text, content: res.content || [], stop_reason: res.stop_reason, model: res.model || s.model, cost_micro: cost };
  let data;
  try { data = JSON.parse(text); } catch { throw new AppError(502, 'The AI answer could not be read. Try again.'); }
  return { data, model: res.model || s.model, cost_micro: cost };
}

// A photo (JPEG, PNG, WebP) or a PDF sent as a data URL or base64, checked by its first bytes, as a content block.
const MAX_DOC_BYTES = 3_000_000;
function readDocument(data) {
  const buf = Buffer.from(String(data || '').replace(/^data:[^,]*,/, ''), 'base64');
  const starts = (...b) => buf.length > b.length && b.every((x, i) => buf[i] === x);
  const type = starts(0xff, 0xd8, 0xff) ? 'image/jpeg' : starts(0x89, 0x50, 0x4e, 0x47) ? 'image/png'
    : starts(0x52, 0x49, 0x46, 0x46) && buf.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : starts(0x25, 0x50, 0x44, 0x46) ? 'application/pdf' : null;
  if (!type) throw bad('Choose a photo (JPEG, PNG) or a PDF');
  if (buf.length > MAX_DOC_BYTES) throw new AppError(413, 'The file is too large (at most 3 MB)');
  const source = { type: 'base64', media_type: type, data: buf.toString('base64') };
  return type === 'application/pdf' ? { type: 'document', source } : { type: 'image', source };
}

// Which AI buttons this person may see. The server checks again on every call.
const FEATURE_ROLES = { receipts: ['ACCOUNTANT'], claims: ['ACCOUNTANT', 'CFO', 'ADMIN', 'HR_MANAGER', 'MARKETING', 'GR_OFFICER', 'CALL_CENTER', 'MAINT_SUPERVISOR', 'EMPLOYEE'], email: null, assistant: ['ADMIN', 'CFO'], handbook: null, branch_invoices: ['BRANCH'] };
function available(db, user, env = process.env) {
  const s = settings(db), on = s.enabled && (keySet(env) || clientKey === 'test');
  const out = {};
  for (const [f, roles] of Object.entries(FEATURE_ROLES)) out[f] = on && s[FEATURE_KEY[f]] !== false && (!roles || roles.includes(user.role));
  return out;
}

/** The last turns of a conversation the browser sent back, as text only, starting with the person and taking turns. */
function pastTurns(history, max = 12, maxChars = 4000) {
  const past = (Array.isArray(history) ? history : []).slice(-max)
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
    .map((m) => ({ role: m.role, content: m.text.slice(0, maxChars) }));
  while (past.length && past[0].role !== 'user') past.shift();
  const clean = [];
  for (const m of past) { if (clean.length && clean[clean.length - 1].role === m.role) clean.pop(); clean.push(m); }
  // a question left without an answer is dropped
  if (clean.length && clean[clean.length - 1].role === 'user') clean.pop();
  return clean;
}

/** AI is on, its key is there and this feature is switched on. */
function usable(db, feature, env = process.env) {
  const s = settings(db);
  return s.enabled && (keySet(env) || clientKey === 'test') && s[FEATURE_KEY[feature]] !== false;
}

// ───────────────────────── the administrator's AI screen ─────────────────────────
const admOnly = (u) => { if (u.role !== 'ADMIN') throw new AppError(403, 'Only the administrator can do this'); };
function getStatus(db, user, env = process.env) {
  admOnly(user);
  const s = settings(db), month = riyadhMonth();
  const spent = monthSpendMicro(db, month);
  const byFeature = db.prepare(`SELECT feature, COUNT(*) calls, COALESCE(SUM(cost_micro),0) cost_micro, SUM(CASE WHEN status='OK' THEN 0 ELSE 1 END) failed
    FROM ai_usage WHERE at >= ? GROUP BY feature ORDER BY feature`).all(monthStartUtc(month));
  const recent = db.prepare(`SELECT a.id, a.at, a.feature, a.model, a.input_tokens, a.output_tokens, a.cost_micro, a.status, a.error, u.name
    FROM ai_usage a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 50`).all();
  return { settings: s, key_set: keySet(env), ready: s.enabled && keySet(env), month, spent_micro: spent, cap_micro: capMicro(s),
    models: Object.entries(MODELS).map(([id, m]) => ({ id, label: m.label, in: m.in, out: m.out })), by_feature: byFeature, recent };
}
function setSettings(db, user, b, env = process.env) {
  admOnly(user);
  const s = settings(db), next = { ...s };
  if (b.enabled != null) next.enabled = b.enabled === true;
  if (b.model != null) { if (!MODELS[b.model]) throw bad('Choose a model'); next.model = b.model; }
  if (b.monthly_cap_usd != null) {
    const v = Number(b.monthly_cap_usd);
    if (!Number.isFinite(v) || v < 0 || v > 1000) throw bad('Monthly cap: a number of dollars from 0 to 1000');
    next.monthly_cap_usd = Math.round(v * 100) / 100;
  }
  for (const k of ['brief_enabled', 'receipts_enabled', 'email_enabled', 'assistant_enabled', 'social_enabled', 'handbook_enabled', 'branch_invoices_enabled']) if (b[k] != null) next[k] = b[k] === true;
  if (b.brief_hour != null) { if (!/^([01]\d|2[0-3])$/.test(String(b.brief_hour))) throw bad('Choose an hour'); next.brief_hour = String(b.brief_hour); }
  db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(KEY, JSON.stringify(next));
  const said = [];
  if (next.enabled !== s.enabled) said.push(next.enabled ? 'switched on' : 'switched off');
  if (next.model !== s.model) said.push(`model ${MODELS[next.model].label}`);
  if (next.monthly_cap_usd !== s.monthly_cap_usd) said.push(`monthly cap $${next.monthly_cap_usd}`);
  if (next.brief_enabled !== s.brief_enabled) said.push(next.brief_enabled ? 'daily brief on' : 'daily brief off');
  if (next.brief_hour !== s.brief_hour) said.push(`daily brief at ${next.brief_hour}:00`);
  if (said.length) S.audit(db, user, 'AI_SETTINGS_CHANGED', 'settings', null, `AI: ${said.join(', ')}`);
  return getStatus(db, user, env);
}

module.exports = { ask, usable, readDocument, available, pastTurns, settings, ready, keySet, getStatus, setSettings, setClient, MODELS,
  internal: { costMicro, monthSpendMicro, riyadhMonth, monthStartUtc, nextMonth } };
