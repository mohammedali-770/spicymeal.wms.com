'use strict';
// Offers as customers see them. Marketing records an offer once (Marketing > Offer check, src/mktresults.js); when "Show this offer to
// customers" is ticked, the same record is read by the public website (/offers), the information page /info/offers (socialpages.js) and
// the AI that answers customers (socialai.js). It shows from its first day to its last day, and goes away by itself.
// Customers never see the staff name, the code or the notes of an offer.
const crypto = require('node:crypto');
const S = require('./services');
const BR = require('./socialbranches');
const { putFile, readFile, removeFile } = require('./filestore');
const { AppError, bad, notFound } = S;

const MAX_PHOTO = 1.5e6;
const must = (u) => { if (!u || !['ADMIN', 'MARKETING'].includes(u.role)) throw new AppError(403, 'Only the administrator or marketing can do this'); };
const ids = (o) => { try { const a = JSON.parse(o.lw_branches || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };

/** The offers customers may see today: { id, photo, end_day, ar: {title, text, branches}, en: {…} }. No branches = every branch. */
function running(db) {
  const today = S.today();
  const rows = db.prepare('SELECT * FROM mkt_offers WHERE web_show=1 AND start_day<=? AND end_day>=? ORDER BY end_day, id').all(today, today);
  const names = rows.some((o) => o.lw_branches) ? BR.names(db) : {};
  return rows.map((o) => {
    const side = (l) => ({ title: o[`title_${l}`], text: o[`text_${l}`] || '', branches: ids(o).map((i) => names[i]?.[l]).filter(Boolean) });
    return { id: Number(o.id), photo: o.photo || null, end_day: o.end_day, ar: side('ar'), en: side('en') };
  });
}

/** What the public website reads. */
function publicList(db, base) {
  return { offers: running(db).map((o) => ({ title_ar: o.ar.title, title_en: o.en.title, text_ar: o.ar.text, text_en: o.en.text, last_day: o.end_day,
    branches_ar: o.ar.branches, branches_en: o.en.branches, photo: o.photo ? `${base}/api/public/offers/${o.id}/photo?v=${encodeURIComponent(o.photo)}` : null })) };
}

/** The same offers as facts for the AI. */
function forAi(db) {
  return running(db).map((o) => `- ${[o.ar.title, o.en.title].join(' / ')} (until ${o.end_day}; ${o.en.branches.length ? `only at: ${o.en.branches.join(', ')}` : 'every branch'})${
    [o.ar.text, o.en.text].filter(Boolean).map((t) => `\n  ${t.replace(/\s*\n\s*/g, ' ')}`).join('')}`);
}

/* ---------- the picture ---------- */
const row = (db, id) => { const o = db.prepare('SELECT * FROM mkt_offers WHERE id=?').get(S.id(id, 'offer')); if (!o) throw notFound('Offer not found'); return o; };
function file(db, o) {
  const f = o.photo && readFile(db, o.photo);
  if (!f) throw notFound('This offer has no picture');
  return { ...f, mime: o.photo.endsWith('.png') ? 'image/png' : 'image/jpeg', keep: true };
}
const photo = (db, user, id) => { must(user); return file(db, row(db, id)); };
/** Without signing in: only the picture of an offer customers may see today. */
function publicPhoto(db, id) {
  const o = running(db).find((x) => String(x.id) === String(id));
  if (!o) throw notFound('Offer not found');
  return file(db, o);
}
function setPhoto(db, user, id, body) {
  must(user);
  const o = row(db, id), data = body && body.photo;
  if (typeof data !== 'string' || !data) throw bad('Choose a picture');
  const buf = Buffer.from(data.replace(/^data:[^,]*,/, ''), 'base64');
  const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!isJpeg && !isPng) throw bad('The picture must be a JPEG or PNG file');
  if (buf.length > MAX_PHOTO) throw new AppError(413, 'The picture is too large (at most 1.5 MB)');
  const name = `offer-${o.id}-${crypto.randomBytes(8).toString('hex')}.${isJpeg ? 'jpg' : 'png'}`;
  return db.tx(() => {
    putFile(db, name, buf);
    db.prepare('UPDATE mkt_offers SET photo=?, updated_at=? WHERE id=?').run(name, S.now(), o.id);
    S.audit(db, user, 'MKT_OFFER_WEB', 'mkt_offers', o.id, `Offer ${o.name}: picture ${o.photo ? 'replaced' : 'added'}`);
    if (o.photo) removeFile(db, o.photo);
    return { ok: true, photo: name };
  });
}
function removePhoto(db, user, id) {
  must(user);
  return db.tx(() => {
    const o = row(db, id);
    if (!o.photo) throw notFound('This offer has no picture');
    db.prepare('UPDATE mkt_offers SET photo=NULL, updated_at=? WHERE id=?').run(S.now(), o.id);
    S.audit(db, user, 'MKT_OFFER_WEB', 'mkt_offers', o.id, `Offer ${o.name}: picture removed`);
    removeFile(db, o.photo);
    return { ok: true };
  });
}

module.exports = { running, publicList, forAi, photo, publicPhoto, setPhoto, removePhoto };
