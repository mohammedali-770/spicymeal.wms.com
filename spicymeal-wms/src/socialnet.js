'use strict';
// The Customer Inbox's connections to Instagram and Google Business Profile: signing in, keeping the access alive, and every
// call to their servers. Nothing here decides what to answer; see social.js (people) and socialai.js (Claude).
//
// - The app's own ids and secrets are server settings: INSTAGRAM_APP_ID and INSTAGRAM_APP_SECRET (the Meta app's own id and
//   secret), INSTAGRAM_LOGIN_CONFIG_ID, INSTAGRAM_VERIFY_TOKEN, GOOGLE_BUSINESS_CLIENT_ID, GOOGLE_BUSINESS_CLIENT_SECRET.
// - Instagram uses Meta's "Unified login", the only one new Meta apps can use: the permissions are in the login configuration at
//   Meta, and every call names the Instagram account, because /me is a system user there.
// - The access each platform gives after the sign-in is stored encrypted. The key is SOCIAL_TOKEN_KEY (64 hex characters)
//   or, when that is not set, derived from CRON_SECRET. Tokens never go to the browser and are never logged.
const crypto = require('node:crypto');
const S = require('./services');
const { AppError, bad, now } = S;
const LWA = require('./lwauth');

const IG = 'https://graph.facebook.com/v27.0';
const GG = 'https://mybusiness.googleapis.com/v4';
const GG_SCOPE = 'https://www.googleapis.com/auth/business.manage';
const PENDING_MS = 10 * 60e3;
const LABEL = { INSTAGRAM: 'Instagram', GOOGLE: 'Google Business Profile' };

function keys(e = process.env) {
  const v = (k) => String(e[k] || '').trim();
  return { ig_id: v('INSTAGRAM_APP_ID'), ig_secret: v('INSTAGRAM_APP_SECRET'), ig_config: v('INSTAGRAM_LOGIN_CONFIG_ID'), ig_verify: v('INSTAGRAM_VERIFY_TOKEN'),
    gg_id: v('GOOGLE_BUSINESS_CLIENT_ID'), gg_secret: v('GOOGLE_BUSINESS_CLIENT_SECRET') };
}

/* ---------- stored tokens ---------- */
function tokenKey(db, e = process.env) {
  if (e.SOCIAL_TOKEN_KEY) {
    if (!/^[0-9a-f]{64}$/i.test(e.SOCIAL_TOKEN_KEY)) throw new AppError(500, 'SOCIAL_TOKEN_KEY must be 64 hexadecimal characters');
    return Buffer.from(e.SOCIAL_TOKEN_KEY, 'hex');
  }
  if (e.CRON_SECRET) return Buffer.from(crypto.hkdfSync('sha256', e.CRON_SECRET, 'spicymeal-wms', 'social-token-v1', 32));
  const read = () => db.prepare("SELECT value FROM app_meta WHERE key='social.token_key'").get()?.value;
  if (!read()) db.prepare("INSERT INTO app_meta (key, value) VALUES ('social.token_key', ?) ON CONFLICT(key) DO NOTHING").run(crypto.randomBytes(32).toString('hex'));
  return Buffer.from(read(), 'hex');
}
const seal = (db, text, e) => (text ? LWA._seal(tokenKey(db, e), text) : null);
const unseal = (db, sealed, e) => LWA._open(tokenKey(db, e), sealed);

/* ---------- one call to a platform ---------- */
// ok: it worked. unknown: no clear answer came back, so a message may or may not have been sent.
async function call(fetchImpl, url, { method = 'GET', token = null, json, form, timeout = 15000 } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  if (form) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
  let res;
  try { res = await fetchImpl(url, { method, headers, body, signal: AbortSignal.timeout(timeout) }); } catch { return { ok: false, unknown: true, status: 0, body: {}, error: 'The platform did not answer' }; }
  const b = await res.json().catch(() => ({}));
  const said = typeof b.error === 'object' ? b.error?.message : b.error_message || b.error_description || b.error;
  return { ok: res.ok && !b.error, code: b.error?.code, unknown: res.status >= 500, status: res.status, body: b, error: res.ok && !b.error ? null : String(said || `HTTP ${res.status}`).slice(0, 300) };
}
const enc = encodeURIComponent;
const q = (o) => new URLSearchParams(o).toString();

/* ---------- signing in ---------- */
const stateKey = (p) => `social.oauth.${p}`;
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
function platformOf(p) {
  const P = String(p || '').toUpperCase();
  if (!LABEL[P]) throw bad('Choose a platform');
  return P;
}
/** The platform's sign-in address for the administrator's browser. */
function start(db, user, p, redirectUri, e = process.env) {
  const P = platformOf(p), k = keys(e);
  if (P === 'INSTAGRAM' ? !(k.ig_id && k.ig_secret && k.ig_config) : !(k.gg_id && k.gg_secret)) throw new AppError(409, `The keys of ${LABEL[P]} are not on the server yet`);
  const state = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(stateKey(P), JSON.stringify({ state: hash(state), user_id: user.id, redirect: redirectUri, until: Date.now() + PENDING_MS }));
  return { url: P === 'INSTAGRAM'
    ? `https://www.facebook.com/dialog/oauth?${q({ client_id: k.ig_id, config_id: k.ig_config, redirect_uri: redirectUri, response_type: 'code', override_default_response_type: 'true', prompt: 'login', state })}`
    : `https://accounts.google.com/o/oauth2/v2/auth?${q({ client_id: k.gg_id, redirect_uri: redirectUri, response_type: 'code', scope: GG_SCOPE, access_type: 'offline', prompt: 'consent', state })}` };
}
/** The browser came back. The one-time state proves that an administrator pressed Connect. { ok, reason, user_id, platform } */
async function finish(db, p, query, { fetchImpl = globalThis.fetch, env: e = process.env } = {}) {
  const P = platformOf(p);
  let pend = null;
  try { pend = JSON.parse(db.prepare('SELECT value FROM app_meta WHERE key=?').get(stateKey(P))?.value || 'null'); } catch { pend = null; }
  if (!pend || !query.state || pend.state !== hash(query.state)) return { ok: false, reason: 'state' };
  // used once, whatever happens next; of two calls with the same state only one goes on
  if (!db.prepare('DELETE FROM app_meta WHERE key=? AND value=?').run(stateKey(P), JSON.stringify(pend)).changes) return { ok: false, reason: 'state' };
  if (pend.until < Date.now()) return { ok: false, reason: 'expired' };
  if (query.error || !query.code) return { ok: false, reason: 'refused' };
  const code = String(query.code).replace(/#_$/, ''), k = keys(e);
  const r = P === 'INSTAGRAM' ? await finishInstagram(db, code, pend, k, fetchImpl, e) : await finishGoogle(db, code, pend, k, fetchImpl, e);
  return { ...r, user_id: pend.user_id, platform: P };
}
function saveAccount(db, P, a, userId) {
  db.prepare(`INSERT INTO social_accounts (platform, external_id, name, token_enc, refresh_enc, expires_at, active, connected_by, connected_at) VALUES (?,?,?,?,?,?,1,?,?)
    ON CONFLICT(platform, external_id) DO UPDATE SET name=excluded.name, token_enc=excluded.token_enc, refresh_enc=excluded.refresh_enc, expires_at=excluded.expires_at, active=1,
      last_error=NULL, last_sync_at=NULL, connected_by=excluded.connected_by, connected_at=excluded.connected_at`)
    .run(P, a.external_id, a.name || null, a.token_enc, a.refresh_enc || null, a.expires_at, userId, now());
  return db.prepare('SELECT * FROM social_accounts WHERE platform=? AND external_id=?').get(P, a.external_id);
}
const inSecs = (s, dflt) => new Date(Date.now() + (Number(s) > 0 ? Number(s) : dflt) * 1000).toISOString();

async function finishInstagram(db, code, pend, k, fetchImpl, e) {
  const t = await call(fetchImpl, `${IG}/oauth/access_token?${q({ client_id: k.ig_id, client_secret: k.ig_secret, redirect_uri: pend.redirect, code })}`);
  const token = t.body.access_token;
  if (!t.ok || !token) return { ok: false, reason: 'token' };
  const list = await call(fetchImpl, `${IG}/me/assigned_instagram_accounts?${q({ fields: 'id,username', limit: '25' })}`, { token });
  const accounts = (Array.isArray(list.body.data) ? list.body.data : []).filter((x) => x?.id);
  if (!list.ok || !accounts.length) return { ok: false, reason: 'account' };
  let pushed = true;
  for (const x of accounts) {
    // the access has no end date unless the login configuration at Meta gives it one
    saveAccount(db, 'INSTAGRAM', { external_id: String(x.id), name: x.username, token_enc: seal(db, token, e), expires_at: Number(t.body.expires_in) > 0 ? inSecs(t.body.expires_in) : null }, pend.user_id);
    // new comments and messages are also pushed to the server; the regular check finds them without this too
    const sub = await call(fetchImpl, `${IG}/${enc(x.id)}/subscribed_apps?${q({ subscribed_fields: 'comments,messages' })}`, { method: 'POST', token });
    pushed = pushed && sub.ok;
  }
  return { ok: true, pushed };
}
async function finishGoogle(db, code, pend, k, fetchImpl, e) {
  const t = await call(fetchImpl, 'https://oauth2.googleapis.com/token', { method: 'POST', form: { client_id: k.gg_id, client_secret: k.gg_secret, grant_type: 'authorization_code', redirect_uri: pend.redirect, code } });
  if (!t.ok || !t.body.access_token || !t.body.refresh_token) return { ok: false, reason: 'token' };
  const list = await call(fetchImpl, 'https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20', { token: t.body.access_token });
  // Google opens this only after it has approved the project's request for access
  if (!list.ok) return { ok: false, reason: list.status === 429 || list.status === 403 ? 'not_approved' : 'account' };
  const accounts = Array.isArray(list.body.accounts) ? list.body.accounts : [];
  if (!accounts.length) return { ok: false, reason: 'account' };
  const a = saveAccount(db, 'GOOGLE', { external_id: String(accounts[0].name), name: accounts[0].accountName, token_enc: seal(db, t.body.access_token, e), refresh_enc: seal(db, t.body.refresh_token, e), expires_at: inSecs(t.body.expires_in, 3600) }, pend.user_id);
  await readPlaces(db, a, accounts.map((x) => String(x.name)), t.body.access_token, fetchImpl);
  return { ok: true };
}
async function readPlaces(db, a, names, token, fetchImpl) {
  for (const name of names) {
    let page = '';
    for (let i = 0; i < 10; i++) {
      const r = await call(fetchImpl, `https://mybusinessbusinessinformation.googleapis.com/v1/${name}/locations?${q({ readMask: 'name,title,storefrontAddress', pageSize: '100', ...(page ? { pageToken: page } : {}) })}`, { token });
      if (!r.ok) break;
      for (const l of Array.isArray(r.body.locations) ? r.body.locations : []) {
        const ad = l.storefrontAddress || {};
        db.prepare(`INSERT INTO social_places (account_id, external_id, title, address, active) VALUES (?,?,?,?,1)
          ON CONFLICT(external_id) DO UPDATE SET account_id=excluded.account_id, title=excluded.title, address=excluded.address, active=1`)
          .run(a.id, `${name}/${l.name}`, String(l.title || '').slice(0, 200) || null, [...(ad.addressLines || []), ad.locality].filter(Boolean).join(', ').slice(0, 300) || null);
      }
      page = r.body.nextPageToken || '';
      if (!page) break;
    }
  }
}

/** A working access token of an account, renewed when it is about to run out. Null: the administrator must connect again. */
async function tokenOf(db, a, { fetchImpl = globalThis.fetch, env: e = process.env } = {}) {
  if (!a || !a.active) return null;
  const left = Date.parse(a.expires_at || 0) - Date.now(), tok = unseal(db, a.token_enc, e), k = keys(e);
  const store = (t, secs, dflt) => { db.prepare('UPDATE social_accounts SET token_enc=?, expires_at=? WHERE id=?').run(seal(db, t, e), inSecs(secs, dflt), a.id); return t; };
  if (a.platform === 'GOOGLE') {
    if (tok && left > 120e3) return tok;
    const refresh = unseal(db, a.refresh_enc, e);
    if (!refresh) return null;
    const r = await call(fetchImpl, 'https://oauth2.googleapis.com/token', { method: 'POST', form: { client_id: k.gg_id, client_secret: k.gg_secret, grant_type: 'refresh_token', refresh_token: refresh } });
    return r.ok && r.body.access_token ? store(r.body.access_token, r.body.expires_in, 3600) : null;
  }
  return tok && (!a.expires_at || left > 0) ? tok : null; // Instagram: no renewal, only a new sign-in
}
async function disconnect(db, id, { fetchImpl = globalThis.fetch, env: e = process.env } = {}) {
  const a = db.prepare('SELECT * FROM social_accounts WHERE id=?').get(S.id(id, 'account'));
  if (!a) throw S.notFound('Account not found');
  const refresh = a.platform === 'GOOGLE' ? unseal(db, a.refresh_enc, e) : null;
  if (refresh) await call(fetchImpl, 'https://oauth2.googleapis.com/revoke', { method: 'POST', form: { token: refresh } });
  db.prepare('UPDATE social_accounts SET active=0, token_enc=NULL, refresh_enc=NULL, expires_at=NULL WHERE id=?').run(a.id);
  return a;
}

/* ---------- reading and answering ---------- */
const ig = {
  media: (f, token, us) => call(f, `${IG}/${enc(us)}/media?${q({ limit: '25', fields: 'id,caption,permalink,comments_count,comments.limit(50){id,text,timestamp,username,from,hidden,replies.limit(25){id,text,timestamp,username,from}}' })}`, { token }),
  comment: (f, token, id) => call(f, `${IG}/${enc(id)}?fields=id,text,timestamp,username,from,media{id,caption,permalink}`, { token }),
  chats: (f, token, us) => call(f, `${IG}/${enc(us)}/conversations?${q({ platform: 'instagram', limit: '20', fields: 'id,updated_time,messages.limit(20){id,created_time,from,to,message}' })}`, { token }),
  person: (f, token, id) => call(f, `${IG}/${enc(id)}?fields=name,username`, { token }),
  sendDm: (f, token, us, to, text) => call(f, `${IG}/${enc(us)}/messages`, { method: 'POST', token, json: { recipient: { id: to }, message: { text } } }),
  privateReply: (f, token, us, commentId, text) => call(f, `${IG}/${enc(us)}/messages`, { method: 'POST', token, json: { recipient: { comment_id: commentId }, message: { text } } }),
  replyComment: (f, token, id, text) => call(f, `${IG}/${enc(id)}/replies`, { method: 'POST', token, json: { message: text } }),
  // publishing (src/igpublish.js): how much of the day's limit is used, a container that Instagram fills from a link, and putting it out
  quota: (f, token, us) => call(f, `${IG}/${enc(us)}/content_publishing_limit?fields=quota_usage,config`, { token }),
  container: (f, token, us, json) => call(f, `${IG}/${enc(us)}/media`, { method: 'POST', token, json }),
  containerState: (f, token, id) => call(f, `${IG}/${enc(id)}?fields=status_code,status`, { token }),
  publish: (f, token, us, id) => call(f, `${IG}/${enc(us)}/media_publish`, { method: 'POST', token, json: { creation_id: id } }),
  permalink: (f, token, id) => call(f, `${IG}/${enc(id)}?fields=permalink`, { token }),
  hide: (f, token, id, on) => call(f, `${IG}/${enc(id)}?hide=${on ? 'true' : 'false'}`, { method: 'POST', token }),
};
const RESOURCE = /^accounts\/[\w-]+\/locations\/[\w-]+(\/reviews\/[\w-]+)?$/;
const gg = {
  reviews: (f, token, place) => { if (!RESOURCE.test(place)) throw bad('Invalid data'); return call(f, `${GG}/${place}/reviews?${q({ pageSize: '50', orderBy: 'updateTime desc' })}`, { token }); },
  reply: (f, token, review, text) => { if (!RESOURCE.test(review)) throw bad('Invalid data'); return call(f, `${GG}/${review}/reply`, { method: 'PUT', token, json: { comment: text } }); },
};

module.exports = { keys, start, finish, tokenOf, disconnect, call, ig, gg, seal, unseal, LABEL };
