'use strict';
// Built-in email. Each person can connect their own mailbox, and the administrator can connect shared company
// mailboxes (for example purchasing@) and choose which people or roles may open each one. Mail is read live from
// the mail host over IMAP and sent over SMTP: nothing of the mail itself is stored in this database, so it works
// the same on one computer and on Vercel. Only the mailbox settings are stored, with the password encrypted.
const crypto = require('node:crypto');
const net = require('node:net');
const S = require('./services');
const { AppError, audit, bad, notFound, now } = S;

// ───────────────────────── the password, encrypted ─────────────────────────
// On the hosted system the key is the MAIL_KEY environment variable. On one computer (npm start) a random key is
// made the first time and kept in app_meta, so email works there without any setup.
function mailKey(db) {
  if (process.env.MAIL_KEY) return crypto.createHash('sha256').update(String(process.env.MAIL_KEY)).digest();
  if (process.env.VERCEL) throw new AppError(503, 'Email is not switched on yet: the administrator must add MAIL_KEY to the hosting settings');
  let row = db.prepare("SELECT value FROM app_meta WHERE key='mail.key'").get();
  if (!row) {
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('mail.key', ?) ON CONFLICT(key) DO NOTHING").run(crypto.randomBytes(32).toString('hex'));
    row = db.prepare("SELECT value FROM app_meta WHERE key='mail.key'").get();
  }
  return Buffer.from(row.value, 'hex');
}
function seal(db, plain) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', mailKey(db), iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return `v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${enc.toString('base64')}`;
}
function unseal(db, sealed) {
  const [v, iv, tag, enc] = String(sealed).split(':');
  if (v !== 'v1') throw new AppError(500, 'Mailbox password cannot be read');
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', mailKey(db), Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8');
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError(409, 'The mailbox password cannot be read (the email key changed). Enter the password again in the mailbox settings.');
  }
}

// ───────────────────────── who can open what ─────────────────────────
const roleFor = (user) => (user.demo ? '' : user.role); // a mailbox shared with a whole job is never shared with a demo login
const NO_MAIL = new Set(['DRIVER', 'EMPLOYEE']); // they use the phone app; they can still be given a shared mailbox by name
const canOpen = (db, user, a) => a && a.active && (a.kind === 'PERSONAL' ? a.owner_user_id === user.id
  : user.role === 'ADMIN' || !!db.prepare('SELECT 1 FROM mail_access WHERE account_id=? AND (user_id=? OR role=?)').get(a.id, user.id, roleFor(user)));
const canManage = (user, a) => (a.kind === 'PERSONAL' ? a.owner_user_id === user.id : user.role === 'ADMIN');
function accountFor(db, user, id, { manage = false } = {}) {
  const a = db.prepare('SELECT * FROM mail_accounts WHERE id=?').get(Number(id));
  if (!a || !a.active || !(manage ? canManage(user, a) : canOpen(db, user, a))) throw notFound('Mailbox not found');
  return a;
}
const publicAccount = (db, a, withAccess) => {
  const out = { id: a.id, kind: a.kind, label: a.label, email: a.email, from_name: a.from_name, imap_host: a.imap_host, imap_port: a.imap_port, imap_tls: !!a.imap_tls,
    smtp_host: a.smtp_host, smtp_port: a.smtp_port, smtp_tls: !!a.smtp_tls, username: a.username, signature: a.signature || '', save_sent: !!a.save_sent,
    last_ok_at: a.last_ok_at, last_error: a.last_error };
  if (withAccess) out.access = db.prepare(`SELECT ma.user_id, ma.role, u.name FROM mail_access ma LEFT JOIN users u ON u.id=ma.user_id WHERE ma.account_id=? ORDER BY ma.role, u.name`).all(a.id);
  return out;
};

/** The mailboxes this person can open, their own first. */
function myAccounts(db, user) {
  const rows = db.prepare(`SELECT * FROM mail_accounts a WHERE a.active=1 AND (a.owner_user_id=? OR (a.kind='SHARED' AND (? = 'ADMIN'
      OR EXISTS (SELECT 1 FROM mail_access ma WHERE ma.account_id=a.id AND (ma.user_id=? OR ma.role=?)))))
    ORDER BY CASE WHEN a.kind='PERSONAL' THEN 0 ELSE 1 END, a.label`).all(user.id, user.role, user.id, roleFor(user));
  return { accounts: rows.map((a) => ({ ...publicAccount(db, a, false), can_manage: canManage(user, a) })), can_add_personal: !NO_MAIL.has(user.role), is_admin: user.role === 'ADMIN' };
}
/** Every shared mailbox, for the administrator's settings page. */
function sharedAccounts(db, user) {
  if (user.role !== 'ADMIN') throw new AppError(403, 'Only the administrator sets up shared mailboxes');
  const people = db.prepare("SELECT id, name, role FROM users WHERE active=1 AND role <> 'SCREEN' ORDER BY name").all();
  return { accounts: db.prepare("SELECT * FROM mail_accounts WHERE kind='SHARED' AND active=1 ORDER BY label").all().map((a) => publicAccount(db, a, true)), people };
}

// ───────────────────────── mailbox settings ─────────────────────────
const IMAP_PORTS = new Set([993, 143]), SMTP_PORTS = new Set([465, 587, 25, 2525]);
const HOST_RE = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const EMAIL_RE = /^[^\s@<>(),;:"[\]]{1,64}@[a-z0-9.-]{1,253}\.[a-z]{2,}$/i;
const str = (v, field, max, required) => {
  const s = String(v ?? '').trim();
  if (!s) { if (required) throw bad(`${field} is required`); return null; }
  if (s.length > max) throw bad(`${field} is too long`);
  return s;
};
const host = (v, field) => {
  const h = str(v, field, 253, true).toLowerCase();
  if (!HOST_RE.test(h) || /^(localhost|.*\.local|.*\.internal)$/.test(h)) throw bad(`${field}: enter the mail server name, for example imap.zoho.com`);
  return h;
};
const port = (v, field, allowed) => {
  const p = Number(v);
  if (!allowed.has(p)) throw bad(`${field}: use one of ${[...allowed].join(', ')}`);
  return p;
};
function cleanSettings(body, before) {
  const email = str(body.email, 'Email address', 254, true).toLowerCase();
  if (!EMAIL_RE.test(email)) throw bad('Enter a valid email address');
  const out = {
    label: str(body.label, 'Name', 60) || email,
    email,
    from_name: str(body.from_name, 'Sender name', 80),
    imap_host: host(body.imap_host, 'Incoming server'),
    imap_port: port(body.imap_port ?? 993, 'Incoming port', IMAP_PORTS),
    imap_tls: body.imap_tls === false || body.imap_tls === 0 ? 0 : 1,
    smtp_host: host(body.smtp_host, 'Outgoing server'),
    smtp_port: port(body.smtp_port ?? 465, 'Outgoing port', SMTP_PORTS),
    smtp_tls: body.smtp_tls === false || body.smtp_tls === 0 ? 0 : 1,
    username: str(body.username, 'User name', 254) || email,
    signature: str(body.signature, 'Signature', 20000),
    save_sent: body.save_sent === false || body.save_sent === 0 ? 0 : 1,
    password: body.password ? String(body.password) : null,
  };
  if (out.password && out.password.length > 500) throw bad('Password is too long');
  if (!out.password && !before) throw bad('Password is required');
  // the saved password only ever goes to the server it was given for: another server, user name or no encryption needs it typed again
  if (!out.password && ['imap_host', 'imap_port', 'smtp_host', 'smtp_port', 'username'].some((k) => String(out[k]).toLowerCase() !== String(before[k]).toLowerCase())
    || !out.password && ((before.imap_tls && !out.imap_tls) || (before.smtp_tls && !out.smtp_tls))) throw bad('Type the mailbox password again: the server settings changed');
  return out;
}
function cleanAccess(db, list) {
  if (!Array.isArray(list)) return [];
  const ROLES = new Set(require('./admin').ROLES.concat(['HR_MANAGER', 'EMPLOYEE', 'DRIVER']));
  const out = [], seen = new Set();
  for (const x of list.slice(0, 200)) {
    if (x && x.role) { if (!ROLES.has(x.role)) throw bad('Unknown role'); if (!seen.has('r' + x.role)) { seen.add('r' + x.role); out.push({ role: x.role, user_id: null }); } }
    else if (x && x.user_id) {
      const u = db.prepare('SELECT id FROM users WHERE id=? AND active=1').get(Number(x.user_id));
      if (!u) throw bad('Person not found');
      if (!seen.has('u' + u.id)) { seen.add('u' + u.id); out.push({ role: null, user_id: u.id }); }
    }
  }
  return out;
}

/** Checks the settings against the mail host (both incoming and outgoing) before saving. */
async function testSettings(db, user, body, id) {
  const before = id ? accountFor(db, user, id, { manage: true }) : null;
  const s = cleanSettings(body, before);
  const pass = s.password || unseal(db, before.secret);
  await probe({ ...s, pass });
  return { ok: true };
}

async function saveAccount(db, user, body, id) {
  const before = id ? accountFor(db, user, id, { manage: true }) : null;
  const kind = before ? before.kind : body.kind === 'SHARED' ? 'SHARED' : 'PERSONAL';
  if (kind === 'SHARED' && user.role !== 'ADMIN') throw new AppError(403, 'Only the administrator sets up shared mailboxes');
  if (kind === 'PERSONAL' && NO_MAIL.has(user.role)) throw new AppError(403, 'Email is not available for this login');
  const s = cleanSettings(body, before);
  const access = kind === 'SHARED' ? cleanAccess(db, body.access) : [];
  if (body.check !== false) await probe({ ...s, pass: s.password || unseal(db, before.secret) });
  const secret = s.password ? seal(db, s.password) : before.secret;
  const t = now();
  let accountId = before?.id;
  db.tx(() => {
    if (before) {
      db.prepare(`UPDATE mail_accounts SET label=?, email=?, from_name=?, imap_host=?, imap_port=?, imap_tls=?, smtp_host=?, smtp_port=?, smtp_tls=?, username=?, secret=?, signature=?,
        save_sent=?, last_ok_at=?, last_error=NULL, updated_at=? WHERE id=?`)
        .run(s.label, s.email, s.from_name, s.imap_host, s.imap_port, s.imap_tls, s.smtp_host, s.smtp_port, s.smtp_tls, s.username, secret, s.signature, s.save_sent, t, t, before.id);
    } else {
      accountId = db.prepare(`INSERT INTO mail_accounts (kind, owner_user_id, label, email, from_name, imap_host, imap_port, imap_tls, smtp_host, smtp_port, smtp_tls, username, secret,
        signature, save_sent, last_ok_at, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(kind, kind === 'PERSONAL' ? user.id : null, s.label, s.email, s.from_name, s.imap_host, s.imap_port, s.imap_tls, s.smtp_host, s.smtp_port, s.smtp_tls, s.username, secret,
          s.signature, s.save_sent, t, user.id, t, t).lastInsertRowid;
      accountId = Number(accountId);
    }
    if (kind === 'SHARED') {
      db.prepare('DELETE FROM mail_access WHERE account_id=?').run(accountId);
      const ins = db.prepare('INSERT INTO mail_access (account_id, user_id, role) VALUES (?,?,?)');
      for (const x of access) ins.run(accountId, x.user_id, x.role);
    }
    audit(db, user, before ? 'MAILBOX_CHANGED' : 'MAILBOX_ADDED', 'mail_account', accountId,
      `${kind === 'SHARED' ? 'Shared' : 'Personal'} mailbox ${s.email} ${before ? 'changed' : 'added'}${s.password && before ? ' (new password)' : ''}`);
  });
  return publicAccount(db, db.prepare('SELECT * FROM mail_accounts WHERE id=?').get(accountId), kind === 'SHARED');
}

/** Disconnects a mailbox. The mail stays on the mail host; only the connection is removed (the row is kept, switched off). */
function removeAccount(db, user, id) {
  const a = accountFor(db, user, id, { manage: true });
  db.prepare("UPDATE mail_accounts SET active=0, secret='', updated_at=? WHERE id=?").run(now(), a.id);
  audit(db, user, 'MAILBOX_REMOVED', 'mail_account', a.id, `${a.kind === 'SHARED' ? 'Shared' : 'Personal'} mailbox ${a.email} disconnected`);
  return { ok: true };
}

// ───────────────────────── talking to the mail host ─────────────────────────
// Kept replaceable so the tests can use a pretend mail host.
const drivers = {
  imap: (cfg) => { const { ImapFlow } = require('imapflow'); return new ImapFlow(cfg); },
  smtp: (cfg) => require('nodemailer').createTransport(cfg),
  lookup: (name) => require('node:dns/promises').lookup(name, { all: true }),
};
// A mail server is always on the internet: a name that leads to this server or a private network is refused.
const PRIVATE_NETS = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) PRIVATE_NETS.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96]]) PRIVATE_NETS.addSubnet(a, n, 'ipv6');
const isPrivate = (ip) => { const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip); return v4 ? PRIVATE_NETS.check(v4[1], 'ipv4') : PRIVATE_NETS.check(ip, net.isIPv6(ip) ? 'ipv6' : 'ipv4'); };
async function publicHost(name, what) {
  let found;
  try { found = await drivers.lookup(name); } catch (e) { throw hostError(e, what); }
  if (!found.length || found.some((x) => isPrivate(x.address))) throw new AppError(400, `${what}: the server name was not found`);
}

const imapCfg = (a, pass) => ({ host: a.imap_host, port: a.imap_port, secure: a.imap_port === 993 ? true : false, doSTARTTLS: a.imap_port === 143 && !!a.imap_tls ? true : undefined,
  auth: { user: a.username, pass }, logger: false, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 45000, disableAutoIdle: true });
const smtpCfg = (a, pass) => ({ host: a.smtp_host, port: a.smtp_port, secure: a.smtp_port === 465, requireTLS: a.smtp_port !== 465 && !!a.smtp_tls,
  auth: { user: a.username, pass }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 45000 });

const hostError = (e, what) => {
  const m = String(e && (e.responseText || e.response || e.message) || '');
  if (e && (e.authenticationFailed || /auth|login|credential|password|535|534/i.test(m))) return new AppError(400, `${what}: the mail host refused the user name or password`);
  if (e && /ENOTFOUND|EAI_AGAIN/.test(e.code || m)) return new AppError(400, `${what}: the server name was not found`);
  if (e && /ETIMEDOUT|ECONNREFUSED|ECONNRESET|timeout/i.test((e.code || '') + m)) return new AppError(400, `${what}: the server did not answer. Check the server name and port`);
  return new AppError(400, `${what}: ${m.slice(0, 200) || 'the mail host gave an error'}`);
};

async function probe(s) {
  await publicHost(s.imap_host, 'Incoming mail (IMAP)');
  await publicHost(s.smtp_host, 'Outgoing mail (SMTP)');
  const c = drivers.imap(imapCfg(s, s.pass));
  try { await c.connect(); } catch (e) { throw hostError(e, 'Incoming mail (IMAP)'); }
  try { await c.logout(); } catch { /* already closed */ }
  const t = drivers.smtp(smtpCfg(s, s.pass));
  try { await t.verify(); } catch (e) { throw hostError(e, 'Outgoing mail (SMTP)'); } finally { try { t.close(); } catch { /* closed */ } }
}

async function withImap(db, a, fn) {
  const c = drivers.imap(imapCfg(a, unseal(db, a.secret)));
  try { await publicHost(a.imap_host, 'Could not open the mailbox'); await c.connect(); } catch (e) {
    const err = e instanceof AppError ? e : hostError(e, 'Could not open the mailbox');
    db.prepare('UPDATE mail_accounts SET last_error=? WHERE id=?').run(err.message.slice(0, 300), a.id);
    throw err;
  }
  try { return await fn(c); } finally { try { await c.logout(); } catch { /* already closed */ } }
}
async function inFolder(c, folder, fn) {
  let lock;
  try { lock = await c.getMailboxLock(folder); } catch { throw notFound('Folder not found'); }
  try { return await fn(); } finally { lock.release(); }
}

// ───────────────────────── folders and messages ─────────────────────────
const SPECIAL = { '\\Inbox': 'inbox', '\\Sent': 'sent', '\\Drafts': 'drafts', '\\Trash': 'trash', '\\Junk': 'junk', '\\Archive': 'archive', '\\Flagged': 'flagged', '\\All': 'all' };
const ORDER = ['inbox', 'drafts', 'sent', 'archive', 'junk', 'trash'];
const BY_NAME = { inbox: /^inbox$/i, sent: /^(sent|sent items|sent mail|sent messages|inbox\.sent)$/i, drafts: /^(drafts?|inbox\.drafts)$/i, trash: /^(trash|deleted|deleted items|deleted messages|bin|inbox\.trash)$/i, junk: /^(junk|spam|junk e-?mail|inbox\.(junk|spam))$/i, archive: /^(archive|inbox\.archive)$/i };
function special(f) {
  if (f.specialUse && SPECIAL[f.specialUse]) return SPECIAL[f.specialUse];
  for (const [k, re] of Object.entries(BY_NAME)) if (re.test(f.path)) return k;
  return null;
}
async function listFolders(c) {
  const list = await c.list({ statusQuery: { unseen: true, messages: true } });
  const out = list.filter((f) => !(f.flags && (f.flags.has('\\Noselect') || f.flags.has('\\NonExistent'))))
    .map((f) => ({ path: f.path, name: f.name, special: special(f), unseen: f.status?.unseen ?? 0, total: f.status?.messages ?? null }));
  const rank = (f) => (f.special && ORDER.includes(f.special) ? ORDER.indexOf(f.special) : 50);
  return out.sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path));
}
const folderOf = (folders, kind, fallback) => (folders.find((f) => f.special === kind) || {}).path || fallback;

const addr = (list) => (list || []).map((x) => ({ name: x.name || '', address: x.address || '' }));
function hasAttachment(node) {
  if (!node) return false;
  if (node.disposition === 'attachment') return true;
  return (node.childNodes || []).some(hasAttachment);
}
const PAGE = 40;
async function listMessages(db, user, id, query) {
  const a = accountFor(db, user, id);
  const page = Math.max(1, Math.min(500, Number(query.page) || 1));
  const search = String(query.search || '').trim().slice(0, 100);
  return withImap(db, a, async (c) => {
    const folders = await listFolders(c);
    const folder = query.folder && folders.some((f) => f.path === query.folder) ? query.folder : folderOf(folders, 'inbox', 'INBOX');
    const out = await inFolder(c, folder, async () => {
      let uids;
      if (search) uids = await c.search({ or: [{ subject: search }, { from: search }, { to: search }, { body: search }] }, { uid: true });
      else if (query.unread === '1') uids = await c.search({ seen: false }, { uid: true });
      else uids = await c.search({ all: true }, { uid: true });
      uids = (uids || []).sort((x, y) => y - x);
      const slice = uids.slice((page - 1) * PAGE, page * PAGE);
      const rows = [];
      if (slice.length) {
        for await (const m of c.fetch(slice.join(','), { uid: true, envelope: true, flags: true, internalDate: true, size: true, bodyStructure: true }, { uid: true })) {
          const e = m.envelope || {};
          rows.push({ uid: m.uid, subject: e.subject || '', from: addr(e.from), to: addr(e.to), date: (e.date || m.internalDate || null) && new Date(e.date || m.internalDate).toISOString(),
            seen: m.flags ? m.flags.has('\\Seen') : true, flagged: m.flags ? m.flags.has('\\Flagged') : false, answered: m.flags ? m.flags.has('\\Answered') : false,
            attachment: hasAttachment(m.bodyStructure), size: m.size || 0 });
        }
      }
      rows.sort((x, y) => y.uid - x.uid);
      return { messages: rows, total: uids.length };
    });
    db.prepare('UPDATE mail_accounts SET last_ok_at=?, last_error=NULL WHERE id=?').run(now(), a.id);
    return { folder, folders, page, page_size: PAGE, ...out };
  });
}

// What is shown of a message: scripts never run (the screen shows it in a sandbox), and pictures sent inside
// the message are turned into data: addresses so they show without asking the mail host again.
function cleanHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<(script|iframe|object|embed|form|meta|base|link)\b[^>]*>/gi, '')
    .replace(/[\s/"']on\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, ' ')
    .replace(/(href|src)\s*=\s*(["']?)\s*javascript:[^"'\s>]*/gi, '$1=$2#');
}
async function parse(source) {
  const { simpleParser } = require('mailparser');
  return simpleParser(source, { skipTextToHtml: false, skipImageLinks: true });
}
const MAX_SOURCE = 30 * 1024 * 1024;
async function fetchParsed(c, uid) {
  const m = await c.fetchOne(String(uid), { uid: true, source: { maxLength: MAX_SOURCE }, flags: true, size: true }, { uid: true });
  if (!m || !m.source) throw notFound('Message not found');
  return { m, p: await parse(m.source) };
}
const addrText = (v) => (!v ? [] : (Array.isArray(v) ? v : [v]).flatMap((x) => addr(x.value)));
async function getMessage(db, user, id, query) {
  const a = accountFor(db, user, id);
  const uid = Number(query.uid);
  if (!Number.isInteger(uid) || uid <= 0) throw bad('Message not found');
  return withImap(db, a, (c) => inFolder(c, String(query.folder || 'INBOX'), async () => {
    const { m, p } = await fetchParsed(c, uid);
    if (m.flags && !m.flags.has('\\Seen') && query.peek !== '1') { try { await c.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true }); } catch { /* read-only folder */ } }
    let html = p.html || null;
    const files = [];
    (p.attachments || []).forEach((x, i) => {
      if (x.contentId && x.related && html && x.size < 2e6) {
        const cid = String(x.contentId).replace(/^<|>$/g, '');
        html = html.split(`cid:${cid}`).join(`data:${x.contentType};base64,${x.content.toString('base64')}`);
      } else files.push({ index: i, name: x.filename || `attachment-${i + 1}`, type: x.contentType, size: x.size });
    });
    const refs = Array.isArray(p.references) ? p.references : p.references ? [p.references] : [];
    return { uid, folder: String(query.folder || 'INBOX'), subject: p.subject || '', date: p.date ? p.date.toISOString() : null,
      from: addrText(p.from), to: addrText(p.to), cc: addrText(p.cc), bcc: addrText(p.bcc), reply_to: addrText(p.replyTo),
      html: html ? cleanHtml(html) : null, text: p.text || '', attachments: files,
      message_id: p.messageId || null, references: refs, flagged: !!(m.flags && m.flags.has('\\Flagged')), draft: !!(m.flags && m.flags.has('\\Draft')) };
  }));
}
async function getAttachment(db, user, id, query) {
  const a = accountFor(db, user, id);
  return withImap(db, a, (c) => inFolder(c, String(query.folder || 'INBOX'), async () => {
    const { p } = await fetchParsed(c, Number(query.uid));
    const x = (p.attachments || [])[Number(query.index)];
    if (!x) throw notFound('Attachment not found');
    return { download: x.content, mime: x.contentType || 'application/octet-stream', name: (x.filename || 'attachment').replace(/[\r\n"]/g, '') };
  }));
}

async function setFlags(db, user, id, body) {
  const a = accountFor(db, user, id);
  const uids = (Array.isArray(body.uids) ? body.uids : [body.uid]).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
  if (!uids.length) throw bad('Choose a message');
  const add = [], remove = [];
  if (body.seen === true) add.push('\\Seen'); if (body.seen === false) remove.push('\\Seen');
  if (body.flagged === true) add.push('\\Flagged'); if (body.flagged === false) remove.push('\\Flagged');
  return withImap(db, a, (c) => inFolder(c, String(body.folder || 'INBOX'), async () => {
    if (add.length) await c.messageFlagsAdd(uids.join(','), add, { uid: true });
    if (remove.length) await c.messageFlagsRemove(uids.join(','), remove, { uid: true });
    return { ok: true };
  }));
}
/** Moves messages to another folder; "delete" moves them to Trash, and from Trash deletes them for good. */
async function moveMessages(db, user, id, body) {
  const a = accountFor(db, user, id);
  const uids = (Array.isArray(body.uids) ? body.uids : [body.uid]).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
  if (!uids.length) throw bad('Choose a message');
  const from = String(body.folder || 'INBOX');
  return withImap(db, a, async (c) => {
    const folders = await listFolders(c);
    let to = body.to ? String(body.to) : null;
    const trash = folderOf(folders, 'trash', null);
    if (body.delete) to = from === trash || !trash ? null : trash;
    if (to && !folders.some((f) => f.path === to)) throw notFound('Folder not found');
    return inFolder(c, from, async () => {
      if (to) await c.messageMove(uids.join(','), to, { uid: true });
      else await c.messageDelete(uids.join(','), { uid: true });
      return { ok: true, moved_to: to, deleted: !to };
    });
  });
}

// ───────────────────────── writing ─────────────────────────
// Splits on , ; and new lines, but not inside a quoted name ("Smith, John" <john@example.com>) or <…>.
function splitAddresses(v) {
  const out = []; let cur = '', q = false, angle = false;
  for (const ch of String(v || '')) {
    if (ch === '"' && !angle) q = !q;
    else if (ch === '<' && !q) angle = true;
    else if (ch === '>' && !q) angle = false;
    if (!q && !angle && /[,;\n]/.test(ch)) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}
function parseAddresses(v, field) {
  const parts = (Array.isArray(v) ? v : splitAddresses(v)).map((s) => String(s).trim()).filter(Boolean);
  if (parts.length > 100) throw bad(`${field}: at most 100 addresses`);
  return parts.map((s) => {
    const m = s.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
    const address = (m ? m[2] : s).trim(), name = m ? m[1].trim() : '';
    if (!EMAIL_RE.test(address)) throw bad(`${field}: "${s.slice(0, 80)}" is not an email address`);
    return { name, address };
  });
}
const MAX_FILES = 3 * 1024 * 1024; // the hosted system takes at most about 4.5 MB in one request
function cleanFiles(list) {
  if (!Array.isArray(list)) return [];
  let total = 0;
  return list.slice(0, 20).map((f) => {
    const content = Buffer.from(String(f.data || '').replace(/^data:[^,]*,/, ''), 'base64');
    total += content.length;
    if (total > MAX_FILES) throw bad('Attachments are too large: at most 3 MB in one email');
    return { filename: str(f.name, 'File name', 200, true).replace(/[\r\n"\\/]/g, '_'), contentType: str(f.type, 'File type', 100) || 'application/octet-stream', content };
  });
}
const toText = (html) => String(html || '').replace(/<(br|\/p|\/div|\/li|\/h\d)\b[^>]*>/gi, '\n').replace(/<li\b[^>]*>/gi, '• ').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim();
function compose(a, body, { draft = false } = {}) {
  const to = parseAddresses(body.to, 'To'), cc = parseAddresses(body.cc, 'Cc'), bcc = parseAddresses(body.bcc, 'Bcc');
  if (!draft && !to.length && !cc.length && !bcc.length) throw bad('Add at least one recipient');
  const subject = String(body.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 300);
  const html = String(body.html || '');
  if (html.length > 2e6) throw bad('The message is too long');
  const msg = {
    from: { name: a.from_name || '', address: a.email }, to, cc, bcc, subject,
    html: `<div dir="auto">${html}</div>`, text: toText(html), attachments: cleanFiles(body.attachments),
    messageId: `<${crypto.randomUUID()}@${a.email.split('@')[1]}>`, date: new Date(),
  };
  const ref = (v) => (typeof v === 'string' && /^<[^<>\s]{1,500}>$/.test(v) ? v : null);
  if (ref(body.in_reply_to)) {
    msg.inReplyTo = body.in_reply_to;
    msg.references = [...(Array.isArray(body.references) ? body.references.filter(ref).slice(-20) : []), body.in_reply_to];
  }
  return msg;
}
async function raw(msg, { keepBcc = false } = {}) {
  const MailComposer = require('nodemailer/lib/mail-composer');
  const mail = new MailComposer({ ...msg, ...(keepBcc ? {} : { bcc: undefined }) }).compile();
  if (keepBcc) mail.keepBcc = true;
  return mail.build();
}

// Forwarding takes the attachments of the original email along, and a draft opened again keeps the attachments
// the writer did not remove (both read again from the mail host, not sent by the screen).
async function carried(db, a, folder, uid, keep, msg) {
  const files = await withImap(db, a, async (c) => {
    const path = folder || folderOf(await listFolders(c), 'drafts', 'Drafts');
    return inFolder(c, String(path), async () => (await fetchParsed(c, Number(uid))).p.attachments || []);
  });
  let total = 0;
  files.forEach((x, i) => {
    if (x.related && x.contentId) return;
    if (keep && !keep.includes(i)) return;
    total += x.size || x.content.length;
    if (total > 20 * 1024 * 1024) throw bad('The attachments of the original email are too large to forward (more than 20 MB)');
    msg.attachments.push({ filename: x.filename || 'attachment', contentType: x.contentType, content: x.content });
  });
}
async function forwarded(db, a, body, msg) {
  if (body.forward_uid && body.forward_folder) await carried(db, a, String(body.forward_folder), body.forward_uid, null, msg);
  if (body.draft_uid && Array.isArray(body.draft_keep) && body.draft_keep.length) {
    await carried(db, a, null, body.draft_uid, body.draft_keep.map(Number).filter(Number.isInteger), msg);
  }
}

async function send(db, user, id, body) {
  const a = accountFor(db, user, id);
  const msg = compose(a, body);
  await forwarded(db, a, body, msg);
  const pass = unseal(db, a.secret);
  await publicHost(a.smtp_host, 'The email was not sent');
  const t = drivers.smtp(smtpCfg(a, pass));
  try { await t.sendMail(msg); } catch (e) { throw hostError(e, 'The email was not sent'); } finally { try { t.close(); } catch { /* closed */ } }
  // After sending: a copy in Sent, the replied-to message marked as answered, and the draft it came from removed.
  // Each is best effort; the email has already gone.
  const after = { saved: false };
  try {
    await withImap(db, a, async (c) => {
      const folders = await listFolders(c);
      if (a.save_sent) { await c.append(folderOf(folders, 'sent', 'Sent'), await raw(msg, { keepBcc: true }), ['\\Seen']); after.saved = true; }
      if (body.reply_uid && body.reply_folder) await inFolder(c, String(body.reply_folder), () => c.messageFlagsAdd(String(Number(body.reply_uid)), ['\\Answered'], { uid: true }));
      if (body.draft_uid) await inFolder(c, folderOf(folders, 'drafts', 'Drafts'), () => c.messageDelete(String(Number(body.draft_uid)), { uid: true }));
    });
  } catch (e) { console.error('Email sent; tidying up the mailbox failed:', e.message); }
  return { ok: true, message_id: msg.messageId, ...after };
}
/** An email the ERP writes itself (a scheduled report as html, a payment reminder as plain text), from a shared mailbox the administrator chose. No copy in Sent. */
async function sendSystem(db, accountId, { to, subject, html, text, files }) {
  const a = db.prepare("SELECT * FROM mail_accounts WHERE id=? AND kind='SHARED' AND active=1").get(accountId);
  if (!a) throw bad('The mailbox reports are sent from was removed. Choose another one');
  const rcpts = parseAddresses(to, 'To');
  if (!rcpts.length) throw bad('Add at least one recipient');
  const pass = unseal(db, a.secret);
  await publicHost(a.smtp_host, 'The email was not sent');
  const t = drivers.smtp({ ...smtpCfg(a, pass), connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 20000 });
  try {
    await t.sendMail({ from: { name: a.from_name || a.label, address: a.email }, to: rcpts, subject: String(subject).replace(/[\r\n]+/g, ' ').slice(0, 300), ...(html ? { html } : {}), text: html ? toText(html) : String(text || ''), attachments: files,
      messageId: `<${crypto.randomUUID()}@${a.email.split('@')[1]}>`, date: new Date() });
  } catch (e) { throw hostError(e, 'The email was not sent'); } finally { try { t.close(); } catch { /* closed */ } }
}
/** Saves the email being written in the Drafts folder (replacing the previous copy of the same draft). */
async function saveDraft(db, user, id, body) {
  const a = accountFor(db, user, id);
  const msg = compose(a, body, { draft: true });
  await forwarded(db, a, body, msg);
  return withImap(db, a, async (c) => {
    const folders = await listFolders(c);
    const drafts = folderOf(folders, 'drafts', 'Drafts');
    const r = await c.append(drafts, await raw(msg, { keepBcc: true }), ['\\Draft', '\\Seen']);
    if (body.draft_uid) { try { await inFolder(c, drafts, () => c.messageDelete(String(Number(body.draft_uid)), { uid: true })); } catch { /* already gone */ } }
    return { ok: true, folder: drafts, uid: r && r.uid ? r.uid : null };
  });
}

module.exports = { myAccounts, sharedAccounts, saveAccount, testSettings, removeAccount, listMessages, getMessage, getAttachment, setFlags, moveMessages, send, sendSystem, saveDraft,
  internal: { drivers, seal, unseal, cleanHtml, parseAddresses, compose, toText, EMAIL_RE } };
