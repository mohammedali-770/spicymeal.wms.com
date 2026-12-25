'use strict';
// Schedule builder (stage 4 of the staff module): makes a DRAFT schedule for the next period from the
// last schedule, the recorded staffing facts and the rules. A draft is not in use until the
// administrator has checked it and pressed "Start using it"; it can be changed day by day like any
// schedule. The builder never changes the facts, the rules or another schedule.
// Where a fact is not recorded it uses what the last schedule shows for that person and says so;
// where neither says anything the shift is left open and listed. Nothing is guessed.
// HR and the administrator only. No branch or person is named in this code: everything comes from the data.
const S = require('./services');
const { audit, id, bad, notFound, now, reqDate, addDays } = S;
const { schedOnly, text, lastId } = require('./staff').internal;
const { factsOf, rulesOf } = require('./stafffacts').internal;
const SC = require('./schedules');

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const wdOf = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay();
const MAX_WEEKS = 8, MAX_AGENTS = 200;
const J = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };
const daysOf = (start, end) => { const out = []; for (let d = start; d <= end && out.length <= 400; d = addDays(d, 1)) out.push(d); return out; };
const FROM_SHIFT = { DAY: ['D'], EVENING: ['N'], FULL: ['D', 'N', 'DN'] };
const FROM_KIND = { D: ['D'], N: ['N'], DN: ['D', 'N', 'DN'], SP: ['N'] };
const clash = (a, b) => a === 'DN' || b === 'DN' || a === b;
const mins = (t) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);
const whole = (v, field, min, max) => { if (v == null || v === '') return null; const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) throw bad(`${field} must be a whole number from ${min} to ${max}`); return n; };
// a small, fixed random-number generator: the same choices always give the same draft
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const seedOf = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const commonest = (list) => { const m = new Map(); for (const x of list) m.set(x, (m.get(x) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; };

function staffRow(db, sid) { return db.prepare('SELECT id, staff_no, name, status, left_on, branch_id, workplace FROM staff WHERE id=?').get(sid); }
const who = (st) => ({ staff_id: st.id, staff_no: st.staff_no, name: st.name });
const goneBy = (st, day) => st.status === 'LEFT' && (!st.left_on || st.left_on < day);
const offFact = (f) => (f.day_off && DOW.includes(f.day_off) ? DOW.indexOf(f.day_off) : null);
const cannotOf = (f) => new Set((f.cannot_days || []).map((d) => DOW.indexOf(d)).filter((x) => x >= 0));
const ruleView = (r) => ({ off_per_week: r.off_per_week, no_off_days: r.no_off_days, min_rest_hours: r.min_rest_hours, max_days_in_row: r.max_days_in_row, day_before_off: r.day_before_off, fair_day: r.fair_day, double: r.double, kw_cashier: r.kw_cashier,
  has_text: ['cover_order', 'ramadan', 'other'].filter((k) => r[k]) });

// ───────────────────────── what the build screen starts from ─────────────────────────
function basesOf(db, kind) {
  return db.prepare("SELECT id, name, start_date, end_date, status, draft, version FROM schedules WHERE kind=? ORDER BY (status='ARCHIVED'), draft, end_date DESC, id DESC LIMIT 100").all(kind)
    .map((b) => ({ ...b, draft: !!b.draft }));
}
function pickBase(db, kind, v) {
  if (v === 0 || v === '0' || v === null) return null;
  if (v === undefined || v === '') return null;
  const s = db.prepare('SELECT * FROM schedules WHERE id=?').get(id(v, 'schedule'));
  if (!s) throw notFound('Schedule not found');
  if (s.kind !== kind) throw bad('Choose a schedule of the same kind');
  return s;
}
function ccWorkplace(db, ids) {
  const w = commonest(ids.map((i) => db.prepare('SELECT workplace FROM staff WHERE id=?').get(i)?.workplace).filter(Boolean));
  return w ? db.prepare('SELECT * FROM place_facts WHERE workplace=?').get(w) || null : null;
}
function agentCandidates(db, base, start) {
  const out = [], seen = new Set();
  if (base) {
    const d = SC.internal.load(db, base), dayCount = new Map();
    for (const sh of d.shifts) if (sh.job === 'AGENT' && sh.kind === 'D') dayCount.set(sh.staff_id, (dayCount.get(sh.staff_id) || 0) + 1);
    const people = d.people.filter((p) => p.job === 'AGENT');
    for (const p of people) {
      const st = staffRow(db, p.staff_id); seen.add(st.id);
      out.push({ ...who(st), in_base: true, left: goneBy(st, start || base.end_date), left_on: st.left_on, day_shifts_last: dayCount.get(st.id) || 0 });
    }
  }
  const fromFacts = db.prepare("SELECT s.id FROM staff s JOIN staff_facts f ON f.staff_id=s.id WHERE s.status='ACTIVE' AND f.roles LIKE '%\"AGENT\"%' AND (f.scheduling IS NULL OR f.scheduling='SCHEDULED') ORDER BY s.staff_no COLLATE NOCASE").all();
  for (const r of fromFacts) if (!seen.has(r.id)) { const st = staffRow(db, r.id); out.push({ ...who(st), in_base: false, left: false, left_on: null, day_shifts_last: null }); }
  const stay = out.filter((a) => a.in_base && !a.left), most = stay.length ? Math.max(...stay.map((a) => a.day_shifts_last)) : 0;
  for (const a of out) {
    a.ticked = base ? a.in_base && !a.left : true;
    // the owner's carry-over: whoever had fewer day shifts than the others last time gets one more this time
    a.min_day = a.in_base && !a.left && a.day_shifts_last < most ? a.day_shifts_last + 1 : null;
  }
  return out;
}
function buildOptions(db, user, q = {}) {
  schedOnly(user);
  const kind = q.kind === 'CALLCENTER' ? 'CALLCENTER' : 'BRANCH';
  const bases = basesOf(db, kind), rules = rulesOf(db);
  const def = bases.find((b) => b.status === 'ACTIVE' && !b.draft) || bases.find((b) => b.status === 'ACTIVE') || null;
  const base = q.base === '0' ? null : q.base ? pickBase(db, kind, q.base) : def ? pickBase(db, kind, def.id) : null;
  const start = base ? addDays(base.end_date, 1) : null;
  const weeks = base ? Math.min(MAX_WEEKS, Math.max(1, Math.floor(daysOf(base.start_date, base.end_date).length / 7))) : 4;
  const out = { kind, bases, base_id: base ? base.id : null, start, weeks, rules: ruleView(rules), days: DOW };
  if (kind === 'CALLCENTER') {
    out.agents = agentCandidates(db, base, start);
    const pf = ccWorkplace(db, out.agents.map((a) => a.staff_id));
    let need = pf ? J(pf.needs, {}).agent_day ?? null : null, needFrom = need != null ? 'facts' : null;
    if (need == null && base) {
      const per = new Map(); for (const sh of SC.internal.load(db, base).shifts) if (sh.kind === 'D') per.set(sh.day, (per.get(sh.day) || 0) + 1);
      need = commonest([...per.values()]); needFrom = need != null ? 'last' : null;
    }
    out.day_need = need; out.day_need_from = needFrom;
    out.busy = pf ? J(pf.busy, {}) : {};
  } else out.standby_days = rules.no_off_days || [];
  return out;
}

// ───────────────────────── call center ─────────────────────────
function distribute(total, weights) { // largest remainder; weights: [[weekday, w]]
  const sum = weights.reduce((a, [, w]) => a + w, 0), out = new Map();
  if (!sum || total <= 0) return out;
  const raw = weights.map(([d, w]) => [d, (total * w) / sum]);
  let given = 0;
  for (const [d, v] of raw) { out.set(d, Math.floor(v)); given += Math.floor(v); }
  for (const [d] of raw.slice().sort((a, b) => (b[1] % 1) - (a[1] % 1) || b[1] - a[1]).slice(0, total - given)) out.set(d, out.get(d) + 1);
  return out;
}

// Who is away on approved leave during these days, for the report.
const onLeaveList = (leave, staff, days) => staff.flatMap((st) => (leave.get(st.id) || []).filter((l) => l.start_date <= days[days.length - 1] && l.end_date >= days[0]).map((l) => ({ ...who(st), from: l.start_date, to: l.end_date })));

function buildCallCenter(db, base, days, rules, body, errors, rep) {
  const picks = Array.isArray(body.agents) ? body.agents : [];
  if (!picks.length) errors.push('Choose the agents for this schedule');
  if (picks.length > MAX_AGENTS) throw bad('Too many people');
  const agents = [], seen = new Set(), last = days[days.length - 1];
  for (const a of picks) {
    if (!a || typeof a !== 'object') throw bad('Invalid list of people');
    const st = staffRow(db, id(a.staff_id, 'person'));
    if (!st) throw notFound('Person not found');
    if (seen.has(st.id)) { errors.push(`${st.staff_no} is chosen twice`); continue; }
    seen.add(st.id);
    if (goneBy(st, days[0])) { errors.push(`${st.staff_no} is marked as left`); continue; }
    const min = whole(a.min_day, 'Day shifts at least', 0, days.length);
    agents.push({ st, f: factsOf(db, st.id), min, until: st.status === 'LEFT' && st.left_on && st.left_on < last ? st.left_on : null });
  }
  const need = whole(body.day_need, 'Agents on the day shift', 0, MAX_AGENTS);
  if (need == null) errors.push('Write how many agents work the day shift each day');
  else if (agents.length && need > agents.length) errors.push('More agents on the day shift than agents chosen');
  const k = rules.off_per_week;
  if (k == null) errors.push('Days off per week is not recorded in the rules. Record it under Staff → Rules first.');
  const blocked = new Set((rules.no_off_days || []).map((d) => DOW.indexOf(d)));
  const allowed = [0, 1, 2, 3, 4, 5, 6].filter((d) => !blocked.has(d));
  if (k != null && k > 0 && !allowed.length) errors.push('The rules allow no day of the week for days off');
  if (errors.length) return null;

  const A = agents.length, W = days.length / 7, N = days.length;
  const pf = ccWorkplace(db, agents.map((a) => a.st.id)), busy = pf ? J(pf.busy, {}) : {};
  const ranked = allowed.every((d) => Number.isInteger(busy[DOW[d]]));
  if (!ranked) rep.notes_cc.push('BUSY_NOT_RECORDED');
  // the last schedule's final week, so the new one carries on fairly from it
  const prev = new Map();
  if (base) {
    const d = SC.internal.load(db, base), bd = daysOf(base.start_date, base.end_date), tail = bd.slice(-7);
    const by = new Map(); for (const sh of d.shifts) if (sh.job === 'AGENT') by.set(`${sh.staff_id}|${sh.day}`, sh.kind);
    for (const a of agents) {
      if (!d.people.some((p) => p.job === 'AGENT' && p.staff_id === a.st.id)) continue;
      let run = 0; for (let i = bd.length - 1; i >= 0 && by.has(`${a.st.id}|${bd[i]}`); i--) run += 1;
      prev.set(a.st.id, { offs: new Set(tail.filter((x) => !by.has(`${a.st.id}|${x}`)).map(wdOf)), run, lastDay: by.get(`${a.st.id}|${bd[bd.length - 1]}`) === 'D' });
    }
  }
  // each agent's fixed days off (recorded day off, days they cannot work) and how many more each week needs
  const fixed = agents.map((a) => { const s = cannotOf(a.f); const o = offFact(a.f); if (o != null) s.add(o); return s; });
  const extra = agents.map((a, i) => Math.max(0, (k || 0) - fixed[i].size));
  agents.forEach((a, i) => { if (offFact(a.f) != null && blocked.has(offFact(a.f))) rep.cc_fixed_blocked.push({ ...who(a.st), day: DOW[offFact(a.f)] }); });
  // how many days off fall on each weekday: more on the quiet days, none on the days the rules block
  const weights = allowed.map((d) => [d, ranked ? busy[DOW[d]] : 1]);
  const target = distribute(A * (k || 0), weights);
  fixed.forEach((s) => { for (const d of s) if (target.has(d) && target.get(d) > 0) target.set(d, target.get(d) - 1); });
  const units = extra.reduce((a, b) => a + b, 0);
  let slotsBase = []; for (const [d, n] of target) for (let j = 0; j < n; j++) slotsBase.push(d);
  while (slotsBase.length < units && weights.length) { const best = weights.slice().sort((x, y) => y[1] / (1 + slotsBase.filter((s) => s === y[0]).length) - x[1] / (1 + slotsBase.filter((s) => s === x[0]).length))[0][0]; slotsBase.push(best); }
  while (slotsBase.length > units) { const worst = weights.slice().sort((x, y) => x[1] - y[1]).find(([d]) => slotsBase.includes(d))[0]; slotsBase.splice(slotsBase.indexOf(worst), 1); }
  const R = rng(seedOf(`${days[0]}|${agents.map((a) => a.st.id).join(',')}|${need}`));
  const shuffle = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };

  // try many arrangements of the rotating days off; keep the one with the shortest stretch of working days
  const tryOnce = (strict) => {
    const offs = agents.map(() => new Set()), lastW = agents.map((a) => (prev.get(a.st.id)?.offs ? new Set(prev.get(a.st.id).offs) : new Set()));
    for (let w = 0; w < W; w++) {
      const slots = shuffle(slotsBase.slice()), taken = new Map(), mine = agents.map((a, i) => new Set(fixed[i]));
      const list = shuffle(agents.flatMap((a, i) => Array(extra[i]).fill(i)));
      const ok = (i, j) => !mine[i].has(slots[j]) && (!strict || !lastW[i].has(slots[j]));
      const aug = (i, seenJ) => {
        for (const j of shuffle([...slots.keys()])) {
          if (seenJ.has(j) || !ok(i, j)) continue;
          seenJ.add(j);
          const h = taken.get(j);
          if (h == null) { taken.set(j, i); mine[i].add(slots[j]); return true; }
          mine[h].delete(slots[j]); mine[i].add(slots[j]); taken.set(j, i);
          if (aug(h, seenJ)) return true;
          mine[i].delete(slots[j]); mine[h].add(slots[j]); taken.set(j, h);
        }
        return false;
      };
      for (const i of list) if (!aug(i, new Set())) return null;
      agents.forEach((a, i) => { for (const d of mine[i]) offs[i].add(w * 7 + days.slice(w * 7, w * 7 + 7).findIndex((x) => wdOf(x) === d)); lastW[i] = mine[i]; });
    }
    return offs;
  };
  const score = (offs) => {
    let worst = 0, repeats = 0, sq = 0;
    agents.forEach((a, i) => {
      const p = [...offs[i]].sort((x, y) => x - y); if (!p.length) { worst = Math.max(worst, (prev.get(a.st.id)?.run || 0) + N); return; }
      const runs = [(prev.get(a.st.id)?.run || 0) + p[0], ...p.slice(1).map((x, j) => x - p[j] - 1)];
      worst = Math.max(worst, ...runs); sq += runs.reduce((s, r) => s + r * r, 0);
      repeats += p.length - new Set(p.map((x) => wdOf(days[x]))).size;
    });
    return [worst, repeats, sq];
  };
  let best = null, strict = true;
  for (const mode of [true, false]) {
    for (let t = 0; t < 1500; t++) {
      const o = tryOnce(mode); if (!o) continue;
      const sc = score(o);
      if (!best || sc[0] < best.sc[0] || (sc[0] === best.sc[0] && (sc[1] < best.sc[1] || (sc[1] === best.sc[1] && sc[2] < best.sc[2])))) best = { o, sc };
    }
    if (best) { strict = mode; break; }
  }
  if (!best) { errors.push('The days off could not be shared out under the rules. Check the days nobody may take off and each agent\'s recorded day off.'); return null; }
  if (!strict) rep.notes_cc.push('SAME_WEEKDAY_AS_LAST_WEEK');
  const off = best.o.map((s) => s);
  agents.forEach((a, i) => { if (a.until) for (let x = 0; x < N; x++) if (days[x] > a.until) off[i].add(x); });
  // approved leave: not worked, and not counted as the week's days off
  const leave = SC.internal.leaveIn(db, days[0], last), away = agents.map((a, i) => new Set([...days.keys()].filter((x) => !off[i].has(x) && SC.internal.isAway(leave, a.st.id, days[x]))));
  away.forEach((s, i) => { for (const x of s) off[i].add(x); });
  rep.on_leave = onLeaveList(leave, agents.map((a) => a.st), days);
  const works = (i, x) => x >= 0 && x < N && !off[i].has(x);

  // the day shift: shared out fairly under the rules
  const noDayBeforeOff = rules.day_before_off === 'NO', hardDay = rules.fair_day === 'STRICT', fair = rules.fair_day === 'YES' || hardDay;
  const working = days.map((_, x) => agents.map((a, i) => i).filter((i) => works(i, x)));
  const needOn = days.map((_, x) => Math.min(need, working[x].length));
  const short = days.filter((_, x) => needOn[x] < need);
  const total = needOn.reduce((a, b) => a + b, 0), mean = A ? total / A : 0;
  const pick = days.map(() => []);
  const cnt = agents.map(() => 0);
  for (let x = 0; x < N; x++) {
    const prevSet = new Set(x ? pick[x - 1] : agents.map((_, i) => i).filter((i) => prev.get(agents[i].st.id)?.lastDay));
    const el = working[x].slice().sort((i, j) => ((noDayBeforeOff && !works(i, x + 1) && x + 1 < N) - (noDayBeforeOff && !works(j, x + 1) && x + 1 < N)) || cnt[i] - cnt[j] || prevSet.has(i) - prevSet.has(j) || ((i - 2 * x) % A + A) % A - ((j - 2 * x) % A + A) % A);
    pick[x] = el.slice(0, needOn[x]); for (const i of pick[x]) cnt[i] += 1;
  }
  const dayIdx = agents.map(() => []);
  const rebuildIdx = () => { for (const l of dayIdx) l.length = 0; pick.forEach((l, x) => { for (const i of l) dayIdx[i].push(x); }); for (const l of dayIdx) l.sort((a, b) => a - b); };
  const costOf = (i) => {
    const idx = dayIdx[i], n = idx.length, a = agents[i]; let c = 0;
    if (a.min != null) c += 1000 * Math.max(0, a.min - n);
    c += 100 * (n - mean) * (n - mean);
    const byWd = new Map(), byWk = new Map();
    for (const x of idx) { const d = wdOf(days[x]); byWd.set(d, (byWd.get(d) || 0) + 1); byWk.set(Math.floor(x / 7), (byWk.get(Math.floor(x / 7)) || 0) + 1); if (noDayBeforeOff && x + 1 < N && !works(i, x + 1)) c += 5000; }
    if (fair) {
      for (const v of byWd.values()) if (v > 1) c += (hardDay ? 5000 : 300) * (v - 1);
      for (const v of byWk.values()) { if (v > 1) c += 40 * (v - 1); if (v > 2) c += 400 * (v - 2); }
      for (let w = 0; w < W; w++) if (!byWk.get(w) && [0, 1, 2, 3, 4, 5, 6].some((j) => works(i, w * 7 + j))) c += 25;
      for (let j = 1; j < n; j++) if (idx[j] - idx[j - 1] === 1) c += hardDay ? 5000 : 600;
      if (n && idx[0] === 0 && prev.get(a.st.id)?.lastDay) c += hardDay ? 5000 : 600;
    }
    return c;
  };
  rebuildIdx();
  const cost = agents.map((a, i) => costOf(i));
  let cur = cost.reduce((s, v) => s + v, 0), bestCost = cur, bestPick = pick.map((l) => l.slice());
  const swaps = days.map((_, x) => working[x].length > needOn[x] && needOn[x] > 0);
  const movable = days.map((_, x) => x).filter((x) => swaps[x]);
  let T = 50;
  const setOf = (i, x, on) => { const l = dayIdx[i]; if (on) { let p = 0; while (p < l.length && l[p] < x) p++; l.splice(p, 0, x); } else l.splice(l.indexOf(x), 1); };
  for (let it = 0; movable.length && it < 120000; it++) {
    const x = movable[Math.floor(R() * movable.length)], s = Math.floor(R() * pick[x].length);
    const out = working[x].filter((i) => !pick[x].includes(i)), old = pick[x][s], nw = out[Math.floor(R() * out.length)];
    setOf(old, x, false); setOf(nw, x, true);
    const c1 = costOf(old), c2 = costOf(nw), delta = c1 + c2 - cost[old] - cost[nw];
    if (delta <= 0 || R() < Math.exp(-delta / T)) {
      pick[x][s] = nw; cost[old] = c1; cost[nw] = c2; cur += delta;
      if (cur < bestCost) { bestCost = cur; bestPick = pick.map((l) => l.slice()); }
    } else { setOf(nw, x, false); setOf(old, x, true); }
    T = Math.max(0.5, T * 0.99996);
  }
  for (let x = 0; x < N; x++) pick[x] = bestPick[x];
  rebuildIdx();

  // the result, and a check of every rule against it
  const times = pf ? { D: pf.day_start && pf.day_end ? [pf.day_start, pf.day_end] : null, N: pf.eve_start && pf.eve_end ? [pf.eve_start, pf.eve_end] : null } : { D: null, N: null };
  const shifts = [], perAgent = [];
  agents.forEach((a, i) => {
    const mine = new Set(dayIdx[i]);
    for (let x = 0; x < N; x++) if (works(i, x)) { const kd = mine.has(x) ? 'D' : 'N'; shifts.push({ job: 'AGENT', staff_id: a.st.id, day: days[x], seq: 1, kind: kd, branch_id: null, workplace: null, from: times[kd]?.[0] ?? null, to: times[kd]?.[1] ?? null, note: null }); }
    const idx = dayIdx[i], wds = idx.map((x) => wdOf(days[x]));
    const offDays = [...off[i]].sort((p, q) => p - q);
    const offWeek = []; for (let w = 0; w < W; w++) offWeek.push(offDays.filter((x) => Math.floor(x / 7) === w && !away[i].has(x) && (!a.until || days[x] <= a.until)).map((x) => DOW[wdOf(days[x])]));
    let run = prev.get(a.st.id)?.run || 0, longest = 0; for (let x = 0; x < N; x++) { if (works(i, x)) { run += 1; longest = Math.max(longest, run); } else if (!a.until || days[x] <= a.until) run = 0; }
    perAgent.push({ ...who(a.st), days_off: offWeek, day_shifts: idx.length, min_day: a.min, min_met: a.min == null || idx.length >= a.min, fixed_off: offFact(a.f) != null ? DOW[offFact(a.f)] : null,
      before_off: noDayBeforeOff ? idx.filter((x) => x + 1 < N && !works(i, x + 1)).length : 0,
      back_to_back: idx.filter((x, j) => j && x - idx[j - 1] === 1).length + (idx[0] === 0 && prev.get(a.st.id)?.lastDay ? 1 : 0),
      same_weekday: wds.length - new Set(wds).size, longest_run: longest, until: a.until });
  });
  rep.cc = { agents: perAgent, need, short, busy_ranked: ranked, max_days_in_row: rules.max_days_in_row };
  rep.cc.too_long = rules.max_days_in_row ? perAgent.filter((p) => p.longest_run > rules.max_days_in_row).map((p) => p.staff_no) : [];
  for (const a of agents) if (a.f.note) rep.notes.push({ ...who(a.st), note: a.f.note });
  return { places: [], people: agents.map((a, i) => ({ job: 'AGENT', staff_id: a.st.id, position: i + 1, hours: a.f.daily_hours ?? null, label: null, hide_off: 0 })), shifts };
}

// ───────────────────────── cashiers and support services ─────────────────────────
function buildBranch(db, base, days, rules, body, errors, rep) {
  const N = days.length, d0 = days[0], dLast = days[N - 1];
  const B = base ? SC.internal.load(db, base) : { places: [], people: [], shifts: [] };
  const baseDays = base ? daysOf(base.start_date, base.end_date) : [];
  const winLen = Math.floor(baseDays.length / 7) * 7, win = baseDays.slice(baseDays.length - winLen);
  const shiftAt = (i) => (winLen ? win[(i + (wdOf(d0) - wdOf(win[0]) + 7) % 7) % winLen] : null);
  const baseBy = new Map(); for (const sh of B.shifts) { const k = `${sh.job}|${sh.staff_id}|${sh.day}`; if (!baseBy.has(k)) baseBy.set(k, []); baseBy.get(k).push(sh); }
  const standbyDays = new Set((Array.isArray(body.standby_days) ? body.standby_days : rules.no_off_days || []).map((d) => { if (!DOW.includes(d)) throw bad('Invalid days'); return DOW.indexOf(d); }));

  // the branches: shifts and support priority from the facts, else from the last schedule
  const pf = new Map(db.prepare('SELECT * FROM place_facts WHERE branch_id IS NOT NULL').all().map((r) => [r.branch_id, r]));
  const brs = new Map(db.prepare('SELECT id, branch_name, active FROM branches').all().map((b) => [b.id, b]));
  const factRanks = [...pf.values()].some((r) => r.ss_rank != null);
  const places = [], placeOf = new Map();
  const addPlace = (bid, fromBase) => {
    if (placeOf.has(bid)) return; const b = brs.get(bid); if (!b) return;
    if (!b.active) { rep.closed.push(b.branch_name); return; }
    const f = pf.get(bid);
    const two = f && f.shift_pattern ? f.shift_pattern === 'TWO' : fromBase && fromBase.two_shifts != null ? fromBase.two_shifts : null;
    const rank = factRanks ? f?.ss_rank ?? null : fromBase?.support_rank ?? null;
    const p = { branch_id: bid, label: b.branch_name, two, two_from: f && f.shift_pattern ? 'facts' : two != null ? 'last' : null, rank };
    placeOf.set(bid, p); places.push(p);
  };
  for (const p of B.places) if (p.branch) addPlace(Number(p.ref.slice(1)), p);
  for (const [bid, f] of [...pf.entries()].sort((a, b) => String(brs.get(a[0])?.branch_name).localeCompare(String(brs.get(b[0])?.branch_name)))) if (f.shift_pattern || f.ss_rank != null) addPlace(bid, null);
  rep.places = { ranks_from: factRanks ? 'facts' : places.some((p) => p.rank != null) ? 'last' : null, unknown_two: places.filter((p) => p.two == null).map((p) => p.label), from_last: places.filter((p) => p.two_from === 'last').length };
  if (!places.length) { errors.push('There are no branches to plan for. Record each branch\'s shifts under Staff → Workplaces, or build from an earlier schedule.'); return null; }

  // shift times: the branch's own, else the rules, else what the last schedule used most
  const usual = {}; for (const k of ['D', 'N', 'DN']) { const t = commonest(B.shifts.filter((s) => s.kind === k && s.from && s.to).map((s) => `${s.from}-${s.to}`)); usual[k] = t ? t.split('-') : null; }
  const timesFor = (bid, k) => {
    const f = pf.get(bid);
    if (k === 'D') return f?.day_start && f?.day_end ? [f.day_start, f.day_end] : rules.day_start && rules.day_end ? [rules.day_start, rules.day_end] : usual.D;
    if (k === 'N' || k === 'SP') return f?.eve_start && f?.eve_end ? [f.eve_start, f.eve_end] : rules.eve_start && rules.eve_end ? [rules.eve_start, rules.eve_end] : usual.N;
    return f?.day_start && f?.eve_end ? [f.day_start, f.eve_end] : rules.full_start && rules.full_end ? [rules.full_start, rules.full_end] : usual.DN;
  };

  // each person's facts; a fact that is not recorded is taken from the last schedule, and listed
  const factsCache = new Map(), stCache = new Map();
  const F = (sid) => { if (!factsCache.has(sid)) factsCache.set(sid, factsOf(db, sid)); return factsCache.get(sid); };
  const ST = (sid) => { if (!stCache.has(sid)) stCache.set(sid, staffRow(db, sid)); return stCache.get(sid); };
  const fallback = new Map();
  const noteFallback = (sid, what) => { const st = ST(sid); if (!fallback.has(sid)) fallback.set(sid, { ...who(st), what: [] }); if (!fallback.get(sid).what.includes(what)) fallback.get(sid).what.push(what); };
  const baseOf = (sid) => B.shifts.filter((s) => s.staff_id === sid && s.kind !== 'SB');
  const eff = (sid, guessOff = true) => {
    const f = F(sid), mine = baseOf(sid);
    let kinds = new Set(f.shifts.flatMap((s) => FROM_SHIFT[s] || []));
    if (!kinds.size && mine.length) { kinds = new Set(mine.flatMap((s) => (s.job === 'SUPPORT' ? ['N'] : FROM_KIND[s.kind] || []))); if (kinds.size) noteFallback(sid, 'SHIFTS'); }
    let pref = f.pref.filter((p) => p.branch_id && placeOf.has(p.branch_id)).map((p) => p.branch_id);
    if (!f.pref.length && mine.length) {
      const cnt = new Map(); for (const s of mine) if (s.place && s.place.startsWith('b')) { const b = Number(s.place.slice(1)); if (placeOf.has(b)) cnt.set(b, (cnt.get(b) || 0) + 1); }
      pref = [...cnt.entries()].sort((a, b) => b[1] - a[1]).map(([b]) => b); if (pref.length) noteFallback(sid, 'BRANCHES');
    }
    const cover = f.cover.length ? f.cover.filter((p) => p.branch_id && placeOf.has(p.branch_id)).map((p) => p.branch_id) : null;
    let off = offFact(f);
    if (off == null && guessOff && f.day_off !== 'ROTATING' && winLen && mine.length) {
      const has = new Set(B.shifts.filter((s) => s.staff_id === sid && win.includes(s.day)).map((s) => s.day));
      const free = [0, 1, 2, 3, 4, 5, 6].filter((w) => win.every((x) => wdOf(x) !== w || !has.has(x)));
      if (free.length === 1) { off = free[0]; noteFallback(sid, 'DAY_OFF'); }
    }
    return { f, kinds, pref, cover, off, cannot: cannotOf(f), rank: f.cover_rank ?? null, never: new Set((f.never || []).map((p) => `${p.branch_id}|${p.shift}`)) };
  };
  const awayAll = (f) => f.scheduling === 'OFFICE' || f.scheduling === 'LEAVE';
  const cells = new Map(); // `${job}|${sid}` -> Map(dayIndex -> [shift])
  const cell = (job, sid) => { const k = `${job}|${sid}`; if (!cells.has(k)) cells.set(k, new Map()); return cells.get(k); };
  const on = (job, sid, i) => (cells.get(`${job}|${sid}`)?.get(i) || []);
  const put = (job, sid, i, sh) => { const m = cell(job, sid); const l = (m.get(i) || []).filter((x) => x.kind !== 'SB'); l.push(sh); l.sort((a, b) => (a.from || '').localeCompare(b.from || '')); m.set(i, l); };
  const order = { CASHIER: [], SUPPORT: [] };
  const hideOff = new Set(B.people.filter((p) => p.hide_off).map((p) => `${p.job}|${p.staff_id}`));
  const { leaveIn, isAway } = SC.internal, leave = leaveIn(db, d0, dLast), baseLeave = winLen ? leaveIn(db, win[0], win[winLen - 1]) : new Map();
  const gone = (sid, i) => { const st = ST(sid); return (st.status === 'LEFT' && st.left_on && days[i] > st.left_on) || isAway(leave, sid, days[i]); }; // left, or on approved leave

  // 1. the regular cashiers keep their own shifts from the last schedule (a shift with no note is the
  //    person's own; a shift with a note is a cover and is worked out again), with the recorded day off
  const regular = new Set();
  for (const p of B.people.filter((x) => x.job === 'CASHIER')) {
    const st = ST(p.staff_id), f = F(p.staff_id);
    if (goneBy(st, d0)) { if (baseOf(st.id).some((s) => s.job === 'CASHIER' && !s.note)) rep.dropped.push({ ...who(st), why: 'LEFT', on: st.left_on }); continue; }
    if (awayAll(f)) { rep.dropped.push({ ...who(st), why: f.scheduling }); continue; }
    const own = new Map(); let lostClosed = false;
    for (let i = 0; i < N; i++) {
      const src = shiftAt(i); if (!src) continue;
      const mine = (baseBy.get(`CASHIER|${st.id}|${src}`) || []).filter((s) => ['D', 'N', 'DN'].includes(s.kind) && !s.note && s.place && s.place.startsWith('b'));
      const keep = mine.filter((s) => placeOf.has(Number(s.place.slice(1))));
      if (keep.length < mine.length) lostClosed = true;
      if (keep.length) own.set(i, keep.map((s) => ({ kind: s.kind, branch_id: Number(s.place.slice(1)), from: s.from, to: s.to, note: null })));
    }
    if (!own.size) continue; // covers only: a relief or kitchen worker, planned from their facts below
    if (lostClosed) rep.closed_shifts.push(who(st));
    const sig = (l) => JSON.stringify(l.map((s) => [s.kind, s.branch_id, s.from, s.to]));
    const slotSig = commonest([...own.values()].map(sig)), slot = JSON.parse(slotSig).map(([kind, branch_id, from, to]) => ({ kind, branch_id, from, to, note: null }));
    // days they were on leave in the last schedule are not days off: they come back to their own shift
    if (baseLeave.has(st.id)) {
      const wasAway = (i) => isAway(baseLeave, st.id, shiftAt(i)), offSeen = new Set([...Array(N).keys()].filter((i) => !own.has(i) && !wasAway(i)).map((i) => wdOf(days[i])));
      for (let i = 0; i < N; i++) if (!own.has(i) && wasAway(i) && !offSeen.has(wdOf(days[i]))) own.set(i, slot.map((s) => ({ ...s })));
    }
    const offWd = offFact(f);
    if (offWd != null) {
      let moved = null;
      for (let w = 0; w * 7 < N; w++) {
        const wk = [...Array(7).keys()].map((j) => w * 7 + j).filter((i) => i < N), target = wk.find((i) => wdOf(days[i]) === offWd);
        if (target == null) continue;
        const offs = wk.filter((i) => !own.has(i));
        if (offs.length === 1 && offs[0] === target) continue;
        for (const i of offs) if (i !== target) own.set(i, slot.map((s) => ({ ...s })));
        own.delete(target);
        if (!moved) moved = { ...who(st), to: DOW[offWd], from: [...new Set(offs.filter((i) => i !== target).map((i) => DOW[wdOf(days[i])]))] };
      }
      if (moved) rep.moved.push(moved);
    }
    const cannot = cannotOf(f); let cut = false;
    for (const i of [...own.keys()]) if (cannot.has(wdOf(days[i])) || gone(st.id, i)) { own.delete(i); if (cannot.has(wdOf(days[i]))) cut = true; }
    if (cut) rep.cannot.push(who(st));
    for (const [i, l] of own) for (const s of l) put('CASHIER', st.id, i, s);
    regular.add(st.id); order.CASHIER.push(st.id);
  }
  // people recorded as regular cashiers who were not in the last schedule: placed from their facts when complete
  const actives = db.prepare("SELECT id FROM staff WHERE status='ACTIVE' OR (status='LEFT' AND left_on>=?) ORDER BY staff_no COLLATE NOCASE").all(d0).map((r) => r.id);
  const inBase = new Set(B.people.filter((p) => baseOf(p.staff_id).length || !baseLeave.has(p.staff_id)).map((p) => p.staff_id)); // on leave for all of it: placed from their facts
  for (const sid of actives) {
    if (regular.has(sid) || inBase.has(sid)) continue;
    const f = F(sid), st = ST(sid);
    if (!f.roles.includes('CASHIER') || f.roles.includes('KITCHEN') || f.relief === 'YES' || f.relief === 'ONLY' || f.scheduling !== 'SCHEDULED') continue;
    const kinds = f.shifts.length === 1 ? { DAY: 'D', EVENING: 'N', FULL: 'DN' }[f.shifts[0]] : null, off = offFact(f);
    const neverHome = (f.never || []).some((p) => p.branch_id === st.branch_id && kinds && kinds.includes(p.shift));
    const missing = [!st.branch_id || !placeOf.has(st.branch_id) ? 'HOME' : null, !kinds ? 'SHIFT' : null, off == null ? 'DAY_OFF' : null, neverHome ? 'NEVER_HOME' : null].filter(Boolean);
    if (missing.length) { rep.not_placed.push({ ...who(st), missing }); continue; }
    const t = timesFor(st.branch_id, kinds), cannot = cannotOf(f);
    for (let i = 0; i < N; i++) if (wdOf(days[i]) !== off && !cannot.has(wdOf(days[i])) && !gone(sid, i)) put('CASHIER', sid, i, { kind: kinds, branch_id: st.branch_id, from: t?.[0] ?? null, to: t?.[1] ?? null, note: null });
    regular.add(sid); order.CASHIER.push(sid); rep.added.push(who(st));
  }

  // 2. who can cover: relief cashiers, and kitchen workers when the rules allow them as cashier
  const kwOk = rules.kw_cashier === 'YES' || rules.kw_cashier === 'NEED_SS', kwNeedSS = rules.kw_cashier === 'NEED_SS';
  if (!rules.kw_cashier) rep.rule_gaps.push('KW_CASHIER');
  if (!rules.double) rep.rule_gaps.push('DOUBLE');
  const pool = [];
  for (const sid of [...new Set([...B.people.filter((p) => p.job === 'CASHIER').map((p) => p.staff_id), ...actives])]) {
    const st = ST(sid); if (goneBy(st, d0)) continue;
    const f = F(sid);
    const kitchen = f.roles.includes('KITCHEN') && f.roles.includes('CASHIER'), relief = (f.relief === 'YES' || f.relief === 'ONLY') && (f.roles.includes('CASHIER') || !f.roles.length) && !f.roles.includes('KITCHEN');
    if (!kitchen && !relief) continue;
    if (awayAll(f)) { rep.dropped.push({ ...who(st), why: f.scheduling }); continue; }
    if (kitchen && !kwOk) continue;
    const e = eff(sid, !kitchen);
    if (!e.kinds.size) { rep.not_used.push({ ...who(st), why: 'NO_SHIFTS' }); continue; }
    pool.push({ sid, st, kitchen, relief, standby: relief && !regular.has(sid), ...e, covers: 0 });
  }
  const byRank = pool.some((c) => c.rank != null);
  const restOk = (sid, i, k, t) => {
    const h = rules.min_rest_hours; if (h == null || !t) return true;
    const s = mins(t[0]) + 1440 * i, e = mins(t[1]) + 1440 * i + (mins(t[1]) <= mins(t[0]) ? 1440 : 0);
    for (const j of [i - 1, i + 1]) for (const x of [...on('CASHIER', sid, j), ...on('SUPPORT', sid, j)]) {
      if (x.kind === 'SB' || !x.from || !x.to) continue;
      const xs = mins(x.from) + 1440 * j, xe = mins(x.to) + 1440 * j + (mins(x.to) <= mins(x.from) ? 1440 : 0);
      if (j < i && s - xe < h * 60) return false; if (j > i && xs - e < h * 60) return false;
    }
    return true;
  };
  const free = (c, i, b, k) => {
    if (gone(c.sid, i) || c.off === wdOf(days[i]) || c.cannot.has(wdOf(days[i])) || !c.kinds.has(k) || c.never.has(`${b}|${k}`)) return null;
    const now_ = on('CASHIER', c.sid, i).filter((x) => x.kind !== 'SB');
    if (now_.length) {
      if (now_.some((x) => clash(x.kind, k))) return null;
      if (!(rules.double === 'YES' || (rules.double === 'SAME' && now_.every((x) => x.branch_id === b)))) return null;
    }
    if (!restOk(c.sid, i, k, timesFor(b, k))) return null;
    const pi = c.pref.indexOf(b), tier = pi >= 0 ? 'pref' : c.cover ? (c.cover.includes(b) ? 'cover' : null) : 'any';
    if (!tier) return null;
    const busyToday = now_.length > 0;
    let group;
    // with a recorded cover order, everyone at their preferred branches comes first in that order (also a
    // cashier covering after their own shift), then everyone else anywhere in that order, then kitchen workers
    const after = byRank ? 1 : 2;
    if (c.kitchen) group = tier === 'pref' ? 4 : 5;
    else if (!c.standby) { if (!busyToday || tier !== 'pref') return null; group = after; } // a regular cashier: only after their own shift, never on a day off
    else if (busyToday) { if (tier !== 'pref') return null; group = after; }
    else group = tier === 'pref' ? 1 : 3;
    return byRank ? [group, c.rank ?? 99, pi >= 0 ? pi : 99, c.covers, c.st.staff_no] : [group, pi >= 0 ? pi : 99, c.covers, c.st.staff_no];
  };
  const better = (a, b) => { for (let j = 0; j < a.length; j++) { if (a[j] < b[j]) return true; if (a[j] > b[j]) return false; } return false; };
  const covered = (i, b, k) => [...cells.entries()].some(([key, m]) => key.startsWith('CASHIER|') && (m.get(i) || []).some((x) => x.branch_id === b && (x.kind === k || x.kind === 'DN')));
  const offOf = (i, b, k) => { // whose day off this is: a regular cashier who works this branch and shift that week but not today
    for (const sid of regular) {
      if (on('CASHIER', sid, i).length) continue;
      const w = isAway(leave, sid, days[i]) ? null : Math.floor(i / 7); // a leave can fill the week: look at every day of the draft
      for (let j = w == null ? 0 : w * 7; j < (w == null ? N : Math.min(N, w * 7 + 7)); j++) if (on('CASHIER', sid, j).some((x) => x.branch_id === b && !x.note && (x.kind === k || x.kind === 'DN'))) return { no: ST(sid).staff_no, leave: isAway(leave, sid, days[i]) };
    }
    return null;
  };
  const open = [];
  for (let i = 0; i < N; i++) {
    const gaps = [];
    for (const p of places) { if (!covered(i, p.branch_id, 'N')) gaps.push({ p, k: 'N' }); if (p.two && !covered(i, p.branch_id, 'D')) gaps.push({ p, k: 'D' }); }
    for (const g of gaps) { g.c = pool.map((c) => [c, free(c, i, g.p.branch_id, g.k)]).filter(([, key]) => key).sort((a, b) => (better(a[1], b[1]) ? -1 : better(b[1], a[1]) ? 1 : 0)).map(([c]) => c); }
    gaps.sort((a, b) => a.c.length - b.c.length || (a.p.rank ?? 99) - (b.p.rank ?? 99) || a.p.label.localeCompare(b.p.label) || a.k.localeCompare(b.k));
    // the whole day at once: someone already given a shift today is only moved if another person can take it over
    const held = new Map(), mine = (c) => [...held.entries()].filter(([, x]) => x === c).map(([g]) => g);
    const fits = (c, g, without) => {
      for (const h of mine(c)) {
        if (h === without) continue;
        if (clash(h.k, g.k) || !(rules.double === 'YES' || (rules.double === 'SAME' && h.p.branch_id === g.p.branch_id)) || !c.pref.includes(g.p.branch_id)) return false;
      }
      return true;
    };
    const take = (g, seen) => {
      for (const c of g.c) if (!seen.has(c) && fits(c, g, null)) { seen.add(c); held.set(g, c); return true; } // someone free first
      for (const c of g.c) {
        if (seen.has(c)) continue; seen.add(c);
        for (const h of mine(c)) { if (!fits(c, g, h)) continue; held.delete(h); held.set(g, c); if (take(h, seen)) return true; held.delete(g); held.set(h, c); }
      }
      return false;
    };
    for (const g of gaps) take(g, new Set());
    // then let people swap when that puts more of them at branches they prefer (nothing is left open by it)
    const keyOf = (c, g) => (g.c.includes(c) ? free(c, i, g.p.branch_id, g.k) : null);
    for (let guard = 0, changed = true; changed && guard < 300; guard++) {
      changed = false;
      const list = [...held.entries()];
      outer: for (const [g1, c1] of list) {
        for (const c of g1.c) { // a better person who is still free today
          if (c === c1) break;
          if (!mine(c).length && fits(c, g1, null)) { held.set(g1, c); changed = true; break outer; }
        }
        for (const [g2, c2] of list) {
          if (g1 === g2 || c1 === c2) continue;
          const k12 = keyOf(c1, g2), k21 = keyOf(c2, g1); if (!k12 || !k21) continue;
          const k11 = keyOf(c1, g1), k22 = keyOf(c2, g2);
          const now = [k11[0] + k22[0], k11[1] + k22[1]], sw = [k12[0] + k21[0], k12[1] + k21[1]];
          if (!(sw[0] < now[0] || (sw[0] === now[0] && sw[1] < now[1]))) continue;
          held.set(g1, c2); held.set(g2, c1);
          if (fits(c2, g1, g1) && fits(c1, g2, g2)) { changed = true; break outer; }
          held.set(g1, c1); held.set(g2, c2);
        }
      }
    }
    for (const g of gaps) {
      const bestC = held.get(g) || null, whose = offOf(i, g.p.branch_id, g.k);
      if (!bestC) { open.push({ day: days[i], label: g.p.label, shift: g.k, whose: whose?.no ?? null }); continue; }
      const t = timesFor(g.p.branch_id, g.k);
      const note = (whose ? `covers ${whose.no}'s ${whose.leave ? 'leave' : 'day off'}` : 'covers an open shift') + (bestC.kitchen && kwNeedSS && g.k === 'N' ? ' (the branch needs support services)' : '');
      put('CASHIER', bestC.sid, i, { kind: g.k, branch_id: g.p.branch_id, from: t?.[0] ?? null, to: t?.[1] ?? null, note });
      bestC.covers += 1;
    }
  }
  // reliefs with nothing to cover that day stand by
  for (const c of pool) if (c.standby) for (let i = 0; i < N; i++) if (!gone(c.sid, i) && c.off !== wdOf(days[i]) && !c.cannot.has(wdOf(days[i])) && !on('CASHIER', c.sid, i).length) cell('CASHIER', c.sid).set(i, [{ kind: 'SB', branch_id: null, from: null, to: null, note: null }]);
  for (const c of pool.slice().sort((a, b) => a.st.staff_no.localeCompare(b.st.staff_no))) if (!order.CASHIER.includes(c.sid) && cells.get(`CASHIER|${c.sid}`)?.size) order.CASHIER.push(c.sid);
  rep.covers = pool.filter((c) => c.covers).map((c) => ({ ...who(c.st), covers: c.covers, kitchen: c.kitchen })).sort((a, b) => b.covers - a.covers);
  rep.open = open;

  // 3. support services, night by night: the ranked branches in order, then branches where a kitchen
  //    worker is the cashier; each person only at branches on their own list
  const ranked = places.filter((p) => p.rank != null).sort((a, b) => a.rank - b.rank);
  const ss = [];
  const supportIds = new Set([...actives.filter((sid) => F(sid).roles.includes('SUPPORT')), ...B.people.filter((p) => p.job === 'SUPPORT' && !F(p.staff_id).roles.length).map((p) => p.staff_id)]);
  for (const sid of supportIds) {
    const st = ST(sid); if (goneBy(st, d0) || pool.some((c) => c.sid === sid) || regular.has(sid)) continue;
    const f = F(sid); if (awayAll(f)) { rep.dropped.push({ ...who(st), why: f.scheduling }); continue; }
    // support services work evenings: never at a branch whose evening shift this person never works
    const e = eff(sid), list = [...e.pref, ...(e.cover || []).filter((b) => !e.pref.includes(b))].filter((b) => !e.never.has(`${b}|N`));
    if (!e.kinds.has('N')) { rep.not_used.push({ ...who(st), why: e.kinds.size ? 'NOT_EVENINGS' : 'NO_SHIFTS' }); continue; }
    if (!list.length) { rep.not_used.push({ ...who(st), why: 'NO_BRANCHES' }); continue; }
    if (e.off == null && (rules.off_per_week || 0) > 0) { rep.not_used.push({ ...who(st), why: 'NO_DAY_OFF' }); continue; }
    ss.push({ sid, st, list, off: e.off, cannot: e.cannot });
  }
  ss.sort((a, b) => a.st.staff_no.localeCompare(b.st.staff_no));
  const kwNight = (i) => { const out = new Set(); for (const c of pool) if (c.kitchen) for (const x of on('CASHIER', c.sid, i)) if ((x.kind === 'N' || x.kind === 'DN') && x.branch_id) out.add(x.branch_id); return out; };
  for (let i = 0; i < N; i++) {
    const avail = ss.filter((p) => p.off !== wdOf(days[i]) && !p.cannot.has(wdOf(days[i])) && !gone(p.sid, i));
    const kw = kwNeedSS ? [...kwNight(i)].filter((b) => !ranked.some((p) => p.branch_id === b)).sort((a, b) => placeOf.get(a).label.localeCompare(placeOf.get(b).label)) : [];
    const need = [...ranked.map((p) => p.branch_id), ...kw];
    const assign = matchNight(avail, need);
    for (const [b, p] of assign) { const t = timesFor(b, 'N'); put('SUPPORT', p.sid, i, { kind: 'N', branch_id: b, from: t?.[0] ?? null, to: t?.[1] ?? null, note: null }); }
  }
  for (const p of ss) if (cells.get(`SUPPORT|${p.sid}`)?.size) order.SUPPORT.push(p.sid);

  // 4. on the chosen days, reliefs who are only standing by work as support services at the
  //    highest-ranked branches that have none that night
  let asSupport = 0;
  for (let i = 0; i < N; i++) {
    if (!standbyDays.has(wdOf(days[i]))) continue;
    const have = new Set(); for (const [key, m] of cells) if (key.startsWith('SUPPORT|')) for (const x of m.get(i) || []) have.add(x.branch_id);
    const missing = ranked.filter((p) => !have.has(p.branch_id));
    for (const c of pool.filter((x) => x.standby && x.kinds.has('N'))) {
      const l = on('CASHIER', c.sid, i);
      if (!missing.length || l.length !== 1 || l[0].kind !== 'SB') continue;
      const at = missing.findIndex((m) => !c.never.has(`${m.branch_id}|N`)); // not at a branch whose evening they never work
      if (at < 0) continue;
      const p = missing.splice(at, 1)[0], t = timesFor(p.branch_id, 'SP');
      cell('CASHIER', c.sid).set(i, [{ kind: 'SP', branch_id: p.branch_id, from: t?.[0] ?? null, to: t?.[1] ?? null, note: null }]);
      asSupport += 1;
    }
  }
  rep.as_support = asSupport;

  // 5. the rules checked against the draft (only pointed at; nothing is changed)
  const k = rules.off_per_week, maxRun = rules.max_days_in_row;
  for (const [key, m] of cells) {
    const [job, s] = key.split('|'), sid = Number(s), c = pool.find((x) => x.sid === sid);
    if (c && c.kitchen) continue;
    const st = ST(sid);
    if (k != null) for (let w = 0; w * 7 + 6 < N; w++) { let off = 0; for (let j = w * 7; j < w * 7 + 7; j++) if (!(m.get(j) || []).length && !(job === 'CASHIER' && on('SUPPORT', sid, j).length)) off += 1; if (off < k) { rep.few_offs.push({ ...who(st), week: w + 1 }); break; } }
    if (maxRun) { let run = 0, top = 0; for (let j = 0; j < N; j++) { if ((m.get(j) || []).some((x) => x.kind !== 'SB')) { run += 1; top = Math.max(top, run); } else run = 0; } if (top > maxRun) rep.long_runs.push({ ...who(st), days: top }); }
  }
  rep.fallback = [...fallback.values()];
  const everyone = new Set([...order.CASHIER, ...order.SUPPORT]);
  rep.on_leave = onLeaveList(leave, [...new Set([...everyone, ...regular, ...B.people.map((p) => p.staff_id)])].map(ST), days);
  for (const sid of everyone) if (F(sid).note) rep.notes.push({ ...who(ST(sid)), note: F(sid).note });

  const shifts = [];
  for (const job of ['CASHIER', 'SUPPORT']) for (const sid of order[job]) for (const [i, l] of [...(cells.get(`${job}|${sid}`) || new Map()).entries()].sort((a, b) => a[0] - b[0]))
    l.forEach((x, n) => shifts.push({ job, staff_id: sid, day: days[i], seq: n + 1, kind: x.kind, branch_id: x.branch_id, workplace: null, from: x.from, to: x.to, note: x.note }));
  const people = [];
  for (const job of ['CASHIER', 'SUPPORT']) order[job].forEach((sid, n) => people.push({ job, staff_id: sid, position: n + 1, hours: F(sid).daily_hours ?? null, label: null, hide_off: hideOff.has(`${job}|${sid}`) ? 1 : 0 }));
  return { places: places.map((p) => ({ branch_id: p.branch_id, label: p.label, two_shifts: p.two == null ? null : p.two ? 1 : 0, support_rank: p.rank })), people, shifts };
}

// One night of support services: fill the branches in order without ever taking away the last
// person a branch higher up needs; then let each person go as high on their own list as possible.
function matchNight(avail, need) {
  const assign = new Map(), listOf = (p) => p.list;
  const holder = (p) => { for (const [b, q] of assign) if (q === p) return b; return null; };
  const cands = (b, not) => avail.filter((p) => p !== not && listOf(p).includes(b)).sort((x, y) => listOf(x).indexOf(b) - listOf(y).indexOf(b) || x.st.staff_no.localeCompare(y.st.staff_no));
  const refill = (b, seen) => { // someone else takes branch b so its person can move
    for (const p of cands(b, assign.get(b))) { if (seen.has(p)) continue; seen.add(p); const h = holder(p); if (h == null || refill(h, seen)) { assign.set(b, p); return true; } }
    return false;
  };
  const place = (b, seen) => {
    for (const p of cands(b)) { if (seen.has(p)) continue; seen.add(p); const h = holder(p); if (h == null || refill(h, seen)) { assign.set(b, p); return true; } }
    return false;
  };
  for (const b of need) if (!assign.has(b)) place(b, new Set());
  for (let guard = 0, changed = true; changed && guard < 500; guard++) {
    changed = false;
    outer: for (const b1 of [...assign.keys()]) for (const b2 of [...assign.keys()]) {
      if (b1 === b2) continue;
      const p1 = assign.get(b1), p2 = assign.get(b2), l1 = listOf(p1), l2 = listOf(p2);
      if (!l1.includes(b2) || !l2.includes(b1)) continue;
      if (l1.indexOf(b2) + l2.indexOf(b1) < l1.indexOf(b1) + l2.indexOf(b2)) { assign.set(b1, p2); assign.set(b2, p1); changed = true; break outer; }
    }
  }
  for (let round = 0; round < 3; round++) {
    const used = new Set(assign.values());
    for (const p of avail.filter((x) => !used.has(x))) {
      for (const b of listOf(p)) {
        const q = assign.get(b); if (!q) continue;
        const alt = listOf(q).filter((x) => !assign.has(x)).sort((x, y) => (need.includes(x) ? 0 : 1) - (need.includes(y) ? 0 : 1) || (need.includes(x) ? need.indexOf(x) - need.indexOf(y) : 0) || listOf(q).indexOf(x) - listOf(q).indexOf(y));
        if (alt.length) { assign.set(alt[0], q); assign.set(b, p); used.add(p); break; }
      }
    }
  }
  const used = new Set(assign.values());
  for (const p of avail) if (!used.has(p)) { const b = listOf(p).find((x) => !assign.has(x)); if (b != null) { assign.set(b, p); used.add(p); } }
  return assign;
}

// ───────────────────────── build, check, save ─────────────────────────
function buildSchedule(db, user, body = {}) {
  schedOnly(user);
  const kind = body.kind === 'CALLCENTER' ? 'CALLCENTER' : body.kind === 'BRANCH' ? 'BRANCH' : null;
  if (!kind) throw bad('Choose what to build');
  const base = pickBase(db, kind, body.base_id ?? null);
  const start = reqDate(body.start, 'first day');
  const weeks = whole(body.weeks, 'Weeks', 1, MAX_WEEKS);
  if (weeks == null) throw bad('Write how many weeks');
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  const rules = rulesOf(db), errors = [];
  const rep = { kind, base: base ? { id: base.id, name: base.name, version: base.version, start_date: base.start_date, end_date: base.end_date } : null, rules: ruleView(rules),
    dropped: [], moved: [], added: [], not_placed: [], not_used: [], cannot: [], closed: [], closed_shifts: [], fallback: [], notes: [], covers: [], open: [], few_offs: [], long_runs: [], rule_gaps: [], notes_cc: [], cc_fixed_blocked: [] };
  if (base && base.end_date >= start) rep.overlaps_base = true;
  const built = kind === 'CALLCENTER' ? buildCallCenter(db, base, days, rules, body, errors, rep) : buildBranch(db, base, days, rules, body, errors, rep);
  const name = text(body.name, 'Name', 120) || (kind === 'BRANCH' ? 'Cashiers and support services' : 'Call center');
  const out = { saved: false, ready: !errors.length, errors, name, start, end: days[days.length - 1], days: days.length, report: rep };
  if (!built) { if (body.confirm) throw bad('This draft cannot be saved yet — see what is listed'); return out; }
  // what deserves a look, the same way as on a loaded schedule
  const brName = new Map(db.prepare('SELECT id, branch_name FROM branches').all().map((b) => [b.id, b.branch_name]));
  const d = {
    places: built.places.map((p) => ({ ref: `b${p.branch_id}`, label: p.label, branch: true, two_shifts: p.two_shifts == null ? null : !!p.two_shifts, support_rank: p.support_rank })),
    people: built.people.map((p) => { const st = staffRow(db, p.staff_id), f = factsOf(db, p.staff_id); return { job: p.job, staff_id: p.staff_id, staff_no: st.staff_no, status: st.status, left_on: st.left_on, roles_known: f.roles.length > 0, kitchen: f.roles.includes('KITCHEN') }; }),
    shifts: built.shifts.map((x) => ({ job: x.job, staff_id: x.staff_id, day: x.day, kind: x.kind, place: x.branch_id ? `b${x.branch_id}` : null, place_label: x.branch_id ? brName.get(x.branch_id) : null })),
  };
  const look = SC.internal.lookAt({ kind, start_date: start, end_date: out.end }, d);
  const byKind = {}; for (const x of built.shifts) byKind[x.kind] = (byKind[x.kind] || 0) + 1;
  out.summary = { people: { CASHIER: built.people.filter((p) => p.job === 'CASHIER').length, SUPPORT: built.people.filter((p) => p.job === 'SUPPORT').length, AGENT: built.people.filter((p) => p.job === 'AGENT').length },
    shifts: built.shifts.length, by_kind: byKind, places: built.places.length,
    gaps: look.gaps.length, support_open: look.support_open.length, support_total: look.support_places * days.length, kitchen_nights: look.kitchen_nights.length };
  out.look = { gaps: look.gaps.map((g) => ({ day: g.day, label: g.label, shift: g.shift })), support_open: look.support_open.map((g) => ({ day: g.day, label: g.label })), kitchen_nights: look.kitchen_nights.map((g) => ({ day: g.day, label: g.label, staff_no: g.staff_no })) };
  if (!body.confirm) return out;
  if (!out.ready) throw bad('This draft cannot be saved yet — see what is listed');
  return db.tx(() => {
    const t = now();
    const extra = { build: { made_at: t, base: rep.base, weeks, options: kind === 'CALLCENTER' ? { day_need: body.day_need, agents: (body.agents || []).map((a) => ({ staff_id: Number(a.staff_id), min_day: a.min_day ?? null })) } : { standby_days: Array.isArray(body.standby_days) ? body.standby_days : rules.no_off_days || [] }, summary: out.summary, report: rep, look: out.look } };
    const sid = lastId(db.prepare('INSERT INTO schedules (name, kind, start_date, end_date, version, status, draft, source_file, extra, created_by, created_at, updated_at) VALUES (?,?,?,?,1,\'ACTIVE\',1,NULL,?,?,?,?)')
      .run(name, kind, start, out.end, JSON.stringify(extra), user.id, t, t));
    const insP = db.prepare('INSERT INTO schedule_places (schedule_id, position, branch_id, workplace, two_shifts, support_rank) VALUES (?,?,?,?,?,?)');
    built.places.forEach((p, i) => insP.run(sid, i + 1, p.branch_id, null, p.two_shifts, p.support_rank));
    const insM = db.prepare('INSERT INTO schedule_people (schedule_id, job, staff_id, position, hours, label, hide_off) VALUES (?,?,?,?,?,?,?)');
    for (const p of built.people) insM.run(sid, p.job, p.staff_id, p.position, p.hours, p.label, p.hide_off);
    const insS = db.prepare('INSERT INTO schedule_shifts (schedule_id, job, staff_id, day, seq, kind, branch_id, workplace, time_from, time_to, note) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
    for (const x of built.shifts) insS.run(sid, x.job, x.staff_id, x.day, x.seq, x.kind, x.branch_id, x.workplace, x.from, x.to, x.note);
    const line = base ? `Draft made by the schedule builder from "${base.name}" (version ${base.version}), the staffing facts and the rules` : 'Draft made by the schedule builder from the staffing facts and the rules';
    db.prepare('INSERT INTO schedule_changes (schedule_id, version, changed_at, changed_by, text, cells) VALUES (?,1,?,?,?,?)').run(sid, t, user.id, line, built.shifts.length);
    audit(db, user, 'SCHEDULE_BUILT', 'staff_schedule', sid, `Draft schedule "${name}" made by the schedule builder: ${start} to ${out.end}, ${built.shifts.length} shifts`);
    return { ...out, saved: true, id: sid };
  });
}

module.exports = { buildOptions, buildSchedule, internal: { matchNight, distribute } };
