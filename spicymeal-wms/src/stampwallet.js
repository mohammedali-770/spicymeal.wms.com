'use strict';
// The loyalty card (src/stamps.js) in Apple Wallet and Google Wallet. Each one stays off, and its button hidden, until its keys are on
// the server; the card's own page works without them.
//
//   Apple   the card is a file (.pkpass): a zip with pass.json, the pictures, and a signature made with the company's Pass Type ID
//           certificate. The iPhone then registers with the endpoints under /wallet/v1; when a card changes, Apple is asked to wake the
//           phone (an empty message), and the phone fetches the new card.
//           https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes
//   Google  the button opens a signed link that creates the card in the customer's Google Wallet; later changes are sent to Google.
//           https://developers.google.com/wallet/retail/loyalty-cards/use-cases/jwt
//
// Keys (environment only): APPLE_PASS_TYPE_ID, APPLE_TEAM_ID, APPLE_PASS_CERT, APPLE_PASS_KEY, APPLE_WWDR_CERT;
// GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_KEY (the service account's JSON). A certificate or key may be PEM text or base64 of it.
const crypto = require('node:crypto');
const S = require('./services');
const C = require('./crmcore');
const T = require('./stamps');
const { AppError, now } = S;

const pem = (v) => { const s = String(v || '').trim(); return !s ? '' : s.includes('-----BEGIN') || s.startsWith('{') ? s.replace(/\\n/g, '\n') : Buffer.from(s, 'base64').toString('utf8'); };

function apple(env = process.env) {
  const k = { type: env.APPLE_PASS_TYPE_ID, team: env.APPLE_TEAM_ID, cert: pem(env.APPLE_PASS_CERT), key: pem(env.APPLE_PASS_KEY), wwdr: pem(env.APPLE_WWDR_CERT) };
  return Object.values(k).every(Boolean) ? k : null;
}
function google(env = process.env) {
  if (!env.GOOGLE_WALLET_ISSUER_ID || !env.GOOGLE_WALLET_KEY) return null;
  try { const j = JSON.parse(String(env.GOOGLE_WALLET_KEY).trim().startsWith('{') ? env.GOOGLE_WALLET_KEY : Buffer.from(env.GOOGLE_WALLET_KEY, 'base64').toString('utf8')); return j.client_email && j.private_key ? { issuer: String(env.GOOGLE_WALLET_ISSUER_ID), email: j.client_email, key: j.private_key } : null; } catch { return null; }
}
const status = (env = process.env) => ({ apple: !!apple(env), google: !!google(env) });

/* ---------- what both cards say ---------- */
const WORDS = {
  en: { stamps: 'Stamps', change: 'Stamps on your card: %@', full: 'Full card', ready: 'Ready for you', until: (d) => `until ${d}`, none: 'Not yet', how: 'How it works', howText: (p) => `Show this card, or give your mobile number, when you order. ${p.need} stamps bring: ${p.reward_en}.`, page: 'Your card online' },
  ar: { stamps: 'الأختام', change: 'الأختام في بطاقتك: %@', full: 'عند اكتمال البطاقة', ready: 'جاهزة لك', until: (d) => `حتى ${d}`, none: 'ليس بعد', how: 'كيف تعمل البطاقة', howText: (p) => `أبرز هذه البطاقة أو أعطِ رقم جوالك عند الطلب. كل ${p.need === 2 ? 'ختمين' : `${p.need} ${p.need <= 10 ? 'أختام' : 'ختمًا'}`} تعطيك: ${p.reward_ar}.`, page: 'بطاقتك على الإنترنت' },
};
const dmy = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
function facts(db, card) {
  const p = T.program(db), w = WORDS[card.lang] || WORDS.ar, L = card.lang === 'en' ? 'en' : 'ar', list = T.ready(db, card.id, C.riyadhDay(now()));
  return { p, w, L, name: p[`name_${L}`], reward: p[`reward_${L}`], count: `${Math.min(p.need, Math.max(0, T.held(db, card.id)))} / ${p.need}`,
    ready: list.length ? list.map((r) => `${r[`reward_${L}`]} (${w.until(dmy(r.ends_on))})`).join(L === 'ar' ? '، ' : ', ') : w.none };
}

/* ---------- Apple: the file and its signature ---------- */
const tlv = (tag, ...parts) => {
  const body = Buffer.concat(parts), n = body.length;
  const len = n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x82, n >> 8, n & 255]) : Buffer.from([0x83, n >> 16, (n >> 8) & 255, n & 255]);
  return Buffer.concat([Buffer.from([tag]), len, body]);
};
const seq = (...p) => tlv(0x30, ...p), set = (...p) => tlv(0x31, ...p), octets = (b) => tlv(0x04, b), NULL = Buffer.from([5, 0]), int = (n) => tlv(0x02, Buffer.from([n]));
const oid = (hex) => tlv(0x06, Buffer.from(hex, 'hex'));
const OID = { data: '2a864886f70d010701', signed: '2a864886f70d010702', contentType: '2a864886f70d010903', digest: '2a864886f70d010904', time: '2a864886f70d010905', sha256: '608648016503040201', rsa: '2a864886f70d010101' };
/** The element at `at` in DER: { start of its content, end }. */
function der(b, at) {
  let n = b[at + 1], start = at + 2;
  if (n & 0x80) { const k = n & 0x7f; n = 0; for (let i = 0; i < k; i++) n = n * 256 + b[start + i]; start += k; }
  return { start, end: start + n, all: b.subarray(at, start + n) };
}
/** Issuer and serial number of a certificate, as they stand in it: how a signature names its signer. */
function issuerAndSerial(raw) {
  let at = der(raw, der(raw, 0).start).start;                    // Certificate → TBSCertificate
  if (raw[at] === 0xa0) at = der(raw, at).end;                   // [0] version
  const serial = der(raw, at), alg = der(raw, serial.end), issuer = der(raw, alg.end);
  return seq(issuer.all, serial.all);
}
/** A detached PKCS#7 / CMS signature (RFC 5652) of `data` with SHA-256 and RSA, the certificate and Apple's own certificate inside. */
function sign(data, k, at = new Date()) {
  const cert = new crypto.X509Certificate(k.cert).raw, wwdr = new crypto.X509Certificate(k.wwdr).raw;
  const sha = seq(oid(OID.sha256), NULL), stamp = at.toISOString().replace(/[-:T]/g, '').slice(2, 14);
  const attrs = [
    seq(oid(OID.contentType), set(oid(OID.data))),
    seq(oid(OID.time), set(tlv(0x17, Buffer.from(`${stamp}Z`)))),
    seq(oid(OID.digest), set(octets(crypto.createHash('sha256').update(data).digest()))),
  ].sort(Buffer.compare);                                        // DER: a SET OF is in order
  const signature = crypto.sign('sha256', set(...attrs), k.key);
  const signer = seq(int(1), issuerAndSerial(cert), sha, tlv(0xa0, ...attrs), seq(oid(OID.rsa), NULL), octets(signature));
  return seq(oid(OID.signed), tlv(0xa0, seq(int(1), set(sha), seq(oid(OID.data)), tlv(0xa0, cert, wwdr), set(signer))));
}
const CRC = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** Files stored without compression. */
function zip(files) {
  const parts = [], list = [];
  let offset = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), crc = crc32(data), h = Buffer.alloc(30), d = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); d.writeUInt16LE(20, 6); d.writeUInt16LE(0x21, 14); d.writeUInt32LE(crc, 16); d.writeUInt32LE(data.length, 20); d.writeUInt32LE(data.length, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(offset, 42);
    parts.push(h, n, data); list.push(d, n); offset += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, end]);
}
function passJson(db, card, k, base) {
  const f = facts(db, card), code = card.code;
  return { formatVersion: 1, passTypeIdentifier: k.type, teamIdentifier: k.team, serialNumber: code, organizationName: 'Spicy Meal', description: f.name, logoText: f.name,
    foregroundColor: 'rgb(246,239,226)', labelColor: 'rgb(214,178,102)', backgroundColor: 'rgb(23,19,17)',
    ...(/^https:/.test(base) ? { webServiceURL: `${base}/wallet`, authenticationToken: card.pass_key } : {}),
    barcodes: [{ format: 'PKBarcodeFormatQR', message: code, messageEncoding: 'iso-8859-1', altText: T.codeText(code) }],
    storeCard: {
      primaryFields: [{ key: 'stamps', label: f.w.stamps, value: f.count, changeMessage: f.w.change }],
      secondaryFields: [{ key: 'reward', label: f.w.full, value: f.reward }],
      auxiliaryFields: [{ key: 'ready', label: f.w.ready, value: f.ready }],
      backFields: [{ key: 'how', label: f.w.how, value: f.w.howText(f.p) }, { key: 'page', label: f.w.page, value: `${base}/card/${card.token}` }],
    } };
}
function passFile(db, card, base, env = process.env) {
  const k = apple(env);
  if (!k) throw new AppError(404, 'Not found');
  const art = require('./walletart');
  const files = [['pass.json', Buffer.from(JSON.stringify(passJson(db, card, k, base)))], ...Object.entries(art).map(([n, b]) => [n, Buffer.from(b, 'base64')])];
  const manifest = Buffer.from(JSON.stringify(Object.fromEntries(files.map(([n, b]) => [n, crypto.createHash('sha1').update(b).digest('hex')]))));   // Apple's manifest is SHA-1
  return zip([...files, ['manifest.json', manifest], ['signature', sign(manifest, k)]]);
}

/* ---------- Apple: the endpoints the iPhone calls ---------- */
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
/** { status, json?, file?, tag? } for /wallet/v1/... */
function service(db, { method, path, query, auth, body }, base, env = process.env) {
  const k = apple(env);
  if (!k) return { status: 404 };
  if (path === '/v1/log' && method === 'POST') return { status: 200 };
  const card = (type, serial) => {
    const c = type === k.type && T.readCode(serial) ? db.prepare('SELECT * FROM stamp_cards WHERE code=? AND deleted_at IS NULL').get(serial) : null;
    return c && c.pass_key && same(String(auth || '').replace(/^ApplePass /, ''), c.pass_key) ? c : null;
  };
  let m = /^\/v1\/devices\/([^/]{1,100})\/registrations\/([^/]{1,100})(?:\/([^/]{1,40}))?$/.exec(path);
  if (m) {
    const [, device, type, serial] = m;
    if (!serial) {
      if (method !== 'GET') return { status: 405 };
      const since = Number(query.get('passesUpdatedSince') || 0);
      const list = type !== k.type ? [] : db.prepare('SELECT c.code, c.changed_at FROM stamp_devices d JOIN stamp_cards c ON c.id=d.card_id WHERE d.device=? AND c.deleted_at IS NULL').all(device).filter((c) => !(Date.parse(c.changed_at) <= since));
      return list.length ? { status: 200, json: { serialNumbers: list.map((c) => c.code), lastUpdated: String(Math.max(...list.map((c) => Date.parse(c.changed_at)))) } } : { status: 204 };
    }
    const c = card(type, serial);
    if (!c) return { status: 401 };
    if (method === 'DELETE') { db.prepare('DELETE FROM stamp_devices WHERE device=? AND card_id=?').run(device, c.id); return { status: 200 }; }
    if (method !== 'POST') return { status: 405 };
    let push = null;
    try { push = JSON.parse(body.toString('utf8')).pushToken; } catch { /* answered below */ }
    if (typeof push !== 'string' || !/^[0-9a-f]{32,200}$/i.test(push)) return { status: 400 };
    const old = db.prepare('SELECT 1 FROM stamp_devices WHERE device=? AND card_id=?').get(device, c.id);
    db.prepare('INSERT INTO stamp_devices (device, card_id, push_token, created_at) VALUES (?,?,?,?) ON CONFLICT(device, card_id) DO UPDATE SET push_token=excluded.push_token').run(device, c.id, push, now());
    return { status: old ? 200 : 201 };
  }
  m = /^\/v1\/passes\/([^/]{1,100})\/([^/]{1,40})$/.exec(path);
  if (m && method === 'GET') { const c = card(m[1], m[2]); return c ? { status: 200, file: passFile(db, c, base, env), changed: c.changed_at } : { status: 401 }; }
  return { status: 404 };
}
/** Wakes the iPhones. `gone`: the push tokens Apple no longer knows; `later`: those it did not take this time. */
function apnsSend(tokens, k) {
  const http2 = require('node:http2');
  return new Promise((resolve, reject) => {
    const c = http2.connect('https://api.push.apple.com', { cert: k.cert, key: k.key }), gone = [], later = [];
    let left = tokens.length;
    const end = (e) => { clearTimeout(timer); c.close(); if (e) reject(e); else resolve({ gone, later }); };
    const timer = setTimeout(() => { c.destroy(); reject(new Error('Apple did not answer')); }, 10e3);
    c.on('error', end);
    for (const t of tokens) {
      const r = c.request({ ':method': 'POST', ':path': `/3/device/${t}`, 'apns-topic': k.type, 'apns-push-type': 'background', 'apns-priority': '5' });
      let code = 0, text = '';
      r.on('response', (h) => { code = h[':status']; });
      r.on('data', (d) => { text += d; });
      r.on('error', () => {});
      r.on('close', () => {
        if (code === 410 || (code === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(text))) gone.push(t);
        else if (code !== 200) { console.error('Apple Wallet message refused:', code); if (!code || code === 403 || code === 429 || code >= 500) later.push(t); }   // 403: our certificate
        if (!--left) end();
      });
      r.end('{}');
    }
  });
}

/* ---------- Google ---------- */
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const jwt = (claims, key) => { const head = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}`; return `${head}.${crypto.sign('sha256', Buffer.from(head), key).toString('base64url')}`; };
const classId = (g) => `${g.issuer}.loyalty_card`;
function googleClass(db, g, base) {
  const p = T.program(db);
  return { id: classId(g), issuerName: 'Spicy Meal', programName: p.name_en, localizedProgramName: { defaultValue: { language: 'en', value: p.name_en }, translatedValues: [{ language: 'ar', value: p.name_ar }] },
    programLogo: { sourceUri: { uri: `${base}/icon-512.png` } }, hexBackgroundColor: '#171311', reviewStatus: 'UNDER_REVIEW' };
}
function googleObject(db, card, g) {
  const id = { id: `${g.issuer}.${card.code}`, classId: classId(g) };
  if (card.deleted_at) return { ...id, state: 'INACTIVE' };
  const f = facts(db, card);
  return { ...id, state: 'ACTIVE', accountId: T.codeText(card.code), barcode: { type: 'QR_CODE', value: card.code, alternateText: T.codeText(card.code) }, loyaltyPoints: { label: f.w.stamps, balance: { string: f.count } },
    textModulesData: [{ id: 'reward', header: f.w.full, body: f.reward }, { id: 'ready', header: f.w.ready, body: f.ready }, { id: 'how', header: f.w.how, body: f.w.howText(f.p) }] };
}
/** The address behind the "Add to Google Wallet" button. */
function googleLink(db, card, base, env = process.env) {
  const g = google(env);
  if (!g) throw new AppError(404, 'Not found');
  const token = jwt({ iss: g.email, aud: 'google', typ: 'savetowallet', iat: Math.floor(Date.now() / 1000), origins: [base], payload: { loyaltyClasses: [googleClass(db, g, base)], loyaltyObjects: [googleObject(db, card, g)] } }, g.key);
  db.prepare('UPDATE stamp_cards SET google_at=? WHERE id=?').run(now(), card.id);
  return `https://pay.google.com/gp/v/save/${token}`;
}
/** Sends [kind, object] pairs. Returns the ids Google could not take this time; one of them does not hold back the others. */
async function googleSend(list, g, send = fetch) {
  const at = Math.floor(Date.now() / 1000), stop = Date.now() + 20e3, later = [], wait = () => ({ signal: AbortSignal.timeout(10e3) });
  const r = await send('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, ...wait(),
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt({ iss: g.email, scope: 'https://www.googleapis.com/auth/wallet_object.issuer', aud: 'https://oauth2.googleapis.com/token', iat: at, exp: at + 3600 }, g.key) }).toString() });
  if (!r.ok) throw new Error(`Google sign-in answered ${r.status}`);
  const key = (await r.json()).access_token;
  for (const [kind, o] of list) {
    if (Date.now() > stop) { later.push(o.id); continue; }
    let status = 0;
    try { status = (await send(`https://walletobjects.googleapis.com/walletobjects/v1/${kind}/${encodeURIComponent(o.id)}`, { method: 'PATCH', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(o), ...wait() })).status; } catch { /* no answer: 0 */ }
    if (!status || status === 401 || status === 403 || status === 429 || status >= 500) later.push(o.id);
    if (status !== 404 && !(status >= 200 && status < 300)) console.error('Google Wallet refused a change:', status);      // 404: the customer never saved the card
  }
  return later;
}

/* ---------- every minute: the wallets hear about changed cards ---------- */
/** Each wallet has its own list and its own mark on the card, so one that fails keeps its changes for the next minute and never
 *  stops the other. Returns { apple, google }: the cards told, or null for a wallet that failed. */
async function push(db, { env = process.env, toApple = apnsSend, toGoogle = googleSend, limit = 40 } = {}) {
  const k = apple(env), g = google(env), p = T.program(db), out = { apple: 0, google: 0 };
  if ((!k && !g) || !p) return out;
  const waiting = (mark, holds) => db.prepare(`SELECT c.* FROM stamp_cards c WHERE (c.${mark} IS NULL OR c.${mark} < c.changed_at) AND ${holds} ORDER BY c.changed_at, c.id LIMIT ${Number(limit)}`).all();
  const told = (mark, list) => { for (const c of list) db.prepare(`UPDATE stamp_cards SET ${mark}=? WHERE id=?`).run(c.changed_at, c.id); return list.length; };
  const each = async (name, run) => { try { out[name] = await run(); } catch (e) { out[name] = null; console.error(`${name === 'apple' ? 'Apple' : 'Google'} Wallet cards could not be updated:`, e.code || e.message); } };
  await Promise.all([
    k && each('apple', async () => {
      const list = waiting('apple_told_at', 'EXISTS (SELECT 1 FROM stamp_devices d WHERE d.card_id=c.id)');
      if (!list.length) return 0;
      const phones = new Map(list.map((c) => [c.id, db.prepare('SELECT push_token FROM stamp_devices WHERE card_id=?').all(c.id).map((d) => d.push_token)]));
      const { gone = [], later = [] } = await toApple([...new Set([...phones.values()].flat())], k);
      for (const t of gone) db.prepare('DELETE FROM stamp_devices WHERE push_token=?').run(t);
      return told('apple_told_at', list.filter((c) => !phones.get(c.id).some((t) => later.includes(t))));
    }),
    g && each('google', async () => {
      const list = waiting('google_told_at', 'c.google_at IS NOT NULL');
      if (!list.length) return 0;
      const named = list.map((c) => [c, { ...googleObject(db, c, g), ...(c.deleted_at ? {} : { notifyPreference: 'NOTIFY' }) }]), head = p.base ? googleClass(db, g, p.base) : null;
      const later = await toGoogle([...(head ? [['loyaltyClass', head]] : []), ...named.map(([, o]) => ['loyaltyObject', o])], g) || [];
      if (head && later.includes(head.id)) return told('google_told_at', []);      // the name and picture of every card: sent again with these cards
      return told('google_told_at', named.filter(([, o]) => !later.includes(o.id)).map(([c]) => c));
    }),
  ]);
  return out;
}

module.exports = { status, passFile, passJson, service, googleLink, googleObject, push, googleSend, sign, zip };
