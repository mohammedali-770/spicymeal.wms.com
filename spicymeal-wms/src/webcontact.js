'use strict';
// The contact form of the public website (www.spicymeal.com.sa/contact). What a visitor writes there lands in the Customer
// Inbox as a conversation of its own, and Marketing calls or e-mails the visitor: nothing can be answered from the inbox.
//
// Anyone on the internet can call this, so: only the website's own pages may send from a browser (src/server.js, cors), every
// field is limited, a hidden field catches simple robots, and one network, one phone number and all visitors together can only
// send so many messages. The network's address is kept only as a keyed hash, wiped once it is a day old and the next message comes.
const S = require('./services');
const N = require('./notify');
const { AppError } = S;

const TYPES = ['GENERAL', 'COMPLAINT', 'BRANCH', 'BUSINESS', 'SUPPORT', 'OTHER'];
const PROBLEMS = ['QUALITY', 'SLOW', 'DELIVERY', 'STAFF', 'PHONE', 'OTHER'];   // what the complaint is about: a subject of Marketing's complaints list
const HOUR = 3600e3, DAY = 24 * HOUR;
const PER_NETWORK_HOUR = 10, PER_PHONE_DAY = 5, ALL_HOUR = 200;
const SITES = ['https://www.spicymeal.com.sa', 'https://spicymeal.com.sa'];
/** Whether a page of this address may send the form. WEBSITE_ORIGIN: one more address, to try the form on a computer. */
const allowed = (origin) => !!origin && (SITES.includes(origin) || origin === process.env.WEBSITE_ORIGIN);

const no = (field) => new AppError(400, 'Check the name, the phone number and the message, then send it again.', { field });
const text = (v, field, min, max) => {
  const s = typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim() : '';
  if (s.length < min || s.length > max) throw no(field);
  return s;
};
// the website, the till and the ERP spell a branch differently (Nasrah, Nasserah): what is left without vowels, "al", h and y is the same
const bare = (s) => String(s || '').toLowerCase().replace(/^al[\s-]*/, '').replace(/[^a-z]/g, '').replace(/[aeiouhy]/g, '').replace(/(.)\1+/g, '$1');
function branchOf(db, en, ar) {
  const rows = db.prepare(`SELECT b.id, b.branch_name, l.name_en, l.name_ar FROM branches b LEFT JOIN lw_branches l ON l.branch_id=b.id WHERE b.active=1`).all();
  const hit = (f) => { const ids = [...new Set(rows.filter(f).map((r) => r.id))]; return ids.length === 1 ? ids[0] : null; };
  const k = bare(en);
  return (ar && hit((r) => r.name_ar && r.name_ar.trim() === ar)) || (k && hit((r) => bare(r.branch_name) === k)) || null;
}

function receive(db, b = {}, ipKey = null) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw no('message');
  if (b.website) return { ok: true };   // a robot filled in the field people do not see; it is not told
  const key = typeof b.id === 'string' && /^[0-9a-f-]{36}$/i.test(b.id) ? b.id.toLowerCase() : null;
  if (!key) throw no('message');
  const name = text(b.name, 'name', 2, 80).replace(/\s+/g, ' '), message = text(b.message, 'message', 3, 3000);
  const email = b.email ? text(b.email, 'email', 5, 200) : null;
  if (email && !/^[^\s@<>"',;:?&%]+@[^\s@<>"',;:?&%]+\.[^\s@<>"',;:?&%.]{2,}$/.test(email)) throw no('email');
  let phone;
  try { phone = N.internal.normPhone(typeof b.phone === 'string' ? b.phone.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660) : ''); } catch { throw no('phone'); }
  if (!phone) throw no('phone');
  if (!TYPES.includes(b.type)) throw no('type');
  const topic = b.type !== 'COMPLAINT' ? null : PROBLEMS.includes(b.problem) ? b.problem : 'OTHER';
  const ar = b.branch?.ar ? text(b.branch.ar, 'branch', 1, 60) : null, en = b.branch?.en ? text(b.branch.en, 'branch', 1, 60) : null;

  return db.tx(() => {
    // pressed twice, or sent again after a lost connection: it is already here
    if (db.prepare("SELECT 1 FROM social_threads WHERE platform='WEBSITE' AND external_id=?").get(key)) return { ok: true };
    const t = Date.now(), ago = (ms) => new Date(t - ms).toISOString();
    db.prepare("UPDATE social_threads SET from_hash=NULL WHERE platform='WEBSITE' AND from_hash IS NOT NULL AND created_at<?").run(ago(DAY));
    const n = (sql, ...a) => Number(db.prepare(`SELECT COUNT(*) n FROM social_threads WHERE platform='WEBSITE' AND ${sql}`).get(...a).n);
    if ((ipKey && n('from_hash=? AND created_at>?', ipKey, ago(HOUR)) >= PER_NETWORK_HOUR) || n('customer_ref=? AND created_at>?', phone, ago(DAY)) >= PER_PHONE_DAY || n('created_at>?', ago(HOUR)) >= ALL_HOUR) {
      throw new AppError(429, 'Too many messages were sent. Call us, or try again later.');
    }
    const SOC = require('./social');
    const { id } = SOC.ingest(db, { platform: 'WEBSITE', kind: 'DM', external_id: key, customer_name: name, customer_ref: phone, branch_id: branchOf(db, en, ar), post_text: ar || en ? [ar, en].filter(Boolean).join(' · ') : null },
      [{ external_id: key, direction: 'IN', body: message, at: S.now() }]);
    db.prepare('UPDATE social_threads SET topic=?, contact_email=?, contact_type=?, from_hash=? WHERE id=?').run(topic, email, b.type, ipKey, id);
    if (topic) SOC.linkTopic(db, id);
    return { ok: true };
  });
}

module.exports = { receive, allowed, internal: { bare, branchOf, PER_NETWORK_HOUR, PER_PHONE_DAY } };
