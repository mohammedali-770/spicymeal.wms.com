'use strict';
// Spicy Meal App: offer notifications to customers' phones, sent from the ERP through the app's own push-dispatch
// server function as the app's ERP account (the same path as the app's console, and the same audience rules: only
// phones with offers switched on, never a customer who is deleting their account). A broadcast cannot be recalled, so
// the ERP asks for the number of phones it will reach and refuses if that number grew since it was shown.

const S = require('./services');
const A = require('./smaadmin');
const SC = require('./smaclient');
const { SmaError } = SC;

const LIMITS = { title: 65, body: 240 }; // what a phone's lock screen shows in full

function log(db, user, action, summary, details) {
  S.audit(db, user, action, 'sma', null, summary, details);
}
const text = (v, max, what) => { // what: English title, Arabic title, English message, Arabic message
  const s = String(v ?? '').trim();
  if (!s) throw new SmaError(400, `Enter the ${what}`);
  if (s.length > max) throw new SmaError(400, `Too long (${max} characters at most)`);
  if (/[\u0000-\u0008\u000b-\u001f\u007f]/.test(s)) throw new SmaError(400, 'Remove the special characters');
  return s;
};

/** Phones with the app, phones with offers on, and the last broadcasts (what they said and how many got them). */
async function overview(s = A.fromEnv(), c = SC.fromEnv()) {
  const [counts, recent] = await Promise.all([
    s.rpc('customer_push_device_counts', {}),
    c.select('notification_log', { select: 'id,kind,created_at,targeted,sent,failed,content', kind: 'in.(broadcast,test)', order: 'created_at.desc', limit: '20' }),
  ]);
  return {
    active_devices: Number(counts?.active_devices) || 0,
    offers_on: Number(counts?.promo_opt_ins) || 0,
    recent: recent.map((r) => ({ id: r.id, kind: r.kind, created_at: r.created_at, targeted: r.targeted, sent: r.sent, failed: r.failed,
      title_en: r.content?.titleEn || null, title_ar: r.content?.titleAr || null })),
    limits: LIMITS,
  };
}

/** A test notification to the phones signed in to the app with the app's ERP account. */
async function test(db, user, s = A.fromEnv()) {
  const r = await s.fn('push-dispatch', { action: 'test' });
  log(db, user, 'sma.push_test', `App test notification: ${r?.status || 'sent'}`, { status: r?.status, sent: r?.sent ?? 0 });
  return { status: r?.status || 'ok', sent: r?.sent ?? 0, failed: r?.failed ?? 0 };
}

/** An offer to every phone with offers on. `reach` is the number the person saw and confirmed. */
async function broadcast(db, user, body, s = A.fromEnv()) {
  const msg = {
    titleEn: text(body.title_en, LIMITS.title, 'English title'), titleAr: text(body.title_ar, LIMITS.title, 'Arabic title'),
    bodyEn: text(body.body_en, LIMITS.body, 'English message'), bodyAr: text(body.body_ar, LIMITS.body, 'Arabic message'),
  };
  const reach = Number(body.reach);
  if (!Number.isInteger(reach) || reach < 0) throw new SmaError(400, 'Check how many phones it reaches first');
  const counts = await s.rpc('customer_push_device_counts', {});
  const now = Number(counts?.promo_opt_ins) || 0;
  if (now > reach) throw new SmaError(409, `It would now reach ${now} phones, not ${reach}. Check again before sending.`);
  if (now === 0) throw new SmaError(409, 'No phone has offers switched on, so nobody would get it');
  const r = await s.fn('push-dispatch', { action: 'broadcast', ...msg });
  const out = { targeted: r?.targeted ?? 0, sent: r?.sent ?? 0, failed: r?.failed ?? 0 };
  log(db, user, 'sma.push_broadcast', `App offer sent: ${msg.titleEn} (${out.sent} of ${out.targeted} phones)`, { ...msg, reach, ...out });
  return { status: r?.status || 'ok', ...out };
}

module.exports = { overview, test, broadcast, LIMITS };
