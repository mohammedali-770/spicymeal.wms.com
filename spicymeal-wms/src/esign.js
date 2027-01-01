'use strict';
// E-signatures: anyone who signs in can upload a document (a PDF or a picture), draw their signature on it, and ask
// others to sign it too. The uploaded file is never changed. Each signature is kept as its own picture with the page
// and the place it sits (fractions of the page), who drew it, when, and from which address, so the signed copy can be
// drawn again at any time and every signature can be traced. Tables in src/signschema.js.
const crypto = require('node:crypto');
const fs = require('node:fs');
const S = require('./services');
const N = require('./notify');
const { putFile, readFile, removeFile } = require('./filestore');
const { AppError, bad, notFound, conflict, id, audit, now } = S;

const MAX_DOC = 3 * 1024 * 1024;         // the file itself; as JSON it is a third bigger, still under Vercel's 4.5 MB request limit
const MAX_SIGNATURE = 300 * 1024;        // one drawn signature (PNG)
const MAX_STAMP = 1024 * 1024;           // a company stamp (PNG with a see-through background)
const MAX_STAMP_USERS = 50;
const MAX_MARKS = 20;                    // signatures and stamps saved in one go
const MAX_PARTIES = 20;

const PDF_HEAD = Buffer.from('%PDF');
const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const isPng = (b) => b.length > 8 && b.subarray(0, 8).equals(PNG_HEAD);
const isPdf = (b) => b.length > 4 && b.subarray(0, 4).equals(PDF_HEAD);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const fromDataUrl = (s) => Buffer.from(String(s || '').replace(/^data:[^,]*,/, ''), 'base64');
const text = (v, what, max, required = false) => {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (required && !t) throw bad(`${what} is required`);
  if (t.length > max) throw bad(`${what} is too long`);
  return t || null;
};
// The administrator is not a reader of other people's documents: a contract or letter uploaded for signing is between the
// people on it (28 Dec 2026 audit, PA-12; the read-only General Manager login is an ADMIN too). The administrator keeps
// one power over a document it is not on: cancelling it by its id, with a reason, when someone asks.
const isAdmin = (u) => u.role === 'ADMIN' && !u.look_only;

function docRow(db, did) {
  const d = db.prepare(`SELECT d.*, u.name AS created_by_name FROM sign_docs d JOIN users u ON u.id=d.created_by WHERE d.id=?`).get(did);
  if (!d) throw notFound('Not found');
  return d;
}
const partyOf = (db, did, uid) => db.prepare('SELECT * FROM sign_parties WHERE doc_id=? AND user_id=?').get(did, uid);
// Who may open a document: the person who uploaded it and everyone asked to sign it. Nobody else, the administrator included.
function canSee(db, user, d) { return d.created_by === user.id || !!partyOf(db, d.id, user.id); }
// Who may add a signature: while the document is open, the uploader and everyone asked to sign who has not declined.
function canSign(db, user, d) {
  if (d.status !== 'OPEN') return false;
  if (d.created_by === user.id) return true;
  const p = partyOf(db, d.id, user.id);
  return !!p && !p.declined_at;
}
const canManage = (user, d) => d.created_by === user.id || isAdmin(user);
function seen(db, user, didRaw) {
  const d = docRow(db, id(didRaw, 'document'));
  if (!canSee(db, user, d)) throw notFound('Not found');
  return d;
}
const link = (did) => `#/sign/${did}`;

// ───── upload ─────
function upload(db, user, body) {
  const buf = fromDataUrl(body.data);
  if (!buf.length) throw bad('Choose a file');
  const mime = isPdf(buf) ? 'application/pdf' : isJpeg(buf) ? 'image/jpeg' : isPng(buf) ? 'image/png' : null;
  if (!mime) throw bad('The file must be a PDF or a picture (JPEG or PNG)');
  if (buf.length > MAX_DOC) throw new AppError(413, 'The file is too large (at most 3 MB)');
  const title = text(body.title, 'Title', 160, true);
  const note = text(body.note, 'Note', 500);
  const ext = mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : 'jpg';
  const name = `sign-doc-${crypto.randomBytes(10).toString('hex')}.${ext}`;
  return db.tx(() => {
    putFile(db, name, buf);
    const did = Number(db.prepare('INSERT INTO sign_docs (title, file_name, mime, size, sha256, pages, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(title, name, mime, buf.length, sha(buf), mime === 'application/pdf' ? null : 1, note, user.id, now()).lastInsertRowid);
    audit(db, user, 'SIGN_UPLOAD', 'sign_doc', did, `Document "${title}" uploaded for signing (${(buf.length / 1024).toFixed(0)} KB)`);
    return { id: did };
  });
}

// ───── reading ─────
function list(db, user) {
  const rows = db.prepare(`SELECT d.id, d.title, d.mime, d.pages, d.status, d.created_by, d.created_at, d.done_at, u.name AS created_by_name,
      (SELECT COUNT(*) FROM sign_parties p WHERE p.doc_id=d.id) AS parties,
      (SELECT COUNT(*) FROM sign_parties p WHERE p.doc_id=d.id AND p.signed_at IS NOT NULL) AS signed,
      (SELECT COUNT(*) FROM sign_marks m WHERE m.doc_id=d.id) AS marks,
      me.signed_at AS my_signed_at, me.declined_at AS my_declined_at, me.id AS my_party
    FROM sign_docs d JOIN users u ON u.id=d.created_by LEFT JOIN sign_parties me ON me.doc_id=d.id AND me.user_id=?
    WHERE d.created_by=? OR me.id IS NOT NULL ORDER BY d.id DESC`).all(user.id, user.id)
    .map((r) => ({ ...r, parties: Number(r.parties), signed: Number(r.signed), marks: Number(r.marks), mine: r.created_by === user.id,
      to_sign: r.status === 'OPEN' && !!r.my_party && !r.my_signed_at && !r.my_declined_at }));
  return { docs: rows, to_sign: rows.filter((r) => r.to_sign).length, open: rows.filter((r) => r.status === 'OPEN').length, done: rows.filter((r) => r.status === 'DONE').length,
    has_signature: !!db.prepare('SELECT 1 FROM sign_saved WHERE user_id=?').get(user.id), stamps: usableStamps(db, user).length, keeps_stamps: isAdmin(user) };
}
function get(db, user, didRaw) {
  const d = seen(db, user, didRaw);
  const parties = db.prepare('SELECT p.*, u.name, u.role FROM sign_parties p JOIN users u ON u.id=p.user_id WHERE p.doc_id=? ORDER BY p.id').all(d.id);
  const marks = db.prepare('SELECT m.id, m.user_id, u.name, m.kind, m.page, m.x, m.y, m.w, m.h, m.text, m.sha256, m.signed_at, m.ip, m.stamp_id, s.name AS stamp_name FROM sign_marks m JOIN users u ON u.id=m.user_id LEFT JOIN sign_stamps s ON s.id=m.stamp_id WHERE m.doc_id=? ORDER BY m.id').all(d.id);
  const { file_name, ...doc } = d;
  return { ...doc, parties, marks, can_sign: canSign(db, user, d), can_manage: canManage(user, d) && d.status === 'OPEN', mine: d.created_by === user.id,
    my_party: parties.find((p) => p.user_id === user.id) || null, has_signature: !!db.prepare('SELECT 1 FROM sign_saved WHERE user_id=?').get(user.id),
    stamps: usableStamps(db, user) };
}
function file(db, user, didRaw) {
  const d = seen(db, user, didRaw);
  const f = readFile(db, d.file_name);
  if (!f) throw notFound('Not found');
  return { ...f, mime: d.mime, keep: true };
}
function markImage(db, user, midRaw) {
  const m = db.prepare('SELECT * FROM sign_marks WHERE id=?').get(id(midRaw, 'signature'));
  if (!m || !m.image_name) throw notFound('Not found');
  seen(db, user, m.doc_id);
  const f = readFile(db, m.image_name);
  if (!f) throw notFound('Not found');
  return { ...f, mime: 'image/png', keep: true };
}
// The browser counts the pages of a PDF the first time it opens one.
function setPages(db, user, didRaw, body) {
  const d = seen(db, user, didRaw);
  const n = Number(body.pages);
  if (!Number.isInteger(n) || n < 1 || n > 500) throw bad('Invalid page count');
  if (d.pages == null) db.prepare('UPDATE sign_docs SET pages=? WHERE id=? AND pages IS NULL').run(n, d.id);
  return { ok: true };
}

// ───── signing ─────
const frac = (v, what, lo, hi) => { const n = Number(v); if (!Number.isFinite(n) || n < lo || n > hi) throw bad(`Invalid ${what}`); return n; };
function signatureBytes(data) {
  const buf = fromDataUrl(data);
  if (!isPng(buf)) throw bad('The signature must be a PNG picture');
  if (buf.length > MAX_SIGNATURE) throw new AppError(413, 'The signature picture is too large');
  return buf;
}
// Places one or more signatures (and date stamps) on the document. Each becomes a permanent record.
function sign(db, user, didRaw, body, meta = {}) {
  const d = docRow(db, id(didRaw, 'document'));
  if (!canSee(db, user, d)) throw notFound('Not found');
  if (d.status !== 'OPEN') throw conflict(d.status === 'DONE' ? 'This document is finished; nothing more can be added' : 'This document was cancelled');
  if (partyOf(db, d.id, user.id)?.declined_at) throw conflict('You declined this document');
  if (!canSign(db, user, d)) throw new AppError(403, 'You were not asked to sign this document');
  const marks = Array.isArray(body.marks) ? body.marks : [];
  if (!marks.length) throw bad('Place a signature first');
  if (marks.length > MAX_MARKS) throw bad(`At most ${MAX_MARKS} signatures at once`);
  const prepared = marks.map((m) => {
    if (!m || typeof m !== 'object') throw bad('Invalid signature');
    const kind = m.kind === 'TEXT' ? 'TEXT' : 'SIGNATURE';
    const page = Number(m.page);
    if (!Number.isInteger(page) || page < 1 || (d.pages && page > d.pages)) throw bad('Invalid page');
    const x = frac(m.x, 'position', 0, 0.999), y = frac(m.y, 'position', 0, 0.999), w = frac(m.w, 'size', 0.005, 1), h = frac(m.h, 'size', 0.005, 1);
    if (x + w > 1.001 || y + h > 1.001) throw bad('The signature must sit inside the page');
    if (kind === 'TEXT') { const t = text(m.text, 'Text', 80, true); return { kind, page, x, y, w, h, text: t, hash: sha(Buffer.from(t)) }; }
    if (m.stamp_id != null) {                                       // the company stamp: its picture is copied onto the document
      const st = stampFor(db, user, m.stamp_id);
      const f = readFile(db, st.image_name);
      const buf = f ? (f.data ? Buffer.from(f.data) : fs.readFileSync(f.file)) : null;
      if (!buf) throw notFound('The stamp picture is missing');
      return { kind, page, x, y, w, h, buf, hash: sha(buf), stamp_id: st.id };
    }
    const buf = signatureBytes(m.image);
    return { kind, page, x, y, w, h, buf, hash: sha(buf) };
  });
  const ip = text(meta.ip, 'Address', 64), agent = text(meta.agent, 'Browser', 200);
  return db.tx(() => {
    const t = now();
    const ins = db.prepare('INSERT INTO sign_marks (doc_id, user_id, kind, page, x, y, w, h, image_name, text, sha256, signed_at, ip, agent, stamp_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
    for (const m of prepared) {
      let image = null;
      if (m.buf) { image = `sign-mark-${d.id}-${crypto.randomBytes(8).toString('hex')}.png`; putFile(db, image, m.buf); }
      ins.run(d.id, user.id, m.kind, m.page, m.x, m.y, m.w, m.h, image, m.text || null, m.hash, t, ip, agent, m.stamp_id || null);
    }
    const p = partyOf(db, d.id, user.id);
    if (p && !p.signed_at) db.prepare('UPDATE sign_parties SET signed_at=? WHERE id=?').run(t, p.id);
    const n = prepared.filter((m) => m.kind === 'SIGNATURE' && !m.stamp_id).length, ns = prepared.filter((m) => m.stamp_id).length;
    const what = [n ? `${n} signature${n > 1 ? 's' : ''}` : '', ns ? `${ns} company stamp${ns > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ') || 'A stamp';
    audit(db, user, 'SIGN', 'sign_doc', d.id, `${what} placed on "${d.title}"${ip ? ` from ${ip}` : ''}`);
    if (d.created_by !== user.id) {
      const left = db.prepare('SELECT COUNT(*) n FROM sign_parties WHERE doc_id=? AND signed_at IS NULL AND declined_at IS NULL').get(d.id).n;
      N.notify(db, [d.created_by], { kind: 'SIGN', title: `${user.name} signed "${d.title}"`, body: left ? `${left} still to sign` : 'Everyone asked has signed. Open it to mark it finished.', link: link(d.id) }, user);
    }
    return get(db, user, d.id);
  });
}

// The uploader (or the administrator) asks people to sign. Each gets a notification with the link.
function ask(db, user, didRaw, body) {
  const d = docRow(db, id(didRaw, 'document'));
  if (!canSee(db, user, d)) throw notFound('Not found');
  if (!canManage(user, d)) throw new AppError(403, 'Only the person who uploaded the document can ask others to sign');
  if (d.status !== 'OPEN') throw conflict('This document is closed');
  const ids = [...new Set((Array.isArray(body.users) ? body.users : []).map((v) => id(v, 'person')))];
  if (!ids.length) throw bad('Choose who should sign');
  if (ids.length > MAX_PARTIES) throw bad(`At most ${MAX_PARTIES} people`);
  const demo = db.prepare('SELECT demo FROM users WHERE id=?').get(user.id)?.demo ? 1 : 0;
  return db.tx(() => {
    const added = [];
    for (const uid of ids) {
      if (uid === d.created_by) continue;                              // the uploader can always sign
      const u = db.prepare("SELECT id, name FROM users WHERE id=? AND active=1 AND role <> 'SCREEN' AND demo=?").get(uid, demo);
      if (!u) throw bad('This person cannot be reached');
      if (partyOf(db, d.id, uid)) continue;                            // asked already
      db.prepare('INSERT INTO sign_parties (doc_id, user_id, asked_by, asked_at) VALUES (?,?,?,?)').run(d.id, uid, user.id, now());
      added.push(u);
    }
    if (added.length) {
      audit(db, user, 'SIGN_ASK', 'sign_doc', d.id, `Asked to sign "${d.title}": ${added.map((u) => u.name).join(', ')}`);
      N.notify(db, added.map((u) => u.id), { kind: 'SIGN', title: `Please sign: ${d.title}`, body: `${user.name} asks for your signature${d.note ? `. ${d.note}` : ''}`, link: link(d.id) }, user);
    }
    return get(db, user, d.id);
  });
}
// A person asked to sign says no, with the reason. The uploader hears about it.
function decline(db, user, didRaw, body) {
  const d = docRow(db, id(didRaw, 'document'));
  const p = partyOf(db, d.id, user.id);
  if (!p) throw notFound('Not found');
  if (d.status !== 'OPEN') throw conflict('This document is closed');
  if (p.signed_at) throw conflict('You have already signed this document');
  if (p.declined_at) throw conflict('Already declined');
  const reason = text(body.reason, 'Reason', 300, true);
  return db.tx(() => {
    db.prepare('UPDATE sign_parties SET declined_at=?, decline_reason=? WHERE id=?').run(now(), reason, p.id);
    audit(db, user, 'SIGN_DECLINE', 'sign_doc', d.id, `Declined to sign "${d.title}": ${reason}`);
    N.notify(db, [d.created_by], { kind: 'SIGN', title: `${user.name} declined to sign "${d.title}"`, body: reason, link: link(d.id) }, user);
    return get(db, user, d.id);
  });
}
// Finished: the uploader closes the document. No more signatures can be added; everyone asked is told.
function finish(db, user, didRaw) {
  const d = docRow(db, id(didRaw, 'document'));
  if (!canSee(db, user, d)) throw notFound('Not found');
  if (!canManage(user, d)) throw new AppError(403, 'Only the person who uploaded the document can finish it');
  if (d.status !== 'OPEN') throw conflict('This document is closed');
  if (!db.prepare('SELECT 1 FROM sign_marks WHERE doc_id=? LIMIT 1').get(d.id)) throw conflict('Nobody has signed yet');
  return db.tx(() => {
    db.prepare("UPDATE sign_docs SET status='DONE', done_at=?, done_by=? WHERE id=?").run(now(), user.id, d.id);
    audit(db, user, 'SIGN_DONE', 'sign_doc', d.id, `Document "${d.title}" finished`);
    const others = db.prepare('SELECT user_id FROM sign_parties WHERE doc_id=?').all(d.id).map((p) => p.user_id).concat(d.created_by);
    N.notify(db, others, { kind: 'SIGN', title: `Signed and finished: ${d.title}`, body: 'Open it to download the signed copy.', link: link(d.id) }, user);
    return get(db, user, d.id);
  });
}
// Cancelled with a reason: the file and any signatures stay on record, marked cancelled.
function cancel(db, user, didRaw, body) {
  const d = docRow(db, id(didRaw, 'document'));
  if (!canSee(db, user, d) && !isAdmin(user)) throw notFound('Not found');
  if (!canManage(user, d)) throw new AppError(403, 'Only the person who uploaded the document can cancel it');
  if (d.status !== 'OPEN') throw conflict('This document is closed');
  const reason = text(body.reason, 'Reason', 300, true);
  return db.tx(() => {
    db.prepare("UPDATE sign_docs SET status='CANCELLED', cancelled_at=?, cancelled_by=?, cancel_reason=? WHERE id=?").run(now(), user.id, reason, d.id);
    audit(db, user, 'SIGN_CANCEL', 'sign_doc', d.id, `Document "${d.title}" cancelled: ${reason}`);
    const others = db.prepare('SELECT user_id FROM sign_parties WHERE doc_id=?').all(d.id).map((p) => p.user_id);
    N.notify(db, others, { kind: 'SIGN', title: `No longer needs your signature: ${d.title}`, body: reason, link: link(d.id) }, user);
    // an administrator who is not on the document gets the outcome only, never its contents
    return canSee(db, user, d) ? get(db, user, d.id) : { id: d.id, status: 'CANCELLED' };
  });
}

// ───── my saved signature ─────
function savedImage(db, user) {
  const r = db.prepare('SELECT image_name FROM sign_saved WHERE user_id=?').get(user.id);
  const f = r && readFile(db, r.image_name);
  if (!f) throw notFound('Not found');
  return { ...f, mime: 'image/png' };
}
function saveSignature(db, user, body) {
  const buf = signatureBytes(body.image);
  const name = `sign-saved-${user.id}-${crypto.randomBytes(8).toString('hex')}.png`;
  db.tx(() => {
    putFile(db, name, buf);
    const old = db.prepare('SELECT image_name FROM sign_saved WHERE user_id=?').get(user.id)?.image_name;
    db.prepare('INSERT INTO sign_saved (user_id, image_name, updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET image_name=excluded.image_name, updated_at=excluded.updated_at').run(user.id, name, now());
    if (old) removeFile(db, old); // the pictures placed on documents are separate copies, so nothing signed is touched
  });
  return { ok: true };
}
function removeSignature(db, user) {
  const old = db.prepare('SELECT image_name FROM sign_saved WHERE user_id=?').get(user.id)?.image_name;
  if (!old) throw notFound('Not found');
  db.tx(() => { db.prepare('DELETE FROM sign_saved WHERE user_id=?').run(user.id); removeFile(db, old); });
  return { ok: true };
}

// ───── the company's stamps (kept by the administrator; placed by the people allowed) ─────
const stampRow = (db, sid) => db.prepare('SELECT * FROM sign_stamps WHERE id=?').get(sid);
const mayStamp = (db, user, st) => isAdmin(user) || !!db.prepare('SELECT 1 FROM sign_stamp_users WHERE stamp_id=? AND user_id=?').get(st.id, user.id);
// The stamps this person may place: the administrator all of them, others the ones they were given.
function usableStamps(db, user) {
  return db.prepare(`SELECT s.id, s.name FROM sign_stamps s WHERE s.active=1 ${isAdmin(user) ? '' : 'AND EXISTS (SELECT 1 FROM sign_stamp_users u WHERE u.stamp_id=s.id AND u.user_id=?)'} ORDER BY s.id`)
    .all(...(isAdmin(user) ? [] : [user.id]));
}
function stampFor(db, user, sidRaw) {
  const st = stampRow(db, id(sidRaw, 'stamp'));
  if (!st || !st.active) throw notFound('This stamp is not available');
  if (!mayStamp(db, user, st)) throw new AppError(403, 'You may not use this stamp');
  return st;
}
const stampBytes = (data) => {
  const buf = fromDataUrl(data);
  if (!isPng(buf)) throw bad('The stamp must be a PNG picture with a see-through background');
  if (buf.length > MAX_STAMP) throw new AppError(413, 'The stamp picture is too large (at most 1 MB)');
  return buf;
};
const stampUsers = (db, sid) => db.prepare('SELECT u.id, u.name, u.role FROM sign_stamp_users su JOIN users u ON u.id=su.user_id WHERE su.stamp_id=? ORDER BY u.name').all(sid);
// The list: the administrator sees every active stamp with who may use it; others only the stamps they may place.
function stamps(db, user) {
  if (!isAdmin(user)) return { stamps: usableStamps(db, user), manage: false };
  const rows = db.prepare('SELECT s.id, s.name, s.sha256, s.created_at, u.name AS created_by_name, (SELECT COUNT(*) FROM sign_marks m WHERE m.stamp_id=s.id) AS used FROM sign_stamps s JOIN users u ON u.id=s.created_by WHERE s.active=1 ORDER BY s.id').all();
  return { stamps: rows.map((r) => ({ ...r, used: Number(r.used), users: stampUsers(db, r.id) })), manage: true };
}
function stampImage(db, user, sidRaw) {
  const st = stampFor(db, user, sidRaw);
  const f = readFile(db, st.image_name);
  if (!f) throw notFound('Not found');
  return { ...f, mime: 'image/png', keep: true };
}
const userIds = (db, user, list) => {
  const ids = [...new Set((Array.isArray(list) ? list : []).map((v) => id(v, 'person')))];
  if (ids.length > MAX_STAMP_USERS) throw bad(`At most ${MAX_STAMP_USERS} people`);
  const demo = db.prepare('SELECT demo FROM users WHERE id=?').get(user.id)?.demo ? 1 : 0;
  for (const uid of ids) if (!db.prepare("SELECT 1 FROM users WHERE id=? AND active=1 AND role <> 'SCREEN' AND demo=?").get(uid, demo)) throw bad('This person cannot be reached');
  return ids;
};
function addStamp(db, user, body) {
  if (!isAdmin(user)) throw new AppError(403, 'Only the administrator keeps the company stamps');
  const name = text(body.name, 'Name', 80, true);
  const buf = stampBytes(body.image);
  const ids = userIds(db, user, body.users);
  const image = `sign-stamp-${crypto.randomBytes(8).toString('hex')}.png`;
  return db.tx(() => {
    putFile(db, image, buf);
    const t = now();
    const sid = Number(db.prepare('INSERT INTO sign_stamps (name, image_name, sha256, created_by, created_at) VALUES (?,?,?,?,?)').run(name, image, sha(buf), user.id, t).lastInsertRowid);
    for (const uid of ids) db.prepare('INSERT INTO sign_stamp_users (stamp_id, user_id, added_by, added_at) VALUES (?,?,?,?)').run(sid, uid, user.id, t);
    audit(db, user, 'SIGN_STAMP_ADD', 'sign_stamp', sid, `Company stamp "${name}" added (${ids.length} people may use it)`);
    return { id: sid };
  });
}
// The name and who may use it. Everyone on the new list replaces the old list; each change is in the Change Log.
function setStamp(db, user, sidRaw, body) {
  if (!isAdmin(user)) throw new AppError(403, 'Only the administrator keeps the company stamps');
  const st = stampRow(db, id(sidRaw, 'stamp'));
  if (!st || !st.active) throw notFound('This stamp is not available');
  const name = body.name === undefined ? st.name : text(body.name, 'Name', 80, true);
  const ids = body.users === undefined ? null : userIds(db, user, body.users);
  return db.tx(() => {
    db.prepare('UPDATE sign_stamps SET name=? WHERE id=?').run(name, st.id);
    if (ids) {
      const before = stampUsers(db, st.id).map((u) => u.id);
      db.prepare('DELETE FROM sign_stamp_users WHERE stamp_id=?').run(st.id);
      const t = now();
      for (const uid of ids) db.prepare('INSERT INTO sign_stamp_users (stamp_id, user_id, added_by, added_at) VALUES (?,?,?,?)').run(st.id, uid, user.id, t);
      const added = ids.filter((u) => !before.includes(u)).length, removed = before.filter((u) => !ids.includes(u)).length;
      audit(db, user, 'SIGN_STAMP_USERS', 'sign_stamp', st.id, `Who may use the stamp "${name}": ${added} added, ${removed} removed, ${ids.length} now`);
    } else if (name !== st.name) audit(db, user, 'SIGN_STAMP_NAME', 'sign_stamp', st.id, `Stamp renamed from "${st.name}" to "${name}"`);
    return { ok: true };
  });
}
// Taken out of use: nothing already placed on a document changes (each mark has its own copy of the picture).
function removeStamp(db, user, sidRaw) {
  if (!isAdmin(user)) throw new AppError(403, 'Only the administrator keeps the company stamps');
  const st = stampRow(db, id(sidRaw, 'stamp'));
  if (!st || !st.active) throw notFound('This stamp is not available');
  db.tx(() => {
    db.prepare('UPDATE sign_stamps SET active=0, removed_by=?, removed_at=? WHERE id=?').run(user.id, now(), st.id);
    db.prepare('DELETE FROM sign_stamp_users WHERE stamp_id=?').run(st.id);
    audit(db, user, 'SIGN_STAMP_REMOVE', 'sign_stamp', st.id, `Company stamp "${st.name}" taken out of use`);
  });
  return { ok: true };
}

module.exports = { upload, list, get, file, markImage, setPages, sign, ask, decline, finish, cancel, savedImage, saveSignature, removeSignature,
  stamps, stampImage, addStamp, setStamp, removeStamp, MAX_DOC, MAX_SIGNATURE, MAX_STAMP };
