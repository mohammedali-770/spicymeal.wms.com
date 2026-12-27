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
//   • An invoice is checked when it arrives: its hash, and that it follows the till's previous invoice. One ZATCA refused
//     cannot be repaired: the office asks its till to issue it again, with a new number, from the corrected details.
//   • An issued invoice is never changed or deleted. The archive gives the invoices of a period under ZATCA's file names.
//   • Only ZATCA's sandbox (developer portal) and simulation are offered while the POS is a test system. The real
//     system is offered only when the server has ZATCA_LIVE=1; going live is a later decision.
//   • Who: the administrator and the CFO set the company's tax details and see the invoices; the till (branch login)
//     links itself and sends its invoices.
const crypto = require('node:crypto');
const S = require('./services');
const { zip } = require('./zip');
const LA = require('./lwauth');
const EI = () => require('./einvoice'); // the full tax invoices to companies

const { AppError, bad, conflict, notFound, audit, now } = S;

const ENVS = {
  sandbox: 'https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal',
  simulation: 'https://gw-fatoora.zatca.gov.sa/e-invoicing/simulation',
  production: 'https://gw-fatoora.zatca.gov.sa/e-invoicing/core',
};
/** The environments the office can choose. The real one (production) only when the server is told so. */
const envs = () => Object.keys(ENVS).filter((e) => e !== 'production' || process.env.ZATCA_LIVE === '1');
const SETTING_FIELDS = ['env', 'vat_number', 'crn', 'name', 'street', 'building', 'district', 'city', 'postal_code', 'industry'];
const REPORT_PER_RUN = 25;
const REPORT_BUDGET_MS = 30_000;
const ARCHIVE_PART = 800; // invoices in one archive file (the host limits the size of an answer)
const ARABIC = /[\u0621-\u064A]/; // ZATCA: names and addresses on an invoice are in Arabic (another language may be added)

// ───────────────────────── settings: the company's tax details on every invoice ─────────────────────────
function settings(db) {
  const r = db.prepare('SELECT * FROM pos_zatca_settings WHERE id=1').get();
  return r || { id: 1, env: 'sandbox', vat_number: '', crn: '', name: '', street: '', building: '', district: '', city: '', postal_code: '', industry: 'Restaurant' };
}
const complete = (s) => /^3\d{13}3$/.test(s.vat_number) && /^\d{10}$/.test(s.crn) && ['name', 'street', 'district', 'city'].every((k) => ARABIC.test(s[k] || '')) && !!s.building && !!s.postal_code;

/** Details saved before ZATCA's form was checked (Arabic, 10 digits): enough for a till already linked to go on signing, never to link one. */
const filled = (s) => /^3\d{13}3$/.test(s.vat_number) && ['crn', 'name', 'street', 'building', 'district', 'city', 'postal_code'].every((k) => !!s[k]);
/** An invoice belongs to the ZATCA environment it was signed for. SQL for "the one chosen now" (?, ?): a test sale is never sent or issued again as a real one. */
const IN_ENV = "(i.env=? OR (i.env IS NULL AND ?<>'production'))";

function saveSettings(db, user, body = {}) {
  const v = {};
  for (const k of SETTING_FIELDS) v[k] = String(body[k] ?? '').trim().slice(0, 200);
  if (!envs().includes(v.env)) throw bad('Choose the ZATCA environment from the list');
  if (!/^3\d{13}3$/.test(v.vat_number)) throw bad('The VAT number has 15 digits and starts and ends with 3');
  if (!/^\d{4}$/.test(v.building)) throw bad('The building number has 4 digits');
  if (!/^\d{5}$/.test(v.postal_code)) throw bad('The postal code has 5 digits');
  if (!/^\d{10}$/.test(v.crn)) throw bad('The commercial registration number has 10 digits');
  for (const k of ['name', 'street', 'district', 'city']) {
    if (!v[k]) throw bad('Fill in every field');
    if (!ARABIC.test(v[k])) throw bad('Write the registered name, street, district and city in Arabic, as ZATCA requires');
  }
  const before = db.prepare('SELECT env, vat_number FROM pos_zatca_settings WHERE id=1').get();
  const moves = before && (before.env !== v.env || before.vat_number !== v.vat_number);
  if (moves && before.env === 'production' && db.prepare(`SELECT 1 FROM pos_invoices WHERE env='production' AND status IN ('PENDING'${before.env === v.env ? '' : ",'REJECTED','FAILED'"}) AND replaced_by IS NULL LIMIT 1`).get()) throw conflict('Some real invoices are waiting to be reported to ZATCA, or were refused and not issued again. Finish them first, then change this.');
  if (moves) EI().detailsMoved(db, before, v);
  db.prepare(`INSERT INTO pos_zatca_settings (id, env, vat_number, crn, name, street, building, district, city, postal_code, industry, updated_by, updated_at)
      VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET env=excluded.env, vat_number=excluded.vat_number, crn=excluded.crn, name=excluded.name, street=excluded.street,
        building=excluded.building, district=excluded.district, city=excluded.city, postal_code=excluded.postal_code, industry=excluded.industry,
        updated_by=excluded.updated_by, updated_at=excluded.updated_at`)
    .run(v.env, v.vat_number, v.crn, v.name, v.street, v.building, v.district, v.city, v.postal_code, v.industry || 'Restaurant', user.id, now());
  // another ZATCA environment or VAT number means every till must be linked again
  if (moves) db.prepare("UPDATE pos_zatca_units SET status='NONE', updated_at=? WHERE status<>'NONE'").run(now());
  audit(db, user, 'POS_ZATCA_SETTINGS', 'pos_zatca_settings', 1, `${v.env} · VAT ${v.vat_number}`);
  return overview(db);
}

/** What the till needs to write invoices: the seller details and its own unit's state (never ZATCA's login). */
function forTill(db, t) {
  const s = settings(db);
  const u = db.prepare('SELECT status, cert FROM pos_zatca_units WHERE terminal_id=?').get(t.id);
  // the till's last invoice here: a till that is linked again, or whose iPad was replaced, goes on from it (the counter never restarts)
  const last = db.prepare('SELECT icv, hash FROM pos_invoices WHERE terminal_id=? ORDER BY icv DESC LIMIT 1').get(t.id);
  return {
    env: s.env, ready: complete(s) || (u?.status === 'READY' && filled(s)),
    seller: { vatNumber: s.vat_number, crn: s.crn, name: s.name, street: s.street, building: s.building, district: s.district, city: s.city, postalCode: s.postal_code, industry: s.industry },
    unit: { status: u?.status || 'NONE', cert: u?.status === 'READY' ? u.cert : null },
    last: last || null,
    company: EI().mode(db), // full tax invoices to companies: 'off' until the office has linked them, 'test' or 'real'
    reissue: u?.status === 'READY' ? toReissue(db, t, s.env) : [],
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
    res = await fetch(`${ENVS[env]}${path}`, { method: 'POST', headers, body: JSON.stringify(body), redirect: 'manual', signal: AbortSignal.timeout(20_000) });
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
// ── reading an invoice as the tills write it (no spaces between elements, one order of elements) ──
const unesc = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#xD;/g, '\r').replace(/&amp;/g, '&');
const pick = (xml, re) => { const m = re.exec(xml); return m ? unesc(m[1]) : null; };
/** The hash ZATCA works out for a signed invoice: everything but the signature, the signature's reference and the QR. */
function hashOf(xml) {
  const s = xml.replace(/^<\?xml[^>]*\?>\s*/, '').replace(/<ext:UBLExtensions>[\s\S]*<\/ext:UBLExtensions>/, '')
    .replace(/<cac:AdditionalDocumentReference><cbc:ID>QR<\/cbc:ID>[\s\S]*?<\/cac:AdditionalDocumentReference>/, '').replace(/<cac:Signature>[\s\S]*?<\/cac:Signature>/, '');
  return crypto.createHash('sha256').update(s).digest('base64');
}
function readXml(xml) {
  const date = pick(xml, /<cbc:IssueDate>([^<]*)</), time = pick(xml, /<cbc:IssueTime>([^<]*)</), at = Date.parse(`${date}T${time}+03:00`);
  return {
    vat: pick(xml, /<cac:PartyTaxScheme><cbc:CompanyID>([^<]*)</), number: pick(xml, /<cbc:ID>([^<]*)<\/cbc:ID><cbc:UUID>/),
    icv: Number(pick(xml, /<cbc:ID>ICV<\/cbc:ID><cbc:UUID>(\d+)</)), pih: pick(xml, /<cbc:ID>PIH<\/cbc:ID><cac:Attachment><cbc:EmbeddedDocumentBinaryObject[^>]*>([^<]*)</),
    issued_at: Number.isNaN(at) ? null : new Date(at).toISOString(),
  };
}
/** What the till signs again when ZATCA refused an invoice: the same sale or credit note, read back from it. */
function draftOf(xml) {
  const h = (v) => Math.round(Number(v) * 100);
  const lines = [...xml.matchAll(/<cac:InvoiceLine>([\s\S]*?)<\/cac:InvoiceLine>/g)].map(([, l]) => {
    const qty = Number(pick(l, /<cbc:InvoicedQuantity[^>]*>([^<]*)</)), gross = h(pick(l, /<cbc:RoundingAmount[^>]*>([^<]*)</));
    return { name: pick(l, /<cbc:Name>([^<]*)</) || '', qty, unitPriceH: Math.round(gross / qty) };
  });
  const paid = h(pick(xml, /<cbc:PayableAmount[^>]*>([^<]*)</));
  return { lines, discountH: lines.reduce((n, l) => n + l.qty * l.unitPriceH, 0) - paid, paymentCode: pick(xml, /<cbc:PaymentMeansCode>([^<]*)</) || '10', issuedAt: readXml(xml).issued_at,
    creditFor: pick(xml, /<cac:InvoiceDocumentReference><cbc:ID>([^<]*)</), reason: pick(xml, /<cbc:InstructionNote>([^<]*)</) };
}
/** The invoices the office asked this till to issue again, and the number each new one gets (A12-C, then A12-C2). */
function toReissue(db, t, env) {
  return db.prepare(`SELECT i.uuid, i.kind, i.number, i.order_uuid, i.xml FROM pos_invoices i WHERE i.terminal_id=? AND i.status='REJECTED' AND i.reissue_at IS NOT NULL AND i.replaced_by IS NULL AND ${IN_ENV} ORDER BY i.icv LIMIT 10`).all(t.id, env, env)
    .map((r) => { const m = /^(.*)-C(\d*)$/.exec(r.number || ''); return { uuid: r.uuid, kind: r.kind === 'CREDIT' ? 'credit' : 'invoice', number: m ? `${m[1]}-C${Number(m[2] || 1) + 1}` : `${r.number}-C`, order_uuid: r.order_uuid, ...draftOf(r.xml) }; })
    // a credit note names the invoice that took the refused one's place
    .map((d) => (d.creditFor ? { ...d, creditFor: db.prepare('SELECT n.number FROM pos_invoices i JOIN pos_invoices n ON n.uuid=i.replaced_by WHERE i.terminal_id=? AND i.number=?').get(t.id, d.creditFor)?.number || d.creditFor } : d));
}

/** Saves one signed invoice sent with a sync. Kept even when something is wrong with it, so nothing signed is lost. */
function saveInvoice(db, user, t, d) {
  const v = checkInvoice(d);
  if (!v.icv) throw bad('Invalid invoice counter');
  const have = db.prepare('SELECT terminal_id FROM pos_invoices WHERE uuid=?').get(v.uuid);
  if (have) { if (have.terminal_id !== t.id) throw conflict('This invoice belongs to another till'); return 'duplicate'; }
  if (db.prepare('SELECT 1 FROM pos_invoices WHERE terminal_id=? AND icv=?').get(t.id, v.icv)) throw conflict(`Invoice counter ${v.icv} is already used on this till`);
  const u = db.prepare('SELECT env FROM pos_zatca_units WHERE terminal_id=?').get(t.id);
  // a sale made in training mode is never reported, even if a till signed it by mistake
  const practice = t.training || (v.order_uuid && db.prepare('SELECT training FROM pos_orders WHERE uuid=?').get(v.order_uuid)?.training);
  const x = readXml(v.xml);
  const near = (icv) => db.prepare('SELECT id, hash, xml, problem FROM pos_invoices WHERE terminal_id=? AND icv=?').get(t.id, icv);
  const before = near(v.icv - 1), after = near(v.icv + 1);
  const problem = hashOf(v.xml) !== v.hash || x.icv !== v.icv ? 'HASH' : before && x.pih !== before.hash ? 'CHAIN' : null;
  const old = d.replaces ? db.prepare("SELECT id FROM pos_invoices WHERE uuid=? AND terminal_id=? AND status='REJECTED' AND replaced_by IS NULL").get(String(d.replaces).toLowerCase(), t.id) : null;
  db.prepare(`INSERT INTO pos_invoices (uuid, terminal_id, branch_id, order_uuid, kind, number, icv, hash, xml, env, status, tries, received_at, issued_at, problem, replaces)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?)`)
    .run(v.uuid, t.id, t.branch_id, v.order_uuid, v.kind, v.number, v.icv, v.hash, v.xml, ENVS[d.env] ? d.env : u?.env || null, practice ? 'TRAINING' : 'PENDING', now(), x.issued_at, problem, old ? String(d.replaces).toLowerCase() : null);
  if (after && !after.problem && readXml(after.xml).pih !== v.hash) db.prepare("UPDATE pos_invoices SET problem='CHAIN' WHERE id=?").run(after.id);
  if (old) db.prepare('UPDATE pos_invoices SET replaced_by=? WHERE id=?').run(v.uuid, old.id);
  return 'added';
}

/** Invoices a till signed that never arrived: its counter goes up by one each time, so a missing number is one that is missing here. */
function missing(db) {
  // Counted in the ZATCA environment chosen now, from the till's last invoice of the other ones: a till can go back to one it used before.
  const { env } = settings(db), last = `COALESCE((SELECT MAX(o.icv) FROM pos_invoices o WHERE o.terminal_id=i.terminal_id AND NOT ${IN_ENV.replaceAll('i.', 'o.')}), 0)`;
  return db.prepare(`SELECT i.terminal_id, t.letter, t.branch_id, b.branch_name, MAX(i.icv) - ${last} - COUNT(*) n FROM pos_invoices i JOIN pos_terminals t ON t.id=i.terminal_id JOIN branches b ON b.id=t.branch_id
      WHERE ${IN_ENV} AND i.icv > ${last} GROUP BY i.terminal_id, t.letter, t.branch_id, b.branch_name ORDER BY b.branch_name, t.letter`).all(env, env, env, env, env, env).map((r) => ({ ...r, n: Number(r.n) })).filter((r) => r.n > 0);
}

// ───────────────────────── reporting (minute job) ─────────────────────────
/** Reports the invoices waiting, oldest first, each till's in counter order. Stops at the time budget. */
async function reportPending(db, nowMs = Date.now()) {
  const start = Date.now();
  const rows = db.prepare(`SELECT i.id, i.terminal_id, i.uuid, i.hash, i.xml, i.tries, u.env, u.token, u.secret FROM pos_invoices i
      JOIN pos_zatca_units u ON u.terminal_id=i.terminal_id AND u.status='READY'
      -- an invoice goes only to the ZATCA environment it was signed for: after the office switches environments, the
      -- old ones wait (shown as pending) and are never sent with the new link's credentials
      WHERE i.status='PENDING' AND (i.env=u.env OR (i.env IS NULL AND u.env<>'production')) AND (i.next_try_at IS NULL OR i.next_try_at<=?) ORDER BY i.terminal_id, i.icv LIMIT ?`).all(new Date(nowMs).toISOString(), REPORT_PER_RUN);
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
    // 409: ZATCA has this invoice already (its first answer was lost on the way)
    const reported = res.data?.reportingStatus === 'REPORTED' || [200, 202, 409].includes(res.status);
    const refused = res.status === 400;
    const tries = r.tries + 1;
    // anything but ZATCA's own refusal (no connection, ZATCA down, an ended certificate) keeps trying: an invoice must be reported
    const status = reported ? (vstatus === 'WARNING' || res.status === 202 ? 'WARNING' : 'REPORTED') : refused ? 'REJECTED' : 'PENDING';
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
  const units = db.prepare(`SELECT t.id, t.name, t.letter, t.training, b.branch_name, u.status, u.env, u.cert, u.onboarded_at FROM pos_terminals t
      JOIN branches b ON b.id=t.branch_id LEFT JOIN pos_zatca_units u ON u.terminal_id=t.id WHERE t.active=1 ORDER BY b.branch_name, t.letter`).all()
    .map(({ cert, ...x }) => ({ ...x, training: !!x.training, status: x.status || 'NONE', cert_ends_at: x.status === 'READY' ? certEnds(cert) : null }));
  const counts = Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM pos_invoices WHERE replaced_by IS NULL GROUP BY status').all().map((x) => [x.status, x.n]));
  const branches = db.prepare('SELECT b.id, b.branch_name FROM branches b WHERE b.id IN (SELECT branch_id FROM pos_terminals) ORDER BY b.branch_name').all();
  return { settings: s, complete: complete(s), envs: envs(), units, branches, counts, missing: missing(db), names: noArabicName(db), company: EI().overview(db) };
}
/** The day a unit's certificate ends (null when it cannot be read). The till is linked again before then. */
function certEnds(cert) {
  try { return new Date(new crypto.X509Certificate(Buffer.from(cert, 'base64')).validTo).toISOString(); } catch { return null; }
}
/** What the tills sell that has no Arabic name: ZATCA wants the item's name on the invoice in Arabic. */
function noArabicName(db) {
  const priced = (x) => { try { return JSON.parse(x.prices || '[]').some((p) => p && p.price != null); } catch { return false; } }; // the tills sell only what has a price
  const rows = [...db.prepare('SELECT name_en, name_ar, prices FROM lw_menu_items ORDER BY name_en').all().filter(priced), ...db.prepare('SELECT name_en, name_ar FROM pos_addons WHERE active=1 ORDER BY name_en').all()]
    .filter((x) => !ARABIC.test(x.name_ar || ''));
  return { count: rows.length, first: rows.slice(0, 20).map((x) => x.name_en || x.name_ar || '') };
}
function invoices(db, q = {}) {
  const status = String(q.status || '');
  const rows = db.prepare(`SELECT i.id, i.number, i.kind, i.icv, i.status, i.tries, i.result, i.received_at, i.issued_at, i.reported_at, i.problem, i.reissue_at, i.env, n.number AS replaced_by_number, t.letter, b.branch_name, t.active AS till_active, u.status AS unit_status FROM pos_invoices i
      JOIN pos_terminals t ON t.id=i.terminal_id JOIN branches b ON b.id=i.branch_id LEFT JOIN pos_invoices n ON n.uuid=i.replaced_by LEFT JOIN pos_zatca_units u ON u.terminal_id=i.terminal_id ${status ? 'WHERE i.status=? AND i.replaced_by IS NULL' : ''} ORDER BY i.id DESC LIMIT 200`)
    .all(...(status ? [status] : []));
  const env = settings(db).env;
  // old_env: signed for another ZATCA environment, so nothing more is done with it. till_ready: its till can sign now
  return rows.map(({ till_active, unit_status, ...r }) => ({ ...r, old_env: r.status !== 'TRAINING' && (r.env || (env === 'production' ? 'sandbox' : env)) !== env, till_ready: !!till_active && unit_status === 'READY',
    result: r.result ? JSON.parse(r.result) : null }));
}
/** ZATCA's name for an invoice file: the seller's VAT number, the invoice's date and time, its number. */
function fileName(xml, id) {
  const x = readXml(xml), at = x.issued_at ? new Date(Date.parse(x.issued_at) + 3 * 3600e3).toISOString().slice(0, 19).replace(/[-:]/g, '') : 'undated';
  return `${x.vat || 'invoice'}_${at}_${String(x.number || id).replace(/[^A-Za-z0-9]/g, '-')}.xml`;
}
function invoiceXml(db, id) {
  const r = db.prepare('SELECT xml FROM pos_invoices WHERE id=?').get(Number(id));
  if (!r) throw notFound('Invoice not found');
  return { name: fileName(r.xml, id), mime: 'application/xml', download: Buffer.from(r.xml) };
}
/** The invoices of a period (Riyadh days) as signed, for the company's archive: how many, and one zip file per part. */
function archive(db, q = {}) {
  const to = q.to ? S.reqDate(q.to, 'to') : S.today(), from = q.from ? S.reqDate(q.from, 'from') : to;
  if (from > to) throw bad('The period ends before it starts');
  const args = [new Date(`${from}T00:00:00+03:00`).toISOString(), new Date(`${S.addDays(to, 1)}T00:00:00+03:00`).toISOString()];
  let where = "status<>'TRAINING' AND COALESCE(issued_at, received_at) >= ? AND COALESCE(issued_at, received_at) < ?";
  if (q.branch_id) { where += ' AND branch_id=?'; args.push(S.id(q.branch_id, 'branch')); }
  // the tills' invoices, then the invoices to companies as ZATCA stamped them: of one branch, those of its own till sales
  let all = `SELECT 1 AS src, id, xml FROM pos_invoices WHERE ${where}`;
  all += ' UNION ALL SELECT 2 AS src, id, COALESCE(cleared_xml, xml) AS xml FROM zatca_docs WHERE issued_at >= ? AND issued_at < ?';
  if (q.branch_id) all += " AND source='TILL' AND source_id IN (SELECT t.id FROM pos_tax_docs t JOIN pos_orders o ON o.id=t.order_id WHERE o.branch_id=?)";
  args.push(...args);
  const count = Number(db.prepare(`SELECT COUNT(*) n FROM (${all}) x`).get(...args).n), parts = Math.ceil(count / ARCHIVE_PART);
  if (!q.part) return { from, to, count, parts };
  const part = Number(q.part);
  if (!Number.isInteger(part) || part < 1 || part > parts) throw notFound('No invoices in this period');
  const names = new Set();
  const files = db.prepare(`SELECT src, id, xml FROM (${all}) x ORDER BY src, id LIMIT ? OFFSET ?`).all(...args, ARCHIVE_PART, (part - 1) * ARCHIVE_PART).map((r) => {
    let name = fileName(r.xml, r.id);
    if (names.has(name)) name = name.replace(/\.xml$/, `_${r.src}${r.id}.xml`); // two branches can both have a sale A12 in the same second
    names.add(name);
    return [name, Buffer.from(r.xml)];
  });
  return { name: `e-invoices_${from}_${to}${parts > 1 ? `_${part}-of-${parts}` : ''}.zip`, mime: 'application/zip', download: zip(files, { deflate: true }) };
}
/** An invoice signed for another ZATCA environment stays as it is: the office can only act on those of the one chosen now. */
function onlyThisEnv(db, id) {
  const { env } = settings(db);
  if (db.prepare('SELECT 1 FROM pos_invoices WHERE id=?').get(Number(id)) && !db.prepare(`SELECT 1 FROM pos_invoices i WHERE i.id=? AND ${IN_ENV}`).get(Number(id), env, env)) throw conflict('This invoice was signed for another ZATCA environment');
}
/** Puts an invoice that was given up on back in the queue. */
function retry(db, user, id) {
  onlyThisEnv(db, id);
  const r = db.prepare("UPDATE pos_invoices SET status='PENDING', tries=0, next_try_at=NULL WHERE id=? AND status='FAILED'").run(Number(id));
  if (!r.changes) throw conflict('Only an invoice that was not sent can be sent again');
  audit(db, user, 'POS_ZATCA_RETRY', 'pos_invoice', Number(id), 'sent again');
  return { ok: true };
}
/** ZATCA refused this invoice: its till issues it again (a new invoice, new number) the next time it reaches the server. */
function reissue(db, user, id) {
  onlyThisEnv(db, id);
  const r = db.prepare("UPDATE pos_invoices SET reissue_at=? WHERE id=? AND status='REJECTED' AND replaced_by IS NULL").run(now(), Number(id));
  if (!r.changes) throw conflict('Only an invoice ZATCA refused can be issued again');
  audit(db, user, 'POS_ZATCA_REISSUE', 'pos_invoice', Number(id), 'the till was asked to issue it again');
  return { ok: true };
}

module.exports = {
  IN_ENV, ENVS, ARABIC, settings, complete, saveSettings, forTill, onboard, checks, checkInvoice, saveInvoice, reportPending, missing, certEnds, overview, invoices, invoiceXml, archive, retry, reissue,
  _call: call, _messages: messages, _fileName: fileName, _certOf: certOf, _hashOf: hashOf, _readXml: readXml, _draftOf: draftOf };
