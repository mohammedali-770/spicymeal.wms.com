'use strict';
// Branch POS, stage 4: ZATCA e-invoicing (phase 2) for the iPad tills.
//
//   • Each iPad is its own invoicing unit (EGS). It makes its own key and certificate request (CSR); the key never leaves
//     the iPad. The server passes the request to ZATCA with the one-time code (OTP) from the Fatoora portal, sends the
//     iPad's test invoices to ZATCA's compliance checks, then gets the unit's certificate (production CSID). ZATCA's
//     login for the unit (token and secret) is kept here, sealed, and never sent to the iPad.
//   • The iPad signs every sale offline (simplified tax invoice, QR on the receipt) and sends the signed XML with its
//     sync. A minute job reports each invoice to ZATCA (ZATCA allows 24 hours) and keeps ZATCA's answer.
//   • Training tills' invoices are kept but never reported.
//   • Only ZATCA's sandbox (developer portal) and simulation are offered while the POS is a test system; going live is
//     a later decision.
//   • Who: the administrator and the CFO set the company's tax details and see the invoices; the till (branch login)
//     links itself and sends its invoices.
const S = require('./services');
const LA = require('./lwauth');

const { AppError, bad, conflict, notFound, audit, now } = S;

const ENVS = {
  sandbox: 'https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal',
  simulation: 'https://gw-fatoora.zatca.gov.sa/e-invoicing/simulation',
};
const SETTING_FIELDS = ['env', 'vat_number', 'crn', 'name', 'street', 'building', 'district', 'city', 'postal_code', 'industry'];
const REPORT_PER_RUN = 25;
const REPORT_BUDGET_MS = 30_000;
const MAX_TRIES = 20;

// ───────────────────────── settings: the company's tax details on every invoice ─────────────────────────
function settings(db) {
  const r = db.prepare('SELECT * FROM pos_zatca_settings WHERE id=1').get();
  return r || { id: 1, env: 'sandbox', vat_number: '', crn: '', name: '', street: '', building: '', district: '', city: '', postal_code: '', industry: 'Restaurant' };
}
const complete = (s) => /^3\d{13}3$/.test(s.vat_number) && ['crn', 'name', 'street', 'building', 'district', 'city', 'postal_code'].every((k) => String(s[k] || '').trim());

function saveSettings(db, user, body = {}) {
  const v = {};
  for (const k of SETTING_FIELDS) v[k] = String(body[k] ?? '').trim().slice(0, 200);
  if (!ENVS[v.env]) throw bad('Choose the sandbox or the simulation');
  if (!/^3\d{13}3$/.test(v.vat_number)) throw bad('The VAT number has 15 digits and starts and ends with 3');
  if (!/^\d{4}$/.test(v.building)) throw bad('The building number has 4 digits');
  if (!/^\d{5}$/.test(v.postal_code)) throw bad('The postal code has 5 digits');
  for (const k of ['crn', 'name', 'street', 'district', 'city']) if (!v[k]) throw bad('Fill in every field');
  const before = db.prepare('SELECT env, vat_number FROM pos_zatca_settings WHERE id=1').get();
  db.prepare(`INSERT INTO pos_zatca_settings (id, env, vat_number, crn, name, street, building, district, city, postal_code, industry, updated_by, updated_at)
      VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET env=excluded.env, vat_number=excluded.vat_number, crn=excluded.crn, name=excluded.name, street=excluded.street,
        building=excluded.building, district=excluded.district, city=excluded.city, postal_code=excluded.postal_code, industry=excluded.industry,
        updated_by=excluded.updated_by, updated_at=excluded.updated_at`)
    .run(v.env, v.vat_number, v.crn, v.name, v.street, v.building, v.district, v.city, v.postal_code, v.industry || 'Restaurant', user.id, now());
  // another ZATCA environment or VAT number means every till must be linked again
  if (before && (before.env !== v.env || before.vat_number !== v.vat_number)) db.prepare("UPDATE pos_zatca_units SET status='NONE', updated_at=? WHERE status<>'NONE'").run(now());
  audit(db, user, 'POS_ZATCA_SETTINGS', 'pos_zatca_settings', 1, `${v.env} · VAT ${v.vat_number}`);
  return overview(db);
}

/** What the till needs to write invoices: the seller details and its own unit's state (never ZATCA's login). */
function forTill(db, t) {
  const s = settings(db);
  const u = db.prepare('SELECT status, cert FROM pos_zatca_units WHERE terminal_id=?').get(t.id);
  return {
    env: s.env, ready: complete(s),
    seller: { vatNumber: s.vat_number, crn: s.crn, name: s.name, street: s.street, building: s.building, district: s.district, city: s.city, postalCode: s.postal_code, industry: s.industry },
    unit: { status: u?.status || 'NONE', cert: u?.status === 'READY' ? u.cert : null },
  };
}

// ───────────────────────── ZATCA's API ─────────────────────────
async function call(env, path, { body, auth, otp, clearance }) {
  const headers = { 'Accept': 'application/json', 'Accept-Language': 'en', 'Accept-Version': 'V2', 'Content-Type': 'application/json' };
  if (otp) headers.OTP = otp;
  if (auth) headers.Authorization = `Basic ${Buffer.from(`${auth.token}:${auth.secret}`).toString('base64')}`;
  if (clearance != null) headers['Clearance-Status'] = clearance;
  let res;
  try {
    res = await fetch(`${ENVS[env]}${path}`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  } catch (e) {
    throw new AppError(502, `ZATCA could not be reached (${e.name === 'TimeoutError' ? 'timed out' : e.message})`);
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text.slice(0, 500) }; }
  return { status: res.status, data };
}
const messages = (d) => [...(d?.validationResults?.errorMessages || []), ...(d?.validationResults?.warningMessages || [])]
  .map((m) => `${m.code || ''} ${m.message || ''}`.trim()).concat(d?.errors ? [].concat(d.errors).map((x) => x.message || String(x)) : [])
  .concat(d?.message ? [d.message] : []).slice(0, 10);
const certOf = (token) => Buffer.from(String(token || ''), 'base64').toString('utf8'); // ZATCA's token is the certificate's base64 text, base64-encoded

const keyOf = (db) => LA._keyOf(db);
const sealIt = (db, text) => LA._seal(keyOf(db), text);
const openIt = (db, sealed) => LA._open(keyOf(db), sealed);

// ───────────────────────── linking a till (onboarding) ─────────────────────────
/** Step 1: the till's certificate request and the portal's one-time code → a compliance certificate for the checks. */
async function onboard(db, user, t, body = {}) {
  const s = settings(db);
  if (!complete(s)) throw bad('The office has not filled in the company’s tax details yet (Branch POS → ZATCA)');
  if (t.training) throw bad('A training till does not issue tax invoices');
  const csr = String(body.csr || '');
  const otp = String(body.otp || '').trim();
  if (!/^-----BEGIN CERTIFICATE REQUEST-----[\s\S]+-----END CERTIFICATE REQUEST-----\s*$/.test(csr) || csr.length > 6000) throw bad('Invalid certificate request');
  if (!/^\d{6}$/.test(otp)) throw bad('The code from the Fatoora portal has 6 digits');
  const r = await call(s.env, '/compliance', { otp, body: { csr: Buffer.from(csr).toString('base64') } });
  if (r.status !== 200 || !r.data?.binarySecurityToken) throw new AppError(400, `ZATCA refused the request: ${messages(r.data).join('; ') || `HTTP ${r.status}`}`);
  db.prepare(`INSERT INTO pos_zatca_units (terminal_id, env, status, compliance_token, compliance_secret, request_id, updated_at) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(terminal_id) DO UPDATE SET env=excluded.env, status=excluded.status, compliance_token=excluded.compliance_token,
        compliance_secret=excluded.compliance_secret, request_id=excluded.request_id, token=NULL, secret=NULL, cert=NULL, updated_at=excluded.updated_at`)
    .run(t.id, s.env, 'COMPLIANCE', r.data.binarySecurityToken, sealIt(db, r.data.secret), String(r.data.requestID), now());
  audit(db, user, 'POS_ZATCA_ONBOARD', 'pos_terminal', t.id, `${t.letter} · ${s.env}: compliance certificate`);
  return { status: 'COMPLIANCE', cert: certOf(r.data.binarySecurityToken) };
}

/** Step 2: the till's test invoices (signed with the compliance certificate) go through ZATCA's checks; when all pass,
 *  ZATCA issues the unit's own certificate, which the till signs with from then on. */
async function checks(db, user, t, body = {}) {
  const u = db.prepare('SELECT * FROM pos_zatca_units WHERE terminal_id=?').get(t.id);
  if (!u || u.status !== 'COMPLIANCE') throw conflict('Link this till to ZATCA first');
  const docs = Array.isArray(body.invoices) ? body.invoices.slice(0, 6) : [];
  if (!docs.length) throw bad('No test invoices');
  const auth = { token: u.compliance_token, secret: openIt(db, u.compliance_secret) };
  const results = [];
  for (const d of docs) {
    const inv = checkInvoice(d);
    const r = await call(u.env, '/compliance/invoices', { auth, body: { invoiceHash: inv.hash, uuid: inv.uuid, invoice: Buffer.from(inv.xml).toString('base64') } });
    const ok = r.status === 200 || r.status === 202;
    results.push({ number: inv.number, ok, status: r.data?.validationResults?.status || `HTTP ${r.status}`, messages: messages(r.data) });
  }
  if (!results.every((x) => x.ok)) return { status: 'COMPLIANCE', results };
  const p = await call(u.env, '/production/csids', { auth, body: { compliance_request_id: u.request_id } });
  if (p.status !== 200 || !p.data?.binarySecurityToken) throw new AppError(400, `ZATCA did not issue the certificate: ${messages(p.data).join('; ') || `HTTP ${p.status}`}`);
  const cert = certOf(p.data.binarySecurityToken);
  db.prepare("UPDATE pos_zatca_units SET status='READY', token=?, secret=?, cert=?, onboarded_at=?, updated_at=? WHERE terminal_id=?")
    .run(p.data.binarySecurityToken, sealIt(db, p.data.secret), cert, now(), now(), t.id);
  audit(db, user, 'POS_ZATCA_READY', 'pos_terminal', t.id, `${t.letter} · ${u.env}: certificate issued`);
  return { status: 'READY', cert, results };
}

// ───────────────────────── invoices from the till ─────────────────────────
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function checkInvoice(d) {
  if (!d || typeof d !== 'object') throw bad('Invalid invoice');
  const uuid = String(d.uuid || '').toLowerCase();
  if (!UUID.test(uuid)) throw bad('Invalid invoice id');
  const xml = String(d.xml || '');
  if (!xml.startsWith('<?xml') || xml.length > 200_000) throw bad('Invalid invoice XML');
  const hash = String(d.hash || '');
  if (!/^[A-Za-z0-9+/]{43}=$/.test(hash)) throw bad('Invalid invoice hash');
  const icv = Number(d.icv);
  return {
    uuid, xml, hash, icv: Number.isInteger(icv) && icv > 0 ? icv : null,
    kind: d.kind === 'credit' ? 'CREDIT' : 'INVOICE', number: String(d.number || '').slice(0, 40),
    order_uuid: d.order_uuid ? String(d.order_uuid).toLowerCase() : null,
  };
}
/** Saves one signed invoice sent with a sync. Kept even when it cannot be reported, so nothing signed is lost. */
function saveInvoice(db, user, t, d) {
  const v = checkInvoice(d);
  if (!v.icv) throw bad('Invalid invoice counter');
  const have = db.prepare('SELECT terminal_id FROM pos_invoices WHERE uuid=?').get(v.uuid);
  if (have) { if (have.terminal_id !== t.id) throw conflict('This invoice belongs to another till'); return 'duplicate'; }
  if (db.prepare('SELECT 1 FROM pos_invoices WHERE terminal_id=? AND icv=?').get(t.id, v.icv)) throw conflict(`Invoice counter ${v.icv} is already used on this till`);
  const u = db.prepare('SELECT env FROM pos_zatca_units WHERE terminal_id=?').get(t.id);
  // a sale made in training mode is never reported, even if a till signed it by mistake
  const practice = t.training || (v.order_uuid && db.prepare('SELECT training FROM pos_orders WHERE uuid=?').get(v.order_uuid)?.training);
  db.prepare(`INSERT INTO pos_invoices (uuid, terminal_id, branch_id, order_uuid, kind, number, icv, hash, xml, env, status, tries, received_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,0,?)`)
    .run(v.uuid, t.id, t.branch_id, v.order_uuid, v.kind, v.number, v.icv, v.hash, v.xml, u?.env || null, practice ? 'TRAINING' : 'PENDING', now());
  return 'added';
}

// ───────────────────────── reporting (minute job) ─────────────────────────
/** Reports the invoices waiting, oldest first, each till's in counter order. Stops at the time budget. */
async function reportPending(db, nowMs = Date.now()) {
  const start = Date.now();
  const rows = db.prepare(`SELECT i.id, i.terminal_id, i.uuid, i.hash, i.xml, i.tries, u.env, u.token, u.secret FROM pos_invoices i
      JOIN pos_zatca_units u ON u.terminal_id=i.terminal_id AND u.status='READY'
      -- an invoice goes only to the ZATCA environment it was signed for: after the office switches environments, the
      -- old ones wait (shown as pending) and are never sent with the new link's credentials
      WHERE i.status='PENDING' AND (i.env IS NULL OR i.env=u.env) AND (i.next_try_at IS NULL OR i.next_try_at<=?) ORDER BY i.terminal_id, i.icv LIMIT ?`).all(new Date(nowMs).toISOString(), REPORT_PER_RUN);
  let done = 0;
  for (const r of rows) {
    if (Date.now() - start > REPORT_BUDGET_MS) break;
    let res;
    try {
      res = await call(r.env, '/invoices/reporting/single', { auth: { token: r.token, secret: openIt(db, r.secret) }, clearance: '0',
        body: { invoiceHash: r.hash, uuid: r.uuid, invoice: Buffer.from(r.xml).toString('base64') } });
    } catch (e) {
      res = { status: 0, data: { message: e.message } };
    }
    const vstatus = res.data?.validationResults?.status;
    const reported = res.data?.reportingStatus === 'REPORTED' || res.status === 200 || res.status === 202;
    const refused = res.status === 400;
    const tries = r.tries + 1;
    const status = reported ? (vstatus === 'WARNING' || res.status === 202 ? 'WARNING' : 'REPORTED') : refused ? 'REJECTED' : tries >= MAX_TRIES ? 'FAILED' : 'PENDING';
    const wait = Math.min(3600e3, 60e3 * 2 ** Math.min(tries, 6)); // a ZATCA outage: try again after 2, 4, 8… minutes, at most hourly
    db.prepare('UPDATE pos_invoices SET status=?, tries=?, result=?, reported_at=?, next_try_at=? WHERE id=?')
      .run(status, tries, JSON.stringify({ http: res.status, status: vstatus || null, messages: messages(res.data) }), reported ? now() : null,
        status === 'PENDING' ? new Date(Date.now() + wait).toISOString() : null, r.id);
    done += 1;
  }
  return done;
}

// ───────────────────────── office ─────────────────────────
function overview(db) {
  const s = settings(db);
  const units = db.prepare(`SELECT t.id, t.name, t.letter, t.training, b.branch_name, u.status, u.env, u.onboarded_at FROM pos_terminals t
      JOIN branches b ON b.id=t.branch_id LEFT JOIN pos_zatca_units u ON u.terminal_id=t.id WHERE t.active=1 ORDER BY b.branch_name, t.letter`).all()
    .map((x) => ({ ...x, training: !!x.training, status: x.status || 'NONE' }));
  const counts = Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM pos_invoices GROUP BY status').all().map((x) => [x.status, x.n]));
  return { settings: s, complete: complete(s), envs: Object.keys(ENVS), units, counts };
}
function invoices(db, q = {}) {
  const status = String(q.status || '');
  const rows = db.prepare(`SELECT i.id, i.number, i.kind, i.icv, i.status, i.tries, i.result, i.received_at, i.reported_at, t.letter, b.branch_name FROM pos_invoices i
      JOIN pos_terminals t ON t.id=i.terminal_id JOIN branches b ON b.id=i.branch_id ${status ? 'WHERE i.status=?' : ''} ORDER BY i.id DESC LIMIT 200`)
    .all(...(status ? [status] : []));
  return rows.map((r) => ({ ...r, result: r.result ? JSON.parse(r.result) : null }));
}
function invoiceXml(db, id) {
  const r = db.prepare('SELECT number, xml FROM pos_invoices WHERE id=?').get(Number(id));
  if (!r) throw notFound('Invoice not found');
  return { name: `invoice-${r.number || id}.xml`, mime: 'application/xml', download: Buffer.from(r.xml) };
}
/** Puts refused or failed invoices back in the queue (after the tax details were corrected, for example). */
function retry(db, user, id) {
  const r = db.prepare("UPDATE pos_invoices SET status='PENDING', tries=0, next_try_at=NULL WHERE id=? AND status IN ('REJECTED','FAILED')").run(Number(id));
  if (!r.changes) throw conflict('Only a refused or failed invoice can be sent again');
  audit(db, user, 'POS_ZATCA_RETRY', 'pos_invoice', Number(id), 'sent again');
  return { ok: true };
}

module.exports = { ENVS, settings, saveSettings, forTill, onboard, checks, checkInvoice, saveInvoice, reportPending, overview, invoices, invoiceXml, retry, _call: call };
