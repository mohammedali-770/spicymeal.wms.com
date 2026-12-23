'use strict';
/* SpicyMeal ERP — Customer insights and WhatsApp campaign levels.
   Administrator and Marketing: everything, including contact files and showing a full number (logged).
   CFO: the same screens with masked numbers and no files.
   The system never sends a message: the owner sends each level's file from LazyWait's campaign screen. */

const CRM_TABS = [['overview', 'Overview'], ['campaigns', 'Campaigns'], ['find', 'Find a customer'], ['optouts', 'Opt-outs'], ['health', 'Data health']];
const CRM_STAGE = { new: 'New', active: 'Active', reactivated: 'Came back', reduced: 'Reduced activity', at_risk: 'At risk', lapsed: 'Lapsed' };
const CRM_CHANNEL = { pickup: 'Pickup', own_delivery: 'Own delivery', dine_in: 'Dine-in', delivery_app: 'Delivery apps', unknown: 'Unknown' };
const CRM_LEVEL = { waiting: 'Not its turn yet', next: 'Up next', file_ready: 'File ready', sent: 'Sent', measured: 'Measured', done: 'Done', stopped: 'Stopped' };
const CRM_KIND = { sale: 'Sale', zero: 'Free order', refund: 'Refund', unpaid: 'Not paid', void: 'Cancelled' };
const CRM_CAMP = { active: 'Active', stopped: 'Stopped', replaced: 'Replaced by a newer version' };
const CRM_PULL = { ARCHIVE: 'Old records file', HOURLY: 'Every hour', NIGHT: 'Every night', BACKFILL: 'Older days', MANUAL: 'Asked for' };
const crmNum = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('en-US'));
const crmSar = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const crmPct = (n) => (n === null || n === undefined ? '—' : `${Number(n).toFixed(1)}%`);
const crmCanNumbers = () => ['ADMIN', 'MARKETING'].includes(state.me?.role) || hasFeature('customers');
const crmNoCause = '<div class="note">Without a comparison group, a result shows who came back, not what the message caused.</div>';

async function Customers(main, p, q) {
  const tab = CRM_TABS.some(([k]) => k === q.tab) ? q.tab : 'overview';
  const tabs = `<div class="seg no-print">${CRM_TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/customers?tab=${k}">${l}</a>`).join('')}</div>`;
  const top = (sub) => head('Customers & Campaigns', sub) + tabs;
  if (tab === 'campaigns') return crmCampaigns(main, top('WhatsApp campaigns, each cut into levels. One level at a time: download its file, send it from LazyWait, and see who came back after 14 days.'));
  if (tab === 'find') return crmFind(main, top('Look up one customer by their mobile number. The number stays masked.'), q);
  if (tab === 'optouts') return crmOptOuts(main, top('Customers who asked to stop messages. An opt-out is permanent: the number never goes in a file again.'));
  if (tab === 'health') return crmHealth(main, top('Is the LazyWait data complete? Campaign lists and results only use days where every branch matches LazyWait’s own totals.'));
  return crmOverview(main, top('One profile per customer mobile number, built from LazyWait orders. Revenue is before VAT and after discounts. It is not profit.'));
}

async function crmOverview(main, top) {
  const o = await GET('/api/crm/overview');
  if (!o.as_of) { main.innerHTML = top + `<div class="empty">${esc(o.note)}</div>`; return; }
  const total = o.tags.customers || 0;
  main.innerHTML = top + `<div class="stack">
    <div class="muted"><span>Profiles as of</span> <span data-noi18n>${fmtDate(o.as_of)}</span></div>
    <div class="tiles"><div class="card tile"><div class="v" data-noi18n>${crmNum(total)}</div><div class="l">Customers with a usable number</div></div>
      <div class="card tile"><div class="v" data-noi18n>${crmPct(o.coverage.percent)}</div><div class="l">Sales in the last 30 days that carry a customer number</div></div>
      <div class="card tile"><div class="v" data-noi18n>${crmNum(o.shared_numbers)}</div><div class="l">Staff, branch or relay numbers left out</div></div>
      <div class="card tile"><div class="v" data-noi18n>${crmNum(o.opted_out)}</div><div class="l">Opted out</div></div></div>
    <div class="note">Every customer figure covers only customers whose number was on their order. Walk-ins and delivery-app orders often carry none.</div>
    <div class="card"><div class="card-h"><h2>Where customers are</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Stage</th><th class="num">Customers</th><th class="num">Revenue since history start, before VAT (SAR)</th></tr></thead><tbody>
      ${o.stages.map((s) => `<tr><td>${esc(CRM_STAGE[s.stage] || s.stage)}</td><td class="num" data-noi18n>${crmNum(s.n)}</td><td class="num" data-noi18n>${crmSar(s.revenue)}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Usual way of ordering</h2></div><div class="tbl-wrap"><table class="t"><tbody>
      ${o.channels.map((c) => `<tr><td>${esc(CRM_CHANNEL[c.channel] || c.channel)}</td><td class="num" data-noi18n>${crmNum(c.n)}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="muted">${esc(o.revenue_note)}</div></div>`;
}

async function crmCampaigns(main, top) {
  const o = await GET('/api/crm/campaigns');
  const can = o.can_numbers;
  const rows = o.campaigns.map((c) => {
    const nx = c.levels.find((l) => ['next', 'file_ready', 'sent', 'measured'].includes(l.status));
    return `<tr><td><a href="#/customers/campaign/${c.id}" data-noi18n>${esc(c.code)} v${c.version}</a></td><td>${esc(c.name)}</td><td class="num" data-noi18n>${crmNum(c.size)}</td>
      <td data-noi18n>${fmtDate(c.freeze_day)}</td><td>${esc(c.status === 'active' ? (nx ? `Level ${nx.level}: ${CRM_LEVEL[nx.status]}` : 'All levels done') : c.status === 'replaced' ? 'Replaced by a newer version' : 'Stopped')}</td></tr>`;
  }).join('');
  main.innerHTML = top + `<div class="stack">
    <div class="muted"><span>Complete data through</span> <span data-noi18n>${o.complete_through ? fmtDate(o.complete_through) : '—'}</span></div>
    ${can ? `<form class="card card-b no-print" id="crm-new"><h2>Build a campaign</h2><div class="form-grid">
      <label class="f">Ready-made campaign<select class="input" name="preset" style="min-width:340px">${o.presets.map((p) => opt(p.key, `${p.key} · ${p.name}`)).join('')}</select></label>
      </div><div class="muted">Build Campaign 4 first: Campaigns 1, 2 and 3 leave out its customers. The list is frozen on the newest complete day and split at random into levels. Building again makes a new version; the old one is kept.</div>
      <div class="row"><div class="grow"></div><button class="btn primary">Build</button></div></form>` : ''}
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Campaign</th><th>Name</th><th class="num">Customers</th><th>Data to</th><th>Now</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="5" class="empty">No campaigns yet</td></tr>'}</tbody></table></div></div></div>`;
  $('#crm-new')?.addEventListener('submit', (e) => { e.preventDefault(); busy(e.submitter, async () => {
    const c = await api('POST', '/api/crm/campaigns', { preset: e.target.elements.preset.value });
    toast(`Built ${c.code} v${c.version}`); location.hash = `#/customers/campaign/${c.id}`;
  }); });
}

async function crmDownload(id, level, body) {
  const res = await fetch(`/api/crm/campaigns/${id}/levels/${level}/file`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  if (!res.ok) { let m = `Request failed (${res.status})`; try { m = (await res.json()).error || m; } catch { /* empty */ } throw new Error(m); }
  const name = decodeURIComponent((res.headers.get('content-disposition') || '').split("''")[1] || 'contacts.xlsx');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await res.blob()); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

async function CustomerCampaign(main, p) {
  const c = await GET(`/api/crm/campaigns/${encodeURIComponent(p.id)}`);
  const can = c.can_numbers;
  const needsDay = c.file_vars.includes('valid_until');
  const lv = (l) => {
    const r = l.result;
    const res = r ? `<div><b data-noi18n>${crmNum(r.contacted.returned)} / ${crmNum(r.contacted.size)}</b> <span>came back</span> (<span data-noi18n>${crmPct(r.rate1)}</span>)${r.available ? ` · <span>not messaged</span>: <span data-noi18n>${crmPct(r.rate2)}</span> · <span>difference</span> <span data-noi18n>${r.lift >= 0 ? '+' : ''}${r.lift.toFixed(1)} (${r.low.toFixed(1)} … ${r.high.toFixed(1)})</span> · <b>${r.verdict === 'more' ? 'Clearly more came back' : r.verdict === 'fewer' ? 'Fewer came back' : 'Unclear'}</b>` : ''}
      <div class="muted"><span>Spend incl. VAT</span> <span data-noi18n>${crmSar(r.contacted.gross)}</span> · <span>revenue before VAT</span> <span data-noi18n>${crmSar(r.contacted.net)}</span> · <span>orders</span> <span data-noi18n>${crmNum(r.contacted.orders)}</span> · <span data-noi18n>${fmtDate(r.window.from)} – ${fmtDate(r.window.to)}</span></div>${r.note ? `<div class="muted">${esc(r.note)}</div>` : ''}</div>` : '';
    const counters = l.lw_counters ? `<div class="muted"><span>LazyWait</span>: <span data-noi18n>${esc(l.lw_campaign_name || '')}</span> · <span>delivered</span> <span data-noi18n>${crmNum(l.lw_counters.delivered)}</span> · <span>failed</span> <span data-noi18n>${crmNum(l.lw_counters.failed)}</span> · <span>read</span> <span data-noi18n>${crmNum(l.lw_counters.read)}</span></div>` : '';
    const dropped = l.dropped ? `<div class="muted"><span>Left out at release</span>: <span data-noi18n>${crmNum(l.dropped.ordered_since)}</span> <span>ordered since</span>, <span data-noi18n>${crmNum(l.dropped.opted_out)}</span> <span>opted out</span>, <span data-noi18n>${crmNum(l.dropped.already_released)}</span> <span>already in another file</span>, <span data-noi18n>${crmNum(l.dropped.shared)}</span> <span>shared numbers</span></div>` : '';
    const act = [];
    if (can && (l.status === 'next' || l.released_at)) act.push(`<button class="btn ${l.released_at ? '' : 'primary'}" data-file="${l.level}">${l.released_at ? 'Download again' : 'Get the file'}</button>`);
    if (can && l.status === 'file_ready') act.push(`<button class="btn" data-sent="${l.level}">Mark as sent</button>`);
    if (['sent', 'measured'].includes(l.status)) act.push(`<button class="btn" data-measure="${l.level}">Measure</button>`);
    if (can && ['measured'].includes(l.status)) act.push(`<button class="btn" data-decide="${l.level}">Decide</button>`);
    return `<tr><td data-noi18n>${esc(l.code_name)}</td><td><span class="badge">${esc(CRM_LEVEL[l.status] || l.status)}</span></td><td class="num" data-noi18n>${crmNum(l.file_rows ?? l.drawn)}</td>
      <td data-noi18n>${l.send_day ? fmtDate(l.send_day) : '—'}</td><td>${res}${counters}${dropped}${l.decision ? `<div class="muted"><span>Decision</span>: ${esc({ next: 'Run the next level', change: 'Change one thing, test on the next level', stop: 'Stop this campaign' }[l.decision])}</div>` : ''}</td><td class="no-print">${act.join(' ')}</td></tr>`;
  };
  main.innerHTML = head(`<span data-noi18n>${esc(c.code)} v${c.version}</span> · ${esc(c.name)}`, `<span>Data to</span> <span data-noi18n>${fmtDate(c.freeze_day)}</span> · <span>${esc(CRM_CAMP[c.status] || c.status)}</span>`, '<a class="btn" href="#/customers?tab=campaigns">Back</a>') + `<div class="stack">
    <div class="card card-b"><div><b>Offer</b>: ${esc(c.offer || '—')}${c.discount_code ? ` · <span>code</span> <span data-noi18n>${esc(c.discount_code)}</span> <span class="muted">(create it in LazyWait before the level is sent)</span>` : ''}${can && c.status === 'active' && c.file_vars.includes('code') ? ' <button class="btn sm no-print" id="crm-code">Change the code</button>' : ''}</div>
      <div class="muted">Name each send in LazyWait with the level’s code (for example <span data-noi18n>SM-${esc(c.code)}-L01</span>) so the system finds its send time and delivery counts by itself.</div>
      ${c.template_ar ? `<div class="form-grid"><div><div class="muted">Arabic message</div><pre class="code" dir="rtl" style="white-space:pre-wrap">${esc(c.template_ar)}</pre></div><div><div class="muted">English message</div><pre class="code" style="white-space:pre-wrap">${esc(c.template_en || '')}</pre></div></div>` : ''}</div>
    ${crmNoCause}
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Level</th><th>Status</th><th class="num">People</th><th>Sent</th><th>Result</th><th></th></tr></thead><tbody>${c.levels.map(lv).join('')}</tbody></table></div></div></div>`;
  $('#crm-code')?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const ans = await dialog({ title: 'Change the code', ok: 'Save', body: `<p>Write the code exactly as it was made in LazyWait. It is printed in the files made from now on; files already downloaded keep the old one.</p><label class="f">Discount code<input class="input" name="c" maxlength="30" autocomplete="off" value="${esc(c.discount_code || '')}" required></label>`,
      onOk: (f) => ({ discount_code: f.elements.c.value.trim() }) });
    if (!ans) return;
    await api('PUT', `/api/crm/campaigns/${c.id}/code`, ans); toast('Saved'); router();
  }));
  main.querySelectorAll('[data-file]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const lev = Number(b.dataset.file);
    const l = c.levels.find((x) => x.level === lev);
    let body = {};
    if (!l.released_at) {
      const ans = await dialog({ title: `Release ${l.code_name}`, ok: 'Release and download',
        body: `<p>The level is checked again first: people who ordered since the list was frozen, opted out, are in another released file or are shared numbers are left out. Then the file is made and the people in it are recorded as shared.</p>${needsDay ? '<label class="f">Planned send day<input class="input" type="date" name="d" min="' + state.me.today + '" required></label>' : ''}
          <label class="f">Language of the file’s words<select class="input" name="lang"><option value="ar">Arabic</option><option value="en">English</option></select></label>`,
        onOk: (f) => ({ send_day: f.elements.d?.value || undefined, lang: f.elements.lang.value }) });
      if (!ans) return;
      body = ans;
    }
    await crmDownload(c.id, lev, body);
    toast('File downloaded. Keep it private and delete it after sending.');
    router();
  })));
  main.querySelectorAll('[data-sent]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const lev = Number(b.dataset.sent);
    const ans = await dialog({ title: 'Mark as sent', ok: 'Save',
      body: '<p>Use the day from LazyWait’s campaign record. If the LazyWait campaign name contains the level’s code, the system fills this in by itself overnight.</p><label class="f">Send day<input class="input" type="date" name="d" required max="' + state.me.today + '"></label><label class="f">Name in LazyWait<input class="input" name="n"></label>',
      onOk: (f) => ({ send_day: f.elements.d.value, lw_campaign_name: f.elements.n.value.trim() || undefined }) });
    if (!ans) return;
    await api('POST', `/api/crm/campaigns/${c.id}/levels/${lev}/sent`, ans); router();
  })));
  main.querySelectorAll('[data-measure]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    await api('POST', `/api/crm/campaigns/${c.id}/levels/${b.dataset.measure}/measure`); toast('Measured'); router();
  })));
  main.querySelectorAll('[data-decide]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const ans = await dialog({ title: 'What next?', ok: 'Save',
      body: `<label class="f">Decision<select class="input" name="d"><option value="next">Run the next level</option><option value="change">Change one thing (amount, wording or day) and test it on the next level</option><option value="stop">Stop this campaign</option></select></label>`,
      onOk: (f) => ({ decision: f.elements.d.value }) });
    if (!ans) return;
    await api('POST', `/api/crm/campaigns/${c.id}/levels/${b.dataset.decide}/decide`, ans); router();
  })));
}

async function crmFind(main, top, q) {
  main.innerHTML = top + `<form class="card card-b no-print" id="crm-find"><div class="form-grid"><label class="f">Mobile number<input class="input" name="phone" inputmode="tel" autocomplete="off" required></label></div>
    <div class="row"><div class="grow"></div><button class="btn primary">Find</button></div></form><div id="crm-cust"></div>`;
  $('#crm-find').addEventListener('submit', (e) => { e.preventDefault(); busy(e.submitter, async () => {
    // sent in the body, never in the address, so the number is not kept in the browser's history
    const c = await api('POST', '/api/crm/customer', { phone: e.target.elements.phone.value });
    e.target.elements.phone.value = '';
    const pr = c.profile;
    $('#crm-cust').innerHTML = `<div class="card card-b"><h2 data-noi18n id="crm-num">${esc(c.masked)}</h2>
      ${c.opted_out ? '<div class="note warn">Opted out</div>' : ''}${c.shared ? '<div class="note warn">A shared staff, branch or relay number: not a customer</div>' : ''}
      ${pr ? `<div class="tiles"><div class="card tile"><div class="v">${esc(CRM_STAGE[pr.stage] || '—')}</div><div class="l">Stage</div></div>
        <div class="card tile"><div class="v" data-noi18n>${crmNum(pr.visit_days)}</div><div class="l">Visit days</div></div>
        <div class="card tile"><div class="v" data-noi18n>${crmSar(pr.revenue)}</div><div class="l">Revenue before VAT (SAR)</div></div>
        <div class="card tile"><div class="v">${esc(CRM_CHANNEL[pr.top_channel] || '—')}</div><div class="l">Usual way of ordering</div></div></div>
        <div class="muted"><span>First visit</span> <span data-noi18n>${fmtDate(pr.first_day)}</span> · <span>last visit</span> <span data-noi18n>${fmtDate(pr.last_day)}</span> · <span>favourite meal</span> <span data-noi18n>${esc((LANG === 'ar' && c.favourite?.name_ar) || c.favourite?.name_en || '—')}</span></div>` : ''}
      ${c.can_reveal ? '<div class="row no-print"><button class="btn" id="crm-reveal">Show full number (logged)</button></div>' : ''}</div>
      <div class="card"><div class="card-h"><h2>Orders</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th>Kind</th><th>Channel</th><th class="num">Total incl. VAT</th></tr></thead><tbody>
      ${c.history.map((h) => `<tr><td data-noi18n>${fmtDate(h.day)}</td><td>${esc(CRM_KIND[h.kind] || h.kind)}</td><td>${esc(CRM_CHANNEL[h.channel] || '—')}</td><td class="num" data-noi18n>${crmSar(h.total)}</td></tr>`).join('')}</tbody></table></div></div>`;
    $('#crm-reveal')?.addEventListener('click', (ev) => busy(ev.target, async () => { $('#crm-num').textContent = (await api('POST', '/api/crm/reveal', { id: c.id })).phone; }));
  }); });
}

async function crmOptOuts(main, top) {
  const can = crmCanNumbers();
  main.innerHTML = top + (can ? `<form class="card card-b" id="crm-oo"><label class="f">Numbers, one per line<textarea class="input" rows="8" name="n" autocomplete="off"></textarea></label>
    <label class="f">Where they came from (optional)<input class="input" name="note" maxlength="200"></label>
    <div class="row"><div class="grow"></div><button class="btn primary">Add opt-outs</button></div></form><div id="crm-oo-r"></div>` : '<div class="empty">Only the administrator and marketing can enter opt-outs.</div>');
  $('#crm-oo')?.addEventListener('submit', (e) => { e.preventDefault(); busy(e.submitter, async () => {
    const r = await api('POST', '/api/crm/optouts', { numbers: e.target.elements.n.value, note: e.target.elements.note.value });
    e.target.reset();
    $('#crm-oo-r').innerHTML = `<div class="note"><span data-noi18n>${crmNum(r.added)}</span> <span>added</span> · <span data-noi18n>${crmNum(r.already)}</span> <span>already opted out</span> · <span data-noi18n>${crmNum(r.invalid)}</span> <span>not a valid mobile</span> · <span data-noi18n>${crmNum(r.total)}</span> <span>opted out in total</span></div>`;
  }); });
}

async function crmHealth(main, top) {
  const h = await GET('/api/crm/health');
  const name = Object.fromEntries((h.branches || []).map((b) => [b.id, b.name]));
  main.innerHTML = top + `<div class="stack">
    ${!h.lazywait_connected ? '<div class="note warn">LazyWait is not connected yet. The administrator connects it in Settings.</div>' : ''}
    ${!h.keys_set ? '<div class="note warn">The keys for customer numbers are not set (CUSTOMER_KEY_SECRET, CRM_PHONE_ENC_KEY). Keep an offline copy of both.</div>' : ''}
    <div class="tiles"><div class="card tile"><div class="v" data-noi18n>${h.complete_through ? fmtDate(h.complete_through) : '—'}</div><div class="l">Complete from the history start through</div></div>
      <div class="card tile"><div class="v" data-noi18n>${crmNum(h.orders_not_read)}</div><div class="l">Orders whose customer and lines are not read yet</div></div>
      <div class="card tile"><div class="v" data-noi18n>${crmNum(h.days_not_checked)}</div><div class="l">Days not checked against LazyWait yet</div></div>
      <div class="card tile ${h.problems ? 'hot' : ''}"><div class="v" data-noi18n>${crmNum(h.problems)}</div><div class="l">Branch-days that do not match LazyWait</div></div></div>
    <div class="card"><div class="card-h"><h2>Branch-days that do not match</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th>Branch</th><th class="num">Paid orders (ours / LazyWait)</th><th class="num">Gross incl. VAT (ours / LazyWait)</th></tr></thead><tbody>
      ${h.mismatched.map((d) => `<tr><td data-noi18n>${fmtDate(d.day)}</td><td data-noi18n>${esc(name[d.lw_branch] || d.lw_branch)}</td><td class="num" data-noi18n>${crmNum(d.settled)} / ${crmNum(d.lw_settled)}</td><td class="num" data-noi18n>${crmSar(d.gross)} / ${crmSar(d.lw_gross)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">None</td></tr>'}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Last LazyWait pulls</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Started</th><th>Kind</th><th>Days</th><th class="num">Orders</th><th class="num">Read in detail</th><th>Status</th></tr></thead><tbody>
      ${h.runs.map((r) => `<tr><td data-noi18n>${esc(String(r.started_at).slice(0, 16).replace('T', ' '))}</td><td>${esc(CRM_PULL[r.kind] || r.kind)}</td><td data-noi18n>${esc(r.date_from || '')} … ${esc(r.date_to || '')}</td><td class="num" data-noi18n>${crmNum(r.orders)}</td><td class="num" data-noi18n>${crmNum(r.details)}</td><td>${esc(r.status)}${r.note ? ` · ${esc(r.note)}` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No pulls yet</td></tr>'}</tbody></table></div></div></div>`;
}
