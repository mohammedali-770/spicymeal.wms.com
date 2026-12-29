'use strict';
/* SpicyMeal ERP — HR: employee files, clocking in and out, attendance, leave, overtime, payroll, advances,
   end of service, letters and reports. What each person may see is decided by the server; these screens only
   show what came back. Loaded before app.js; uses its helpers (and finance.js's) at call time. */

const HR_ST = { MANAGER: ['With the manager', 'b-SUBMITTED'], HR: ['With HR', 'b-ASSIGNED'], CFO: ['With the CFO', 'b-ASSIGNED'], APPROVED: ['Approved', 'b-RECEIVED'], REFUSED: ['Refused', 'b-REJECTED'], CANCELLED: ['Cancelled', 'b-CANCELLED'],
  DRAFT: ['Draft', 'b-DRAFT'], CHECKED: ['With the CFO', 'b-SUBMITTED'], PAID: ['Paid', 'b-RECEIVED'], PENDING: ['Waiting for HR', 'b-SUBMITTED'], ACTIVE: ['In the file', 'b-RECEIVED'], REPLACED: ['Replaced', 'b-DRAFT'], REMOVED: ['Removed', 'b-CANCELLED'],
  W_NEW: ['Not opened yet', 'b-SUBMITTED'], W_SEEN: ['Opened, not confirmed', 'b-SUBMITTED'], W_READ: ['Read and confirmed', 'b-RECEIVED'], WITHDRAWN: ['Withdrawn', 'b-CANCELLED'], GIVEN: ['Awarded', 'b-RECEIVED'], AW_OFF: ['Award withdrawn', 'b-CANCELLED'],
  ASKED: ['Waiting for the colleague', 'b-SUBMITTED'], YOUR_ANSWER: ['Waiting for your answer', 'b-SUBMITTED'], ACCEPTED: ['With the manager', 'b-SUBMITTED'], COLLEAGUE_NO: ['Refused by the colleague', 'b-REJECTED'], REJECTED: ['Refused by the manager', 'b-REJECTED'], EXPIRED: ['Swap expired', 'b-REJECTED'] };
const hrBadge = (s) => `<span class="badge ${HR_ST[s]?.[1] || ''}">${HR_ST[s]?.[0] || esc(s)}</span>`;
const DAY_ST = { ON_TIME: ['On time', 'b-RECEIVED'], LATE: ['Late', 'b-SUBMITTED'], LEFT_EARLY: ['Left early', 'b-SUBMITTED'], EXTRA: ['Extra time', 'b-ASSIGNED'], ABSENT: ['Absent', 'b-REJECTED'], MISSING_PUNCH: ['Missing punch', 'b-REJECTED'],
  LEAVE: ['On leave', 'b-ASSIGNED'], HOLIDAY: ['Public holiday', 'b-DRAFT'], DAY_OFF: ['Day off', 'b-DRAFT'], NOT_SCHEDULED: ['Not scheduled', 'b-DRAFT'], IN_NOW: ['In now', 'b-RECEIVED'], NOT_IN_YET: ['Not in yet', 'b-SUBMITTED'],
  UPCOMING: ['Shift later', 'b-DRAFT'], DAY_OFF_WORKED: ['Worked on a day off', 'b-ASSIGNED'], HOLIDAY_WORKED: ['Worked on a holiday', 'b-ASSIGNED'], NO_TIMES: ['Shift times not set', 'b-DRAFT'], SENT_LATE: ['Sent late (offline)', 'b-SUBMITTED'] };
const dayBadges = (st) => st.map((k) => `<span class="badge ${DAY_ST[k]?.[1] || ''}">${DAY_ST[k]?.[0] || esc(k)}</span>`).join(' ');
const hrMins = (m) => (m ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : '—');
const isHrM = () => state.me?.role === 'HR_MANAGER';
// Where HR money is paid from (audit MO-11, PA-5): the bank account of a transfer, the petty cash box of cash. The
// fields appear only once the company has a bank account (or a box); then the server insists on the choice.
async function paySourceFields(kinds, { back = false } = {}) {
  const src = await GET('/api/hr/pay-sources');
  const f = [], both = kinds.length > 1;
  if (kinds.includes('BANK') && src.banks.length) f.push({ name: 'bank_account_id', label: both ? 'Bank account (if by bank transfer)' : 'Paid from bank account', options: src.banks.map((b) => [b.id, `${b.name}${b.last4 ? ` ····${b.last4}` : ''}`]) });
  if (kinds.includes('CASH') && src.boxes.length) f.push({ name: 'box_id', label: both ? 'Petty cash box (if in cash)' : back ? 'Petty cash box the cash goes back to' : 'Petty cash box the cash comes from', options: src.boxes.map((b) => [b.id, b.name]) });
  return f;
}
const hrPay = () => ['HR_MANAGER', 'ACCOUNTANT', 'CFO'].includes(state.me?.role);
const hrFiles = () => ['HR_MANAGER', 'ACCOUNTANT', 'CFO', 'ADMIN'].includes(state.me?.role);
const hrTile = (v, l, href, hot) => `<a class="card tile ${hot ? 'hot' : ''}" href="${href}"><div class="v">${v}</div><div class="l">${l}</div></a>`;
const hrCard = (title, inner, actions = '') => `<div class="card"><div class="card-h"><h2>${title}</h2>${actions ? `<div class="row">${actions}</div>` : ''}</div>${inner}</div>`;
const hrTable = (head, rows, empty = 'Nothing here.') => (rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : `<div class="empty">${empty}</div>`);
const hrKv = (l, v) => `<div><div class="k">${l}</div><div class="v">${v || '<span class="muted">Not recorded</span>'}</div></div>`;
// a file chosen in a form, read as base64 for the server
const readAsData = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('The file could not be read')); r.readAsDataURL(file); });
// A document for the file or a leave paper: photos are shrunk in the browser first (a phone photo is 3-8 MB; the hosted site refuses
// requests over 4.5 MB before the server sees them), and a PDF that is still too big is refused here with a clear message.
const HR_FILE_MAX = 3 * 1024 * 1024;
const hrShrink = (file, size = 1600) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => {
    const k = Math.min(1, size / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.8));
  };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(tr('That file is not a photo'))); };
  img.src = url;
});
async function hrFileData(file) {
  if (!file || !file.size) return undefined;
  let data = /^image\//.test(file.type) ? await hrShrink(file) : await readAsData(file);
  if (/^image\//.test(file.type) && data.length > HR_FILE_MAX * 4 / 3) data = await hrShrink(file, 1000);
  if (data.length > HR_FILE_MAX * 4 / 3) throw new Error(tr('The file is too large (at most 3 MB). Scan it smaller or send a photo of it.'));
  return data;
}
async function hrDownload(path, name) {
  const res = await fetch(path, { credentials: 'same-origin' });
  if (!res.ok) { let m = `Request failed (${res.status})`; try { m = (await res.json()).error || m; } catch { /* text */ } throw new Error(m); }
  const blob = await res.blob(), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const monthOpts = (cur) => { const out = []; let m = state.me.today.slice(0, 7); for (let i = 0; i < 18; i++) { out.push(opt(m, monthName(m), cur)); m = prevMonth(m); } return out.join(''); };

// ───────────────────────── HR home ─────────────────────────
const reqName = (x) => (x.kind === 'LEAVE' ? 'Leave request' : x.label);
const HR_FLAG = { NO_PIN: 'Workplace not on the map', AWAY: 'Away from the workplace', LOW_ACCURACY: 'Location not exact', MOCK_LOCATION: 'Fake location app', SENT_LATE: 'Sent later' };

async function HrHome(main) {
  const h = await GET('/api/hr/home');
  const b = h.board || {}, hc = h.headcount;
  const waiting = (h.waiting || []).reduce((a, x) => a + x.n, 0);
  main.innerHTML = head('HR', `Today ${fmtDate(h.today)}`, isHrM() ? '<a class="btn primary" href="#/hr/requests">Requests waiting</a>' : '') + `<div class="stack">
    <div class="tiles">
      ${h.board ? hrTile(b.in, 'In today', '#/hr/board') + hrTile(b.late, 'Late today', '#/hr/board', b.late) + hrTile(b.absent + b.not_in_yet, 'Not in', '#/hr/board', b.absent) + hrTile(b.leave, 'On leave', '#/hr/board') : ''}
      ${isHrM() ? hrTile(waiting, 'Requests waiting for HR', '#/hr/requests', waiting) : ''}
      ${h.team_waiting ? hrTile(h.team_waiting, 'Waiting for you as manager', '#/hr/requests', true) : ''}
      ${h.expiring !== undefined ? hrTile(h.expiring, 'Documents expiring in 30 days', '#/hr/documents', h.expiring) : ''}
      ${h.custody_left ? hrTile(h.custody_left, 'Left and still hold custody', '#/hr/custody', true) : ''}
      ${h.phones ? hrTile(h.phones, 'New phones to approve', '#/hr/phones', true) : ''}
      ${h.docs_to_check ? hrTile(h.docs_to_check, 'Documents to check', '#/hr/people', true) : ''}
      ${hc ? hrTile(hc.active, 'Working now', '#/hr/people') + hrTile(`${hc.saudization_pct}%`, 'Saudization', '#/hr/reports') : ''}
      ${h.payroll_due ? hrTile(monthName(h.payroll_due), 'Payroll to make', '#/hr/payroll', true) : ''}
      ${h.last_run ? hrTile(monthName(h.last_run.month), HR_ST[h.last_run.status]?.[0] || h.last_run.status, `#/hr/payroll/${h.last_run.id}`) : ''}
    </div>
    ${isHrM() ? `<div class="note"><b>Before go-live:</b> <span>check the leave figures and GOSI rates in</span> <a href="#/hr/settings">HR settings</a>, <span>pin each workplace on the map in</span> <a href="#/hr/sites">Workplaces</a>, <span>and give each employee a login from their file.</span></div>` : ''}</div>`;
}

// ───────────────────────── today's board ─────────────────────────
async function HrBoard(main, _p, query) {
  const r = await GET('/api/hr/board?' + qs({ day: query.day || '', place: query.place || '' }));
  const t = r.totals;
  main.innerHTML = head(hrFiles() ? 'Attendance today' : 'My team today', fmtDate(r.day), exportBtns()) + `<div class="stack">
    ${filterForm('hbf', `<label class="f">Date<input class="input" type="date" name="day" value="${esc(r.day)}"></label>`)}
    <div class="tiles">${hrTile(t.scheduled, 'Scheduled', '#/hr/board')}${hrTile(t.in, 'Clocked in', '#/hr/board')}${hrTile(t.late, 'Late', '#/hr/board', t.late)}${hrTile(t.absent, 'Absent', '#/hr/board', t.absent)}${hrTile(t.not_in_yet, 'Not in yet', '#/hr/board')}${hrTile(t.leave, 'On leave', '#/hr/board')}${hrTile(t.missing, 'Missing punch', '#/hr/board', t.missing)}</div>
    ${hrCard('People', hrTable(['Number', 'Name', 'Workplace', 'Shift', 'Time in', 'Time out', 'Status'], r.rows.map((x) => `<tr class="click" data-href="#/hr/attendance/${x.staff_id}?month=${r.day.slice(0, 7)}"><td class="code" data-noi18n>${esc(x.staff_no)}</td><td data-noi18n>${esc(x.name)}</td><td>${esc(x.place || '')}</td>
      <td>${x.shift ? `${esc(x.shift.label)} <span class="muted" data-noi18n>${esc(x.shift.from || '')}–${esc(x.shift.to || '')}</span>` : '—'}</td><td data-noi18n>${x.in || '—'}</td><td data-noi18n>${x.out || '—'}</td><td>${dayBadges(x.status)}${x.late_min ? ` <span class="muted" data-noi18n>+${x.late_min}m</span>` : ''}</td></tr>`), 'Nobody is scheduled.'))}</div>`;
  onFilter(main, 'hbf', '#/hr/board');
  clickRows(main);
  wireExport(main, `attendance-${r.day}`, () => [{ name: 'Attendance', header: ['Number', 'Name', 'Workplace', 'Shift', 'From', 'To', 'Time in', 'Time out', 'Late (min)', 'Status'], rows: r.rows.map((x) => [x.staff_no, x.name, x.place || '', x.shift?.label || '', x.shift?.from || '', x.shift?.to || '', x.in || '', x.out || '', x.late_min, x.status.map((k) => DAY_ST[k]?.[0] || k).join(', ')]) }]);
}

// ───────────────────────── one person's month ─────────────────────────
async function HrPersonMonth(main, { id }, query) {
  const m = query.month || state.me.today.slice(0, 7);
  const r = await GET('/api/hr/attendance?' + qs({ month: m, staff_id: id || '' }));
  const t = r.totals, mine = !id;
  main.innerHTML = head(mine ? 'My attendance' : `<span data-noi18n>${esc(r.staff.name)}</span>`, `${monthName(r.month)}${r.closed ? ' · <span class="badge b-DRAFT">Closed by HR</span>' : ''}`, `${mine ? '' : `<a class="btn" href="#/hr/people/${r.staff.id}">File</a>`}<button class="btn" id="fixb">${mine ? 'Ask for a fix' : 'Fix a day'}</button>${exportBtns()}`) + `<div class="stack">
    ${filterForm('hmf', `<label class="f">Month<select class="input" name="month">${monthOpts(r.month)}</select></label>`)}
    <div class="tiles">${hrTile(Math.round(t.worked_min / 6) / 10, 'Hours worked', '#')}${hrTile(t.late_days, 'Days late', '#', t.late_days)}${hrTile(hrMins(t.late_min), 'Time late', '#')}${hrTile(t.absent_days, 'Days absent', '#', t.absent_days)}${hrTile(t.missing_punch, 'Missing punches', '#', t.missing_punch)}${hrTile(t.leave_days, 'Days on leave', '#')}${hrTile(hrMins(t.overtime_min), 'Approved overtime', '#')}</div>
    ${hrCard('Days', hrTable(['Date', 'Shift', 'Time in', 'Time out', 'Worked', 'Status', ''], r.days.slice().reverse().map((d) => `<tr><td data-noi18n>${fmtDate(d.day)}</td><td>${d.shift ? `${esc(d.shift.label)} <span class="muted" data-noi18n>${esc(d.shift.from || '')}–${esc(d.shift.to || '')}</span>` : d.holiday ? esc(d.holiday) : '—'}</td>
      <td data-noi18n>${d.in || '—'}</td><td data-noi18n>${d.out || '—'}</td><td data-noi18n>${hrMins(d.worked_min)}</td><td>${dayBadges(d.status)}${d.late_min ? ` <span class="muted" data-noi18n>+${d.late_min}m</span>` : ''}${d.leave ? ` <span class="muted">${esc(d.leave.type || '')}</span>` : ''}</td>
      <td>${d.punches ? `<button class="btn sm" data-day="${d.day}">Punches</button>` : ''}</td></tr>`), 'No days yet this month.'))}</div>`;
  onFilter(main, 'hmf', mine ? '#/me/attendance' : `#/hr/attendance/${id}`);
  wireExport(main, `attendance-${r.staff.staff_no}-${r.month}`, () => [{ name: 'Days', header: ['Date', 'Shift', 'From', 'To', 'Time in', 'Time out', 'Worked (min)', 'Late (min)', 'Status'], rows: r.days.map((d) => [d.day, d.shift?.label || '', d.shift?.from || '', d.shift?.to || '', d.in || '', d.out || '', d.worked_min, d.late_min, d.status.map((k) => DAY_ST[k]?.[0] || k).join(', ')]) }]);
  for (const b of $$('[data-day]', main)) b.onclick = async () => {
    const list = await GET('/api/hr/punches?' + qs({ staff_id: r.staff.id, day: b.dataset.day }));
    const ref = r.staff.photo_at ? `<div class="row" style="gap:12px;align-items:center;margin-bottom:12px"><img src="/api/hr/people/${r.staff.id}/photo?v=${encodeURIComponent(r.staff.photo_at)}" alt="Reference photo" loading="lazy" style="width:64px;height:64px;object-fit:cover;border-radius:8px"><span class="muted">Reference photo from the employee file. Compare it with each selfie.</span></div>` : '';
    await dialog({ title: `Punches ${fmtDate(b.dataset.day)}`, ok: '', cancel: 'Close', wide: true, body: ref + hrTable(['Time', 'In/out', 'How', 'Distance', 'Notes', 'Selfie'], list.map((p) => `<tr${p.void_at ? ' style="opacity:.5;text-decoration:line-through"' : ''}><td data-noi18n>${p.time}</td><td>${p.kind === 'IN' ? 'Clock in' : 'Clock out'}</td><td>${p.source === 'FIX' ? 'Correction' : 'App'}${p.sent_late ? ' · sent late' : ''}</td>
      <td data-noi18n>${p.distance_m != null ? `${p.distance_m} m` : '—'}</td><td>${String(p.flags || '').split(/[ ,]+/).filter(Boolean).map((f) => `<span>${esc(HR_FLAG[f] || f)}</span>`).join(', ')}${p.void_reason ? ` <span data-noi18n>${esc(p.void_reason)}</span>` : ''}</td><td>${p.has_selfie ? `<img src="/api/hr/punches/${p.id}/selfie" alt="Selfie" loading="lazy" style="width:64px;height:64px;object-fit:cover;border-radius:8px">` : ''}</td></tr>`)) });
  };
  $('#fixb', main).onclick = async () => {
    const v = await formModal({ title: mine ? 'Ask for a fix' : 'Fix a day', ok: 'Send', note: `<div class="muted" style="margin-bottom:10px">${mine ? 'Your manager and then HR approve it. The original punches stay on record.' : 'HR approves it. The original punches stay on record.'}</div>`,
      fields: [{ name: 'day', label: 'Date', type: 'date', value: state.me.today, required: true }, { name: 'in_time', label: 'Right clock in time (optional)', type: 'time' }, { name: 'out_time', label: 'Right clock out time (optional)', type: 'time' }, { name: 'reason', label: 'Reason', required: true, full: true }],
      save: (v) => api('POST', '/api/hr/fixes', { ...v, staff_id: mine ? undefined : r.staff.id }) });
    if (v) { toast('Sent'); router(); }
  };
}

// ───────────────────────── clock in and out (the "Me" screen) ─────────────────────────
// A random key kept on this phone: HR approves one phone per person.
function hrDeviceKey() {
  let k = localStorage.getItem('hr.device');
  if (!k) { const a = new Uint8Array(18); crypto.getRandomValues(a); k = Array.from(a, (x) => x.toString(16).padStart(2, '0')).join(''); localStorage.setItem('hr.device', k); }
  return k;
}
const hrDeviceLabel = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android phone' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows computer' : 'Device'; };
function hrLocate() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('This phone cannot share its location'));
    navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      (e) => rej(new Error(e.code === 1 ? 'Allow location for this app to clock in' : 'Your location could not be found. Go outside or near a window and try again.')), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}
// Punches that could not be sent (no internet) wait on the phone and go when it is back online. The phone's clock can be
// changed, so it never sets the time: the page's own timer says how long the punch waited, and the server takes that off
// its own time. The timer stops when the page is closed (and on some phones while the screen is off); then the two clocks
// disagree, nothing is claimed, and the server asks for a fix instead.
const HR_QUEUE = 'hr.queue', HR_PAGE = Math.random().toString(36).slice(2);
const hrTick = () => ({ page: HR_PAGE, ms: performance.now(), wall: Date.now() });
function hrQueuedBody({ pressed, ...body }) {
  const n = hrTick(), waited = pressed?.page === n.page ? n.ms - pressed.ms : -1;
  return waited >= 0 && Math.abs(n.wall - pressed.wall - waited) < 5000 ? { ...body, waited_ms: Math.round(waited) } : body;
}
async function hrFlushQueue() {
  const q = JSON.parse(localStorage.getItem(HR_QUEUE) || '[]');
  if (!q.length || !navigator.onLine) return 0;
  const left = [];
  for (const p of q) { try { await api('POST', '/api/hr/me/punch', hrQueuedBody(p)); } catch (e) { if (e.offline) left.push(p); else toast(e.message, true); } }
  localStorage.setItem(HR_QUEUE, JSON.stringify(left));
  return q.length - left.length;
}
window.addEventListener('online', () => { hrFlushQueue().then((n) => { if (n) toast(`${n} punch(es) sent`); }).catch(() => {}); });

async function MeClock(main) {
  await hrFlushQueue().catch(() => {});
  const [r, awards] = await Promise.all([GET('/api/hr/me/today'), awardsNow()]);
  const t = r.today, inNow = !!r.clocked_in;
  const queued = JSON.parse(localStorage.getItem(HR_QUEUE) || '[]').length;
  main.innerHTML = head(`<span data-noi18n>${esc(r.staff.name)}</span>`, fmtDate(t.day), '') + `<div class="stack">
    ${r.device === 'PENDING' ? '<div class="note warn">A new phone is waiting for HR to approve it.</div>' : ''}
    ${queued ? `<div class="note warn"><span data-noi18n>${queued}</span> <span>punch(es) are waiting for the internet and will be sent by themselves.</span></div>` : ''}
    <div class="card card-b" style="text-align:center">
      <div class="muted">${t.shift ? `<span>Today</span>: <b>${esc(t.shift.label)}</b> <span data-noi18n>${esc(t.shift.from || '')}–${esc(t.shift.to || '')}</span>${t.shift.place ? ` · ${esc(t.shift.place)}` : ''}` : t.leave ? `<span>On leave</span>: ${esc(t.leave.type || '')}` : t.holiday ? esc(t.holiday) : t.scheduled ? 'Day off' : 'No shift recorded for today'}</div>
      <div style="font-size:2.2rem;font-weight:700;margin:12px 0" data-noi18n>${inNow ? `${tr('In since')} ${r.clocked_in.since}` : t.out ? `${tr('Out at')} ${t.out}` : '—'}</div>
      <div>${dayBadges(t.status)}</div>
      <video id="cam" playsinline muted style="width:220px;height:220px;object-fit:cover;border-radius:50%;margin:16px auto;display:none;background:#000"></video>
      <div class="row" style="justify-content:center;margin-top:12px"><button class="btn primary" id="punch" style="min-width:220px;min-height:56px;font-size:1.1rem">${inNow ? 'Clock out' : 'Clock in'}</button></div>
      <div class="muted" style="margin-top:10px">Your location and a selfie are taken when you press the button.</div>
    </div>
    ${isInstalled() ? '' : installCard().replace('Put SpicyMeal on your home screen so it opens like an app, full screen.', 'Put SpicyMeal on your home screen: one tap on the icon opens this Clock in button.')}
    ${awardCards(awards)}
    ${hrCard('Next two weeks', hrTable(['Date', 'Shift', 'Where'], r.next.map((d) => `<tr><td data-noi18n>${fmtDate(d.day)}</td><td>${d.shift ? `${esc(d.shift.label)} <span class="muted" data-noi18n>${esc(d.shift.from || '')}–${esc(d.shift.to || '')}</span>` : d.holiday ? esc(d.holiday) : d.off ? 'Day off' : '—'}</td><td>${esc(d.shift?.place || '')}</td></tr>`)))}
    <div class="row"><a class="btn" href="#/me/attendance">My attendance</a><a class="btn" href="#/me/leave">My leave</a><a class="btn" href="#/me/swaps">Shift swaps</a><a class="btn" href="#/me/payslips">My payslips</a><a class="btn" href="#/me/requests">Advances, letters and documents</a></div></div>`;
  wireInstall(main);
  $('#punch', main).onclick = (e) => busy(e.target, async () => {
    const kind = inNow ? 'OUT' : 'IN';
    const where = await hrLocate();
    const selfie = await hrSelfie($('#cam', main));
    const pressed = hrTick();
    const body = { kind, ...where, selfie, device_key: hrDeviceKey(), device_label: hrDeviceLabel(), device_time: new Date().toISOString() };
    try {
      const out = await api('POST', '/api/hr/me/punch', body);
      toast(kind === 'IN' ? 'Clocked in' : 'Clocked out');
      if (out.flags?.includes('NO_PIN')) toast('Saved. Your workplace is not on the map yet; HR will check this punch.');
    } catch (x) {
      if (!x.offline) throw x;
      const q = JSON.parse(localStorage.getItem(HR_QUEUE) || '[]'); q.push({ ...body, offline: true, pressed }); localStorage.setItem(HR_QUEUE, JSON.stringify(q));
      toast('No internet: keep this page open until the punch is sent. If you close it, ask for a fix.');
    }
    router();
  });
}
// A photo from the front camera, taken live (not from the gallery), made small before sending.
async function hrSelfie(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This phone cannot use its camera here. Open the app, or a browser such as Chrome or Safari.');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } }, audio: false }); } catch { throw new Error('Allow the camera for this app to clock in'); }
  try {
    video.srcObject = stream; video.style.display = 'block';
    await video.play();
    await new Promise((r) => setTimeout(r, 900)); // let the camera settle its light
    const c = document.createElement('canvas'), s = Math.min(video.videoWidth, video.videoHeight) || 320;
    c.width = 320; c.height = 320;
    c.getContext('2d').drawImage(video, (video.videoWidth - s) / 2, (video.videoHeight - s) / 2, s, s, 0, 0, 320, 320);
    return c.toDataURL('image/jpeg', 0.75);
  } finally { stream.getTracks().forEach((x) => x.stop()); video.style.display = 'none'; }
}

// ───────────────────────── leave ─────────────────────────
async function MeLeave(main, _p, query) {
  const r = await GET('/api/hr/leave' + (query.staff ? `?staff_id=${query.staff}` : ''));
  const bal = (b) => (!b.known ? `<span class="muted">${esc(b.note || '')}</span>` : b.per === 'YEAR' && b.balance !== undefined ? `<b data-noi18n>${b.available}</b> <span class="muted">available</span>${b.pending ? ` · <span data-noi18n>${b.pending}</span> <span class="muted">waiting</span>` : ''}${b.over_carry ? `<div class="muted"><span data-noi18n>${b.over_carry}</span> <span>more are above the carry-over limit: only HR can grant them</span></div>` : ''}`
    : b.limit ? `<b data-noi18n>${b.available}</b> <span class="muted">of</span> <span data-noi18n>${b.limit}</span> <span class="muted">left this service year</span>` : b.max_days ? `<span class="muted">Up to</span> <span data-noi18n>${b.max_days}</span> <span class="muted">days</span>${b.used_before ? ' · <span class="muted">already taken</span>' : ''}` : '<span class="muted">As agreed</span>');
  main.innerHTML = head(query.staff ? `<span data-noi18n>${esc(r.staff.name)}</span>` : 'My leave', '', '<button class="btn primary" id="lv">Ask for leave</button>') + `<div class="stack">
    ${hrCard('What you have', hrTable(['Leave type', 'Balance'], r.balances.map((b) => `<tr><td>${esc(b.type.name)}${b.type.needs_doc ? ' <span class="muted">(document needed)</span>' : ''}</td><td>${bal(b)}</td></tr>`)))}
    ${hrCard('Requests', hrTable(['Leave type', 'From', 'To', 'Days', 'Status', ''], r.requests.map((x) => `<tr class="click" data-href="#/hr/requests/${x.id}"><td>${esc(x.type_name || '')}</td><td data-noi18n>${fmtDate(x.start_date)}</td><td data-noi18n>${fmtDate(x.end_date)}</td><td data-noi18n>${x.days}</td><td>${hrBadge(x.status)}</td><td></td></tr>`), 'No leave asked for yet.'))}</div>`;
  clickRows(main);
  $('#lv', main).onclick = async () => {
    const types = r.balances.map((b) => [b.type.id, b.type.name]);
    const v = await formModal({ title: 'Ask for leave', ok: 'Send', note: '<div class="muted" style="margin-bottom:10px">Your manager approves first, then HR. Public holidays and your days off are not counted in working-day leave.</div>',
      fields: [{ name: 'type_id', label: 'Leave type', options: types, required: true }, { name: 'start_date', label: 'First day', type: 'date', required: true }, { name: 'end_date', label: 'Last day of leave', type: 'date', required: true },
        { name: 'file', label: 'Medical report or other document (if needed)', type: 'file', attrs: 'accept="application/pdf,image/jpeg,image/png"' }, { name: 'reason', label: 'Note (optional)', full: true }],
      save: async (v) => { const f = await hrFileData(v.file); const out = await api('POST', '/api/hr/leave', { type_id: v.type_id, start_date: v.start_date, end_date: v.end_date, reason: v.reason, data: f, staff_id: query.staff || undefined }); if (out.warning) toast(out.warning); } });
    if (v) { toast('Sent'); router(); }
  };
}

// ───────────────────────── shift swaps ─────────────────────────
// What a person has on a day: the shift, its hours and the place, or a day off. Written as in "Next two weeks".
const swHas = (o) => (o.off ? 'Day off' : o.shifts.map((x) => `${esc(SC_KIND[x.kind] || x.label)}${x.from && x.to ? ` <span class="muted" data-noi18n>${esc(x.from)}–${esc(x.to)}</span>` : ''}${x.place ? ` · <span data-noi18n>${esc(x.place)}</span>` : ''}`).join('<br>'));
const swHasText = (o) => (o.off ? tr('Day off') : o.shifts.map((x) => `${tr(SC_KIND[x.kind] || x.label)}${x.from && x.to ? ` ${x.from}–${x.to}` : ''}${x.place ? ` · ${x.place}` : ''}`).join(' + '));
// one line for each day of the swap; with two days the lines stay whole, so the columns read across
const swLines = (w, f) => w.days.map((d) => `<div${w.days.length > 1 ? ' style="white-space:nowrap"' : ''}>${f(d)}</div>`).join('');
const swWho = (p) => `<span data-noi18n dir="auto">${esc(p.staff_no)} · ${esc(p.name)}</span>`;
// one person of a swap on the approval list: the name, then for each day what they have now and what they get
const swSide = (w, p, has, gets) => `${swWho(p)}${w.days.map((d) => `<div>${w.days.length > 1 ? `<span class="muted" data-noi18n>${fmtDate(d.day)}</span><br>` : ''}<span class="muted">Has now:</span> ${swHas(has(d))}<br><span class="muted">Gets:</span> ${swHas(gets(d))}</div>`).join('')}`;
async function MeSwaps(main) {
  const r = await GET('/api/hr/me/swaps');
  const free = r.my_days.filter((d) => !d.busy);
  // my side of a swap: what I have now and what I would have after it
  const mineOf = (w, d) => (w.side === 'OTHER' ? d.theirs : d.mine), theirsOf = (w, d) => (w.side === 'OTHER' ? d.mine : d.theirs);
  const acts = (w) => `${w.can.answer ? `<button class="btn sm danger" data-sw="${w.id}" data-a="no">Refuse</button><button class="btn sm primary" data-sw="${w.id}" data-a="yes">Agree</button>` : ''}${w.can.cancel ? `<button class="btn sm" data-sw="${w.id}" data-a="cancel">Cancel request</button>` : ''}`;
  const note = (w) => [w.reason, w.answer_note, w.decide_note].filter(Boolean).map((t) => `<div class="muted" data-noi18n dir="auto">${esc(t)}</div>`).join('');
  main.innerHTML = head('Shift swaps', 'Swap a coming shift with a colleague who has the same job. It counts once a manager approves it.', free.length ? '<button class="btn primary" id="swn">Ask for a swap</button>' : '') + `<div class="stack">
    ${r.to_answer ? `<div class="note warn"><span>Swap requests waiting for your answer:</span> <b data-noi18n>${r.to_answer}</b></div>` : ''}
    ${r.approver ? hrCard('Waiting for your approval', hrTable(['Date', 'Asked by', 'Colleague', 'Reason', ''], r.to_approve.map((w) => `<tr><td data-noi18n>${swLines(w, (d) => fmtDate(d.day))}</td>
      <td>${swSide(w, w.asker, (d) => d.mine, (d) => d.theirs)}</td><td>${swSide(w, w.other, (d) => d.theirs, (d) => d.mine)}</td><td>${note(w) || '—'}</td>
      <td><button class="btn sm danger" data-sw="${w.id}" data-a="reject">Refuse</button><button class="btn sm primary" data-sw="${w.id}" data-a="approve">Approve</button></td></tr>`), 'Nothing is waiting for you.')) : ''}
    ${r.linked ? hrCard('My swaps', hrTable(['Date', say('With', 'مع'), 'You have', 'You get', 'Status', ''], r.swaps.map((w) => `<tr><td data-noi18n>${swLines(w, (d) => fmtDate(d.day))}</td><td>${swWho(w.side === 'OTHER' ? w.asker : w.other)}${w.side === 'OTHER' ? ' <span class="muted">asked you</span>' : ''}</td>
      <td>${swLines(w, (d) => swHas(mineOf(w, d)))}</td><td>${swLines(w, (d) => swHas(theirsOf(w, d)))}</td><td>${hrBadge(w.can.answer ? 'YOUR_ANSWER' : w.status === 'REFUSED' && w.side !== 'OTHER' ? 'COLLEAGUE_NO' : w.status)}${note(w)}</td><td>${acts(w)}</td></tr>`), 'No swaps asked for yet.')) : ''}
    ${r.linked ? hrCard('My coming shifts', hrTable(['Date', 'Shift', ''], r.my_days.map((d) => `<tr><td data-noi18n>${fmtDate(d.day)}</td><td>${swHas(d)}</td><td>${d.busy ? '<span class="badge b-SUBMITTED">Swap waiting</span>' : ''}</td></tr>`), 'You are not on a schedule for the coming days, so there is nothing to swap.')) : ''}
    ${r.decided.length ? hrCard('Decided by you', hrTable(['Date', 'Who', 'Status', 'Decided'], r.decided.map((w) => `<tr><td data-noi18n>${swLines(w, (d) => fmtDate(d.day))}</td><td>${swWho(w.asker)}<br>${swWho(w.other)}</td><td>${hrBadge(w.status)}${note(w)}</td><td data-noi18n>${fmtTime(w.decided_at)}</td></tr>`))) : ''}</div>`;
  const swn = $('#swn', main);
  if (swn) swn.onclick = async () => {
    const v = await formModal({ title: 'Ask for a swap', ok: 'Send', note: '<div class="muted" style="margin-bottom:10px">Your colleague answers first, then a manager approves. The schedule changes only after the approval.</div>',
      fields: [{ name: 'day', label: 'Your day', options: [['', '—'], ...free.map((d) => [d.day, `${fmtDate(d.day)} · ${swHasText(d)}`])], required: true },
        { name: 'with_staff_id', label: 'Colleague', options: [['', '—']], required: true },
        { name: 'day2', label: 'A day you give in return (optional)', options: [['', '—']], full: true }, { name: 'reason', label: 'Note (optional)', full: true }],
      onOpen: (form) => {
        const fill = (sel, rows, first = '—') => { sel.innerHTML = [['', first], ...rows].map(([k, l]) => opt(k, l)).join(''); };
        const day = form.elements.day, col = form.elements.with_staff_id, day2 = form.elements.day2, err = $('.dlg-err', form);
        for (const el of [day, col, day2]) el.setAttribute('data-noi18n', '');
        // the lists of the next field come from the server: the field waits while they load, and a failure shows in the form
        let turn = 0;
        const load = async (sel, q, rows) => {
          const mine = ++turn;
          sel.disabled = true; err.hidden = true;
          try { const o = await GET('/api/hr/me/swaps/options?' + qs(q)); if (mine === turn) fill(sel, ...rows(o)); } catch (x) { if (mine === turn) { err.textContent = x.message || String(x); err.hidden = false; } } finally { if (mine === turn) sel.disabled = false; }
        };
        day.onchange = async () => {
          fill(col, []); fill(day2, []);
          if (day.value) await load(col, { day: day.value }, (o) => [o.colleagues.map((p) => [p.staff_id, `${p.staff_no} · ${p.name} · ${swHasText(p)}`]), o.colleagues.length ? '—' : tr('Nobody to swap with on this day')]);
        };
        col.onchange = async () => {
          fill(day2, []);
          if (day.value && col.value) await load(day2, { day: day.value, with: col.value }, (o) => [o.second_days.map((d) => [d.day, `${fmtDate(d.day)} · ${tr('You')}: ${swHasText(d.mine)} · ${tr('Colleague')}: ${swHasText(d.theirs)}`])]);
        };
      },
      save: (v) => api('POST', '/api/hr/me/swaps', { day: v.day, with_staff_id: v.with_staff_id, day2: v.day2 || undefined, reason: v.reason }) });
    if (v) { toast('Sent'); router(); }
  };
  for (const b of $$('[data-sw]', main)) b.onclick = async () => {
    const id = b.dataset.sw, a = b.dataset.a;
    const ask = { yes: ['Agree to the swap', 'Agree', 'Note (optional)', false, 'answer', { accept: true }, 'Sent'], no: ['Refuse', 'Refuse', 'Reason', true, 'answer', { accept: false }, 'Refused'],
      approve: ['Approve', 'Approve', 'Note (optional)', false, 'decide', { approve: true }, 'Approved'], reject: ['Refuse', 'Refuse', 'Reason', true, 'decide', { approve: false }, 'Refused'],
      cancel: ['Cancel request', 'Cancel request', '', false, 'cancel', {}, 'Cancelled'] }[a];
    const v = await formModal({ title: ask[0], ok: ask[1], note: a === 'approve' ? '<div class="muted" style="margin-bottom:10px">The schedule changes at once and both people are told.</div>' : a === 'cancel' ? '<div class="muted" style="margin-bottom:10px">The request is taken back and your colleague is told.</div>' : '',
      fields: ask[2] ? [{ name: 'note', label: ask[2], required: ask[3], full: true }] : [], save: (v) => api('POST', `/api/hr/swaps/${id}/${ask[4]}`, { ...ask[5], note: v.note }) });
    if (v) { toast(ask[6]); router(); }
  };
}

// ───────────────────────── requests ─────────────────────────
const REQ_WHAT = (x) => {
  const d = x.data || {};
  if (x.kind === 'LEAVE') return `${esc(d.type_name || '')} · <span data-noi18n>${fmtDate(d.start_date)} – ${fmtDate(d.end_date)} (${d.days})</span>`;
  if (x.kind === 'FIX') return `<span data-noi18n>${fmtDate(d.day)}${d.in_time ? ` in ${d.in_time}` : ''}${d.out_time ? ` out ${d.out_time}` : ''}</span>`;
  if (x.kind === 'OVERTIME') return `<span data-noi18n>${fmtDate(d.day)} · ${hrMins(d.minutes_ok ?? d.minutes)}</span>${d.planned ? ' <span class="muted">planned</span>' : ''}`;
  if (x.kind === 'ADVANCE') return `<span data-noi18n>SAR ${sar(d.amount_h)} / ${d.months}</span> <span class="muted">months</span>`;
  if (x.kind === 'LETTER') return esc({ SALARY: 'Salary certificate', EMPLOYMENT: 'Employment letter', EXPERIENCE: 'Experience letter' }[d.kind] || '');
  return '';
};
async function HrRequests(main, _p, query) {
  const box = query.box || '';
  const r = await GET('/api/hr/requests?' + qs({ box, kind: query.kind || '' }));
  const tabs = [['', 'Waiting for me'], ...(state.me.team_size ? [['team', 'My team']] : []), ...(state.me.staff_id ? [['mine', 'Mine']] : []), ...(isHrM() || state.me.role === 'CFO' ? [['all', 'All']] : [])];
  main.innerHTML = head('Requests', 'Leave, attendance fixes, overtime, advances and letters', state.me.team_size ? '<button class="btn" id="otb">Plan overtime</button>' : '') + `<div class="seg no-print" style="margin-bottom:14px">${tabs.map(([k, l]) => `<a href="#/hr/requests${k ? `?box=${k}` : ''}" class="${box === k ? 'on' : ''}">${l}</a>`).join('')}</div>
    ${hrCard('Requests', hrTable(['#', 'Person', 'What', 'Details', 'Asked', 'Status'], r.requests.map((x) => `<tr class="click" data-href="#/hr/requests/${x.id}"><td data-noi18n>${x.id}</td><td data-noi18n>${esc(x.name || '')}</td><td>${esc(reqName(x))}</td><td>${REQ_WHAT(x)}</td><td data-noi18n>${fmtTime(x.created_at)}</td><td>${hrBadge(x.status)}</td></tr>`), box ? 'No requests.' : 'Nothing is waiting for you.'))}`;
  clickRows(main);
  const otb = $('#otb', main);
  if (otb) otb.onclick = async () => {
    const people = (await GET('/api/hr/people')).employees.filter((p) => p.id !== state.me.staff_id);
    const v = await formModal({ title: 'Plan overtime', ok: 'Send to HR', fields: [{ name: 'staff_id', label: 'Person', options: people.map((p) => [p.id, `${p.staff_no} · ${p.name}`]), required: true }, { name: 'day', label: 'Date', type: 'date', value: state.me.today, required: true },
      { name: 'minutes', label: 'Minutes', type: 'number', value: 60, required: true, attrs: 'min="15" max="720" step="15"' }, { name: 'reason', label: 'Reason', required: true, full: true }],
      save: async (v) => { const o = await api('POST', '/api/hr/overtime', { ...v, minutes: Number(v.minutes) }); if (o.warning) toast(o.warning); } });
    if (v) { toast('Sent'); router(); }
  };
}
async function HrRequest(main, { id }) {
  const r = await GET('/api/hr/requests/' + id);
  const d = r.data, lv = r.leave;
  main.innerHTML = head(`<span>${esc(reqName(r))}</span> <span data-noi18n>#${r.id}</span>`, `<span data-noi18n>${esc(r.name)}</span> · ${hrBadge(r.status)}`, `${r.can.cancel ? '<button class="btn" id="rcancel">Cancel request</button>' : ''}${r.can.decide ? '<button class="btn danger" id="rno">Refuse</button><button class="btn primary" id="ryes">Approve</button>' : ''}`) + `<div class="stack">
    <div class="card card-b"><div class="form-grid">${hrKv('What', REQ_WHAT(r))}${hrKv('Reason', r.reason ? `<span data-noi18n>${esc(r.reason)}</span>` : '')}${hrKv('Workplace', esc(r.place || ''))}${hrKv('Asked by', `<span data-noi18n>${esc(r.created_by_name || '')}</span>`)}
      ${d.doc ? hrKv('Document', `<a href="/api/hr/leave/${r.id}/document" target="_blank" rel="noopener">${say('Open', 'فتح')}</a>`) : d.doc_private ? hrKv('Document', `<span class="muted">${say('Attached; opens for HR, the CFO and the person', 'مرفق؛ يفتحه الموارد البشرية والمدير المالي وصاحب الطلب')}</span>`) : ''}${r.letter ? hrKv('Letter', `<a href="#/hr/letters/${r.letter.id}" data-noi18n>${esc(r.letter.ref_no)}</a>`) : ''}</div></div>
    ${lv ? `<div class="card card-b"><div class="form-grid">${lv.balance?.available !== undefined ? hrKv('Available before', `<span data-noi18n>${lv.balance.available}</span>`) + hrKv('Left after', `<span data-noi18n>${lv.after}</span>`) : ''}${hrKv('Others in the team away', lv.team_away.length ? lv.team_away.map((x) => `<div data-noi18n>${esc(x.name)} · ${fmtDate(x.start_date)}–${fmtDate(x.end_date)}</div>`).join('') : '<span class="muted">Nobody</span>')}</div>${lv.warning ? `<div class="note warn" style="margin-top:10px">${esc(lv.warning)}</div>` : ''}</div>` : ''}
    ${hrCard('Steps', hrTable(['When', 'Who', 'Step', 'Decision', 'Note'], r.steps.map((s) => `<tr><td data-noi18n>${fmtTime(s.at)}</td><td data-noi18n>${esc(s.by_name)}</td><td>${esc({ ASK: 'Asked', MANAGER: 'Manager', HR: 'HR', CFO: 'CFO' }[s.step] || s.step)}</td><td>${esc({ ASKED: 'Asked', APPROVED: 'Approved', REFUSED: 'Refused', CANCELLED: 'Cancelled' }[s.decision] || s.decision)}${s.data?.minutes_ok !== undefined ? ` <span data-noi18n>(${hrMins(s.data.minutes_ok)})</span>` : ''}</td><td data-noi18n>${esc(s.note || '')}</td></tr>`)))}</div>`;
  const yes = $('#ryes', main), no = $('#rno', main), cancel = $('#rcancel', main);
  if (yes) yes.onclick = async () => {
    const fields = [{ name: 'note', label: 'Note (optional)', full: true }];
    if (r.kind === 'OVERTIME') fields.unshift({ name: 'minutes', label: `Minutes approved (asked: ${d.minutes})`, type: 'number', value: d.minutes_ok ?? d.minutes, attrs: `min="0" max="${d.minutes}"` });
    const v = await formModal({ title: 'Approve', ok: 'Approve', fields, save: (v) => api('POST', `/api/hr/requests/${r.id}/decide`, { approve: true, note: v.note, minutes: v.minutes !== undefined ? Number(v.minutes) : undefined }) });
    if (v) { toast('Approved'); router(); }
  };
  if (no) no.onclick = async () => {
    const v = await formModal({ title: 'Refuse', ok: 'Refuse', fields: [{ name: 'note', label: 'Reason', required: true, full: true }], save: (v) => api('POST', `/api/hr/requests/${r.id}/decide`, { approve: false, note: v.note }) });
    if (v) { toast('Refused'); router(); }
  };
  if (cancel) cancel.onclick = async () => {
    const v = await formModal({ title: 'Cancel request', ok: 'Cancel request', fields: [{ name: 'reason', label: 'Reason', full: true, required: r.status === 'APPROVED' }], save: (v) => api('POST', `/api/hr/requests/${r.id}/cancel`, v) });
    if (v) { toast('Cancelled'); router(); }
  };
}

// ───────────────────────── employees ─────────────────────────
async function HrPeople(main, _p, query) {
  const r = await GET('/api/hr/people?' + qs({ status: query.status || '' }));
  if (r.team_only) {
    main.innerHTML = head('My team', '') + hrCard('People', hrTable(['Number', 'Name', 'Job title', 'Workplace'], r.employees.map((p) => `<tr class="click" data-href="#/hr/attendance/${p.id}"><td class="code" data-noi18n>${esc(p.staff_no)}</td><td data-noi18n>${esc(p.name)}</td><td>${esc(p.job_title || '')}</td><td>${esc(p.place || '')}</td></tr>`)));
    clickRows(main); return;
  }
  const s = r.summary, q = (query.search || '').toLowerCase();
  const list = r.employees.filter((p) => !q || `${p.staff_no} ${p.name} ${p.name_en || ''}`.toLowerCase().includes(q));
  main.innerHTML = head('Employees', 'Files come from the staff list; HR adds the rest here.', `${isHrM() ? '<a class="btn" href="#/hr/pay-upload">Upload pay from Excel</a>' : ''}${exportBtns()}`) + `<div class="stack">
    <div class="tiles">${hrTile(s.active, 'Working now', '#/hr/people')}${hrTile(s.saudi, 'Saudi', '#/hr/reports')}${hrTile(s.without_login, 'Without a login', '#/hr/people', s.without_login)}${hrTile(s.incomplete, 'Files not complete', '#/hr/people', s.incomplete)}</div>
    ${filterForm('hpf', `<label class="f">Search<input class="input" name="search" value="${esc(query.search || '')}" placeholder="Number or name"></label><label class="f">Status<select class="input" name="status">${opt('', 'Working now', query.status)}${opt('left', 'Has left', query.status)}${opt('all', 'Everyone', query.status)}</select></label>`)}
    ${hrCard(`<span>People</span> · <span data-noi18n>${list.length}</span>`, hrTable(['Number', 'Name', 'Job title', 'Workplace', 'Manager', 'Login', 'Documents', 'Not filled in'], list.map((p) => `<tr class="click" data-href="#/hr/people/${p.id}"><td class="code" data-noi18n>${esc(p.staff_no)}</td><td data-noi18n>${esc(p.name)}</td><td>${esc(p.job_title || '')}</td><td>${esc(p.place || '')}</td><td data-noi18n>${esc(p.manager_name || '')}</td>
      <td>${p.has_login ? '<span class="badge b-RECEIVED">Yes</span>' : '<span class="badge b-DRAFT">No</span>'}</td><td>${p.doc_alert === 'EXPIRED' ? '<span class="badge b-REJECTED">Expired</span>' : p.doc_alert === 'SOON' ? `<span class="badge b-SUBMITTED" data-noi18n>${fmtDate(p.next_expiry)}</span>` : ''}</td><td class="muted">${p.missing.map(esc).join(', ')}</td></tr>`)))}</div>`;
  onFilter(main, 'hpf', '#/hr/people');
  clickRows(main);
  wireExport(main, 'employees', () => [{ name: 'Employees', header: ['Number', 'Name', 'Job title', 'Department', 'Workplace', 'Nationality', 'Saudi', 'Start date', 'Manager', 'Contract ends', 'Login', 'Not filled in'], rows: list.map((p) => [p.staff_no, p.name, p.job_title || '', p.department || '', p.place || '', p.nationality || '', p.saudi ? 'Yes' : 'No', p.start_date || '', p.manager_name || '', p.contract_end || '', p.has_login ? 'Yes' : 'No', p.missing.join(', ')]) }]);
}

// ───────────────────────── cashier custody (the change money a cashier carries) ─────────────────────────
const custodyWarn = (h) => (h > 0 ? `<div class="note warn" style="margin-top:10px"><span>Still holds cashier custody of</span> SAR <span data-noi18n>${sar(h)}</span>. <span>Take it back before paying. It is not deducted here.</span></div>` : '');
const custodyCard = (c, s) => (c?.entries.length || s ? hrCard('Cashier custody', `<div class="card-b"><div class="form-grid">${hrKv('Holds now', `<b>SAR <span data-noi18n>${sar(c.held_h)}</span></b>`)}</div></div>${c.entries.length ? hrTable(['Date', 'What', 'Amount (SAR)', 'Note', 'Recorded by', ''], c.entries.map((x) => `<tr><td data-noi18n>${fmtDate(x.day)}</td><td>${x.kind === 'GIVEN' ? 'Given' : 'Returned'}${x.cancelled_at ? ' <span class="badge b-CANCELLED">Cancelled</span>' : ''}</td><td class="num" data-noi18n>${x.cancelled_at ? `<s>${sar(x.amount_h)}</s>` : sar(x.amount_h)}</td>
  <td data-noi18n>${esc(x.note || '')}${x.cancel_reason ? ` ${esc(x.cancel_reason)}` : ''}</td><td data-noi18n>${esc(x.by_name)}</td><td>${s && !x.cancelled_at ? `<button class="btn sm" data-cxl="${x.id}">Cancel</button>` : ''}</td></tr>`)) : ''}`,
  s ? `${c.held_h > 0 ? '<button class="btn" id="cret">Record return</button>' : ''}${s.status === 'ACTIVE' ? '<button class="btn" id="cgive">Record custody given</button>' : ''}` : '') : '');
async function custodyForm(kind, s, held, startDate) {
  const give = kind === 'GIVEN';
  const v = await formModal({ title: give ? 'Custody given' : 'Custody returned', note: `<div class="muted" style="margin-bottom:10px"><span data-noi18n>${esc(s.staff_no)} · ${esc(s.name)}</span></div>`,
    fields: [{ name: 'amount', label: 'Amount (SAR)', required: true, value: give ? '' : sarIn(held), attrs: 'inputmode="decimal"' }, { name: 'day', label: give ? 'Date given' : 'Date returned', type: 'date', required: true, value: give && startDate && startDate <= state.me.today ? startDate : state.me.today, attrs: `max="${state.me.today}"` }, ...(await paySourceFields(['CASH'], { back: !give })), { name: 'note', label: 'Note (optional)', full: true }],
    save: (v) => api('POST', `/api/hr/people/${s.id}/custody`, { ...v, kind }) });
  if (v) { toast('Saved'); router(); }
}
function wireCustody(main, s, held, startDate) {
  const give = $('#cgive', main), ret = $('#cret', main);
  if (give) give.onclick = () => custodyForm('GIVEN', s, held, held ? null : startDate);
  if (ret) ret.onclick = () => custodyForm('RETURNED', s, held);
  for (const b of $$('[data-cxl]', main)) b.onclick = async () => {
    const v = await formModal({ title: 'Cancel this custody record?', ok: 'Cancel the record', note: '<div class="muted" style="margin-bottom:10px">For a mistake. The record stays in the file, marked as cancelled.</div>', fields: [{ name: 'reason', label: 'Reason', required: true, full: true }], save: (v) => api('POST', `/api/hr/custody/${b.dataset.cxl}/cancel`, v) });
    if (v) { toast('Cancelled'); router(); }
  };
}
async function HrCustody(main) {
  const r = await GET('/api/hr/custody');
  const t = r.totals, all = [...r.holding, ...r.not_recorded, ...r.returned];
  const who = (x) => `<td class="code" data-noi18n>${esc(x.staff_no)}</td><td data-noi18n><a href="#/hr/people/${x.id}">${esc(x.name)}</a></td><td>${esc(x.place || '')}</td>`;
  main.innerHTML = head('Cashier custody', 'The change money each cashier carries: given at signing, handed back on leaving. It is not sales cash.', exportBtns()) + `<div class="stack">
    <div class="tiles">${hrTile(sar(t.held_h), 'Held by cashiers (SAR)', '#/hr/custody')}${hrTile(t.people, 'People holding custody', '#/hr/custody')}${hrTile(r.not_recorded.length, 'Cashiers with nothing recorded', '#/hr/custody', r.not_recorded.length)}${hrTile(t.left, 'Left and still hold custody', '#/hr/custody', t.left)}</div>
    ${hrCard('Holding custody', hrTable(['Number', 'Name', 'Workplace', 'Last given', 'Holds (SAR)', ''], r.holding.map((x) => `<tr>${who(x)}<td data-noi18n>${fmtDate(x.given_on)}</td><td class="num"><b data-noi18n>${sar(x.held_h)}</b></td><td>${x.status === 'LEFT' ? '<span class="badge b-REJECTED">Has left</span> ' : ''}${isHrM() ? `<button class="btn sm" data-ret="${x.id}">Record return</button>` : ''}</td></tr>`), 'No custody recorded yet.'))}
    ${r.not_recorded.length ? hrCard('Cashiers with nothing recorded', hrTable(['Number', 'Name', 'Workplace', 'Start date', ''], r.not_recorded.map((x) => `<tr>${who(x)}<td data-noi18n>${x.start_date ? fmtDate(x.start_date) : '—'}</td><td>${isHrM() ? `<button class="btn sm" data-give="${x.id}">Record custody given</button>` : ''}</td></tr>`))) : ''}
    ${r.returned.length ? hrCard('Handed back', hrTable(['Number', 'Name', 'Workplace', 'Date returned'], r.returned.map((x) => `<tr>${who(x)}<td data-noi18n>${x.returned_on ? fmtDate(x.returned_on) : '—'}</td></tr>`))) : ''}</div>`;
  const find = (v) => all.find((x) => String(x.id) === v);
  for (const b of $$('[data-ret]', main)) b.onclick = () => { const x = find(b.dataset.ret); return custodyForm('RETURNED', x, x.held_h); };
  for (const b of $$('[data-give]', main)) b.onclick = () => { const x = find(b.dataset.give); return custodyForm('GIVEN', x, 0, x.start_date); };
  wireExport(main, 'cashier-custody', () => [{ name: 'Custody', header: ['Number', 'Name', 'Workplace', 'Last given', 'Last returned', 'Has left', 'Holds (SAR)'], rows: all.map((x) => [x.staff_no, x.name, x.place || '', x.given_on || '', x.returned_on || '', x.status === 'LEFT' ? 'Yes' : 'No', x.records ? sarNum(x.held_h) : '']) }]);
}

const DOC_KIND = { ID: 'National ID', IQAMA: 'Iqama', PASSPORT: 'Passport', CONTRACT: 'Contract', HEALTH: 'Health certificate', LICENCE: 'Driving licence', QUALIFICATION: 'Qualification', OTHER: 'Other' };
async function HrPerson(main, { id }) {
  const r = await GET('/api/hr/people/' + id);
  if (r.team_view) { location.hash = `#/hr/attendance/${id}`; return; }
  const s = r.staff, p = r.profile || {}, can = r.can;
  const sal = r.salaries?.[0];
  const days = (v) => (v ? v.split(',').map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ') : '');
  main.innerHTML = head(`<span data-noi18n>${esc(s.name)}</span>`, `<span class="code" data-noi18n>${esc(s.staff_no)}</span> · ${esc(s.job_title || '')} · ${esc(s.place || '')}${s.status === 'LEFT' ? ' · <span class="badge b-DRAFT">Has left</span>' : ''}`,
    `<a class="btn" href="#/hr/attendance/${s.id}">Attendance</a><a class="btn" href="#/me/leave?staff=${s.id}">Leave balance</a>${isHrM() && s.id !== state.me.staff_id ? `<a class="btn" href="#/hr/reviews/${s.id}">Reviews and warnings</a>` : ''}${can.edit ? '<button class="btn primary" id="pedit">Edit the file</button>' : ''}`) + `<div class="stack">
    <div class="card card-b"><div class="form-grid">
      ${hrKv('Name in Arabic', p.name_ar ? `<span data-noi18n>${esc(p.name_ar)}</span>` : '')}${hrKv('Nationality', esc(p.nationality || '') + (p.saudi ? ' <span class="badge b-RECEIVED">Saudi</span>' : ''))}${hrKv('Date of birth', p.birth_date ? fmtDate(p.birth_date) : '')}${hrKv('Gender', p.gender === 'M' ? 'Male' : p.gender === 'F' ? 'Female' : '')}
      ${hrKv('Mobile', p.mobile ? `<span data-noi18n dir="ltr">${esc(p.mobile)}</span>` : '')}${hrKv('Emergency contact', p.emergency_name ? `<span data-noi18n>${esc(p.emergency_name)} ${esc(p.emergency_phone || '')}</span>` : '')}${hrKv('ID / Iqama number', p.id_number ? `<span data-noi18n>${esc(p.id_number)}</span>` : '')}${hrKv('Passport number', p.passport_no ? `<span data-noi18n>${esc(p.passport_no)}</span>` : '')}
      ${hrKv('Direct manager', p.manager_name ? `<a href="#/hr/people/${p.manager_staff_id}" data-noi18n>${esc(p.manager_name)}</a>` : '')}${hrKv('Start date', p.start_date ? fmtDate(p.start_date) : '')}${hrKv('Probation ends', p.probation_end ? fmtDate(p.probation_end) : '')}${hrKv('Contract', p.contract_type ? `${p.contract_type === 'FIXED' ? 'Fixed term' : 'Open'}${p.contract_end ? ` <span class="muted">to</span> ${fmtDate(p.contract_end)}` : ''}` : '')}
      ${hrKv('Usual hours', p.work_start ? `<span data-noi18n>${esc(p.work_start)}–${esc(p.work_end)}</span> · ${esc(days(p.work_days))}` : '<span class="muted">As in the schedule</span>')}${hrKv('Bank', p.iban ? `<span data-noi18n>${esc(p.bank_name || '')} ${esc(p.iban)}</span>` : '')}${hrKv('GOSI number', p.gosi_no ? `<span data-noi18n>${esc(p.gosi_no)}</span>` : '')}${hrKv('Clock in', p.geo_free ? 'Anywhere (location recorded)' : 'At the workplace only')}
    </div></div>
    ${r.salaries ? hrCard('Pay', `${sal ? `<div class="card-b"><div class="form-grid">${hrKv('Basic', `SAR <span data-noi18n>${sar(sal.basic_h)}</span>`)}${hrKv('Housing', `SAR <span data-noi18n>${sar(sal.housing_h)}</span>`)}${hrKv('Transport', `SAR <span data-noi18n>${sar(sal.transport_h)}</span>`)}${hrKv('Food', `SAR <span data-noi18n>${sar(sal.food_h)}</span>`)}${hrKv('Other', `SAR <span data-noi18n>${sar(sal.other_h)}</span>`)}${hrKv('Total a month', `<b>SAR <span data-noi18n>${sar(sal.total_h)}</span></b>`)}</div></div>` : '<div class="empty">No pay recorded yet.</div>'}
      ${r.salaries.length > 1 ? hrTable(['From', 'Total', 'Reason', 'By'], r.salaries.map((x) => `<tr><td data-noi18n>${fmtDate(x.effective_from)}</td><td data-noi18n>${sar(x.total_h)}</td><td data-noi18n>${esc(x.reason)}</td><td data-noi18n>${esc(x.by_name)}</td></tr>`)) : ''}`, can.pay ? '<button class="btn" id="psal">Change pay</button>' : '') : ''}
    ${hrCard('Logins', hrTable(['Name', 'Username', 'Role', ''], r.logins.map((u) => `<tr><td data-noi18n>${esc(u.name)}</td><td class="code" data-noi18n>${esc(u.username)}</td><td>${esc(ROLE_LABEL[u.role] || u.role)}</td><td>${can.edit ? `<button class="btn sm" data-unlink="${u.id}">Unlink</button>` : ''}</td></tr>`), 'No login yet: this person cannot clock in.'),
      can.edit && s.status === 'ACTIVE' && !r.logins.length ? '<button class="btn" id="plink">Link an existing login</button><button class="btn primary" id="pnew">Make an employee login</button>' : '')}
    ${hrCard('Documents', hrTable(['Document', 'Number', 'Expires', 'Status', 'File', ''], r.documents.map((d) => `<tr><td>${esc(d.label)}</td><td data-noi18n>${esc(d.number || '')}</td><td>${d.expiry_date ? `<span data-noi18n>${fmtDate(d.expiry_date)}</span>${d.alert === 'EXPIRED' ? ' <span class="badge b-REJECTED">Expired</span>' : d.alert === 'SOON' ? ' <span class="badge b-SUBMITTED">Soon</span>' : ''}` : '—'}</td><td>${hrBadge(d.status)}</td>
      <td>${d.has_file ? `<a href="/api/hr/documents/${d.id}" target="_blank" rel="noopener">${say('Open', 'فتح')}</a>` : ''}</td><td>${isHrM() && d.status === 'PENDING' ? `<button class="btn sm" data-doc="${d.id}" data-act="accept">Accept</button><button class="btn sm" data-doc="${d.id}" data-act="refuse">Refuse</button>` : isHrM() && d.status === 'ACTIVE' ? `<button class="btn sm" data-doc="${d.id}" data-act="remove">Remove</button>` : ''}</td></tr>`)),
      isHrM() ? '<button class="btn" id="pdoc">Add a document</button>' : '')}
    ${r.photo_at !== undefined ? hrCard('Reference photo', `<div class="card-b row" style="gap:16px;align-items:center">${r.photo_at ? `<img src="/api/hr/people/${s.id}/photo?v=${encodeURIComponent(r.photo_at)}" alt="Reference photo" loading="lazy" style="width:120px;height:120px;object-fit:cover;border-radius:12px">` : ''}<div class="muted">${r.photo_at ? 'Shown beside each clock-in selfie, so a manager can check the right person clocked in.' : 'No photo yet. Add one so managers can compare it with the clock-in selfies.'}</div></div>`,
      can.photo ? `<button class="btn" id="pphoto">${r.photo_at ? 'Replace photo' : 'Add photo'}</button>${r.photo_at ? '<button class="btn" id="pphotox">Remove</button>' : ''}` : '') : ''}
    ${custodyCard(r.custody, isHrM() ? s : null)}
    ${r.team.length ? hrCard('Reports to this person', hrTable(['Name'], r.team.map((x) => `<tr class="click" data-href="#/hr/people/${x.id}"><td data-noi18n>${esc(x.name)}</td></tr>`))) : ''}
    ${r.devices?.length ? hrCard('Phones', hrTable(['Phone', 'Status', 'Since'], r.devices.map((d) => `<tr><td>${esc(d.label || 'Phone')}</td><td>${esc({ APPROVED: 'Approved', PENDING: 'Waiting for HR', REFUSED: 'Refused', REPLACED: 'Replaced' }[d.status])}</td><td data-noi18n>${fmtTime(d.decided_at || d.created_at)}</td></tr>`))) : ''}
    ${isHrM() && s.status === 'ACTIVE' ? hrCard('Leaving', '<div class="card-b muted">Work out the final settlement: end-of-service gratuity, unused leave and open advances. The CFO approves it.</div>', '<button class="btn" id="pset">Final settlement</button>') : ''}
    ${hrCard('History', hrTable(['When', 'By', 'What'], r.history.map((h) => `<tr><td data-noi18n>${fmtTime(h.at)}</td><td data-noi18n>${esc(h.by_name || '')}</td><td>${esc(h.summary)}</td></tr>`), 'No changes yet.'))}</div>`;
  clickRows(main);
  const on = (sel, fn) => { const el = $(sel, main); if (el) el.onclick = fn; };
  wireCustody(main, s, r.custody.held_h, p.start_date);
  on('#pedit', async () => {
    const people = (await GET('/api/hr/people')).employees.filter((x) => x.id !== s.id && x.status === 'ACTIVE');
    const fields = [
      { name: 'name_ar', label: 'Name in Arabic', value: p.name_ar }, { name: 'nationality', label: 'Nationality', value: p.nationality }, { name: 'saudi', label: 'Saudi', options: [['0', 'No'], ['1', 'Yes']], value: p.saudi ? '1' : '0' },
      { name: 'gender', label: 'Gender', options: [['', '—'], ['M', 'Male'], ['F', 'Female']], value: p.gender || '' }, { name: 'birth_date', label: 'Date of birth', type: 'date', value: p.birth_date },
      { name: 'mobile', label: 'Mobile', value: p.mobile }, { name: 'emergency_name', label: 'Emergency contact', value: p.emergency_name }, { name: 'emergency_phone', label: 'Emergency phone', value: p.emergency_phone },
      { name: 'id_number', label: 'ID / Iqama number', value: p.id_number }, { name: 'passport_no', label: 'Passport number', value: p.passport_no }, { name: 'border_no', label: 'Border number', value: p.border_no },
      { name: 'manager_staff_id', label: 'Direct manager', options: [['', '—'], ...people.map((x) => [x.id, `${x.staff_no} · ${x.name}`])], value: p.manager_staff_id || '' },
      { name: 'start_date', label: 'Start date', type: 'date', value: p.start_date }, { name: 'probation_end', label: 'Probation ends', type: 'date', value: p.probation_end },
      { name: 'contract_type', label: 'Contract type', options: [['', '—'], ['FIXED', 'Fixed term'], ['OPEN', say('Open', 'غير محدد المدة')]], value: p.contract_type || '' }, { name: 'contract_start', label: 'Contract start', type: 'date', value: p.contract_start }, { name: 'contract_end', label: 'Contract end', type: 'date', value: p.contract_end },
      { name: 'work_start', label: 'Usual start (if not on a schedule)', type: 'time', value: p.work_start }, { name: 'work_end', label: 'Usual end', type: 'time', value: p.work_end }, { name: 'work_days', label: 'Working days (0 = Sunday … 6 = Saturday)', value: p.work_days, placeholder: '0,1,2,3,4,6' },
      { name: 'geo_free', label: 'Can clock in away from the workplace', options: [['0', 'No'], ['1', 'Yes (drivers, sales)']], value: p.geo_free ? '1' : '0' },
      ...(isHrM() ? [{ name: 'bank_name', label: 'Bank', value: p.bank_name }, { name: 'iban', label: 'IBAN', value: p.iban, placeholder: 'SA…' }, { name: 'gosi_no', label: 'GOSI number', value: p.gosi_no }, { name: 'gosi_date', label: 'GOSI registration date', type: 'date', value: p.gosi_date }] : []),
    ];
    const v = await formModal({ title: 'Edit the file', fields, save: (v) => api('PUT', `/api/hr/people/${s.id}`, v) });
    if (v) { toast('Saved'); router(); }
  });
  on('#pphoto', async () => {
    const v = await formModal({ title: r.photo_at ? 'Replace photo' : 'Add photo', ok: 'Save', note: '<div class="muted" style="margin-bottom:10px">A clear photo of the face, like a passport photo. Only HR, the direct manager and the person can see it.</div>',
      fields: [{ name: 'file', label: 'Photo (JPEG or PNG, at most 1.5 MB)', type: 'file', attrs: 'accept="image/jpeg,image/png" required' }],
      save: async (v) => api('PUT', `/api/hr/people/${s.id}/photo`, { photo: await readAsData(v.file) }) });
    if (v) { toast('Saved'); router(); }
  });
  on('#pphotox', async () => { if (!(await modal({ title: 'Remove the reference photo?', body: 'Managers will no longer see it beside the clock-in selfies.', ok: 'Remove' }))) return; await api('DELETE', `/api/hr/people/${s.id}/photo`); toast('Removed'); router(); });
  on('#psal', async () => {
    const v = await formModal({ title: 'Change pay', ok: 'Save', note: '<div class="muted" style="margin-bottom:10px">The old pay stays on record. The new pay starts on the date you give.</div>',
      fields: [{ name: 'effective_from', label: 'Starts from', type: 'date', required: true, value: state.me.today.slice(0, 8) + '01' }, { name: 'basic', label: 'Basic (SAR)', required: true, value: sal ? sarIn(sal.basic_h) : '' }, { name: 'housing', label: 'Housing (SAR)', value: sal ? sarIn(sal.housing_h) : '' },
        { name: 'transport', label: 'Transport (SAR)', value: sal ? sarIn(sal.transport_h) : '' }, { name: 'food', label: 'Food (SAR)', value: sal ? sarIn(sal.food_h) : '' }, { name: 'other', label: 'Other allowances (SAR)', value: sal ? sarIn(sal.other_h) : '' }, { name: 'reason', label: 'Reason', required: true, full: true }],
      save: (v) => api('POST', `/api/hr/people/${s.id}/salary`, v) });
    if (v) { toast('Saved'); router(); }
  });
  on('#pnew', async () => {
    const v = await formModal({ title: 'Make an employee login', ok: 'Make login', note: '<div class="muted" style="margin-bottom:10px">The person signs in with it to clock in, ask for leave and see their payslips. They choose their own password at the first sign-in.</div>',
      fields: [{ name: 'username', label: 'Username (optional)', placeholder: `e${String(s.staff_no).toLowerCase()}` }], save: async (v) => { const out = await api('POST', `/api/hr/people/${s.id}/login`, v); await modal({ title: 'Login made', body: `<div>Username: <b class="code" data-noi18n>${esc(out.username)}</b></div><div>Temporary password: <b class="code" data-noi18n>${esc(out.temporary_password)}</b></div><div class="muted" style="margin-top:8px">Give these to the person. This password is shown only now.</div>`, ok: 'Done' }); } });
    if (v) router();
  });
  on('#plink', async () => {
    const list = await GET('/api/hr/logins');
    const v = await formModal({ title: 'Link an existing login', ok: 'Link', note: '<div class="muted" style="margin-bottom:10px">For a manager or office person who already signs in: they can then clock in and approve for their team with the same login.</div>',
      fields: [{ name: 'user_id', label: 'Login', options: list.map((u) => [u.id, `${u.name} · ${u.username} · ${ROLE_LABEL[u.role] || u.role}`]), required: true }], save: (v) => api('POST', `/api/hr/people/${s.id}/login`, v) });
    if (v) { toast('Linked'); router(); }
  });
  for (const b of $$('[data-unlink]', main)) b.onclick = async () => { if (!(await modal({ title: 'Unlink this login?', body: 'An employee login is also switched off.', ok: 'Unlink' }))) return; await api('DELETE', `/api/hr/people/${s.id}/login/${b.dataset.unlink}`); router(); };
  on('#pdoc', async () => {
    const v = await formModal({ title: 'Add a document', ok: 'Add', note: '<div class="muted" style="margin-bottom:10px">A new document of the same kind replaces the old one, which stays on record.</div>',
      fields: [{ name: 'kind', label: 'Document', options: Object.entries(DOC_KIND), required: true }, { name: 'number', label: 'Number' }, { name: 'issue_date', label: 'Issued', type: 'date' }, { name: 'expiry_date', label: 'Expires', type: 'date' },
        { name: 'file', label: 'File (PDF, JPEG or PNG)', type: 'file', attrs: 'accept="application/pdf,image/jpeg,image/png"' }, { name: 'note', label: 'Note', full: true }],
      save: async (v) => { const data = await hrFileData(v.file); return api('POST', `/api/hr/people/${s.id}/documents`, { ...v, file: undefined, data, file_name: v.file?.name }); } });
    if (v) { toast('Added'); router(); }
  });
  for (const b of $$('[data-doc]', main)) b.onclick = async () => {
    const act = b.dataset.act;
    const v = await formModal({ title: act === 'accept' ? 'Accept document' : act === 'refuse' ? 'Refuse document' : 'Remove document', ok: 'Save',
      fields: act === 'accept' ? [{ name: 'expiry_date', label: 'Expires (check it on the document)', type: 'date' }, { name: 'number', label: 'Number' }] : [{ name: 'note', label: 'Reason', required: true, full: true }],
      save: (v) => api('POST', `/api/hr/documents/${b.dataset.doc}`, { ...v, action: act }) });
    if (v) { toast('Saved'); router(); }
  };
  on('#pset', async () => {
    const reasons = [['RESIGNED', 'Resigned'], ['ENDED', 'Ended by the company'], ['CONTRACT_END', 'Contract ended'], ['DISMISSED_ART80', 'Dismissed under Article 80'], ['OTHER', 'Other']];
    const v = await formModal({ title: 'Final settlement', ok: 'Work it out', fields: [{ name: 'last_day', label: 'Last day', type: 'date', required: true, value: state.me.today }, { name: 'reason', label: 'Why they are leaving', options: reasons, required: true }],
      save: async (v) => {
        const pv = await api('POST', `/api/hr/people/${s.id}/settlement-preview`, v);
        const ok = await modal({ title: 'Final settlement', ok: 'Send to the CFO', body: `<div class="form-grid">${hrKv('Service', `<span data-noi18n>${pv.gratuity.years}</span> <span>years</span>`)}${hrKv('Monthly wage', `SAR <span data-noi18n>${sar(pv.wage_h)}</span>`)}${hrKv('End-of-service gratuity', `SAR <span data-noi18n>${sar(pv.gratuity.amount_h)}</span>${pv.gratuity.share < 1 ? ` <span class="muted" data-noi18n>(${Math.round(pv.gratuity.share * 100)}% of ${sar(pv.gratuity.full_h)})</span>` : ''}`)}
          ${hrKv('Unused leave', `<span data-noi18n>${pv.leave_days}</span> <span>days</span> · SAR <span data-noi18n>${sar(pv.leave_pay_h)}</span>`)}${hrKv('Advances still owed', `SAR <span data-noi18n>${sar(pv.advances_h)}</span>`)}${hrKv('To pay', `<b>SAR <span data-noi18n>${sar(pv.total_h)}</span></b>`)}</div>${custodyWarn(pv.custody_h)}<div class="muted" style="margin-top:8px">${esc(pv.note)}</div>` });
        if (!ok) return false;
        await api('POST', `/api/hr/people/${s.id}/settlement`, v);
      } });
    if (v) { toast('Sent to the CFO'); location.hash = '#/hr/eosb'; }
  });
}

// ───────────────────────── attendance month report and closing ─────────────────────────
async function HrAttendance(main, _p, query) {
  const m = query.month || prevMonth(state.me.today.slice(0, 7));
  const [r, st] = await Promise.all([GET('/api/hr/reports/attendance?month=' + m), hrFiles() ? GET('/api/hr/months?month=' + m) : null]);
  main.innerHTML = head('Attendance', monthName(r.month), `${st && isHrM() ? (st.closed ? '<button class="btn" id="mopen">Reopen month</button>' : `<button class="btn primary" id="mclose" ${st.ended ? '' : 'disabled'}>Close month</button>`) : ''}${mailButton('attendance')}${exportBtns()}`) + `<div class="stack">
    ${filterForm('haf', `<label class="f">Month<select class="input" name="month">${monthOpts(r.month)}</select></label>`)}
    ${st ? `<div class="note ${st.closed ? '' : 'warn'}">${st.closed ? `<b>Closed</b> <span>by</span> <span data-noi18n>${esc(st.record?.closed_by_name || '')}</span> · ${fmtTime(st.record?.closed_at)}. <span>Payroll can be made for this month.</span>` : `<b>Open.</b> ${st.waiting.length ? `<span data-noi18n>${st.waiting.length}</span> <span>request(s) for this month are still waiting.</span>` : '<span>Nothing is waiting.</span>'} <span>HR closes the month before payroll.</span>`}</div>` : ''}
    ${hrCard('People, best first', hrTable(['Number', 'Name', 'Workplace', 'Hours', 'Days late', 'Time late', 'Absent', 'Missing punch', 'Leave days', 'Overtime'], r.rows.map((x) => `<tr class="click" data-href="#/hr/attendance/${x.staff_id}?month=${r.month}"><td class="code" data-noi18n>${esc(x.staff_no)}</td><td data-noi18n>${esc(x.name)}</td><td>${esc(x.place || '')}</td><td data-noi18n>${x.worked_h}</td><td data-noi18n>${x.late_days}</td><td data-noi18n>${hrMins(x.late_min)}</td><td data-noi18n>${x.absent_days}</td><td data-noi18n>${x.missing_punch}</td><td data-noi18n>${x.leave_days}</td><td data-noi18n>${hrMins(x.overtime_min)}</td></tr>`)))}</div>`;
  onFilter(main, 'haf', '#/hr/attendance');
  clickRows(main);
  wireExport(main, `attendance-${r.month}`, () => [{ name: 'Attendance', header: ['Number', 'Name', 'Workplace', 'Hours', 'Days late', 'Minutes late', 'Absent', 'Missing punch', 'Leave days', 'Overtime (min)'], rows: r.rows.map((x) => [x.staff_no, x.name, x.place || '', x.worked_h, x.late_days, x.late_min, x.absent_days, x.missing_punch, x.leave_days, x.overtime_min]) }]);
  const close = $('#mclose', main), reopen = $('#mopen', main);
  if (close) close.onclick = (e) => busy(e.target, async () => {
    if (!(await modal({ title: `Close ${monthName(m)}?`, body: st.waiting.length ? `${st.waiting.length} request(s) are still waiting. Close anyway?` : 'Attendance, fixes and leave for this month can no longer change unless HR reopens it.', ok: 'Close month' }))) return;
    await api('POST', '/api/hr/months/close', { month: m, confirm: true }); toast('Closed'); router();
  });
  if (reopen) reopen.onclick = async () => { const v = await formModal({ title: 'Reopen month', ok: 'Reopen', fields: [{ name: 'reason', label: 'Reason', required: true, full: true }], save: (v) => api('POST', '/api/hr/months/reopen', { month: m, reason: v.reason }) }); if (v) { toast('Reopened'); router(); } };
}

// ───────────────────────── leave setup: types, holidays, balances ─────────────────────────
async function HrLeaveSetup(main) {
  const y = state.me.today.slice(0, 4);
  const [types, hol, bal] = await Promise.all([GET('/api/hr/leave-types'), GET('/api/hr/holidays?year=' + y), GET('/api/hr/reports/leave')]);
  const PAY = { FULL: 'Full pay', UNPAID: 'Unpaid', SICK: 'Sick tiers (30 full, 60 at 75%, 30 unpaid)' }, PER = { YEAR: 'Each year', EVENT: 'Each time', ONCE: 'Once in service' };
  main.innerHTML = head('Leave & Holidays', 'Starts from the Saudi Labor Law. Check each figure with HR before go-live.', isHrM() ? '<button class="btn" id="hadd">Add public holiday</button><button class="btn" id="open">Opening balance</button>' : '') + `<div class="stack">
    ${hrCard('Leave types', hrTable(['Leave type', 'Days', 'After 5 years', 'Counted in', 'Pay', 'Period', 'Document', 'Active', ''], types.map((t) => `<tr><td>${esc(t.name)}${t.name_ar ? ` <span class="muted" data-noi18n>${esc(t.name_ar)}</span>` : ''}</td><td data-noi18n>${t.days || '—'}</td><td data-noi18n>${t.days_after5 ?? '—'}</td><td>${t.counts === 'WORK' ? 'Working days' : 'Calendar days'}</td><td>${PAY[t.pay]}</td><td>${PER[t.per]}</td><td>${t.needs_doc ? 'Yes' : ''}</td><td>${t.active ? 'Yes' : 'No'}</td><td>${isHrM() ? `<button class="btn sm" data-lt="${t.id}">Change</button>` : ''}</td></tr>`)))}
    ${hrCard(`<span>Public holidays</span> <span data-noi18n>${y}</span>`, hrTable(['Date', 'Holiday', ''], hol.holidays.map((h) => `<tr><td data-noi18n>${fmtDate(h.day)}</td><td data-noi18n>${esc(h.name)}</td><td>${isHrM() ? `<button class="btn sm" data-hd="${h.day}">Remove</button>` : ''}</td></tr>`), 'No public holidays entered for this year yet (Eid al-Fitr, Eid al-Adha, Founding Day, National Day).'))}
    ${hrCard('Annual leave balances', hrTable(['Number', 'Name', 'Since', 'Earned', 'Taken', say('Waiting', 'بانتظار الموافقة'), 'Available', 'Above the carry-over limit'], bal.rows.map((x) => `<tr class="click" data-href="#/me/leave?staff=${x.id}"><td class="code" data-noi18n>${esc(x.staff_no)}</td><td data-noi18n>${esc(x.name)}</td>${x.annual?.known ? `<td data-noi18n>${fmtDate(x.annual.since)}</td><td data-noi18n>${x.annual.earned + x.annual.opening}</td><td data-noi18n>${x.annual.used}</td><td data-noi18n>${x.annual.pending}</td><td><b data-noi18n>${x.annual.available}</b></td><td data-noi18n>${x.annual.over_carry || ''}</td>` : '<td colspan="6" class="muted">No start date in the file</td>'}</tr>`)))}</div>`;
  clickRows(main);
  for (const b of $$('[data-lt]', main)) b.onclick = async () => {
    const t = types.find((x) => String(x.id) === b.dataset.lt);
    const v = await formModal({ title: `Change ${t.name}`, fields: [{ name: 'name', label: 'Name', value: t.name, required: true }, { name: 'name_ar', label: 'Arabic name', value: t.name_ar }, { name: 'days', label: 'Days (0 = no limit)', type: 'number', value: t.days },
      { name: 'days_after5', label: 'Days after 5 years', type: 'number', value: t.days_after5 ?? '' }, { name: 'counts', label: 'Counted in', options: [['WORK', 'Working days'], ['CAL', 'Calendar days']], value: t.counts },
      { name: 'needs_doc', label: 'Document needed', options: [['0', 'No'], ['1', 'Yes']], value: t.needs_doc ? '1' : '0' }, { name: 'min_service_months', label: 'Months of service before it can be taken', type: 'number', value: t.min_service_months },
      { name: 'active', label: 'Active', options: [['1', 'Yes'], ['0', 'No']], value: t.active ? '1' : '0' }],
      save: (v) => api('PUT', `/api/hr/leave-types/${t.id}`, { ...v, needs_doc: v.needs_doc === '1', active: v.active === '1' }) });
    if (v) { toast('Saved'); router(); }
  };
  for (const b of $$('[data-hd]', main)) b.onclick = async () => { if (!(await modal({ title: 'Remove this holiday?', body: fmtDate(b.dataset.hd), ok: 'Remove' }))) return; await api('DELETE', `/api/hr/holidays/${b.dataset.hd}`); router(); };
  const hadd = $('#hadd', main);
  if (hadd) hadd.onclick = async () => { const v = await formModal({ title: 'Add public holiday', fields: [{ name: 'name', label: 'Holiday', required: true }, { name: 'from', label: 'First day', type: 'date', required: true }, { name: 'to', label: 'Until (last day of it)', type: 'date' }], save: (v) => api('POST', '/api/hr/holidays', v) }); if (v) { toast('Saved'); router(); } };
  const open = $('#open', main);
  if (open) open.onclick = async () => {
    const people = (await GET('/api/hr/people')).employees;
    const v = await formModal({ title: 'Opening leave balance', ok: 'Save', note: '<div class="muted" style="margin-bottom:10px">Days left on a date, from the records kept before this system. Leave builds up from that date.</div>',
      fields: [{ name: 'staff_id', label: 'Person', options: people.map((x) => [x.id, `${x.staff_no} · ${x.name}`]), required: true }, { name: 'type_id', label: 'Leave type', options: types.map((t) => [t.id, t.name]), required: true }, { name: 'as_of', label: 'On', type: 'date', value: state.me.today, required: true }, { name: 'days', label: 'Days left', type: 'number', required: true, attrs: 'step="0.5"' }],
      save: (v) => api('PUT', '/api/hr/leave-opening', v) });
    if (v) { toast('Saved'); router(); }
  };
}

// ───────────────────────── payroll ─────────────────────────
// Where the month's payroll is: one row of steps, the same on the Payroll page and inside a payroll.
const PAY_STEPS = [['Make it', null], ['Check it and send it', 'DRAFT'], ['The CFO approves', 'CHECKED'], ['Pay it', 'APPROVED']];
function paySteps(status) {
  const at = status === 'PAID' ? 4 : Math.max(0, PAY_STEPS.findIndex(([, s]) => s === (status || null)));
  return `<ol class="paysteps">${PAY_STEPS.map(([w], i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}><i data-noi18n>${i < at ? '✓' : i + 1}</i><span>${w}</span></li>`).join('')}</ol>`;
}
// The next thing to do, in words, with its button beside it.
const payNext = (text, buttons = '', tone = '') => `<div class="note ${tone} paynext"><div>${text}</div>${buttons ? `<div class="row">${buttons}</div>` : ''}</div>`;
// What the system found, one line for each kind; the names open below it.
function payChecks(checks, month, runId, title = 'To look at') {
  if (!checks.length) return '<div class="note ok">The system checked everyone and found nothing to look at.</div>';
  const link = (c, p) => (c.open === 'file' && (hrFiles() || isHrM()) ? `#/hr/people/${p.staff_id}` : c.open === 'attendance' ? `#/hr/attendance/${p.staff_id}?month=${month}` : runId ? `#/hr/payslip?run=${runId}&staff=${p.staff_id}` : `#/hr/people/${p.staff_id}`);
  return hrCard(title, `<div class="card-b">${checks.map((c) => `<details class="paycheck ${c.level === 'STOP' ? 'stop' : ''}" ${c.level === 'STOP' || c.people.length <= 3 ? 'open' : ''}><summary><span class="badge ${c.level === 'STOP' ? 'b-REJECTED' : 'b-SUBMITTED'}" data-noi18n>${c.people.length}</span> <b>${esc(c.title)}</b></summary>
    <div class="muted">${esc(c.help)}</div><div class="paypeople">${c.people.map((p) => `<a href="${link(c, p)}" data-noi18n>${esc(p.staff_no)} ${esc(p.name)}${p.note ? ` <span class="muted">${esc(p.note)}</span>` : ''}</a>`).join('')}</div></details>`).join('')}</div>`);
}
const lateSay = (l) => (l.on ? `<span>Unless HR chooses otherwise for a person, lateness is taken from pay after this many free minutes a month:</span> <span data-noi18n>${l.free_min}</span>` : '<span>Unless HR chooses it for a person in the payroll, lateness is not taken from pay.</span>') + (isHrM() ? ' <a href="#/hr/settings">Change the starting choice in HR settings</a>' : '');
const payDiff = (h) => `<span dir="ltr" data-noi18n>${h > 0 ? '+' : h < 0 ? '−' : ''}${sar(Math.abs(h))}</span>`;

async function HrPayroll(main, _p, query) {
  const [r, m] = await Promise.all([GET('/api/hr/payroll'), isHrM() ? GET('/api/hr/payroll/month?' + qs({ month: query.month || '' })) : null]);
  let now = '';
  if (m) {
    const n = m.waiting.length, st = m.run?.status;
    const next = m.run ? payNext(st === 'DRAFT' ? 'It is made. Check it, then send it to the CFO.' : st === 'CHECKED' ? 'It is with the CFO. You get a message when it is approved.' : st === 'APPROVED' ? 'The CFO approved it. Download the bank file, pay it, then mark it paid.' : 'This month is paid. Nothing is left to do.', `<a class="btn primary" href="#/hr/payroll/${m.run.id}">Open this payroll</a>`, st === 'PAID' ? 'ok' : '')
      : !m.ended ? payNext('This month has not ended. You can make its payroll from the first day of the next month.')
      : !m.people ? payNext('Nobody has pay in their file yet. Add pay in each person’s file first.', '<a class="btn primary" href="#/hr/people">Open Employees</a>', 'warn')
      : payNext(n ? `<span data-noi18n>${n}</span> <span>request(s) for this month are still waiting.</span> <span>Decide them first: they change the pay.</span>` : 'Look at the points below, then press the button. It closes the attendance and works out everyone’s pay.', `${n ? '<a class="btn" href="#/hr/requests">Requests waiting</a>' : ''}<button class="btn primary" id="pmake">${m.closed ? 'Make the payroll' : 'Close attendance and make the payroll'}</button>`, n ? 'warn' : '');
    now = hrCard(`<span>Payroll</span> ${monthName(m.month)}`, `<div class="card-b">${paySteps(st)}${next}
      ${m.run || !m.people ? '' : `<div class="muted paylate"><span data-noi18n>${m.people}</span> <span>people</span> · <span>Net to pay so far (SAR)</span> <b data-noi18n>${sar(m.net_h)}</b>${m.prev ? ` · ${monthName(m.prev.month)}: <span data-noi18n>${sar(m.prev.net_h)}</span>` : ''}<br>${lateSay(m.late)}</div>`}</div>`,
      `<label class="paymonth"><span class="muted">Month</span> <select class="input" id="pmonth">${monthOpts(m.month)}</select></label>`) + (m.run || !m.people ? '' : payChecks(m.checks, m.month, null, 'Put right before you make it'));
  }
  const tryBank = isHrM() && !r.runs.some((x) => x.status === 'PAID');
  main.innerHTML = head('Payroll', 'HR makes it and the CFO approves it. Accounts can look at it and send it back.', isHrM() ? `<a class="btn" href="#/hr/pay-upload">Upload pay from Excel</a>${tryBank ? '<button class="btn" id="pbanktest">Try the bank file first</button>' : ''}` : '') + `<div class="stack">${now}${hrCard('Payrolls', hrTable(['Month', 'People', 'Gross (SAR)', 'Net (SAR)', 'GOSI company (SAR)', 'Status', 'Paid'], r.runs.map((x) => `<tr class="click" data-href="#/hr/payroll/${x.id}"><td>${monthName(x.month)}</td><td data-noi18n>${x.people}</td><td class="num" data-noi18n>${sar(x.gross_h)}</td><td class="num" data-noi18n>${sar(x.net_h)}</td><td class="num" data-noi18n>${sar(x.gosi_er_h)}</td><td>${hrBadge(x.status)}</td><td data-noi18n>${x.paid_date ? fmtDate(x.paid_date) : ''}</td></tr>`), 'No payroll yet.'))}</div>`;
  clickRows(main);
  const pick = $('#pmonth', main), make = $('#pmake', main);
  if (pick) pick.onchange = () => { location.hash = `#/hr/payroll?month=${pick.value}`; };
  const bt = $('#pbanktest', main);
  if (bt) bt.onclick = (e) => busy(e.target, () => bankTryOut());
  if (make) make.onclick = (e) => busy(e.target, async () => {
    const n = m.waiting.length;
    if (n && !(await modal({ title: 'Make the payroll with requests still waiting?', body: `${n} request(s) are still waiting. If you go on, they do not count in this payroll.`, ok: 'Make it anyway' }))) return;
    const out = await api('POST', '/api/hr/payroll', { month: m.month, close: true, confirm: n > 0 });
    toast('Payroll made'); location.hash = `#/hr/payroll/${out.run.id}`;
  });
}
// Before the first real payroll: a bank file with two or three people and SAR 1 each, in the real layout, for the bank
// to check. It is not a payroll and goes nowhere by itself: HR sends it to the bank, never to Mudad.
async function bankTryOut() {
  const people = (await GET('/api/hr/people')).employees.filter((p) => p.status === 'ACTIVE' && !p.missing.includes('IBAN') && !p.missing.includes('ID / Iqama'));
  if (people.length < 2) return toast('At least two people need an ID number and an IBAN in their file first', true);
  const options = [['', '—'], ...people.map((p) => [p.id, `${p.staff_no} · ${p.name}`])];
  const v = await formModal({ title: 'Try the bank file first', ok: 'Make the test file',
    note: `<div class="note" style="margin-bottom:10px"><b>How it goes</b><ol style="margin:6px 0 0;padding-inline-start:20px;line-height:1.8"><li>Choose two or three people whose ID number and IBAN are in their file. Each gets SAR 1.00 in the file.</li><li>Download it and send it to the bank: ask them to check that the layout and the accounts are accepted, or to run it as a test payment.</li><li>Do not upload this test to Mudad. When the bank says it is fine, make the real payroll as usual.</li></ol></div>`,
    fields: [{ name: 'a', label: 'First person', options, required: true }, { name: 'b', label: 'Second person', options, required: true }, { name: 'c', label: 'Third person (optional)', options }],
    save: async (v) => { const ids = [v.a, v.b, v.c].filter(Boolean); if (new Set(ids).size !== ids.length) { toast('Choose different people', true); return false; } await hrDownload(`/api/hr/payroll/bank-test?staff=${ids.join(',')}`, `wps-TEST-${state.me.today}.csv`); } });
  if (v) toast('Test bank file downloaded. Send it to the bank, not to Mudad.');
}
const PAY_WHY = { basic_h: 'Basic', allowances_h: 'Allowances', overtime_h: 'Overtime', additions_h: 'Additions', absence_h: 'Absence & unpaid', late_h: 'Late', sick_h: 'Sick', other_ded_h: 'Other deductions', gosi_emp_h: 'GOSI', advance_h: 'Advance' };
function payCompare(c, runId, net) {
  if (!c) return '';
  const rows = [...c.joined.map((x) => ({ ...x, say: 'New in this payroll' })), ...c.gone.map((x) => ({ ...x, say: 'Not in this payroll' })), ...c.changed];
  return hrCard(`<span>What changed since</span> ${monthName(c.month)}`, `<div class="card-b muted"><span>Net to pay then</span> <span data-noi18n>${sar(c.net_h)}</span> · <span>now</span> <span data-noi18n>${sar(net)}</span> · <b>${payDiff(net - c.net_h)}</b>. <span>Shown: people who are new or gone, a new salary, or a change of a tenth or more.</span></div>`
    + hrTable(['Number', 'Name', 'Before (SAR)', 'Now (SAR)', 'Difference (SAR)', 'Why'], rows.map((x) => `<tr class="${x.net_h == null ? '' : 'click'}" ${x.net_h == null ? '' : `data-href="#/hr/payslip?run=${runId}&staff=${x.staff_id}"`}><td class="code" data-noi18n>${esc(x.staff_no)}</td><td data-noi18n>${esc(x.name)}</td><td class="num" data-noi18n>${x.before_h == null ? '' : sar(x.before_h)}</td><td class="num" data-noi18n>${x.net_h == null ? '' : sar(x.net_h)}</td><td class="num">${payDiff((x.net_h || 0) - (x.before_h || 0))}</td>
      <td>${x.say ? `<span>${x.say}</span>` : x.why.map((w) => `<span class="paywhy"><span>${PAY_WHY[w.k]}</span> ${payDiff(w.h)}</span>`).join('')}</td></tr>`), 'Nobody’s pay changed much.'));
}
async function HrPayrun(main, { id }) {
  const r = await GET('/api/hr/payroll/' + id);
  const x = r.run, t = r.totals, c = r.can, hr = isHrM(), stop = r.checks.some((k) => k.level === 'STOP'), noBank = r.checks.find((k) => k.code === 'NO_BANK');
  const btn = (bid, w, primary) => `<button class="btn ${primary ? 'primary' : ''}" id="${bid}">${w}</button>`;
  const back = c.send_back ? btn('pback', hr ? 'Take it back' : 'Send back') : '';
  const next = x.status === 'DRAFT' ? (!hr ? payNext('HR is still working on this payroll.')
      : !r.closed ? payNext('The attendance is open. Put it right, then press the button.', `<a class="btn" href="#/hr/attendance?month=${x.month}">Attendance</a>${btn('precalc', 'Close attendance and work out again', 1)}`, 'warn')
      : r.redo ? payNext('Something changed since this payroll was worked out: attendance, pay, an advance or a setting.', btn('precalc', 'Work out again', 1), 'warn')
      : stop ? payNext('Put the points marked in red right first.', '', 'bad')
      : payNext('Look at the points below and at what changed, then send it.', btn('pcheck', 'Send to the CFO', 1)))
    : x.status === 'CHECKED' ? (r.redo ? payNext('Something changed since this payroll was worked out. HR takes it back and works it out again.', back, 'warn')
      : c.approve ? payNext('Look at the points below and at what changed, then approve it.', back + btn('papprove', 'Approve', 1)) : payNext('Waiting for the CFO to approve it.', back))
    : x.status === 'APPROVED' ? payNext('<b>1.</b> <span>Download the bank file.</span> <b>2.</b> <span>Upload it to the bank and to Mudad.</span> <b>3.</b> <span>When the bank has paid, mark it paid.</span>', btn('pbank', 'Download the bank file', 1) + (c.paid ? btn('ppaid', 'Mark paid') : ''))
    : x.status === 'PAID' ? payNext('This payroll is paid. Nothing is left to do.', btn('pbank', 'Bank file (WPS)'), 'ok') : '';
  const more = `${c.edit ? `${btn('pitem', 'Add bonus or deduction')}${btn('ppaste', 'Add many from Excel')}${r.closed ? btn('popen', 'Reopen attendance') : ''}` : ''}${c.cancel ? '<button class="btn danger" id="pcancel">Cancel payroll</button>' : ''}${exportBtns()}`;
  main.innerHTML = head(`<span>Payroll</span> ${monthName(x.month)}`, `${hrBadge(x.status)} · <span data-noi18n>${x.people}</span> <span>people</span>`, more) + `<div class="stack">
    ${x.status === 'CANCELLED' ? '' : `<div class="card card-b">${paySteps(x.status)}${next}</div>`}
    <div class="tiles">${hrTile(sar(t.net_h), 'Net to pay (SAR)', '#')}${hrTile(sar(t.gross_h), 'Gross (SAR)', '#')}${hrTile(sar(t.gross_h - t.net_h), 'Deductions (SAR)', '#')}${hrTile(sar(t.gosi_emp_h + t.gosi_er_h), 'GOSI to pay (SAR)', '#')}${hrTile(sar(t.overtime_h), 'Overtime (SAR)', '#')}</div>
    <div class="muted"><span>Made by</span> <span data-noi18n>${esc(x.created_by_name)}</span>${x.checked_by_name ? ` · <span>sent to the CFO by</span> <span data-noi18n>${esc(x.checked_by_name)}</span>` : ''}${x.approved_by_name ? ` · <span>approved by</span> <span data-noi18n>${esc(x.approved_by_name)}</span>` : ''}${x.paid_date ? ` · <span>paid</span> ${fmtDate(x.paid_date)}` : ''}<br>${lateSay(r.late)}</div>
    ${x.status === 'CANCELLED' ? '' : payChecks(r.checks, x.month, x.id)}
    ${x.status === 'CANCELLED' ? '' : payLate(r, c.edit)}
    ${payCompare(r.compare, x.id, t.net_h)}
    ${hrCard('People', hrTable(['Number', 'Name', 'Days', 'Basic', 'Allowances', 'Overtime', 'Additions', 'Absence & unpaid', 'Late', 'Sick', 'Other ded.', 'GOSI', 'Advance', 'Net', ...(r.compare ? ['Before'] : []), ''], r.lines.map((l) => `<tr><td class="code" data-noi18n>${esc(l.staff_no)}</td><td data-noi18n>${esc(l.name)}</td><td data-noi18n>${l.detail.paid_days}</td>${['basic_h', 'allowances_h', 'overtime_h', 'additions_h', 'absence_h', 'late_h', 'sick_h', 'other_ded_h', 'gosi_emp_h', 'advance_h'].map((k) => `<td class="num" data-noi18n>${l[k] ? sar(l[k]) : ''}</td>`).join('')}<td class="num"><b data-noi18n>${sar(l.net_h)}</b></td>${r.compare ? `<td class="num" data-noi18n>${l.before_h == null ? '' : sar(l.before_h)}</td>` : ''}<td><a class="btn sm" href="#/hr/payslip?run=${x.id}&staff=${l.staff_id}">Payslip</a></td></tr>`)))}
    ${r.items.length ? hrCard('Bonuses and deductions', hrTable(['Person', 'Kind', 'Amount', 'Reason', ''], r.items.map((i) => `<tr><td data-noi18n>${esc(i.staff_no)} ${esc(i.name)}</td><td>${i.kind === 'ADD' ? 'Addition' : 'Deduction'}</td><td class="num" data-noi18n>${sar(i.amount_h)}</td><td data-noi18n>${esc(i.reason)}</td><td>${c.edit ? `<button class="btn sm" data-rm="${i.id}">Remove</button>` : ''}</td></tr>`))) : ''}</div>`;
  clickRows(main);
  wireExport(main, `payroll-${x.month}`, () => [{ name: 'Payroll', header: ['Number', 'Name', 'Workplace', 'Paid days', 'Basic', 'Allowances', 'Overtime', 'Additions', 'Absence & unpaid', 'Late', 'Sick', 'Other deductions', 'GOSI employee', 'GOSI company', 'Advance', 'Gross', 'Net'], rows: r.lines.map((l) => [l.staff_no, l.name, l.place || '', l.detail.paid_days, ...['basic_h', 'allowances_h', 'overtime_h', 'additions_h', 'absence_h', 'late_h', 'sick_h', 'other_ded_h', 'gosi_emp_h', 'gosi_er_h', 'advance_h', 'gross_h', 'net_h'].map((k) => sarNum(l[k]))]) }]);
  const url = `/api/hr/payroll/${x.id}`;
  const step = (body, msg) => api('POST', `${url}/step`, body).then(() => { toast(msg); router(); });
  const on = (sel, fn) => { const el = $(sel, main); if (el) el.onclick = (e) => busy(e.target, fn); };
  on('#precalc', async () => {
    const w = r.closed ? [] : (await GET('/api/hr/months?month=' + x.month)).waiting;
    if (w.length && !(await modal({ title: 'Make the payroll with requests still waiting?', body: `${w.length} request(s) are still waiting. If you go on, they do not count in this payroll.`, ok: 'Make it anyway' }))) return;
    await api('POST', `${url}/recalc`, { close: true, confirm: w.length > 0 }); toast('Worked out again'); router();
  });
  on('#pcheck', async () => { if (await modal({ title: `Send payroll ${monthName(x.month)} to the CFO?`, body: `Net SAR ${sar(t.net_h)}. You can take it back until the CFO approves it.`, ok: 'Send to the CFO' })) await step({ action: 'check' }, 'Sent to the CFO'); });
  on('#papprove', async () => { if (await modal({ title: `Approve payroll ${monthName(x.month)}?`, body: `Net SAR ${sar(t.net_h)}. After approval it can no longer change; payslips go to everyone.`, ok: 'Approve' })) await step({ action: 'approve' }, 'Approved'); });
  on('#pback', async () => { const v = await formModal({ title: hr ? 'Take it back' : 'Send back to HR', ok: hr ? 'Take it back' : 'Send back', fields: [{ name: 'note', label: 'What needs changing', required: true, full: true }], save: (v) => api('POST', `${url}/step`, { action: 'send_back', note: v.note }) }); if (v) router(); });
  on('#ppaid', async () => { const v = await formModal({ title: 'Mark paid', ok: 'Mark paid', fields: [{ name: 'paid_date', label: 'Date the bank paid', type: 'date', value: state.me.today, required: true }, ...(await paySourceFields(['BANK']))], save: (v) => api('POST', `${url}/step`, { action: 'paid', ...v }) }); if (v) { toast('Marked paid'); router(); } });
  on('#pcancel', async () => { const v = await formModal({ title: 'Cancel payroll', ok: 'Cancel payroll', fields: [{ name: 'reason', label: 'Reason', required: true, full: true }], save: (v) => api('POST', `${url}/step`, { action: 'cancel', ...v }) }); if (v) { location.hash = '#/hr/payroll'; } });
  on('#popen', async () => { const v = await formModal({ title: 'Reopen attendance', ok: 'Reopen', note: '<div class="muted" style="margin-bottom:10px">Put the attendance right, then come back here and work the payroll out again.</div>', fields: [{ name: 'reason', label: 'Reason', required: true, full: true }], save: (v) => api('POST', '/api/hr/months/reopen', { month: x.month, reason: v.reason }) }); if (v) { toast('Reopened'); router(); } });
  on('#pbank', async () => {
    if (noBank && !(await modal({ title: 'Make the bank file without these people?', body: `<p>They have no IBAN or ID number, so the bank cannot pay them. Pay them another way, or add it in their file first.</p><div data-noi18n>${noBank.people.map((p) => `${esc(p.staff_no)} ${esc(p.name)}`).join('<br>')}</div>`, ok: 'Make it without them' }))) return;
    await hrDownload(`${url}/bank-file${noBank ? '?without_missing=1' : ''}`, `wps-${x.month}.csv`);
  });
  on('#pitem', async () => {
    const v = await formModal({ title: 'Add bonus or deduction', fields: [{ name: 'staff_id', label: 'Person', options: r.lines.map((l) => [l.staff_id, `${l.staff_no} · ${l.name}`]), required: true }, { name: 'kind', label: 'Kind', options: [['ADD', 'Addition (bonus…)'], ['DEDUCT', 'Deduction (penalty…)']], required: true },
      { name: 'amount', label: 'Amount (SAR)', required: true }, { name: 'reason', label: 'Reason', required: true, full: true }], save: (v) => api('POST', `${url}/items`, v) });
    if (v) { toast('Added'); router(); }
  });
  on('#ppaste', async () => {
    const v = await formModal({ title: 'Add many from Excel', ok: 'Add', note: '<div class="muted" style="margin-bottom:10px">Copy three columns from Excel and paste them here: staff number, amount, reason. Put a minus before the amount for a deduction.</div>',
      fields: [{ name: 'text', label: 'Lines', type: 'textarea', required: true, full: true }, { name: 'reason', label: 'Reason for lines without one (optional)', full: true }],
      save: async (v) => {
        const d = await api('POST', `${url}/items/paste`, { ...v, dry: true });
        if (!(await modal({ title: 'Add these lines?', body: `<div><span>Lines</span>: <b data-noi18n>${d.rows.length}</b></div><div><span>Additions</span>: <b data-noi18n>${sar(d.add_h)}</b></div><div><span>Deductions</span>: <b data-noi18n>${sar(d.deduct_h)}</b></div>`, ok: 'Add' }))) return false;
        await api('POST', `${url}/items/paste`, v);
      } });
    if (v) { toast('Added'); router(); }
  });
  for (const b of $$('[data-rm]', main)) b.onclick = (e) => busy(e.target, () => api('DELETE', `${url}/items/${b.dataset.rm}`).then(() => router()));
  for (const b of $$('[data-late]', main)) b.onclick = (e) => busy(e.target, async () => {
    const ids = b.dataset.late === 'all' ? r.lines.filter((l) => l.detail.late_worth_h > 0).map((l) => l.staff_id) : [Number(b.dataset.late)];
    await api('POST', `${url}/late`, { staff_ids: ids, deduct: b.dataset.deduct === '1' }); toast(b.dataset.deduct === '1' ? 'Lateness deducted' : 'Lateness not deducted'); router();
  });
}
// Who was late this month, what it would cost them, and HR's choice for each: deduct it or not. Until HR chooses, the
// HR setting decides. Accounts and the CFO see the choices; only HR changes them, on a draft.
function payLate(r, edit) {
  const late = r.lines.filter((l) => l.detail.late_worth_h > 0);
  if (!late.length) return '';
  const chosen = (l) => (l.detail.late_choice === true ? '<span class="badge b-REJECTED">Deducted</span>' : l.detail.late_choice === false ? '<span class="badge b-RECEIVED">Not deducted</span>'
    : `<span class="badge b-SUBMITTED">${r.late.on ? 'Not chosen: deducted by the setting' : 'Not chosen: not deducted by the setting'}</span>`);
  const btns = (l) => (edit ? `${l.detail.late_choice === true ? '' : `<button class="btn sm" data-late="${l.staff_id}" data-deduct="1">Deduct</button>`} ${l.detail.late_choice === false ? '' : `<button class="btn sm" data-late="${l.staff_id}" data-deduct="0">Don’t deduct</button>`}` : '');
  const total = late.reduce((a, l) => a + l.late_h, 0);
  return hrCard('Lateness', `<div class="card-b muted"><span>Choose for each person whether their lateness is taken from this month’s pay.</span> <span>Taken in this payroll (SAR):</span> <b data-noi18n>${sar(total)}</b></div>`
    + hrTable(['Number', 'Name', 'Days late', 'Minutes late', 'Would take (SAR)', 'Choice', ''], late.map((l) => `<tr><td class="code" data-noi18n>${esc(l.staff_no)}</td><td data-noi18n>${esc(l.name)}</td><td data-noi18n>${l.detail.late_days}</td><td data-noi18n>${hrMins(l.detail.late_min)}</td><td class="num" data-noi18n>${sar(l.detail.late_worth_h)}</td><td>${chosen(l)}</td><td class="row" style="gap:6px">${btns(l)}</td></tr>`)),
    edit ? '<button class="btn sm" data-late="all" data-deduct="1">Deduct for everyone</button><button class="btn sm" data-late="all" data-deduct="0">Deduct for nobody</button>' : '');
}
async function HrPayslip(main, _p, query) {
  const r = await GET('/api/hr/payslip?' + qs({ run_id: query.run, staff_id: query.staff || '' }));
  const l = r.line, d = l.detail;
  const row = (label, h, minus) => (h ? `<tr><td>${label}</td><td class="num" data-noi18n>${minus ? '−' : ''}${sar(h)}</td></tr>` : '');
  main.innerHTML = head('Payslip', monthName(r.month), '<button class="btn" data-print>Print / PDF</button>') + `<div class="card card-b doc">
    <div class="doc-head"><div class="doc-co"><img src="/logo.png" alt=""><div><b data-noi18n>${esc(r.company)}</b><span class="ar" data-noi18n>${esc(r.company_ar || '')}</span></div></div><div class="doc-title"><h2>Payslip</h2><div>${monthName(r.month)}</div></div></div>
    <div class="form-grid" style="margin:14px 0">${hrKv('Name', `<span data-noi18n>${esc(r.person.name)}</span>`)}${hrKv('Number', `<span data-noi18n>${esc(r.person.staff_no)}</span>`)}${hrKv('Job title', esc(r.person.job_title || ''))}${hrKv('Workplace', esc(r.person.place || ''))}${hrKv('ID / Iqama', `<span data-noi18n>${esc(r.person.id_number || '')}</span>`)}${hrKv('Paid into', `<span data-noi18n>${esc(r.person.iban || '')}</span>`)}${hrKv('Days paid', `<span data-noi18n>${d.paid_days}</span>`)}</div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px">
      <table class="t"><thead><tr><th>Earnings</th><th class="num">SAR</th></tr></thead><tbody>${row('Basic', l.basic_h)}${row('Allowances', l.allowances_h)}${row(`Overtime (${hrMins(d.overtime_min)})`, l.overtime_h)}${row('Additions', l.additions_h)}<tr><td><b>Gross</b></td><td class="num"><b data-noi18n>${sar(l.gross_h)}</b></td></tr></tbody></table>
      <table class="t"><thead><tr><th>Deductions</th><th class="num">SAR</th></tr></thead><tbody>${row(`Absence and unpaid leave (${d.absent_days + d.unpaid_days} days)`, l.absence_h, 1)}${row(`Lateness (${d.late_min} min)`, l.late_h, 1)}${row('Sick leave at reduced pay', l.sick_h, 1)}${row('Other deductions', l.other_ded_h, 1)}${row('GOSI', l.gosi_emp_h, 1)}${row('Advance repayment', l.advance_h, 1)}<tr><td><b>Total deductions</b></td><td class="num"><b data-noi18n>${sar(l.gross_h - l.net_h)}</b></td></tr></tbody></table>
    </div>
    <div style="text-align:end;font-size:1.3rem;margin-top:16px"><span>Net pay</span>: <b>SAR <span data-noi18n>${sar(l.net_h)}</span></b></div>
    ${d.items?.length ? `<div class="muted" style="margin-top:8px">${d.items.map((i) => `<div data-noi18n>${i.kind === 'ADD' ? '+' : '−'}${sar(i.amount_h)} ${esc(i.reason)}</div>`).join('')}</div>` : ''}</div>`;
  wireExport(main, 'payslip', () => []);
}
async function MePayslips(main) {
  const r = await GET('/api/hr/me/payslips');
  main.innerHTML = head('My payslips', '') + hrCard('Payslips', hrTable(['Month', 'Net (SAR)', 'Status'], r.payslips.map((x) => `<tr class="click" data-href="#/hr/payslip?run=${x.run_id}"><td>${monthName(x.month)}</td><td class="num" data-noi18n>${sar(x.net_h)}</td><td>${hrBadge(x.status)}${x.paid_date ? ` <span data-noi18n>${fmtDate(x.paid_date)}</span>` : ''}</td></tr>`), 'No payslips yet.'));
  clickRows(main);
}

// ───────────────────────── my advances, letters and documents ─────────────────────────
async function MeRequests(main) {
  const [a, l, me, mw] = await Promise.all([GET('/api/hr/me/advances'), GET('/api/hr/me/letters'), GET('/api/hr/people/' + state.me.staff_id), GET('/api/hr/me/warnings')]);
  main.innerHTML = head('Advances, letters and documents', '', '<button class="btn" id="madv">Ask for an advance</button><button class="btn" id="mlet">Ask for a letter</button><button class="btn" id="mdoc">Upload a renewed document</button>') + `<div class="stack">
    ${hrCard('Advances', hrTable(['Amount (SAR)', 'Months', 'Paid out', 'Still to repay (SAR)'], a.advances.map((x) => `<tr><td class="num" data-noi18n>${sar(x.amount_h)}</td><td data-noi18n>${x.months}</td><td data-noi18n>${x.paid_date ? fmtDate(x.paid_date) : '—'}</td><td class="num" data-noi18n>${sar(x.left_h)}</td></tr>`), 'No advances.'))}
    ${a.requests.length ? hrCard('Advance requests', hrTable(['Asked', 'Amount (SAR)', 'Status'], a.requests.map((x) => `<tr class="click" data-href="#/hr/requests/${x.id}"><td data-noi18n>${fmtTime(x.created_at)}</td><td class="num" data-noi18n>${sar(x.data.amount_h)}</td><td>${hrBadge(x.status)}</td></tr>`))) : ''}
    ${custodyCard(me.custody)}
    ${hrCard('Letters', hrTable(['Letter', 'Reference', 'Issued'], [...l.requests.map((x) => `<tr class="click" data-href="#/hr/requests/${x.id}"><td>${esc({ SALARY: 'Salary certificate', EMPLOYMENT: 'Employment letter', EXPERIENCE: 'Experience letter' }[x.data.kind])}</td><td>${hrBadge(x.status)}</td><td data-noi18n>${fmtTime(x.created_at)}</td></tr>`), ...l.letters.map((x) => `<tr class="click" data-href="#/hr/letters/${x.id}"><td>${esc(x.title)}</td><td class="code" data-noi18n>${esc(x.ref_no)}</td><td data-noi18n>${fmtTime(x.issued_at)}</td></tr>`)], 'No letters yet.'))}
    ${mw.warnings.length ? hrCard('Written warnings', hrTable(['Written warning', 'Reference', 'Issued', 'Status'], mw.warnings.map((w) => `<tr class="click" data-href="#/me/warnings/${w.id}"><td>${esc(w.level_label)}</td><td class="code" data-noi18n>${esc(w.ref_no)}</td><td data-noi18n>${fmtTime(w.issued_at)}</td><td>${hrBadge(rvWarnSt(w))}</td></tr>`))) : ''}
    ${hrCard('My documents', hrTable(['Document', 'Expires', 'Status'], (me.documents || []).map((d) => `<tr><td>${esc(d.label)}</td><td data-noi18n>${d.expiry_date ? fmtDate(d.expiry_date) : '—'}${d.alert === 'EXPIRED' ? ' <span class="badge b-REJECTED">Expired</span>' : d.alert === 'SOON' ? ' <span class="badge b-SUBMITTED">Soon</span>' : ''}</td><td>${hrBadge(d.status)}</td></tr>`), 'No documents in your file yet.'))}</div>`;
  clickRows(main);
  $('#madv', main).onclick = async () => { const v = await formModal({ title: 'Ask for an advance', ok: 'Send', note: '<div class="muted" style="margin-bottom:10px">It is repaid from your salary each month, starting the month after it is paid.</div>', fields: [{ name: 'amount', label: 'Amount (SAR)', required: true }, { name: 'months', label: 'Repay over (months)', type: 'number', value: 3, required: true, attrs: 'min="1" max="24"' }, { name: 'reason', label: 'Reason', required: true, full: true }], save: (v) => api('POST', '/api/hr/advances', { ...v, months: Number(v.months) }) }); if (v) { toast('Sent'); router(); } };
  $('#mlet', main).onclick = async () => { const v = await formModal({ title: 'Ask for a letter', ok: 'Send to HR', fields: [{ name: 'kind', label: 'Letter', options: [['SALARY', 'Salary certificate'], ['EMPLOYMENT', 'Employment letter'], ['EXPERIENCE', 'Experience letter']], required: true }, { name: 'lang', label: 'Language', options: [['en', 'English'], ['ar', 'Arabic']] }, { name: 'addressee', label: 'Addressed to (optional)', placeholder: 'To whom it may concern' }, { name: 'reason', label: 'What it is for (optional)', full: true }], save: (v) => api('POST', '/api/hr/letters', v) }); if (v) { toast('Sent'); router(); } };
  $('#mdoc', main).onclick = async () => { const v = await formModal({ title: 'Upload a renewed document', ok: 'Send to HR', fields: [{ name: 'kind', label: 'Document', options: Object.entries(DOC_KIND), required: true }, { name: 'expiry_date', label: 'New expiry date', type: 'date' }, { name: 'file', label: 'Photo or PDF', type: 'file', attrs: 'accept="application/pdf,image/jpeg,image/png" required' }], save: async (v) => api('POST', `/api/hr/people/${state.me.staff_id}/documents`, { kind: v.kind, expiry_date: v.expiry_date, data: await hrFileData(v.file), file_name: v.file.name }) }); if (v) { toast('Sent to HR'); router(); } };
}
async function HrLetter(main, { id }) {
  const l = await GET('/api/hr/letters/' + id);
  main.innerHTML = head(esc(l.title), `<span data-noi18n>${esc(l.ref_no)}</span>`, '<button class="btn" data-print>Print / PDF</button>') + `<div class="card card-b doc" ${l.lang === 'ar' ? 'dir="rtl"' : ''}>
    <div class="doc-head"><div class="doc-co"><img src="/logo.png" alt=""><div><b data-noi18n>${esc(l.company)}</b></div></div><div class="doc-title"><div data-noi18n>${esc(l.ref_no)}</div><div data-noi18n>${fmtDate(l.date)}</div></div></div>
    <div data-noi18n style="white-space:pre-wrap;line-height:1.8;margin:24px 0;font-size:1.05rem">${esc(l.body)}</div>
    <div data-noi18n style="margin-top:48px">${esc(l.signatory || l.issued_by_name || '')}</div><div class="muted" data-noi18n>${l.lang === 'ar' ? 'الموارد البشرية' : 'Human Resources'}</div></div>`;
  wireExport(main, 'letter', () => []);
}

// ───────────────────────── reviews and written warnings ─────────────────────────
// HR and the direct manager write and open them. The person sees only the warning letters addressed to them.
const rvScore = (v) => `<b data-noi18n>${Number(v).toFixed(1)}</b>`;
const rvPeriod = (x) => `${fmtDate(x.period_from)} – ${fmtDate(x.period_to)}`;
const rvWarnSt = (w) => (w.status === 'WITHDRAWN' ? 'WITHDRAWN' : w.read_at ? 'W_READ' : w.seen_at ? 'W_SEEN' : 'W_NEW');
const rvText = (t) => (t ? `<span data-noi18n>${esc(t).replace(/\n/g, '<br>')}</span>` : '');
async function HrReviews(main, _p, query) {
  const r = await GET('/api/hr/reviews');
  const s = r.summary, q = (query.search || '').toLowerCase();
  const list = r.people.filter((p) => !q || `${p.staff_no} ${p.name} ${p.name_en || ''}`.toLowerCase().includes(q));
  main.innerHTML = head('Reviews and warnings', r.hr ? 'Performance reviews and written warnings. Only HR and the direct manager see them.' : 'Performance reviews and written warnings of your team. Only you and HR see them.') + `<div class="stack">
    <div class="tiles">${hrTile(s.people, 'People', '#/hr/reviews')}${hrTile(s.not_reviewed, 'Not reviewed', '#/hr/reviews', s.not_reviewed)}${hrTile(s.with_warnings, 'With a written warning in the last 12 months', '#/hr/reviews', s.with_warnings)}</div>
    ${filterForm('rvf', `<label class="f">Search<input class="input" name="search" value="${esc(query.search || '')}" placeholder="Number or name"></label>`)}
    ${hrCard(`<span>People</span> · <span data-noi18n>${list.length}</span>`, hrTable(['Number', 'Name', 'Job title', 'Workplace', 'Last review', 'Overall score', 'Written warnings in 12 months'], list.map((p) => `<tr class="click" data-href="#/hr/reviews/${p.id}"><td class="code" data-noi18n>${esc(p.staff_no)}</td><td data-noi18n>${esc(p.name)}</td><td>${esc(p.job_title || '')}</td><td>${esc(p.place || '')}</td>
      <td data-noi18n>${p.last_review ? rvPeriod(p.last_review) : ''}</td><td>${p.last_review ? rvScore(p.last_review.overall) : '<span class="badge b-DRAFT">Not reviewed</span>'}</td><td>${p.warnings_year ? `<span class="badge b-REJECTED" data-noi18n>${p.warnings_year}</span>` : ''}</td></tr>`), 'Nobody to show.'))}</div>`;
  onFilter(main, 'rvf', '#/hr/reviews');
  clickRows(main);
}
async function HrReviewPerson(main, { id }) {
  const r = await GET('/api/hr/reviews/person/' + id);
  const s = r.staff;
  main.innerHTML = head(`<span data-noi18n>${esc(s.name)}</span>`, `<span class="code" data-noi18n>${esc(s.staff_no)}</span> · ${esc(s.job_title || '')} · ${esc(s.place || '')}${s.status === 'LEFT' ? ' · <span class="badge b-DRAFT">Has left</span>' : ''}`,
    r.can.write ? '<button class="btn" id="rvw">Issue a written warning</button><button class="btn primary" id="rvn">New review</button>' : '') + `<div class="stack">
    ${hrCard('Reviews', hrTable(['Period', 'Overall score', 'Written by', 'Written', ''], r.reviews.map((x) => `<tr><td data-noi18n>${rvPeriod(x)}</td><td>${rvScore(x.overall)}</td><td data-noi18n>${esc(x.by_name || '')}</td><td data-noi18n>${fmtTime(x.created_at)}</td>
      <td><button class="btn sm" data-rv="${x.id}" data-a="open">${say('Open', 'فتح')}</button>${x.can_edit ? `<button class="btn sm" data-rv="${x.id}" data-a="edit">Change</button>` : ''}</td></tr>`), 'No reviews yet.'))}
    ${hrCard('Written warnings', hrTable(['Reference', 'Written warning', 'Reason', 'Date of the incident', 'Issued by', 'Status'], r.warnings.map((w) => `<tr class="click" data-href="#/hr/warnings/${w.id}"><td class="code" data-noi18n>${esc(w.ref_no)}</td><td>${esc(w.level_label)}</td><td>${esc(w.reason_label)}</td>
      <td data-noi18n>${fmtDate(w.incident_date)}</td><td data-noi18n>${esc(w.issued_by_name || '')}</td><td>${hrBadge(rvWarnSt(w))}</td></tr>`), 'No written warnings.'))}
    ${r.views ? hrCard('Who opened these records', hrTable(['When', 'Who', 'What'], r.views.map((v) => `<tr><td data-noi18n>${fmtTime(v.at)}</td><td data-noi18n>${esc(v.by_name)}</td><td>${esc({ FILE: 'This page', REVIEW: 'A review', WARNING: 'A written warning' }[v.what] || v.what)}</td></tr>`), 'Nobody has opened them yet.')) : ''}</div>`;
  clickRows(main);
  const reviewForm = async (cur) => {
    const v = await formModal({ title: cur ? 'Change the review' : 'New review', ok: 'Save', note: '<div class="muted" style="margin-bottom:10px">Score each line from 1 to 5. The person does not see the review.</div>',
      fields: [{ name: 'period_from', label: 'Period from', type: 'date', value: cur?.period_from || r.default_period.from, required: true, attrs: `max="${r.today}"` },
        { name: 'period_to', label: 'Period to', type: 'date', value: cur?.period_to || r.default_period.to, required: true, attrs: `max="${r.today}"` },
        ...r.criteria.map(([k, label]) => ({ name: 's_' + k, label, options: [['', '—'], ...[5, 4, 3, 2, 1].map((n) => [n, `${n} · ${tr(r.score_words[n])}`])], value: cur?.scores[k] ?? '', required: true })),
        { name: 'strengths', label: 'Strengths', type: 'textarea', value: cur?.strengths, full: true }, { name: 'improve', label: 'To improve', type: 'textarea', value: cur?.improve, full: true },
        { name: 'goals', label: 'Goals for the next period', type: 'textarea', value: cur?.goals, full: true }],
      onOpen: (form) => { for (const [k] of r.criteria) form.elements['s_' + k].setAttribute('data-noi18n', ''); },
      save: (v) => api(cur ? 'PUT' : 'POST', cur ? `/api/hr/reviews/${cur.id}` : '/api/hr/reviews', { staff_id: s.id, period_from: v.period_from, period_to: v.period_to,
        scores: Object.fromEntries(r.criteria.map(([k]) => [k, Number(v['s_' + k])])), strengths: v.strengths, improve: v.improve, goals: v.goals }) });
    if (v) { toast('Saved'); router(); }
  };
  const rvn = $('#rvn', main), rvw = $('#rvw', main);
  if (rvn) rvn.onclick = () => reviewForm(null);
  if (rvw) rvw.onclick = async () => {
    const v = await formModal({ title: 'Issue a written warning', ok: 'Issue', note: '<div class="muted" style="margin-bottom:10px">The person is told at once and reads the letter here. Only HR can withdraw a written warning.</div>',
      fields: [{ name: 'level', label: 'Written warning', options: r.levels, value: r.next_level, required: true }, { name: 'reason_kind', label: 'Reason', options: [['', '—'], ...r.reasons], required: true },
        { name: 'incident_date', label: 'Date of the incident', type: 'date', value: r.today, required: true, attrs: `max="${r.today}"` }, { name: 'lang', label: 'Language', options: [['en', 'English'], ['ar', 'Arabic']] },
        { name: 'details', label: 'What happened', type: 'textarea', required: true, full: true }, { name: 'expected', label: 'What is expected from now on (optional)', type: 'textarea', full: true }],
      save: (v) => api('POST', '/api/hr/warnings', { staff_id: s.id, ...v }) });
    if (v) { toast(say('Issued', 'تم الإصدار')); router(); }
  };
  for (const b of $$('[data-rv]', main)) b.onclick = async () => {
    const x = await GET('/api/hr/reviews/' + b.dataset.rv);
    if (b.dataset.a === 'edit') return reviewForm(x);
    const f = x.facts || {};
    await dialog({ title: say('Review', 'التقييم'), ok: '', cancel: 'Close', wide: true, body: `<div class="stack"><div class="form-grid">${hrKv('Period', `<span data-noi18n>${rvPeriod(x)}</span>`)}${hrKv('Overall score', rvScore(x.overall))}${hrKv('Written by', `<span data-noi18n>${esc(x.by_name || '')}</span>`)}${hrKv('Written', `<span data-noi18n>${fmtTime(x.created_at)}</span>`)}</div>
      ${hrTable(['What is scored', 'Score (1 to 5)'], x.lines.map((l) => `<tr><td>${esc(l.label)}</td><td><b data-noi18n>${l.score ?? ''}</b> <span class="muted">${esc(l.word || '')}</span></td></tr>`))}
      <div class="form-grid">${hrKv('Late days in the period', `<span data-noi18n>${f.late_days ?? 0}</span>`)}${hrKv('Absent days in the period', `<span data-noi18n>${f.absent_days ?? 0}</span>`)}${hrKv('Leave days in the period', `<span data-noi18n>${f.leave_days ?? 0}</span>`)}${hrKv('Written warnings in the period', `<span data-noi18n>${f.warnings ?? 0}</span>`)}</div>
      <div class="form-grid">${hrKv('Strengths', rvText(x.strengths))}${hrKv('To improve', rvText(x.improve))}${hrKv('Goals for the next period', rvText(x.goals))}</div></div>` });
  };
}
async function HrWarning(main, { id }) {
  const w = await GET('/api/hr/warnings/' + id);
  main.innerHTML = head(esc(w.level_label), `<span data-noi18n>${esc(w.ref_no)}</span> · ${hrBadge(rvWarnSt(w))}`, `<button class="btn" data-print>Print / PDF</button>${w.can.withdraw ? '<button class="btn danger" id="wwd">Withdraw</button>' : ''}${w.can.read ? '<button class="btn primary" id="wrd">I have read this letter</button>' : ''}`) + `<div class="stack">
    ${w.can.read ? '<div class="note warn no-print">Read the letter, then press “I have read this letter”. This records that you received it, not that you agree with it.</div>' : ''}
    ${w.status === 'WITHDRAWN' ? `<div class="note warn"><span>This written warning was withdrawn.</span> <span data-noi18n>${esc(w.withdraw_reason || '')}</span></div>` : ''}
    <div class="card card-b doc" ${w.lang === 'ar' ? 'dir="rtl"' : ''}>
      <div class="doc-head"><div class="doc-co"><img src="/logo.png" alt=""><div><b data-noi18n>${esc(w.company)}</b></div></div><div class="doc-title"><div data-noi18n>${esc(w.ref_no)}</div><div data-noi18n>${fmtDate(w.date)}</div></div></div>
      <div data-noi18n style="white-space:pre-wrap;line-height:1.8;margin:24px 0;font-size:1.05rem">${esc(w.body)}</div>
      <div data-noi18n style="margin-top:48px">${esc(w.signatory || w.issued_by_name || '')}</div><div class="muted" data-noi18n>${w.lang === 'ar' ? 'الموارد البشرية' : 'Human Resources'}</div></div>
    ${w.mine ? '' : `<div class="card card-b no-print"><div class="form-grid">${hrKv('Addressed to', `<a href="#/hr/reviews/${w.staff.id}" data-noi18n>${esc(w.staff.staff_no)} · ${esc(w.staff.name)}</a>`)}${hrKv('Issued by', `<span data-noi18n>${esc(w.issued_by_name || '')}</span>`)}${hrKv('Opened by the person', w.seen_at ? `<span data-noi18n>${fmtTime(w.seen_at)}</span>` : '<span class="muted">Not yet</span>')}${hrKv('Read and confirmed', w.read_at ? `<span data-noi18n>${fmtTime(w.read_at)}</span>` : '<span class="muted">Not yet</span>')}</div></div>`}</div>`;
  wireExport(main, 'warning', () => []);
  const rd = $('#wrd', main), wd = $('#wwd', main);
  if (rd) rd.onclick = async () => { await api('POST', `/api/hr/warnings/${w.id}/read`); toast(say('Confirmed', 'تم التأكيد')); router(); };
  if (wd) wd.onclick = async () => {
    const v = await formModal({ title: 'Withdraw', ok: 'Withdraw', note: '<div class="muted" style="margin-bottom:10px">The letter stays on file marked as withdrawn, and the person is told.</div>', fields: [{ name: 'reason', label: 'Reason', required: true, full: true }], save: (v) => api('POST', `/api/hr/warnings/${w.id}/withdraw`, v) });
    if (v) { toast('Withdrawn'); router(); }
  };
}

// ───────────────────────── staff awards ─────────────────────────
// The best branch and the best employee of a month. The server puts the candidates in order, HR chooses, and then everyone
// sees the result on their first screen (awardCards below; the numbers never leave this page).
const AW_KIND = { BRANCH: 'Best branch', EMPLOYEE: 'Best employee' };
const AW_LOST = [['late_days', 'Late'], ['early_days', 'Left early'], ['absent_days', 'Absent'], ['missing_punch', 'Missing punch']];
const AW_BLOST = [['waste', 'Waste'], ['differences', 'Delivery differences'], ['no_count', 'No stock count'], ['checklists', 'Missed checklists']];
async function HrAwards(main, _p, query) {
  const r = await GET('/api/hr/awards?' + qs({ month: query.month || '' }));
  const can = r.can.give, dash = '<span class="muted">—</span>', num = (v) => `<span data-noi18n>${v}</span>`, when = `<span>${monthName(r.month)}</span>`;
  const won = (x) => (x.won.length ? x.won.map((m) => `<span class="badge b-DRAFT">${monthName(m)}</span>`).join(' ') : dash);
  const lost = (list, o, sign) => list.filter(([k]) => o[k]).map(([k, l]) => `<span class="lost"><span>${l}</span> <span data-noi18n>${sign}${o[k]}</span></span>`).join(' ') || dash;
  const pick = (kind, x, attr) => (can && !r[kind].given ? `<td>${x.me ? '<span class="badge b-DRAFT">You</span>' : `<button class="btn sm" data-aw="${kind}" data-id="${attr}">Choose</button>`}</td>` : '');
  const end = (kind) => (can && !r[kind].given ? [''] : []);
  const given = (g, kind) => `<div class="card-b aw-given"><div class="aw-won"><span class="gem sm t-gold" aria-hidden="true">${icon('star')}</span><div><b class="aw-n" data-noi18n>${esc(g.name)}</b><div class="muted">${[g.job_title, g.place_name].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(' · ')}${g.kind === 'EMPLOYEE' ? ' · ' : ''}<span>Chosen by</span> <span data-noi18n>${esc(g.given_by_name)}</span></div>${g.message ? `<div data-noi18n dir="auto">${esc(g.message)}</div>` : ''}</div></div>
      ${can ? `<button class="btn" data-wd="${kind}">Withdraw</button>` : ''}</div>`;
  const other = (kind, label) => (can && !r[kind].given ? `<button class="btn" data-other="${kind}">${label}</button>` : '');
  const out = r.employee.left_out;
  main.innerHTML = head('Staff Awards', 'The best branch and the best employee of a month. HR chooses, and everyone sees the newest winners on their first screen.') + `<div class="stack">
    ${filterForm('awf', `<label class="f">Month<select class="input" name="month">${r.months.map((m) => opt(m, monthName(m), r.month)).join('')}</select></label>`)}
    ${r.closed ? '' : `<div class="note warn"><b>The attendance of this month is not closed yet.</b> <span>The list of employees can still change.</span>${can ? ` <a href="#/hr/attendance?month=${r.month}">Attendance Months</a>` : ''}</div>`}
    ${hrCard(`<span>Best branch</span> · ${when}`, (r.branch.given ? given(r.branch.given, 'branch') : '') + hrTable(['#', 'Branch', 'Score of the month', 'Points lost', 'Won before', ...end('branch')], r.branch.rows.map((b) => `<tr><td data-noi18n>${b.place}</td><td><b>${esc(b.name)}</b></td>
      <td><span class="score ${scoreClass(b.score)}" data-noi18n>${b.score}</span></td><td>${lost(AW_BLOST, b.lost, '−')}</td><td>${won(b)}</td>${pick('branch', b, b.branch_id)}</tr>`), 'No branch has a score for this month.'), other('branch', 'Choose another branch'))}
    ${hrCard(`<span>Best employee</span> · ${when}`, (r.employee.given ? given(r.employee.given, 'employee') : '') + hrTable(['#', 'Employee', 'Score of the month', 'Own attendance', 'Branch score', 'Days worked', 'Days that cost points', ...(can ? ['Last review'] : []), 'Won before', ...end('employee')], r.employee.rows.map((p) => `<tr><td data-noi18n>${p.place}</td>
      <td><b data-noi18n>${esc(p.name)}</b> <span class="code" data-noi18n>${esc(p.staff_no)}</span><div class="muted">${[p.job_title, p.place_name].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(' · ')}</div></td>
      <td><span class="score ${scoreClass(p.score)}" data-noi18n>${p.score}</span></td><td>${num(p.own)}</td><td>${p.team == null ? dash : num(p.team)}</td><td>${num(p.days)}</td><td>${lost(AW_LOST, p, '')}</td>${can ? `<td>${p.review == null ? dash : rvScore(p.review)}</td>` : ''}<td>${won(p)}</td>${pick('employee', p, p.staff_id)}</tr>`), 'Nobody has enough days at work in this month.'), other('employee', 'Choose another employee'))}
    ${out.few_days || out.warned ? `<div class="note">${out.few_days ? `<div><span>Not in the list, too few days at work</span>: ${num(out.few_days)}</div>` : ''}${out.warned ? `<div><span>Not in the list, a written warning about this month</span>: ${num(out.warned)}</div>` : ''}</div>` : ''}
    ${hrCard('All awards', hrTable(['Month', 'Award', 'Winner', 'Words for everyone', 'Chosen by', 'Reason', 'Status'], r.history.map((h) => `<tr><td>${monthName(h.month)}</td><td>${AW_KIND[h.kind]}</td><td data-noi18n>${esc(h.name)}</td><td data-noi18n dir="auto">${esc(h.message || '')}</td>
      <td data-noi18n>${esc(h.given_by_name)}<div class="muted">${fmtTime(h.given_at)}</div></td><td data-noi18n dir="auto">${esc(h.why || '')}</td><td>${hrBadge(h.status === 'GIVEN' ? 'GIVEN' : 'AW_OFF')}${h.withdrawn_reason ? `<div class="muted" data-noi18n dir="auto">${esc(h.withdrawn_reason)}</div>` : ''}</td></tr>`), 'No awards yet.'))}
    <div class="card card-b muted"><p style="margin-top:0">How the score works: a branch has its Branch Scorecard score of the month, where one stock count is enough. An employee has 70% their own attendance and 30% the score of their branch, or the average of all branches when their workplace has no score.</p>
      <p>Own attendance starts at 100. It loses ${r.loses.late} for each late day, ${r.loses.early} for leaving early, ${r.loses.absent} for an absent day and ${r.loses.missing} for a missing punch.</p>
      <p style="margin-bottom:0">An employee needs at least ${r.min_days} days at work and no written warning about that month. With the same score, the better last review comes first, then more days at work. Branches with the same score are in the order of the goods they received.</p></div></div>`;
  onFilter(main, 'awf', '#/hr/awards');
  const again = () => { AW_SEEN.at = 0; router(); };
  const choose = async (kind, x) => {   // x: a line of the list, or null for somebody who is not on it
    const K = kind.toUpperCase(), rows = r[kind].rows, why = !x || x.score < rows[0].score;
    const people = kind === 'branch' ? r.others.branches.map((b) => [b.id, b.name]) : r.others.people.map((p) => [p.id, `${p.staff_no} · ${p.name}`]);
    const v = await formModal({ title: `${tr(AW_KIND[K])} · ${tr(monthName(r.month))}${x ? ` · ${x.name}` : ''}`, ok: 'Give the award',
      note: '<div class="muted" style="margin-bottom:10px">' + (r[kind].later ? 'A later month already has this award, so this one shows only in the list of awards. The winner gets a notification if they have a login.' : 'Everyone sees the name and your words on their first screen. The winner gets a notification if they have a login.') + '</div>',
      fields: [...(x ? [] : [{ name: 'who', label: kind === 'branch' ? 'Branch' : 'Employee', options: [['', '—'], ...people], required: true, full: true }]),
        { name: 'message', label: 'Words for everyone (optional)', type: 'textarea', full: true },
        ...(why ? [{ name: 'why', label: x ? 'Why not the first in the list (only HR and the administrator read this)' : 'Reason for this choice (only HR and the administrator read this)', type: 'textarea', required: true, full: true }] : [])],
      onOpen: (form) => { form.elements.message.maxLength = 300; if (form.elements.why) form.elements.why.maxLength = 300; },
      save: (f) => api('POST', '/api/hr/awards', { month: r.month, kind: K, [kind === 'branch' ? 'branch_id' : 'staff_id']: Number(x ? x.branch_id || x.staff_id : f.who), message: f.message, why: f.why }) });
    if (v) { toast('Award given'); again(); }
  };
  for (const b of $$('[data-aw]', main)) b.onclick = () => choose(b.dataset.aw, r[b.dataset.aw].rows.find((x) => String(b.dataset.aw === 'branch' ? x.branch_id : x.staff_id) === b.dataset.id));
  for (const b of $$('[data-other]', main)) b.onclick = () => choose(b.dataset.other, null);
  for (const b of $$('[data-wd]', main)) b.onclick = async () => {
    const g = r[b.dataset.wd].given;
    const v = await formModal({ title: `${tr('Withdraw')} · ${tr(AW_KIND[g.kind])} · ${g.name}`, ok: 'Withdraw', note: '<div class="muted" style="margin-bottom:10px">' + (r[b.dataset.wd].later ? 'It is not on the first screen now, because a later month has this award. It stays in the list of awards with your reason, and you can choose again. The winner is not told.' : 'It leaves everyone’s first screen within about ten minutes, or when they next open it. If an earlier month has this award, that one shows again. This one stays in the list of awards with your reason, and you can choose again. The winner is not told.') + '</div>',
      fields: [{ name: 'reason', label: 'Reason', required: true, full: true, attrs: 'maxlength="300"' }], save: (f) => api('POST', `/api/hr/awards/${g.id}/withdraw`, f) });
    if (v) { toast('Award withdrawn'); again(); }
  };
}
// What everyone sees: kept for ten minutes. The first screen waits at most 0.8 seconds for it; a slower answer shows on the next visit.
const AW_SEEN = { at: 0, list: [] };
async function awardsNow() {
  if (Date.now() - AW_SEEN.at < 600e3) return AW_SEEN.list;
  const ask = GET('/api/awards').then((r) => { AW_SEEN.at = Date.now(); AW_SEEN.list = r.awards; }).catch(() => {});
  await Promise.race([ask, new Promise((ok) => setTimeout(ok, 800))]);
  return AW_SEEN.list;
}
const awardCards = (list) => (list.length ? `<div class="aw-grid">${list.map((a) => `<div class="aw-card"><span class="gem t-gold" aria-hidden="true">${icon('star')}</span><div><div class="aw-k"><span>${AW_KIND[a.kind]}</span> · <span>${monthName(a.month)}</span></div>
  <b class="aw-n" data-noi18n>${esc((LANG !== 'ar' && a.name_en) || a.name)}</b>${a.kind === 'EMPLOYEE' ? `<div class="muted">${[a.job_title, a.place_name].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(' · ')}</div>` : ''}${a.message ? `<div data-noi18n dir="auto">${esc(a.message)}</div>` : ''}</div></div>`).join('')}</div>` : '');

// ───────────────────────── advances, end of service, documents, workplaces, phones, reports, settings ─────────────────────────
async function HrAdvances(main) {
  const r = await GET('/api/hr/advances');
  main.innerHTML = head('Salary advances', 'Approved advances, paid out and repaid from payroll') + hrCard('Advances', hrTable(['#', 'Person', 'Amount', 'Months', 'Paid out', 'Repaid', 'Left', ''], r.advances.map((a) => `<tr><td data-noi18n>${a.id}</td><td data-noi18n>${esc(a.staff_no)} ${esc(a.name)}</td><td class="num" data-noi18n>${sar(a.amount_h)}</td><td data-noi18n>${a.months}</td><td data-noi18n>${a.paid_date ? fmtDate(a.paid_date) : '<span class="badge b-SUBMITTED">To pay out</span>'}</td><td class="num" data-noi18n>${sar(a.repaid_h)}</td><td class="num" data-noi18n>${sar(a.left_h)}</td>
    <td>${!a.paid_date && ['HR_MANAGER', 'ACCOUNTANT'].includes(state.me.role) ? `<button class="btn sm" data-pay="${a.id}">Paid out</button>` : ''}${a.paid_date && a.left_h > 0 && isHrM() ? `<button class="btn sm" data-pause="${a.id}">Pause a month</button>` : ''}</td></tr>`), 'No advances.'));
  for (const b of $$('[data-pay]', main)) b.onclick = async () => { const v = await formModal({ title: 'Advance paid out', fields: [{ name: 'paid_date', label: 'Date paid', type: 'date', value: state.me.today, required: true }, { name: 'method', label: 'How', options: [['BANK', 'Bank transfer'], ['CASH', 'Cash']] }, ...(await paySourceFields(['BANK', 'CASH']))], save: (v) => api('POST', `/api/hr/advances/${b.dataset.pay}/pay`, v) }); if (v) { toast('Saved'); router(); } };
  for (const b of $$('[data-pause]', main)) b.onclick = async () => { const v = await formModal({ title: 'Pause repayment for a month', fields: [{ name: 'month', label: 'Month', options: [-1, 0, 1, 2].map((i) => { const [y, mo] = state.me.today.split('-').map(Number), x = new Date(Date.UTC(y, mo - 1 + i, 1)).toISOString().slice(0, 7); return [x, monthName(x)]; }) }, { name: 'reason', label: 'Reason', required: true, full: true }], save: (v) => api('POST', `/api/hr/advances/${b.dataset.pause}/pause`, v) }); if (v) { toast('Saved'); router(); } };
}
async function HrEosb(main) {
  const [r, s] = await Promise.all([GET('/api/hr/eosb'), GET('/api/hr/settlements')]);
  main.innerHTML = head('End of service', `<span>Owed if everyone left today</span>: <b>SAR <span data-noi18n>${sar(r.total_h)}</span></b>`, exportBtns()) + `<div class="stack">
    ${hrCard('Final settlements', hrTable(['Person', 'Last day', 'Gratuity', 'Leave pay', 'Advances', 'To pay', 'Status', ''], s.settlements.map((x) => `<tr><td data-noi18n>${esc(x.staff_no)} ${esc(x.name)}</td><td data-noi18n>${fmtDate(x.last_day)}</td><td class="num" data-noi18n>${sar(x.gratuity_h)}</td><td class="num" data-noi18n>${sar(x.leave_pay_h)}</td><td class="num" data-noi18n>${sar(x.advances_h)}</td><td class="num"><b data-noi18n>${sar(x.total_h)}</b></td><td>${hrBadge(x.status)}${x.custody_h > 0 && x.status !== 'CANCELLED' ? ` <span class="badge b-REJECTED">Custody not returned</span>` : ''}${['APPROVED', 'PAID'].includes(x.status) ? (x.left ? ` <span class="badge b-RECEIVED">Marked as left</span>${x.left_differs ? ` <span class="badge b-SUBMITTED" title="${say('The staff list has another leaving date', 'في قائمة الموظفين تاريخ مغادرة آخر')}" data-noi18n>${fmtDate(x.left_on)}</span>` : ''}` : ` <span class="badge b-SUBMITTED">Not yet marked as left</span>`) : ''}</td>
      <td>${x.status === 'DRAFT' && state.me.role === 'CFO' ? `<button class="btn sm" data-st="${x.id}" data-a="approve">Approve</button>` : ''}${x.status === 'APPROVED' && ['HR_MANAGER', 'ACCOUNTANT'].includes(state.me.role) ? `<button class="btn sm" data-st="${x.id}" data-a="paid">Paid</button>` : ''}${x.status === 'DRAFT' && isHrM() ? `<button class="btn sm" data-st="${x.id}" data-a="cancel">Cancel</button>` : ''}</td></tr>`), 'No settlements.'))}
    ${hrCard('What is owed to each person', hrTable(['Number', 'Name', 'Workplace', 'Since', 'Years', 'Owed (SAR)'], r.rows.map((x) => `<tr><td class="code" data-noi18n>${esc(x.staff_no)}</td><td data-noi18n>${esc(x.name)}</td><td>${esc(x.place || '')}</td><td data-noi18n>${fmtDate(x.start_date)}</td><td data-noi18n>${x.years}</td><td class="num" data-noi18n>${sar(x.full_h)}</td></tr>`), 'Nobody has a start date and pay in their file yet.'))}</div>`;
  wireExport(main, 'end-of-service', () => [{ name: 'End of service', header: ['Number', 'Name', 'Workplace', 'Since', 'Years', 'Owed'], rows: r.rows.map((x) => [x.staff_no, x.name, x.place || '', x.start_date, x.years, sarNum(x.full_h)]) }]);
  for (const b of $$('[data-st]', main)) b.onclick = async () => {
    const a = b.dataset.a;
    const body = a === 'paid' ? await formModal({ title: 'Settlement paid', note: custodyWarn(s.settlements.find((x) => String(x.id) === b.dataset.st)?.custody_h), fields: [{ name: 'paid_date', label: 'Date paid', type: 'date', value: state.me.today, required: true }, { name: 'method', label: 'How', options: [['BANK', 'Bank transfer'], ['CASH', 'Cash']] }, ...(await paySourceFields(['BANK', 'CASH']))] }) : (await modal({ title: a === 'approve' ? 'Approve this settlement?' : 'Cancel this settlement?', body: '', ok: 'Yes' })) ? {} : null;
    if (!body) return;
    const out = await api('POST', `/api/hr/settlements/${b.dataset.st}`, { ...body, action: a }); toast(out.warning ? tr(out.warning) : 'Saved'); router();
  };
}
async function HrDocs(main, _p, query) {
  const days = query.days || 60;
  const r = await GET('/api/hr/expiring?days=' + days);
  main.innerHTML = head('Documents expiring', '', exportBtns()) + `<div class="stack">${filterForm('hdf', `<label class="f">Within<select class="input" name="days">${[30, 60, 90, 180].map((d) => opt(d, `${d} days`, days)).join('')}</select></label>`)}
    ${hrCard('Documents', hrTable(['Person', 'Workplace', 'Document', 'Number', 'Expires', ''], r.map((d) => `<tr class="click" data-href="#/hr/people/${d.staff_id}"><td data-noi18n>${esc(d.staff_no)} ${esc(d.name)}</td><td>${esc(d.place || '')}</td><td>${esc(d.label)}</td><td data-noi18n>${esc(d.number || '')}</td><td data-noi18n>${fmtDate(d.expiry_date)}</td><td>${d.expired ? '<span class="badge b-REJECTED">Expired</span>' : `<span class="badge b-SUBMITTED" data-noi18n>${d.days_left} d</span>`}</td></tr>`), 'Nothing expires in this time.'))}</div>`;
  onFilter(main, 'hdf', '#/hr/documents');
  clickRows(main);
  wireExport(main, 'documents-expiring', () => [{ name: 'Documents', header: ['Number', 'Name', 'Workplace', 'Document', 'Document number', 'Expires'], rows: r.map((d) => [d.staff_no, d.name, d.place || '', d.label, d.number || '', d.expiry_date]) }]);
}
// A Google Maps link or a pasted "lat, lng" → the two numbers, or null.
function hrCoords(text) {
  const t = String(text || '').trim();
  let m = t.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/) || t.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/) || t.match(/[?&](?:q|query|ll|destination)=(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/) || t.match(/^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
}
const hrMetres = (a, b) => { const R = 6371000, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r, x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2; return Math.round(2 * R * Math.asin(Math.sqrt(x))); };
const HR_SITE_COLS = { workplace: ['Workplace', 'Branch', 'Place', 'Name', 'مكان العمل', 'الفرع', 'المكان', 'الاسم'], lat: ['Latitude', 'Lat', 'خط العرض', 'العرض'], lng: ['Longitude', 'Lng', 'Long', 'خط الطول', 'الطول'], link: ['Google Maps link', 'Google Maps', 'Map link', 'Link', 'Maps', 'رابط خرائط قوقل', 'رابط الخريطة', 'الرابط'] };
const HR_SITE_LABEL = { workplace: 'Workplace', lat: 'Latitude', lng: 'Longitude', link: 'Google Maps link' };
async function HrSites(main) {
  const r = await GET('/api/hr/sites');
  const hr = isHrM();
  // proposals from a file stay on the page until each is saved or the page is left; nothing is saved by itself
  const proposals = HrSites.proposals || (HrSites.proposals = []);
  const matchRef = (name) => { const k = String(name || '').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); return r.places.find((p) => p.label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '') === k || p.ref.toLowerCase() === k)?.ref || ''; };
  const draw = () => {
    const prop = proposals.length ? hrCard(`<span>Proposed places from the file</span> · <span data-noi18n>${proposals.length}</span>`, `<div class="card-b"><div class="note warn"><b>Not saved yet.</b> <span>Check each place on the map first. Press Save on a row only when the pin is right; a wrong pin stops people from clocking in.</span></div></div>`
      + hrTable(['Workplace', 'Latitude', 'Longitude', 'From the saved pin', 'Distance (m)', ''], proposals.map((q, i) => { const cur = r.places.find((p) => p.ref === q.ref)?.site; return `<tr><td>${q.ref && !q.picked ? esc(r.places.find((p) => p.ref === q.ref)?.label || q.name) : `<select class="input" data-pref="${i}" aria-label="Which workplace is it?"><option value="">${esc(tr('Which workplace is it?'))} · <span data-noi18n>${esc(q.name)}</span></option>${r.places.map((p) => opt(p.ref, p.label, q.ref)).join('')}</select>`}${q.coords ? '' : '<div class="neg">No latitude and longitude in this row</div>'}</td>
        <td data-noi18n dir="ltr">${q.coords ? q.coords.lat.toFixed(6) : '—'}</td><td data-noi18n dir="ltr">${q.coords ? q.coords.lng.toFixed(6) : '—'}</td><td data-noi18n>${cur && q.coords ? `${hrMetres(cur, q.coords)} m` : cur ? '' : `<span class="muted">${esc(tr('No pin saved yet'))}</span>`}</td><td><input class="input" data-prad="${i}" type="number" value="${r.default_radius}" style="max-width:90px"></td>
        <td class="row" style="gap:6px">${q.coords ? `<a class="btn sm" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${q.coords.lat},${q.coords.lng}">Map</a>` : ''}${hr && q.coords && q.ref ? `<button class="btn sm primary" data-psave="${i}">Save</button>` : ''}<button class="btn sm" data-pdrop="${i}">Drop</button></td></tr>`; })), '') : '';
    main.innerHTML = head('Workplaces on the map', 'People clock in only within the distance of their workplace’s pin.', hr ? `<button class="btn" id="hsform">Download Excel form</button>${slFileBtn.replace('Upload Excel', 'Upload proposed places')}` : '') + `<div class="stack"><div class="note"><span>Stand at the workplace and press</span> <b>Use where I am</b>. <span>Or type the latitude and longitude from Google Maps (press and hold the place, then copy the numbers), or paste a Google Maps link into the latitude box.</span> <span>Proposed places from a file are shown first and saved one by one, after you have checked them.</span></div>
    ${prop}
    ${hrCard('Workplaces', hrTable(['Workplace', 'Latitude', 'Longitude', 'Distance (m)', ''], r.places.map((p, i) => `<tr><td>${esc(p.label)}</td><td><input class="input" data-lat="${i}" value="${p.site ? p.site.lat : ''}" inputmode="decimal" style="max-width:130px" dir="ltr"></td><td><input class="input" data-lng="${i}" value="${p.site ? p.site.lng : ''}" inputmode="decimal" style="max-width:130px" dir="ltr"></td><td><input class="input" data-rad="${i}" type="number" value="${p.site ? p.site.radius_m : r.default_radius}" style="max-width:90px"></td>
      <td><button class="btn sm" data-here="${i}">Use where I am</button> <button class="btn sm primary" data-save="${i}">Save</button>${p.site ? ` <a class="btn sm" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${p.site.lat},${p.site.lng}">Map</a>` : ''}</td></tr>`)))}</div>`;
    for (const el of $$('[data-lat]', main)) el.oninput = () => { const c = hrCoords(el.value); if (c && /[,@!]/.test(el.value)) { el.value = c.lat.toFixed(6); $(`[data-lng="${el.dataset.lat}"]`, main).value = c.lng.toFixed(6); } };
    for (const b of $$('[data-here]', main)) b.onclick = (e) => busy(e.target, async () => { const w = await hrLocate(); $(`[data-lat="${b.dataset.here}"]`, main).value = w.lat.toFixed(6); $(`[data-lng="${b.dataset.here}"]`, main).value = w.lng.toFixed(6); toast(`Found within ${w.accuracy} m`); });
    for (const b of $$('[data-save]', main)) b.onclick = (e) => busy(e.target, async () => { const i = b.dataset.save; await api('PUT', '/api/hr/sites', { ref: r.places[i].ref, lat: $(`[data-lat="${i}"]`, main).value, lng: $(`[data-lng="${i}"]`, main).value, radius_m: Number($(`[data-rad="${i}"]`, main).value) }); toast('Saved'); router(); });
    for (const el of $$('[data-pref]', main)) el.onchange = () => { proposals[Number(el.dataset.pref)].ref = el.value; proposals[Number(el.dataset.pref)].picked = true; draw(); };
    for (const b of $$('[data-pdrop]', main)) b.onclick = () => { proposals.splice(Number(b.dataset.pdrop), 1); draw(); };
    for (const b of $$('[data-psave]', main)) b.onclick = (e) => busy(e.target, async () => { const i = Number(b.dataset.psave), q = proposals[i]; await api('PUT', '/api/hr/sites', { ref: q.ref, lat: q.coords.lat, lng: q.coords.lng, radius_m: Number($(`[data-prad="${i}"]`, main).value) }); proposals.splice(i, 1); toast('Saved'); Object.assign(r, await GET('/api/hr/sites')); draw(); });
    const form = $('#hsform', main);
    if (form) form.onclick = () => { try { XLSX.download('clock-in-places', [{ name: 'Places', header: Object.values(HR_SITE_LABEL).map(tr), rows: r.places.map((p) => [p.label, p.site ? p.site.lat : '', p.site ? p.site.lng : '', p.site ? `https://www.google.com/maps?q=${p.site.lat},${p.site.lng}` : '']) }]); } catch (e) { toast(e.message, true); } };
    if (hr) slUpload(main, async (f) => {
      const file = await slRead(f, HR_SITE_COLS, ['workplace'], HR_SITE_LABEL);
      let n = 0;
      for (const x of file.rows) {
        const name = String(x.workplace || '').trim(); if (!name) continue;
        const coords = hrCoords(x.link) || hrCoords(`${x.lat}, ${x.lng}`) || hrCoords(x.lat);
        proposals.push({ name, ref: matchRef(name), coords: coords && coords.lat >= 15 && coords.lat <= 33 && coords.lng >= 34 && coords.lng <= 56 ? coords : null }); n += 1;
      }
      toast(`${n} proposed places read. Nothing is saved yet.`); draw();
    });
  };
  draw();
}
async function HrPhones(main) {
  const r = await GET('/api/hr/phones');
  main.innerHTML = head('Phones to approve', 'Each person clocks in from one phone. A new phone waits here.') + hrCard('Phones', hrTable(['Person', 'Phone', 'Asked', 'Phones before', ''], r.map((d) => `<tr><td data-noi18n>${esc(d.staff_no)} ${esc(d.name)}</td><td>${esc(d.label || 'Phone')}</td><td data-noi18n>${fmtTime(d.created_at)}</td><td data-noi18n>${d.earlier}</td><td><button class="btn sm" data-d="${d.id}" data-ok="0">Refuse</button> <button class="btn sm primary" data-d="${d.id}" data-ok="1">Approve</button></td></tr>`), 'No phones waiting.'));
  for (const b of $$('[data-d]', main)) b.onclick = (e) => busy(e.target, () => api('POST', `/api/hr/phones/${b.dataset.d}`, { approve: b.dataset.ok === '1' }).then(() => router()));
}
async function HrReports(main) {
  const [h, p] = await Promise.all([GET('/api/hr/reports/headcount'), hrPay() ? GET('/api/hr/reports/payroll') : null]);
  const grp = (list) => hrTable(['', 'People', 'Saudi'], list.map((x) => `<tr><td>${esc(x.name)}</td><td data-noi18n>${x.people}</td><td data-noi18n>${x.saudi}</td></tr>`));
  main.innerHTML = head('HR reports', '', exportBtns()) + `<div class="stack">
    <div class="tiles">${hrTile(h.active, 'Working now', '#/hr/people')}${hrTile(`${h.saudization_pct}%`, 'Saudization', '#')}${hrTile(h.joiners, 'Joined this month', '#')}${hrTile(h.leavers, 'Left this month', '#')}</div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px;align-items:start">${hrCard('By department', grp(h.by_department))}${hrCard('By workplace', grp(h.by_place))}</div>
    ${p ? hrCard('Staff cost by month', hrTable(['Month', 'Gross', 'Overtime', 'GOSI (company)', 'Total cost', 'Net paid'], p.months.map((x) => `<tr><td>${monthName(x.month)}</td><td class="num" data-noi18n>${sar(x.gross_h)}</td><td class="num" data-noi18n>${sar(x.overtime_h)}</td><td class="num" data-noi18n>${sar(x.gosi_er_h)}</td><td class="num"><b data-noi18n>${sar(x.cost_h)}</b></td><td class="num" data-noi18n>${sar(x.net_h)}</td></tr>`), 'No approved payroll yet.')) : ''}
    ${p ? hrCard('Staff cost by workplace and department', hrTable(['Month', 'Workplace', 'Department', 'People', 'Gross', 'GOSI (company)'], p.rows.map((x) => `<tr><td>${monthName(x.month)}</td><td>${esc(x.place || '')}</td><td>${esc(x.department || '')}</td><td data-noi18n>${x.people}</td><td class="num" data-noi18n>${sar(x.gross_h)}</td><td class="num" data-noi18n>${sar(x.gosi_er_h)}</td></tr>`), '')) : ''}</div>`;
  wireExport(main, 'hr-reports', () => [{ name: 'By department', header: ['Department', 'People', 'Saudi'], rows: h.by_department.map((x) => [x.name, x.people, x.saudi]) }, { name: 'By workplace', header: ['Workplace', 'People', 'Saudi'], rows: h.by_place.map((x) => [x.name, x.people, x.saudi]) },
    ...(p ? [{ name: 'Staff cost', header: ['Month', 'Workplace', 'Department', 'People', 'Gross', 'GOSI company'], rows: p.rows.map((x) => [x.month, x.place || '', x.department || '', x.people, sarNum(x.gross_h), sarNum(x.gosi_er_h)]) }] : [])]);
}
async function HrSettings(main) {
  const r = await GET('/api/hr/settings');
  const s = r.settings, ro = !isHrM();
  const f = (k, label, type = 'number', extra = '') => `<label class="f">${label}<input class="input" name="${k}" type="${type}" value="${esc(Array.isArray(s[k]) ? s[k].join(',') : s[k])}" ${ro ? 'readonly' : ''} ${extra}></label>`;
  main.innerHTML = head('HR settings', 'Changes are written to the change log.') + `<form class="stack" id="hsf">
    <div class="card card-b"><h3>Attendance</h3><div class="form-grid">${f('grace_min', 'Late after (minutes)')}${f('early_min', 'Left early when out before the end by (minutes)')}${f('missing_after_h', 'Missing punch when not out this many hours after the shift')}${f('extra_min', 'Extra time after (minutes)')}${f('radius_m', 'Default distance from the pin (m)')}${f('fix_days', 'Fixes can be asked within (days)')}</div></div>
    <div class="card card-b"><h3>Pay</h3><div class="form-grid">${f('day_hours', 'Working hours a day')}${f('ot_rate_pct', 'Overtime rate (% of the hourly wage; 150 = hourly + 50% of basic)')}${f('ot_cap_h', 'Overtime warning above (hours a month)')}
      <label class="f">Deduct lateness (the starting choice; HR chooses for each person in the payroll)<select class="input" name="late_deduct" ${ro ? 'disabled' : ''}>${opt('true', 'Yes', String(s.late_deduct))}${opt('false', 'No', String(s.late_deduct))}</select></label>${f('late_free_min', 'Minutes late a month not deducted')}${f('advance_cfo_over', 'Advances above this need the CFO (SAR)')}${f('advance_max_months', 'Advance repaid over at most (months)')}</div></div>
    <div class="card card-b"><h3>Annual leave</h3><div class="form-grid">${f('carry_max_days', 'Unused days carried into the next service year, at most')}</div><div class="muted" style="margin-top:8px">Days above this are not lost. The person can’t ask for them, HR can grant them, and the final settlement pays them.</div></div>
    <div class="card card-b"><h3>GOSI</h3><div class="note warn" style="margin-bottom:10px">Check these rates with GOSI before the first payroll. Saudis first registered from 3 July 2024 pay more: the system adds the difference by itself, from the GOSI registration date in the file.</div><div class="form-grid">${f('gosi_saudi_emp_pct', 'Saudi: employee %', 'number', 'step="0.01"')}${f('gosi_saudi_er_pct', 'Saudi: company %', 'number', 'step="0.01"')}${f('gosi_other_emp_pct', 'Non-Saudi: employee %', 'number', 'step="0.01"')}${f('gosi_other_er_pct', 'Non-Saudi: company %', 'number', 'step="0.01"')}${f('gosi_min_wage', 'Lowest wage counted (SAR)')}${f('gosi_max_wage', 'Highest wage counted (SAR)')}</div></div>
    <div class="card card-b"><h3>Documents and letters</h3><div class="form-grid">${f('doc_alert_days', 'Warn this many days before expiry (comma-separated)', 'text')}${f('company_name', 'Company name', 'text')}${f('company_name_ar', 'Company name in Arabic', 'text')}${f('letter_signatory', 'Letters signed by', 'text')}</div></div>
    ${ro ? '' : '<div class="row" style="justify-content:flex-end"><button class="btn primary">Save</button></div>'}</form>`;
  if (!ro) $('#hsf', main).onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); v.late_deduct = v.late_deduct === 'true'; busy(e.submitter, async () => { await api('PUT', '/api/hr/settings', v); toast('Saved'); router(); }); };
}


// ───────────────────────── pay and bank details from Excel ─────────────────────────
// HR downloads the form with everyone on it, fills in what changed and uploads it. Every row is shown with what it
// would change before anything is saved. An empty cell never erases what is saved.
const HR_PAY_COLS = {
  staff_no: ['Staff number', 'Employee number', 'Number', 'No', 'الرقم الوظيفي', 'رقم الموظف', 'الرقم'],
  name: ['Name', 'Employee name', 'Employee', 'الاسم', 'اسم الموظف', 'الموظف'],
  id_number: ['ID / Iqama number', 'ID / Iqama', 'ID number', 'Iqama', 'National ID', 'رقم الهوية', 'الهوية / الإقامة', 'الهوية', 'الإقامة'],
  basic: ['Basic salary', 'Basic', 'الراتب الأساسي', 'الأساسي'],
  housing: ['Housing', 'Housing allowance', 'بدل السكن', 'السكن'],
  transport: ['Transport', 'Transport allowance', 'Transportation', 'بدل النقل', 'النقل', 'بدل المواصلات'],
  food: ['Food', 'Food allowance', 'بدل الطعام', 'الطعام'],
  other: ['Other allowances', 'Other', 'بدلات أخرى', 'أخرى'],
  start_date: ['Start date', 'Joined', 'Joining date', 'تاريخ المباشرة', 'تاريخ البدء', 'تاريخ الالتحاق'],
  bank_name: ['Bank', 'Bank name', 'البنك', 'اسم البنك'],
  iban: ['IBAN', 'IBAN number', 'الآيبان', 'الايبان', 'رقم الآيبان', 'رقم الايبان'],
};
const HR_PAY_LABEL = { staff_no: 'Staff number', name: 'Name', id_number: 'ID / Iqama number', basic: 'Basic salary', housing: 'Housing', transport: 'Transport', food: 'Food', other: 'Other allowances', start_date: 'Start date', bank_name: 'Bank', iban: 'IBAN' };
const HR_PAY_ACT = { UPDATE: ['Will change', 'b-SUBMITTED'], SAME: ['No change', 'b-DRAFT'], PROBLEM: ['Has a problem', 'b-REJECTED'] };
async function HrPayUpload(main) {
  const hr = isHrM();
  const form = hr ? await GET('/api/hr/pay-upload') : null;
  main.innerHTML = head('Upload pay from Excel', 'Salaries, allowances, ID numbers and bank accounts for many people at once, checked before anything is saved', `<a class="btn" href="#/hr/payroll">Back</a>${hr ? `<button class="btn" id="hpform">Download Excel form</button>${slFileBtn}` : ''}`) + `<div class="stack">
    ${hr ? '' : '<div class="note">Only HR can upload pay.</div>'}
    <div class="card card-b"><h2 style="margin-top:0">How it works</h2><ol style="margin:0;padding-inline-start:20px;line-height:1.9">
      <li>Download the Excel form. It has everyone working now, with their pay and bank details as they are today.</li>
      <li>Fill in or correct the cells. Amounts are in SAR a month. Leave a cell empty to keep what is saved.</li>
      <li>Upload it. Every row is shown with what would change. Nothing is saved until you press the button.</li></ol>
      <div class="muted" style="margin-top:8px">A pay change starts from the date below as a new pay record; the old pay stays on record. It is refused for a month whose payroll is already approved. Every look at pay is written down.</div></div>
    ${hr ? `<div class="card card-b"><div class="form-grid"><label class="f">New pay starts from<input class="input" id="hpfrom" type="date" value="${esc(form.from_default)}"></label><label class="f">Reason written in each file<input class="input" id="hpreason" value="${esc(tr('Pay loaded from Excel'))}"></label></div>${form.approved_to ? `<div class="muted" style="margin-top:8px"><span>The payroll is approved up to</span> ${monthName(form.approved_to)}. <span>A pay change can start from the month after it.</span></div>` : ''}</div>` : ''}
    <div id="hpbox"></div></div>`;
  if (!hr) return;
  const keys = Object.keys(HR_PAY_LABEL);
  $('#hpform', main).onclick = () => { try { XLSX.download('pay-upload', [{ name: 'Pay', header: keys.map((k) => tr(HR_PAY_LABEL[k])), rows: form.people.map((p) => keys.map((k) => (k === 'name' ? p.name : p[k] ?? '') === null ? '' : String(k === 'name' ? p.name : p[k] ?? ''))) }]); } catch (e) { toast(e.message, true); } };
  const val = (v) => (v === null || v === undefined || v === '' ? '—' : v);
  slUpload(main, async (f) => {
    const file = await slRead(f, HR_PAY_COLS, ['staff_no'], HR_PAY_LABEL), box = $('#hpbox', main);
    const send = (commit) => api('POST', '/api/hr/pay-upload', { rows: file.rows, commit, effective_from: $('#hpfrom', main).value, reason: $('#hpreason', main).value });
    const draw = (r) => {
      const n = r.counts, order = { PROBLEM: 0, UPDATE: 1, SAME: 2 }, rows = [...r.rows].sort((a, b) => order[a.action] - order[b.action] || a.row - b.row);
      box.innerHTML = `<div class="card card-b stack"><div class="row"><h2 class="grow" style="margin:0"><span>Check the file</span> · ${slText(file.name)}</h2></div>
        <div class="tiles">${Object.entries(HR_PAY_ACT).map(([k, v]) => `<div class="card tile ${k === 'PROBLEM' && n[k] ? 'hot' : ''}"><div class="v" data-noi18n>${n[k]}</div><div class="l">${v[0]}</div></div>`).join('')}</div>
        ${file.unused.length ? `<div class="muted"><span>Columns not in the file:</span> ${file.unused.map((k) => `<span>${HR_PAY_LABEL[k]}</span>`).join(' · ')}</div>` : ''}
        ${n.PROBLEM ? '<div class="note warn">Rows with a problem are left out. Correct them in the file and upload it again: what is already saved is not changed twice.</div>' : ''}
        <div class="tbl-wrap" style="max-height:560px;overflow:auto"><table class="t"><thead><tr><th>Row</th><th>Person</th><th>What changes</th><th>Result</th></tr></thead><tbody>
          ${rows.map((x) => `<tr class="${x.action === 'PROBLEM' ? 'row-bad' : ''}"><td class="muted" data-noi18n>${x.row}</td><td><b data-noi18n>${esc(x.staff_no || '—')}</b> <span data-noi18n>${esc(x.name || '')}</span></td>
            <td>${x.changes.map((c) => `<div><span class="muted">${esc(c.field)}</span>: ${slText(val(c.from))} → <b data-noi18n>${esc(val(c.to))}</b></div>`).join('')}${x.pay_change ? `<div class="muted"><span>New pay from</span> <span data-noi18n>${fmtDate(r.from)}</span></div>` : ''}</td>
            <td><span class="badge ${HR_PAY_ACT[x.action][1]}">${HR_PAY_ACT[x.action][0]}</span>${x.error ? `<div class="neg">${esc(x.error)}</div>` : ''}${x.warnings.map((w) => `<div class="muted">${esc(w)}</div>`).join('')}</td></tr>`).join('')}</tbody></table></div>
        <div class="row"><div class="grow muted">Nothing is saved until you press the button.</div><button class="btn" id="hpstop">Cancel</button><button class="btn primary" id="hpgo" ${n.UPDATE ? '' : 'disabled'}><span>Save the changes</span> <span data-noi18n>(${n.UPDATE})</span></button></div></div>`;
      $('#hpstop', box).onclick = () => { state.dirty = false; router(); };
      $('#hpgo', box).onclick = (e) => busy(e.target, async () => { const out = await send(true); state.dirty = false; toast(`${out.saved} people updated`); location.hash = '#/hr/people'; });
    };
    state.dirty = true;
    draw(await send(false)); box.scrollIntoView({ behavior: 'smooth' });
  });
}

// ───────────────────────── where the HR screens hang (used by app.js and launcher.js) ─────────────────────────
// The menu depends on the person, not only on the role: anyone with a staff file gets "Me", anyone who manages
// people gets their team, HR gets everything, accounts and the CFO get pay, the administrator gets the files.
const HR_SCREENS = ['hr', 'hr/board', 'hr/requests', 'hr/swaps', 'hr/people', 'hr/reviews', 'hr/awards', 'hr/attendance', 'hr/leave-setup', 'hr/payroll', 'hr/advances', 'hr/custody', 'hr/eosb', 'hr/documents', 'hr/sites', 'hr/phones', 'hr/reports', 'hr/settings'];
const HR_ROUTES = { hr: HrHome, 'hr/board': HrBoard, 'hr/attendance/:id': HrPersonMonth, 'hr/attendance': HrAttendance, 'hr/requests': HrRequests, 'hr/requests/:id': HrRequest,
  'hr/people': HrPeople, 'hr/people/:id': HrPerson, 'hr/reviews': HrReviews, 'hr/reviews/:id': HrReviewPerson, 'hr/awards': HrAwards, 'hr/warnings/:id': HrWarning, 'hr/leave-setup': HrLeaveSetup, 'hr/payroll': HrPayroll, 'hr/payroll/:id': HrPayrun, 'hr/pay-upload': HrPayUpload, 'hr/payslip': HrPayslip, 'hr/letters/:id': HrLetter,
  'hr/advances': HrAdvances, 'hr/custody': HrCustody, 'hr/eosb': HrEosb, 'hr/documents': HrDocs, 'hr/sites': HrSites, 'hr/phones': HrPhones, 'hr/reports': HrReports, 'hr/settings': HrSettings };
const ME_ROUTES = { 'me/clock': MeClock, 'me/attendance': HrPersonMonth, 'me/leave': MeLeave, 'me/swaps': MeSwaps, 'me/payslips': MePayslips, 'me/requests': MeRequests, 'hr/payslip': HrPayslip, 'hr/letters/:id': HrLetter, 'me/warnings/:id': HrWarning, 'hr/requests/:id': HrRequest };
function hrNav(me) {
  const out = [];
  if (me.staff_id) {
    if (me.role !== 'EMPLOYEE') out.push(['#/me/clock', 'Clock In & Out', 'clock']);
    out.push(['#/me/attendance', 'My Attendance', 'cal'], ['#/me/leave', 'My Leave', 'cal'], ['#/me/swaps', 'Shift Swaps', 'cal'], ['#/me/payslips', 'My Payslips', 'money'], ['#/me/requests', 'My Requests', 'list']);
  }
  if (me.role === 'HR_MANAGER') {
    out.push(['#/hr/board', 'Today', 'users'], ['#/hr/requests', 'Requests', 'check'], ['#/hr/people', 'Employees', 'user'], ['#/hr/reviews', 'Reviews & Warnings', 'check'], ['#/hr/awards', 'Staff Awards', 'star'], ['#/hr/attendance', 'Attendance Months', 'lock'], ['#/hr/leave-setup', 'Leave & Holidays', 'cal'],
      ['#/hr/payroll', 'Payroll', 'money'], ['#/hr/advances', 'Advances', 'money'], ['#/hr/custody', 'Cashier Custody', 'money'], ['#/hr/eosb', 'End of Service', 'file'], ['#/hr/documents', 'Employee Documents', 'file'],
      ['#/hr/sites', 'Workplaces', 'grid'], ['#/hr/phones', 'Clock-in Phones', 'user'], ['#/hr/reports', 'HR Reports', 'report'], ['#/hr/settings', 'HR Settings', 'gear']);
    if (!me.staff_id) out.push(['#/hr/swaps', 'Shift Swaps', 'cal']);   // they approve swaps without a staff file of their own
  } else if (['ACCOUNTANT', 'CFO'].includes(me.role)) {
    out.push(['#/hr', 'HR Overview', 'home'], ['#/hr/people', 'Employees', 'user'], ['#/hr/payroll', 'Payroll', 'money'], ['#/hr/advances', 'Advances', 'money'], ['#/hr/custody', 'Cashier Custody', 'money'], ['#/hr/eosb', 'End of Service', 'file'], ['#/hr/reports', 'HR Reports', 'report']);
    if (me.team_size > 0) out.push(['#/hr/board', 'My Team Today', 'users'], ['#/hr/reviews', 'Reviews & Warnings', 'check']);
    if (me.team_size > 0 || me.role === 'CFO') out.push(['#/hr/requests', me.role === 'CFO' ? 'Requests' : 'Team Requests', 'check']); // the CFO decides big advances
  } else if (['ADMIN', 'GENERAL_MANAGER'].includes(me.role)) {
    out.push(['#/hr', 'HR Overview', 'home'], ['#/hr/people', 'Employee Files', 'user'], ['#/hr/awards', 'Staff Awards', 'star'], ['#/hr/custody', 'Cashier Custody', 'money'], ['#/hr/documents', 'Employee Documents', 'file'], ['#/hr/sites', 'Workplaces', 'grid'], ['#/hr/reports', 'HR Reports', 'report']);
    if (!me.staff_id) out.push(['#/hr/swaps', 'Shift Swaps', 'cal']);   // they approve swaps without a staff file of their own
    if (me.team_size > 0) out.push(['#/hr/board', 'My Team Today', 'users'], ['#/hr/requests', 'Team Requests', 'check'], ['#/hr/reviews', 'Reviews & Warnings', 'check']);
  } else if (me.team_size > 0) {
    out.push(['#/hr/board', 'My Team Today', 'users'], ['#/hr/requests', 'Team Requests', 'check'], ['#/hr/people', 'My Team', 'user'], ['#/hr/reviews', 'Reviews & Warnings', 'check']);
  }
  return out;
}
/** The screens this person may open. The server still checks every request. */
function hrRoutes(me) {
  const nav = hrNav(me), hasHr = nav.some((n) => n[0].startsWith('#/hr'));
  return { ...(me.staff_id ? ME_ROUTES : {}), ...(hasHr ? { ...HR_ROUTES, 'me/leave': MeLeave, 'me/swaps': MeSwaps, 'hr/swaps': MeSwaps } : {}), ...(me.role === 'HR_MANAGER' ? { hr: HrHome } : {}) };
}
/** Which menu entry lights up on an HR screen: the longest entry the address starts with. */
function hrIsOn(path, href, nav) {
  const alias = { 'hr/payslip': isHrM() || hrPay() ? '#/hr/payroll' : '#/me/payslips', 'hr/letters': '#/me/requests', 'hr/warnings': '#/hr/reviews', 'me/warnings': '#/me/requests' };
  const parent = alias[path.split('/').slice(0, 2).join('/')];
  if (parent && nav.some((n) => n[0] === parent)) return href === parent;
  const best = nav.map((n) => n[0]).filter((h) => (h.startsWith('#/hr') || h.startsWith('#/me')) && ('#/' + path === h || ('#/' + path).startsWith(h + '/')))
    .sort((a, b) => b.length - a.length)[0];
  return href === (best || (path === 'me/clock' ? '#/home' : ''));
}
