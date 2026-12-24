'use strict';
/* SpicyMeal ERP — Scheduled Reports: reports the ERP emails by itself, as Excel files, every day, week or month to the
   people chosen. For the CFO and the administrator; only the administrator chooses the mailbox they are sent from and the
   address each person gets them at. Three tabs: the schedules, what was sent, the email addresses.
   A report's own page opens a new schedule for it through #/report-mail?new=<report>. */

const RM_TABS = [['schedules', 'Email schedules'], ['sent', 'Sent'], ['addresses', 'Email addresses']];
const RM_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const RM_STATUS = { SENT: ['Sent', 'b-DONE'], QUEUED: ['Waiting', ''], SENDING: ['Waiting', ''], SKIPPED: ['Skipped', ''], FAILED: ['Failed', 'b-REJECTED'] };
const RM_WHY = { LEFT: 'No longer uses the ERP', NOT_ALLOWED: 'May not get this report', NO_ADDRESS: 'No email address', PAUSED: 'The schedule was paused, changed or removed', WAITING_SALES: 'Waiting for the last day of sales to arrive', STOPPED: 'Sending stopped before it was confirmed, so it may have arrived' };
const rmMay = () => ['ADMIN', 'CFO'].includes(state.me?.role);
/** The button on a report's own page. */
const mailButton = (report) => (rmMay() ? `<a class="btn no-print" href="#/report-mail?new=${report}">Schedule by email</a>` : '');
const rmHour = (h) => `${String(h).padStart(2, '0')}:00`;
const rmWhen = (s) => (s.every === 'DAY' ? say('Every day', 'كل يوم') : s.every === 'WEEK' ? `${say('Every', 'كل')} ${tr(RM_DAYS[s.weekday])}` : say(`On day ${s.month_day} of each month`, `في اليوم ${s.month_day} من كل شهر`))
  + ` ${say('at', 'الساعة')} ${rmHour(s.hour)}`;

async function ReportMail(main, _p, q) {
  const o = await GET('/api/report-mail');
  const tab = RM_TABS.some(([k]) => k === q.tab) ? q.tab : 'schedules';
  const rep = new Map(o.reports.map((r) => [r.id, r])), per = new Map(o.periods.map((p) => [p.id, p])), ppl = new Map(o.people.map((p) => [p.id, p]));
  const repName = (id) => { const r = rep.get(id); return r ? say(r.name_en, r.name_ar) : id; }, perName = (id) => { const p = per.get(id); return p ? say(p.en, p.ar) : id; };
  const tabs = `<div class="seg no-print">${RM_TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/report-mail?${qs({ tab: k })}">${l}</a>`).join('')}</div>`;

  let body = '';
  if (tab === 'schedules') {
    const row = (s) => {
      const bad = s.people.filter((p) => p.blocked);
      return `<tr><td><b data-noi18n>${esc(repName(s.report))}</b><div class="muted"><span data-noi18n>${esc(perName(s.period))}</span> · <span>${s.lang === 'ar' ? 'In Arabic' : 'In English'}</span></div></td>
        <td data-noi18n>${esc(rmWhen(s))}</td>
        <td><span data-noi18n>${s.people.map((p) => esc(p.name)).join(say(', ', '، '))}</span>${bad.map((p) => `<div class="neg"><span data-noi18n>${esc(p.name)}</span>: <span>${RM_WHY[p.blocked]}</span></div>`).join('')}</td>
        <td class="nowrap">${!s.active ? '<span class="badge">Paused</span>' : !o.mailbox ? '<span class="muted">No mailbox</span>' : bad.length === s.people.length ? '<span class="neg">Nobody to send to</span>' : `<span data-noi18n>${fmtTime(s.next_at)}</span>`}</td>
        <td class="no-print"><div class="row"><button class="btn sm" data-edit="${s.id}">Edit</button>${o.mailbox && o.me.email ? `<button class="btn sm" data-me="${s.id}">Send it to me now</button>` : ''}
          <button class="btn sm" data-active="${s.id}">${s.active ? 'Pause' : 'Start again'}</button><button class="btn sm ghost" data-remove="${s.id}">Remove</button></div></td></tr>`;
    };
    body = `${o.mailbox ? '' : `<div class="note warn"><span>No report can be sent without a mailbox.</span> ${o.can.admin ? '<a href="#/report-mail?tab=addresses">Choose the mailbox they are sent from</a>' : '<span>The administrator first chooses the mailbox they are sent from.</span>'}</div>`}
      <div class="card"><div class="card-h"><h2>Email schedules</h2></div>${o.schedules.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Report</th><th>When (Riyadh time)</th><th>Sent to</th><th>Next email</th><th class="no-print"></th></tr></thead><tbody>${o.schedules.map(row).join('')}</tbody></table></div>`
      : '<div class="empty">No reports are scheduled yet.</div>'}
      <div class="card-b muted">Each person gets their own email with the report as an Excel file. Just before each email the ERP checks again that the person may still get that report.${o.mailbox && !o.me.email ? ` <span>${o.can.admin ? 'You have no email address yet. Add it under Email addresses' : 'You have no email address yet. The administrator adds it under Email addresses'}</span>` : ''}</div></div>`;
  } else if (tab === 'sent') {
    const rows = o.sends.map((x) => `<tr><td class="nowrap" data-noi18n>${fmtTime(x.due_at)}</td><td data-noi18n>${esc(repName(x.report))}</td><td><span data-noi18n>${esc(x.name)}</span>${x.email ? `<div class="muted"><span data-noi18n dir="ltr">${esc(x.email)}</span></div>` : ''}</td>
      <td><span class="badge ${RM_STATUS[x.status]?.[1] || ''}">${RM_STATUS[x.status]?.[0] || esc(x.status)}</span></td><td class="muted">${RM_WHY[x.reason] || esc(x.reason || '')}</td></tr>`).join('');
    body = `<div class="card"><div class="card-h"><h2>Scheduled emails</h2></div>${rows ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Planned for</th><th>Report</th><th>Person</th><th>Status</th><th>Why</th></tr></thead><tbody>${rows}</tbody></table></div>`
      : '<div class="empty">Nothing has been sent yet.</div>'}
      <div class="card-b muted">An email that fails is tried again twice, 15 minutes apart; then the administrator and whoever made the schedule get a notification. A sales report waits up to 6 hours for the last day of sales. The newest 200 lines are shown, without the emails of “Send it to me now”.</div></div>`;
  } else {
    const box = o.mailbox;
    body = `<div class="card"><div class="card-h"><h2>Mailbox the reports are sent from</h2>${o.can.admin && o.mailboxes.length ? `<button class="btn sm" id="rm-box">${box ? 'Edit' : 'Choose'}</button>` : ''}</div>
      <div class="card-b">${box ? `<b data-noi18n>${esc(box.label)}</b> <span class="muted" data-noi18n dir="ltr">${esc(box.email)}</span>` : `<span>Not chosen yet.</span> ${!o.can.admin ? '<span>The administrator chooses it.</span>' : o.mailboxes.length ? '' : '<span>First add a shared mailbox in Email.</span>'}`}</div></div>
      <div class="card"><div class="card-h"><h2>Where each person gets their reports</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Person</th><th>Role</th><th>Email address</th>${o.can.admin ? '<th class="no-print"></th>' : ''}</tr></thead><tbody>
      ${o.people.map((p) => `<tr><td><b data-noi18n>${esc(p.name)}</b></td><td>${ROLE_LABEL[p.role] || esc(p.role)}</td><td>${p.email ? `<span data-noi18n dir="ltr">${esc(p.email)}</span>${p.typed ? '' : '<div class="muted">Their own mailbox in Email</div>'}` : '<span class="muted">No email address</span>'}</td>
        ${o.can.admin ? `<td class="no-print"><button class="btn sm" data-address="${p.id}">${p.email ? 'Edit' : 'Add'}</button></td>` : ''}</tr>`).join('')}</tbody></table></div>
      <div class="card-b muted">Only people whose role may open at least one of the reports are listed.${o.can.admin ? '' : ' The administrator sets the addresses.'}</div></div>`;
  }
  main.innerHTML = head('Scheduled Reports', 'Reports the ERP emails by itself to the people you choose',
    tab === 'schedules' && o.mailbox ? '<button class="btn primary" id="rm-add">Add a schedule</button>' : '') + tabs + `<div class="stack">${body}</div>`;

  const edit = async (s, first) => {
    const v = s || { report: first || o.reports[0].id, lang: LANG === 'ar' ? 'ar' : 'en', every: 'WEEK', weekday: 0, month_day: 1, hour: 8, people: [] };
    const picked = new Set(v.people.map((p) => p.id));
    const label = (id, text, options, value, hidden) => `<label class="f" data-f="${id}" ${hidden ? 'hidden' : ''}>${text}<select class="input" name="${id}">${options.map(([k, l]) => opt(k, l, value)).join('')}</select></label>`;
    const r = await dialog({ title: s ? 'Edit schedule' : 'Add a schedule', wide: true, ok: 'Save',
      body: `<div class="stack"><div class="form-grid">${label('report', 'Report', o.reports.map((x) => [x.id, say(x.name_en, x.name_ar)]), v.report)}${label('period', 'Days in the report', [], '')}
          ${label('every', 'How often', [['DAY', 'Every day'], ['WEEK', 'Every week'], ['MONTH', 'Every month']], v.every)}${label('weekday', 'Day of the week', RM_DAYS.map((d, i) => [i, d]), v.weekday ?? 0)}
          ${label('month_day', 'Day of the month', Array.from({ length: 28 }, (_, i) => [i + 1, String(i + 1)]), v.month_day ?? 1)}${label('hour', 'Hour (Riyadh time)', Array.from({ length: 24 }, (_, h) => [h, rmHour(h)]), v.hour)}
          ${label('lang', 'Language of the report', [['en', 'In English'], ['ar', 'In Arabic']], v.lang)}</div>
        <div class="f"><span>Sent to</span><input class="input" type="search" id="rm-find" aria-label="Find a person" placeholder="Find a person"><div class="member-list" id="rm-people"></div>
          <small class="muted">Only people who may get this report are listed. Someone without an email address cannot be chosen: the administrator sets it under Email addresses.</small>${s ? '<small class="muted">Whoever is already on the schedule stays on it until you take them off.</small>' : ''}</div></div>`,
      onOpen: (f) => {
        const fit = (keep) => {
          const x = rep.get(f.report.value), was = s && s.report === x.id ? new Map(s.people.map((p) => [p.id, p])) : new Map();
          f.period.innerHTML = x.periods.map((p) => opt(p, say(per.get(p).en, per.get(p).ar), keep && x.periods.includes(keep) ? keep : x.usual)).join('');
          $('#rm-people', f).innerHTML = x.people.map((id) => ppl.get(id)).concat([...was.values()].filter((p) => !x.people.includes(p.id))).map((p) => `<label class="chk mem"><input type="checkbox" name="m" value="${p.id}" ${picked.has(p.id) && (p.email || was.has(p.id)) ? 'checked' : ''} ${p.email || was.has(p.id) ? '' : 'disabled'}> ${avatar(p.name, 'xs')}<b data-noi18n>${esc(p.name)}</b>
            <small class="muted">${ROLE_LABEL[p.role] || esc(p.role || '')}</small> <small class="muted">${p.email ? `<span data-noi18n dir="ltr">${esc(p.email)}</span>` : RM_WHY[p.blocked] || 'No email address'}</small></label>`).join('');
          find();
        };
        const find = () => { const t = $('#rm-find', f).value.trim().toLowerCase(); $$('.mem', f).forEach((l) => { l.hidden = !!t && !l.textContent.toLowerCase().includes(t); }); };
        const when = () => { $('[data-f=weekday]', f).hidden = f.every.value !== 'WEEK'; $('[data-f=month_day]', f).hidden = f.every.value !== 'MONTH'; };
        f.report.addEventListener('change', () => fit());
        f.every.addEventListener('change', when);
        $('#rm-find', f).addEventListener('input', find);
        $('#rm-people', f).addEventListener('change', (e) => { if (e.target.checked) picked.add(Number(e.target.value)); else picked.delete(Number(e.target.value)); });
        fit(v.period); when();
      },
      onOk: (f) => api(s ? 'PUT' : 'POST', s ? `/api/report-mail/schedules/${s.id}` : '/api/report-mail/schedules', { report: f.report.value, period: f.period.value, every: f.every.value, weekday: f.weekday.value, month_day: f.month_day.value,
        hour: f.hour.value, lang: f.lang.value, people: $$('[name=m]:checked', f).map((x) => Number(x.value)) }) });
    if (r) toast('Saved');
    return r;
  };
  const of = (b, k) => o.schedules.find((s) => String(s.id) === b.dataset[k]);
  const each = (k, fn) => main.querySelectorAll(`[data-${k}]`).forEach((b) => b.addEventListener('click', () => fn(b)));
  const about = (s) => `<p><b data-noi18n>${esc(repName(s.report))}</b><br><span data-noi18n>${esc(rmWhen(s))}</span></p>`;
  $('#rm-add', main)?.addEventListener('click', async () => { if (await edit(null)) router(); });
  each('edit', async (b) => { if (await edit(of(b, 'edit'))) router(); });
  each('me', (b) => busy(b, async () => { const r = await api('POST', `/api/report-mail/schedules/${b.dataset.me}/send-me`); toast(say(`Sent to ${r.email}`, `أُرسل إلى ${r.email}`)); }));
  each('active', async (b) => {
    const s = of(b, 'active');
    if (s.active && !await modal({ title: 'Pause this schedule?', body: `${about(s)}<p>Nothing is sent until you start it again. What was due in between is not sent later.</p>`, ok: 'Pause' })) return;
    busy(b, async () => { await api('POST', `/api/report-mail/schedules/${s.id}/active`, { active: !s.active }); toast(s.active ? 'Paused' : 'Started again'); router(); });
  });
  each('remove', async (b) => {
    const s = of(b, 'remove');
    if (!await modal({ title: 'Remove this schedule?', body: `${about(s)}<p>Its emails stop. What was already sent stays in the Sent tab.</p>`, ok: 'Remove', okClass: 'danger' })) return;
    busy(b, async () => { await api('DELETE', `/api/report-mail/schedules/${s.id}`); toast('Removed'); router(); });
  });
  each('address', async (b) => {
    const p = ppl.get(Number(b.dataset.address));
    const r = await formModal({ title: 'Email address for reports', note: `<p><b data-noi18n>${esc(p.name)}</b> · ${ROLE_LABEL[p.role] || esc(p.role)}</p><p class="muted">Leave it empty to use the person’s own mailbox in Email, if they have one.</p>`, fields: [{ name: 'email', label: 'Email address', type: 'email', value: p.typed ? p.email : '', full: true, attrs: 'maxlength="254" dir="ltr" autocomplete="off"' }],
      save: (x) => api('PUT', `/api/report-mail/addresses/${p.id}`, x) });
    if (r) { toast('Saved'); router(); }
  });
  $('#rm-box', main)?.addEventListener('click', async () => {
    const r = await formModal({ title: 'Mailbox the reports are sent from', note: '<p class="muted">The shared mailboxes added in Email. People who get a report see this address as the sender.</p>', fields: [{ name: 'account_id', label: 'Shared mailbox', value: o.mailbox?.id, full: true, options: o.mailboxes.map((m) => [m.id, `${m.label} · ${m.email}`]) }],
      save: (x) => api('PUT', '/api/report-mail/mailbox', x) });
    if (r) { toast('Saved'); router(); }
  });
  if (q.new) {   // from a report's own page; the address is cleaned first, so that going back or refreshing does not open it again
    history.replaceState(null, '', '#/report-mail');
    if (o.mailbox && rep.has(q.new) && await edit(null, q.new)) router();
  }
}
