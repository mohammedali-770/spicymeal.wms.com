/* Complaint follow-up: who owns a complaint, its deadline, the order, what the customer was given and its cost.
   Marketing and the administrator manage it in Marketing → All complaints (public/instagram.js draws the list and uses the
   pieces below). A branch sees the complaints about itself on its own page, #/complaints, and writes its answer. */

const CP_COMP = { NONE: 'No compensation', REFUND: 'Money back', REPLACEMENT: 'Meal replaced', FREE_ITEM: 'Free item', VOUCHER: 'Voucher for the next order', OTHER: 'Something else' };
const CP_FAULT = { UNKNOWN: 'Not decided yet', BRANCH: 'Yes, the branch was at fault', NOT_BRANCH: 'No, the branch was not at fault' };

const cpSettled = () => say('Settled', 'تمت تسويتها'); // “Settled” already means something else in the dictionary
/** The state of a follow-up as a badge: settled, late, or still to settle. */
const cpBadge = (f) => (f.state === 'SETTLED' ? `<span class="badge b-RECEIVED">${cpSettled()}</span>${f.late ? ' <span class="badge b-REJECTED">After the deadline</span>' : ''}`
  : f.late ? '<span class="badge b-REJECTED">Past the deadline</span>' : '<span class="badge b-ACCEPTED">To settle</span>');
const cpComp = (f) => (f.comp_kind === 'NONE' ? '' : `<span>${CP_COMP[f.comp_kind]}</span> · <span data-noi18n>${sar(f.comp_cost_h)}</span> <span>SAR</span>`);

/** One complaint's follow-up inside a table cell (the Marketing list and the branch's page). */
function cpFollowCell(f) {
  const bits = [cpBadge(f)];
  if (f.state === 'SETTLED') bits.push(`<div class="muted"><span>Settled on</span> <span data-noi18n>${fmtDate(f.settled_day)}</span></div>`);
  else bits.push(`<div class="muted"><span>Deadline</span>: <span data-noi18n>${fmtDate(f.due_day)}</span></div>`);
  bits.push(`<div class="muted"><span>Person responsible</span>: ${f.owner_name ? `<span data-noi18n dir="auto">${esc(f.owner_name)}</span>` : '<span>Nobody yet</span>'}</div>`);
  if (f.order_ref) bits.push(`<div class="muted"><span>Order</span>: <span data-noi18n dir="auto">${esc(f.order_ref)}</span></div>`);
  if (f.comp_kind !== 'NONE') bits.push(`<div>${cpComp(f)}</div>`);
  return bits.join('');
}

/** Marketing and the administrator: the follow-up form of one complaint. Resolves true when something was saved. */
async function cpFollowDialog(c, owners) {
  const f = c.follow;
  const who = `<select class="input" name="owner_id"><option value="">Nobody yet</option>${owners.map((o) => `<option value="${o.id}" ${o.id === f.owner_id ? 'selected' : ''} data-noi18n dir="auto">${esc(o.name)}</option>`).join('')}</select>`;
  const settled = f.state === 'SETTLED';
  const ans = await dialog({ title: 'Complaint follow-up', ok: 'Save', wide: true,
    body: `<div class="note"><b data-noi18n dir="auto">${esc(c.author || '')}</b> <span data-noi18n dir="auto">${esc(c.comment_text)}</span>${c.branch_name ? `<div class="muted" data-noi18n dir="auto">${esc(c.branch_name)}</div>` : ''}</div>
      ${f.branch_note ? `<div class="note"><span>The branch’s answer</span>: <span data-noi18n dir="auto">${esc(f.branch_note)}</span>${f.branch_note_by_name ? `<div class="muted" data-noi18n dir="auto">${esc(f.branch_note_by_name)}</div>` : ''}</div>` : ''}
      <div class="form-grid">
        <label class="f">Person responsible${who}</label>
        <label class="f">Deadline<input class="input" type="date" name="due_day" value="${esc(f.due_day)}" min="${esc(c.comment_day || '')}" required></label>
        <label class="f">Order number<input class="input" name="order_ref" maxlength="40" dir="auto" value="${esc(f.order_ref || '')}"></label>
        <label class="f">Customer phone<input class="input" name="customer_phone" maxlength="30" inputmode="tel" dir="ltr" value="${esc(f.customer_phone || '')}"></label>
        <label class="f">Compensation${igSel('comp_kind', CP_COMP, f.comp_kind)}</label>
        <label class="f">Compensation cost (SAR)<input class="input" name="comp_cost" inputmode="decimal" value="${f.comp_kind === 'NONE' ? '' : sarIn(f.comp_cost_h)}"></label>
        <label class="f full">Compensation details<input class="input" name="comp_note" maxlength="200" dir="auto" value="${esc(f.comp_note || '')}"></label>
        <label class="f">Was the branch at fault?${igSel('fault', CP_FAULT, f.fault)}</label>
        <label class="f">Follow-up state${igSel('settle', { 0: 'To settle', 1: cpSettled() }, settled ? '1' : '0')}</label>
        <label class="f full">What was done<textarea class="input" name="outcome" rows="2" maxlength="600" dir="auto">${esc(f.outcome || '')}</textarea></label>
      </div>
      <div class="muted">A complaint can be settled once “What was done” is written and, when a branch is named, the fault is decided. Each complaint the branch was at fault for takes 2 points off its Branch Scorecard, 10 at most.</div>`,
    onOpen: (form) => {
      const kind = form.elements.comp_kind, cost = form.elements.comp_cost, note = form.elements.comp_note;
      const sync = () => { const none = kind.value === 'NONE'; cost.disabled = none; note.disabled = none; if (none) { cost.value = ''; note.value = ''; } };
      kind.addEventListener('change', sync); sync();
    },
    onOk: async (form) => {
      const v = Object.fromEntries(new FormData(form));
      const body = { owner_id: v.owner_id, due_day: v.due_day, order_ref: v.order_ref, customer_phone: v.customer_phone, comp_kind: v.comp_kind, fault: v.fault, outcome: v.outcome, settle: v.settle === '1' };
      if (v.comp_kind !== 'NONE') { body.comp_cost = v.comp_cost ?? ''; body.comp_note = v.comp_note ?? ''; }
      await api('PUT', `/api/complaints/${c.id}`, body);   // a refusal is shown inside the form by dialog()
      return true;
    } });
  return !!ans;
}

/** Marketing and the administrator: complaints and compensation of the last 30 days by branch. */
function cpReportCard(r) {
  const t = r.totals;
  const rows = r.branches.map((b) => `<tr><td>${b.branch_name ? `<span data-noi18n dir="auto">${esc(b.branch_name)}</span>` : 'No branch named'}</td>
    <td class="num" data-noi18n>${igNum(b.open)}</td><td class="num ${b.late ? 'neg' : ''}" data-noi18n>${igNum(b.late)}</td>
    <td class="num" data-noi18n>${igNum(b.fault)}</td><td class="num" data-noi18n>${igNum(b.compensated)}</td><td class="num" data-noi18n>${sar(b.cost_h)}</td></tr>`).join('');
  return `<div class="tiles">
      <div class="card tile"><div class="v" data-noi18n>${igNum(t.open)}</div><div class="l">Complaints to settle</div></div>
      <div class="card tile ${t.late ? 'hot' : ''}"><div class="v" data-noi18n>${igNum(t.late)}</div><div class="l">Past the deadline</div></div>
      <div class="card tile"><div class="v" data-noi18n>${igNum(t.no_owner)}</div><div class="l">Nobody responsible</div></div>
      <div class="card tile money-t"><div class="v" data-noi18n>${sar(t.cost_h)}</div><div class="l">Compensation cost (SAR)</div></div></div>
    <div class="card"><div class="card-h"><h2>Follow-up and compensation in the last 30 days, by branch</h2></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">To settle</th><th class="num">Past the deadline</th><th class="num">Branch at fault</th><th class="num">Compensated</th><th class="num">Compensation cost (SAR)</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="6" class="empty">No complaints recorded</td></tr>'}</tbody></table></div>
    ${r.kinds.length ? `<div class="card-b muted">${r.kinds.map((k) => `<span>${CP_COMP[k.kind]}</span>: <b data-noi18n>${igNum(k.n)}</b> · <span data-noi18n>${sar(k.cost_h)}</span> <span>SAR</span>`).join(' · ')}</div>` : ''}</div>`;
}

/** The branch: the complaints about it, what is being done, and its own answer. */
async function Complaints(main) {
  const d = await GET('/api/complaints');
  const answer = (c) => {
    const f = c.follow;
    const said = f.branch_note ? `<div data-noi18n dir="auto">${esc(f.branch_note)}</div>` : '';
    if (f.state === 'SETTLED') return said || '<span class="muted">—</span>';
    return `${said}<button type="button" class="btn sm" data-answer="${c.id}">${f.branch_note ? 'Change our answer' : 'Write our answer'}</button>`;
  };
  const rows = d.complaints.map((c) => `<tr><td data-noi18n>${fmtDate(c.day)}</td>
    <td>${esc(IG_TOPIC[c.topic])}<div class="muted">${esc(IG_CHANNEL[c.channel] || c.channel)}</div></td>
    <td><b data-noi18n dir="auto">${esc(c.author || '')}</b> <span data-noi18n dir="auto">${esc(c.comment_text)}</span>${c.follow.outcome ? `<div class="muted"><span>What was done</span>: <span data-noi18n dir="auto">${esc(c.follow.outcome)}</span></div>` : ''}</td>
    <td>${cpFollowCell(c.follow)}</td><td>${answer(c)}</td></tr>`).join('');
  main.innerHTML = head('Complaints', 'What customers complained about in your branch, and what is being done') + `<div class="stack">
    <div class="note">Read each complaint and write what happened from the branch’s side. The person responsible named on the complaint settles it with the customer. A settled complaint stays here for ${d.keep_days} days.</div>
    <div class="tiles"><div class="card tile"><div class="v" data-noi18n>${d.open}</div><div class="l">Complaints to settle</div></div>
      <div class="card tile ${d.late ? 'hot' : ''}"><div class="v" data-noi18n>${d.late}</div><div class="l">Past the deadline</div></div></div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Subject</th><th>Complaint</th><th>Follow-up</th><th>Our answer</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="5" class="empty">No complaints about your branch</td></tr>'}</tbody></table></div></div></div>`;
  main.querySelectorAll('[data-answer]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const c = d.complaints.find((x) => String(x.id) === b.dataset.answer);
    const ans = await formModal({ title: 'Our answer', fields: [{ name: 'note', label: 'What happened from the branch’s side', type: 'textarea', value: c.follow.branch_note || '', required: true, full: true }],
      onOpen: (form) => { form.elements.note.dir = 'auto'; }, save: (v) => api('POST', `/api/complaints/${c.id}/answer`, v) });
    if (ans) { toast('Saved'); router(); }
  })));
}
