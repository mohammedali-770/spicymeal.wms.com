'use strict';
/* SpicyMeal ERP — Customer insights and WhatsApp campaign levels.
   Administrator and Marketing: everything, including contact files and showing a full number (logged).
   CFO: the same screens with masked numbers and no files.
   Come-back messages go out by themselves, a few a day, once the administrator switched them on.
   A level goes out only when a person presses Send: on the company's own WhatsApp once the administrator switched that on,
   otherwise as a contact file sent from LazyWait's campaign screen. */

const CRM_TABS = [['overview', 'Overview'], ['campaigns', 'Campaigns'], ['find', 'Find a customer'], ['optouts', 'Opt-outs'], ['health', 'Data health']];
const CRM_STAGE = { new: 'New', active: 'Active', reactivated: 'Came back', reduced: 'Reduced activity', at_risk: 'At risk', lapsed: 'Lapsed' };
const CRM_CHANNEL = { pickup: 'Pickup', own_delivery: 'Own delivery', dine_in: 'Dine-in', delivery_app: 'Delivery apps', unknown: 'Unknown' };
const CRM_LEVEL = { waiting: 'Not its turn yet', next: 'Up next', file_ready: 'File ready', sending: 'Being sent', sent: 'Sent', measured: 'Measured', done: 'Done', stopped: 'Stopped' };
const CRM_KIND = { sale: 'Sale', zero: 'Free order', refund: 'Refund', unpaid: 'Not paid', void: 'Cancelled' };
const CRM_CAMP = { active: 'Active', stopped: 'Stopped', replaced: 'Replaced by a newer version' };
const CRM_PULL = { ARCHIVE: 'Old records file', HOURLY: 'Every hour', NIGHT: 'Every night', BACKFILL: 'Older days', MANUAL: 'Asked for' };
// why a campaign message did not go out, or did not arrive
const CRM_WHY = { no_whatsapp: 'No WhatsApp on this number', meta_limit: 'WhatsApp held it back: this customer gets many offers', stopped: 'Switched offers off in WhatsApp', opted_out: 'Opted out before their turn', cancelled: 'Stopped before their turn', unsure: 'No answer from WhatsApp, so it was not sent again', busy: 'WhatsApp was busy',
  template: 'WhatsApp refused the message template', billing: 'Payment problem in the WhatsApp account', quality: 'Too many customers blocked or reported this number', access: 'WhatsApp refused the company’s number or its key', other: 'Another reason' };
const CRM_FIX = { template: 'WhatsApp refused the message template. Check in Meta that it is approved, change it here if needed and send yourself a test. Then continue.', billing: 'WhatsApp needs a payment method. Fix it in the Meta account, then continue.', quality: 'Too many customers blocked or reported this number, so WhatsApp limited it. Wait some days before you continue.', access: 'WhatsApp refused the company’s number or its key. The administrator checks the connection, then continue.' };
const CRM_LANG = { ar: 'Arabic', en: 'English', en_US: 'English (US)' };
const crmHours = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`);
const crmNum = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('en-US'));
const crmSar = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const crmPct = (n) => (n === null || n === undefined ? '—' : `${Number(n).toFixed(1)}%`);
const crmCanNumbers = () => ['ADMIN', 'MARKETING'].includes(state.me?.role) || hasFeature('customers');
const crmNoCause = '<div class="note">Without a comparison group, a result shows who came back, not what the message caused.</div>';

async function Customers(main, p, q) {
  const tab = CRM_TABS.some(([k]) => k === q.tab) ? q.tab : 'overview';
  const tabs = `<div class="seg no-print">${CRM_TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/customers?tab=${k}">${l}</a>`).join('')}</div>`;
  const top = (sub) => head('Customers & Campaigns', sub) + tabs;
  if (tab === 'campaigns') return crmCampaigns(main, top('WhatsApp campaigns, each cut into levels. One level at a time: send it, then see who came back after 14 days.'));
  if (tab === 'find') return crmFind(main, top('Look up one customer by their mobile number. The number stays masked.'), q);
  if (tab === 'optouts') return crmOptOuts(main, top('Customers who asked to stop messages. An opt-out is permanent: the number never gets a campaign again.'));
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
    const nx = c.levels.find((l) => ['next', 'file_ready', 'sending', 'sent', 'measured'].includes(l.status));
    return `<tr><td><a href="#/customers/campaign/${c.id}" data-noi18n>${esc(c.code)} v${c.version}</a></td><td>${esc(c.name)}</td><td class="num" data-noi18n>${crmNum(c.size)}</td>
      <td data-noi18n>${fmtDate(c.freeze_day)}</td><td>${esc(c.status === 'active' ? (nx ? `Level ${nx.level}: ${nx.sending === 'paused' ? 'Sending paused' : CRM_LEVEL[nx.status]}` : 'All levels done') : c.status === 'replaced' ? 'Replaced by a newer version' : 'Stopped')}</td></tr>`;
  }).join('');
  main.innerHTML = top + `<div class="stack">
    <div class="muted"><span>Complete data through</span> <span data-noi18n>${o.complete_through ? fmtDate(o.complete_through) : '—'}</span></div>
    ${can ? `<form class="card card-b no-print" id="crm-new"><h2>Build a campaign</h2><div class="form-grid">
      <label class="f" style="grid-column:1/-1;max-width:420px">Ready-made campaign<select class="input" name="preset">${o.presets.map((p) => opt(p.key, `${p.key} · ${p.name}`)).join('')}</select></label>
      </div><div class="muted">Build Campaign 4 first: Campaigns 1, 2 and 3 leave out its customers. The list is frozen on the newest complete day and split at random into levels. Building again makes a new version; the old one is kept.</div>
      <div class="row"><div class="grow"></div><button class="btn primary">Build</button></div></form>` : ''}
    ${crmSendingCard(o.sending)}
    ${crmBackCard(o.come_back, o.sending)}
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Campaign</th><th>Name</th><th class="num">Customers</th><th>Data to</th><th>Now</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="5" class="empty">No campaigns yet</td></tr>'}</tbody></table></div></div></div>`;
  $('#crm-sending')?.addEventListener('click', (e) => busy(e.currentTarget, () => crmChangeSending(o.sending)));
  crmBackWire(main, o.come_back, o.sending);
  $('#crm-new')?.addEventListener('submit', (e) => { e.preventDefault(); busy(e.submitter, async () => {
    const c = await api('POST', '/api/crm/campaigns', { preset: e.target.elements.preset.value });
    toast(`Built ${c.code} v${c.version}`); location.hash = `#/customers/campaign/${c.id}`;
  }); });
}

/** Is the ERP allowed to send, how much and when. Everyone on this page sees it; the administrator changes it. */
const crmSendingCard = (s) => `<div class="card card-b stack"><div class="row"><h2>Sending from the ERP</h2><span class="badge ${s.on ? 'b-DONE' : ''}">${s.on ? 'Switched on' : 'Switched off'}</span><div class="grow"></div>${s.can_change ? '<button class="btn no-print" id="crm-sending">Change sending</button>' : ''}</div>
  <div class="muted">${s.on ? 'Each level goes out on the company’s WhatsApp when a person presses Send.' : 'While this is off, each level goes out as a file sent from LazyWait.'}</div>
  ${s.on ? `<div class="muted"><span>Sent in the last 24 hours</span>: <span data-noi18n>${crmNum(s.used)} / ${crmNum(s.daily)}</span> · <span>Sending hours</span>: <span data-noi18n>${esc(s.from)} – ${esc(s.to)}</span></div>` : ''}
  ${s.missing.length && (s.on || s.can_change) ? `<div class="note warn"><span>WhatsApp is not ready for campaigns yet. Missing on the server</span>: <span data-noi18n>${esc(s.missing.join(', '))}</span></div>` : ''}
  ${!s.ready && s.in_line ? `<div class="note warn"><span>Messages waiting in line until sending works again</span>: <span data-noi18n>${crmNum(s.in_line)}</span></div>` : ''}</div>`;

async function crmChangeSending(s) {
  const hours = (cur) => crmHours.map((h) => opt(h, h, cur)).join('');
  const ans = await dialog({ title: 'Sending from the ERP', ok: 'Save', body: `<div class="stack">
    <label class="switch"><input type="checkbox" name="on" ${s.on ? 'checked' : ''}><span></span><b>Send campaigns from the ERP</b></label>
    ${s.on ? '' : '<label class="chk"><input type="checkbox" name="agreed"> <span>The customers on these lists agreed to receive offers from us on WhatsApp</span></label>'}
    <label class="f">Most messages in 24 hours<input class="input" type="number" name="daily" min="1" max="100000" step="1" value="${s.daily}" required></label>
    <div class="form-grid"><label class="f">Send from<select class="input" name="from" data-noi18n>${hours(s.from)}</select></label><label class="f">Send until<select class="input" name="to" data-noi18n>${hours(s.to)}</select></label></div>
    <div class="muted">WhatsApp has its own limit for each number: 250 customers in 24 hours for a new one, more after a while. Keep this limit at or under it.</div></div>`,
    onOk: (f) => api('PUT', '/api/crm/sending', { on: f.elements.on.checked, agreed: !!f.elements.agreed?.checked, daily: Number(f.elements.daily.value), from: f.elements.from.value, to: f.elements.to.value }) });
  if (ans) { toast('Saved'); router(); }
}

/** The fields of a WhatsApp template: its name and language in Meta, and its words. Each language keeps its own words. */
function crmTemplate(m, ar, en, vars) {
  const words = { ar: ar || '', en: en || '', en_US: en || '' }, cur = m?.lang || 'ar';
  const fills = { code: 'the discount code', valid_until: 'the last day', favourite: 'the favourite meal', branch: 'the name of the branch', rate_link: 'the link to the rating page' };
  return { body: `<p>Write the message in Meta as a marketing template and wait until Meta approves it. Then write its name and words here exactly as they are in Meta.</p>
      <div class="form-grid"><label class="f">Template name in Meta<input class="input" name="template" autocomplete="off" maxlength="512" value="${esc(m?.template || '')}" required data-noi18n></label>
        <label class="f">Template language<select class="input" name="lang">${Object.entries(CRM_LANG).map(([k, l]) => opt(k, l, cur)).join('')}</select></label></div>
      <label class="f">Message<textarea class="input" name="text" rows="7" maxlength="1024" dir="auto" required>${esc(words[cur])}</textarea></label>
      ${vars.length ? `<div class="muted"><span>Filled in for each customer</span>: ${vars.map((v, i) => `<span data-noi18n>{{${i + 1}}}</span> <span>${esc(fills[v] || v)}</span>`).join(' · ')}</div>` : ''}`,
    onOpen: (f) => { const l = f.querySelector('[name=lang]'), t = f.querySelector('[name=text]'); let was = l.value; l.addEventListener('change', () => { words[was] = t.value; was = l.value; t.value = words[was]; }); } };
}

/* ---------- come-back messages: they go out by themselves, a few a day ---------- */
const CRM_BACK = { on: 'Switched on', off: 'Switched off', paused: 'Sending paused' };
const crmWords = (m, ar, en) => `<pre class="code" dir="${m.lang === 'ar' ? 'rtl' : 'ltr'}" style="white-space:pre-wrap;direction:${m.lang === 'ar' ? 'rtl' : 'ltr'}" data-noi18n>${esc((m.lang === 'ar' ? ar : en) || m.template)}</pre>`;
const crmBackWho = (x) => (x.key === 'second_visit' ? `Came once for pickup, ${x.days} to ${x.max_away} days ago` : x.key === 'third_visit' ? `Came twice, mostly for pickup, then less than usual. Last visit at most ${x.max_away} days ago` : `Came 3 times or more, then stayed away. Last visit at most ${x.max_away} days ago`);
const crmBackCode = (x) => (x.needs_code && x.discount_code ? `<div><span>Discount code</span>: <span data-noi18n>${esc(x.discount_code)}</span></div>` : '');
function crmBackCard(b, s) {
  const running = b.messages.some((x) => x.state === 'on');
  const row = (x) => {
    const r = x.result, act = [], btn = (k, l, c = '') => act.push(`<button class="btn sm ${c}" data-back="${k}" data-key="${x.key}">${l}</button>`);
    if (x.message && (x.state === 'on' || !b.can_edit)) btn('see', 'See the message');
    if (b.can_edit) {
      if (x.state !== 'off') btn('off', 'Switch off', 'danger');
      if (x.state !== 'on') btn('edit', x.message ? 'Change' : 'Write the message', x.message || !s.ready ? '' : 'primary');
      if (x.state !== 'on' && x.message && s.ready) btn('test', 'Send me a test', x.message.tested_at ? '' : 'primary');
      if (x.state === 'off' && x.message?.tested_at && s.ready && b.can_switch) btn('on', 'Switch on', 'primary');
      if (x.state === 'paused' && x.message?.tested_at && s.ready) btn('continue', 'Continue sending', 'primary');
    }
    const back = !r ? '<span class="muted">Shown 14 days after the first messages</span>'
      : `<b data-noi18n>${crmNum(r.messaged.back)} / ${crmNum(r.messaged.n)}</b> (<span data-noi18n>${crmPct(r.rate)}</span>)${r.rate_left_out === null ? '' : ` · <span>not messaged</span>: <span data-noi18n>${crmPct(r.rate_left_out)}</span>`}
        <div>${r.verdict ? `<b>${r.verdict === 'more' ? 'Clearly more came back' : r.verdict === 'fewer' ? 'Fewer came back' : 'Unclear'}</b>` : '<span class="muted">Too early to compare</span>'}</div>`;
    const wait = x.state !== 'on' || !s.ready ? '' : x.next_day && (x.waiting || b.fresh) ? `<div class="muted"><span>Next messages from</span> <span data-noi18n>${fmtDate(x.next_day)} · ${esc(s.from)}</span></div>`
      : x.waiting && x.full ? '<div class="muted">The most messages for 24 hours went out. The rest follow by themselves.</div>' : '';
    return `<tr><td><b>${esc(x.name)}</b>${x.message ? `<div class="muted"><span data-noi18n>${esc(x.message.template)}</span> · <span>${CRM_LANG[x.message.lang]}</span></div><div class="muted">${x.message.tested_at ? `<span>Tested</span> <span data-noi18n>${fmtTime(x.message.tested_at)}</span>` : 'Not tested yet'}</div>` : ''}</td>
      <td><span class="badge ${x.state === 'on' ? 'b-DONE' : ''}">${CRM_BACK[x.state]}</span>${x.state === 'off' && x.message?.tested_at && s.ready && b.can_edit && !b.can_switch ? '<div class="muted">Ready. The administrator switches it on.</div>' : ''}</td>
      <td>${esc(crmBackWho(x))}<div class="muted"><span>People a day</span>: <span data-noi18n>${crmNum(x.daily)}</span></div></td>
      <td><b data-noi18n>${crmNum(x.sent)}</b>${x.waiting ? `<div class="muted"><span>in line</span> <span data-noi18n>${crmNum(x.waiting)}</span></div>` : ''}${wait}${x.reasons.map((y) => `<div class="muted"><span>${esc(CRM_WHY[y.reason] || CRM_WHY.other)}</span>: <span data-noi18n>${crmNum(y.n)}</span></div>`).join('')}
        ${x.state === 'paused' && x.pause_reason ? `<div class="note warn">${esc((b.can_edit ? CRM_FIX : CRM_WHY)[x.pause_reason] || CRM_WHY.other)}</div>` : ''}</td>
      <td>${back}</td><td class="no-print"><div class="row">${act.join('')}</div></td></tr>`;
  };
  return `<div class="card" id="crm-back"><div class="card-b stack"><h2>Come-back messages</h2>
      <div class="muted">They go out by themselves, once a day, to a few customers each. One customer in ten is left out at random, to see what a message really changes. Nobody gets two offers within 60 days. Customers in a campaign that still runs, and customers who mostly use the delivery apps, are left out.</div>
      ${running && !s.ready ? '<div class="note warn">Nothing goes out now: sending from the ERP is switched off or not ready.</div>' : running && !b.fresh ? '<div class="note warn">Nobody new is chosen now: the LazyWait data of the last days is not complete. See Data health.</div>'
      : !running && !s.ready && b.can_edit ? '<div class="muted">First the administrator switches on Sending from the ERP.</div>' : ''}</div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Message</th><th>Now</th><th>Who gets it</th><th>Sent in 30 days</th><th>Came back within 14 days, all so far</th><th class="no-print"></th></tr></thead>
      <tbody>${b.messages.map(row).join('')}</tbody></table></div></div>`;
}

function crmBackWire(main, b, s) {
  main.querySelectorAll('[data-back]').forEach((el) => el.addEventListener('click', () => busy(el, async () => {
    const x = b.messages.find((m) => m.key === el.dataset.key), k = el.dataset.back, url = `/api/crm/come-back/${x.key}`;
    if (k === 'edit') {
      const tpl = crmTemplate(x.message, x.text_ar, x.text_en, x.places), num = (name, label, v, lo, hi) => `<label class="f">${label}<input class="input" type="number" name="${name}" min="${lo}" max="${hi}" step="1" value="${v}" required></label>`;
      const ans = await dialog({ title: x.name, ok: 'Save', wide: true, onOpen: tpl.onOpen, body: `<div class="stack">${tpl.body}
        ${x.needs_code ? `<label class="f">Discount code<input class="input" name="code" maxlength="30" autocomplete="off" value="${esc(x.discount_code || '')}" required data-noi18n></label><div class="muted">Write the code exactly as it was made in LazyWait. The offer is valid for 14 days, counting the day of the message.</div>` : ''}
        <div class="form-grid">${x.days === null ? '' : num('days', 'Days since the visit', x.days, 7, 365)}${num('max', 'Longest time away (days)', x.max_away, 30, 730)}${num('daily', 'People a day', x.daily, 1, 1000)}</div></div>`,
        onOk: (f) => api('PUT', url, { template: f.elements.template.value, lang: f.elements.lang.value, text: f.elements.text.value, discount_code: f.elements.code?.value, days: f.elements.days?.value, max_away: f.elements.max.value, daily: f.elements.daily.value }) });
      if (ans) { toast('Saved'); router(); }
      return;
    }
    if (k === 'see') { await modal({ title: x.name, body: `<div class="stack">${crmWords(x.message, x.text_ar, x.text_en)}${crmBackCode(x)}${b.can_edit ? '<div class="muted">To change it, switch it off first.</div>' : ''}</div>`, ok: 'Close', cancel: null }); return; }
    if (k === 'off' && !await modal({ title: 'Switch this message off?', body: `<p><b>${esc(x.name)}</b></p><p>The people still waiting do not get it. Only the administrator can switch it on again.</p>`, ok: 'Switch off', okClass: 'danger', cancel: 'Keep' })) return;
    if (k === 'test') { await api('POST', `${url}/test`); toast('Test sent to your phone'); router(); return; }
    if (k === 'on') {
      const ok = await dialog({ title: 'Switch this message on?', ok: 'Switch on', body: `<div class="stack"><p><b>${esc(x.name)}</b></p><p>${esc(crmBackWho(x))}</p>
        ${crmWords(x.message, x.text_ar, x.text_en)}${crmBackCode(x)}
        <div class="muted"><span>People a day</span>: <span data-noi18n>${crmNum(x.daily)}</span> · <span>Sending hours</span>: <span data-noi18n>${esc(s.from)} – ${esc(s.to)}</span></div>
        <p>It goes out every day by itself until somebody switches it off.</p></div>`, onOk: () => api('POST', `${url}/switch`, { action: 'on' }) });
      if (ok) { toast('Switched on'); router(); }
      return;
    }
    await api('POST', `${url}/switch`, { action: k }); toast(k === 'off' ? 'Switched off' : 'Sending continued'); router();
  })));
}

/** How a level sent from the ERP is going, and why some people did not get it. */
function crmProgress(x, s) {
  const part = (l, n) => `<span>${l}</span> <span data-noi18n>${crmNum(n)}</span>`;
  const main = [x.waiting ? part('in line', x.waiting) : '', part('sent', x.sent), part('delivered', x.delivered), part('read', x.read), part('answered', x.replied), x.failed + x.skipped ? part('not sent', x.failed + x.skipped) : ''].filter(Boolean).join(' · ');
  const wait = x.state === 'done' || !x.waiting ? '' : !s.ready ? '<div class="note warn">Nothing goes out now: sending from the ERP is switched off or not ready. The people in line wait.</div>'
    : x.state === 'paused' ? '' : x.next_day ? `<div class="muted"><span>Next messages from</span> <span data-noi18n>${fmtDate(x.next_day)} · ${esc(s.from)}</span></div>`
    : x.full ? '<div class="muted">The most messages for 24 hours went out. The rest follow by themselves.</div>' : '';
  return `<div>${main}</div>${wait}${x.reasons.map((r) => `<div class="muted"><span>${esc(CRM_WHY[r.reason] || CRM_WHY.other)}</span>: <span data-noi18n>${crmNum(r.n)}</span></div>`).join('')}
    ${x.state === 'paused' && x.pause_reason ? `<div class="note warn">${esc(CRM_FIX[x.pause_reason] || CRM_WHY.other)}</div>` : ''}`;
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
  const erp = c.sending.ready && c.status === 'active', m = c.message;
  const going = c.levels.some((l) => l.send?.state === 'sending');   // its message cannot change now
  const out = (l) => l.send_day && (!l.send || l.send.state === 'done' || l.send.sent + l.send.failed > 0);
  const lv = (l) => {
    const r = l.result;
    const res = r ? `<div><b data-noi18n>${crmNum(r.contacted.returned)} / ${crmNum(r.contacted.size)}</b> <span>came back</span> (<span data-noi18n>${crmPct(r.rate1)}</span>)${r.available ? ` · <span>not messaged</span>: <span data-noi18n>${crmPct(r.rate2)}</span> · <span>difference</span> <span data-noi18n>${r.lift >= 0 ? '+' : ''}${r.lift.toFixed(1)} (${r.low.toFixed(1)} … ${r.high.toFixed(1)})</span> · <b>${r.verdict === 'more' ? 'Clearly more came back' : r.verdict === 'fewer' ? 'Fewer came back' : 'Unclear'}</b>` : ''}
      <div class="muted"><span>Spend incl. VAT</span> <span data-noi18n>${crmSar(r.contacted.gross)}</span> · <span>revenue before VAT</span> <span data-noi18n>${crmSar(r.contacted.net)}</span> · <span>orders</span> <span data-noi18n>${crmNum(r.contacted.orders)}</span> · <span data-noi18n>${fmtDate(r.window.from)} – ${fmtDate(r.window.to)}</span></div>${r.note ? `<div class="muted">${esc(r.note)}</div>` : ''}</div>` : '';
    const counters = l.lw_counters ? `<div class="muted"><span>LazyWait</span>: <span data-noi18n>${esc(l.lw_campaign_name || '')}</span> · <span>delivered</span> <span data-noi18n>${crmNum(l.lw_counters.delivered)}</span> · <span>failed</span> <span data-noi18n>${crmNum(l.lw_counters.failed)}</span> · <span>read</span> <span data-noi18n>${crmNum(l.lw_counters.read)}</span></div>` : '';
    const dropped = l.dropped ? `<div class="muted"><span>Left out at release</span>: <span data-noi18n>${crmNum(l.dropped.ordered_since)}</span> <span>ordered since</span>, <span data-noi18n>${crmNum(l.dropped.opted_out)}</span> <span>opted out</span>, <span data-noi18n>${crmNum(l.dropped.already_released)}</span> <span>already in another campaign</span>, <span data-noi18n>${crmNum(l.dropped.shared)}</span> <span>shared numbers</span></div>` : '';
    const act = [];
    if (can && l.send && l.send.state !== 'done') act.push(`<button class="btn danger" data-act="stop" data-level="${l.level}">Stop sending</button>`, l.send.state === 'paused' ? `<button class="btn ${m?.tested_at ? 'primary' : ''}" data-act="continue" data-level="${l.level}">Continue sending</button>` : `<button class="btn" data-act="pause" data-level="${l.level}">Pause sending</button>`);
    if (can && !l.send && (l.status === 'next' || l.released_at)) act.push(`<button class="btn ${l.released_at || erp ? '' : 'primary'}" data-file="${l.level}">${l.released_at ? 'Download again' : 'Get the file'}</button>`);
    if (can && l.status === 'file_ready') act.push(`<button class="btn" data-sent="${l.level}">Mark as sent</button>`);
    if (can && erp && m?.tested_at && !l.send && ['next', 'file_ready'].includes(l.status)) act.push(`<button class="btn primary" data-send="${l.level}">Send</button>`);
    if (['sent', 'measured'].includes(l.status)) act.push(`<button class="btn" data-measure="${l.level}">Measure</button>`);
    if (can && ['measured'].includes(l.status)) act.push(`<button class="btn" data-decide="${l.level}">Decide</button>`);
    return `<tr><td data-noi18n>${esc(l.code_name)}</td><td><span class="badge">${esc(l.send?.state === 'paused' ? 'Sending paused' : CRM_LEVEL[l.status] || l.status)}</span></td><td class="num" data-noi18n>${crmNum(l.file_rows ?? l.drawn)}</td>
      <td data-noi18n>${out(l) ? fmtDate(l.send_day) : '—'}</td><td>${res}${l.send ? crmProgress(l.send, c.sending) : ''}${counters}${dropped}${l.decision ? `<div class="muted"><span>Decision</span>: ${esc({ next: 'Run the next level', change: 'Change one thing, test on the next level', stop: 'Stop this campaign' }[l.decision])}</div>` : ''}</td><td class="no-print"><div class="row">${act.join('')}</div></td></tr>`;
  };
  main.innerHTML = head(`<span data-noi18n>${esc(c.code)} v${c.version}</span> · ${esc(c.name)}`, `<span>Data to</span> <span data-noi18n>${fmtDate(c.freeze_day)}</span> · <span>${esc(CRM_CAMP[c.status] || c.status)}</span>`, '<a class="btn" href="#/customers?tab=campaigns">Back</a>') + `<div class="stack">
    <div class="card card-b"><div><b>Offer</b>: ${esc(c.offer || '—')}${c.discount_code ? ` · <span>code</span> <span data-noi18n>${esc(c.discount_code)}</span> <span class="muted">(create it in LazyWait before the level is sent)</span>` : ''}${can && c.status === 'active' && c.file_vars.includes('code') ? ' <button class="btn sm no-print" id="crm-code">Change the code</button>' : ''}</div>
      ${erp || m ? `<div class="row"><div><b>WhatsApp template</b>: ${m ? `<span data-noi18n>${esc(m.template)}</span> · <span>${CRM_LANG[m.lang]}</span> · ${m.tested_at ? `<span>Tested</span> <span data-noi18n>${fmtTime(m.tested_at)}</span>` : '<span>Not tested yet</span>'}` : 'Not chosen yet'}</div>${can && c.status === 'active' && !going ? `<button class="btn sm ${erp && !m ? 'primary ' : ''}no-print" id="crm-tpl">${m ? 'Change the template' : 'Choose the template'}</button>${m && erp ? `<button class="btn sm ${m.tested_at ? '' : 'primary '}no-print" id="crm-test">Send me a test</button>` : ''}` : ''}</div>` : ''}
      ${can && erp && !m?.tested_at ? '<div class="muted">Choose the template and send yourself a test. Then a level can be sent.</div>' : ''}
      <div class="muted">${erp ? 'When you send a file from LazyWait instead, name' : 'Name'} each send in LazyWait with the level’s code (for example <span data-noi18n>SM-${esc(c.code)}-L01</span>) so the system finds its send time and delivery counts by itself.</div>
      ${c.template_ar ? `<div class="form-grid"><div><div class="muted">Arabic message</div><pre class="code" dir="rtl" style="white-space:pre-wrap;direction:rtl">${esc(c.template_ar)}</pre></div><div><div class="muted">English message</div><pre class="code" style="white-space:pre-wrap">${esc(c.template_en || '')}</pre></div></div>` : ''}</div>
    ${crmNoCause}
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Level</th><th>Status</th><th class="num">People</th><th>Sent</th><th>Result</th><th></th></tr></thead><tbody>${c.levels.map(lv).join('')}</tbody></table></div></div></div>`;
  $('#crm-code')?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const ans = await dialog({ title: 'Change the code', ok: 'Save', body: `<p>Write the code exactly as it was made in LazyWait. It is printed in the files made from now on; files already downloaded keep the old one.</p><label class="f">Discount code<input class="input" name="c" maxlength="30" autocomplete="off" value="${esc(c.discount_code || '')}" required></label>`,
      onOk: (f) => ({ discount_code: f.elements.c.value.trim() }) });
    if (!ans) return;
    await api('PUT', `/api/crm/campaigns/${c.id}/code`, ans); toast('Saved'); router();
  }));
  $('#crm-tpl')?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const tpl = crmTemplate(m, c.template_ar, c.template_en, c.file_vars);
    const ans = await dialog({ title: 'WhatsApp template', ok: 'Save', wide: true, body: `<div class="stack">${tpl.body}</div>`, onOpen: tpl.onOpen,
      onOk: (f) => api('PUT', `/api/crm/campaigns/${c.id}/message`, { template: f.elements.template.value, lang: f.elements.lang.value, text: f.elements.text.value }) });
    if (ans) { toast('Saved'); router(); }
  }));
  $('#crm-test')?.addEventListener('click', (e) => busy(e.currentTarget, async () => { await api('POST', `/api/crm/campaigns/${c.id}/test`); toast('Test sent to your phone'); router(); }));
  main.querySelectorAll('[data-send]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const l = c.levels.find((x) => x.level === Number(b.dataset.send));
    const ans = await dialog({ title: `Send ${l.code_name}`, ok: 'Send', body: `<div class="stack">
      <p><span>People in this level</span>: <b data-noi18n>${crmNum(l.file_rows ?? l.drawn)}</b></p>
      <p>They are checked again first: people who ordered since the list was frozen, opted out, are in another campaign or are shared numbers are left out. The others get the message on WhatsApp.</p>
      ${m ? crmWords(m, c.template_ar, c.template_en) : ''}
      <div class="muted"><span>Sending hours</span>: <span data-noi18n>${esc(c.sending.from)} – ${esc(c.sending.to)}</span> · <span>Most messages in 24 hours</span>: <span data-noi18n>${crmNum(c.sending.daily)}</span></div></div>`,
      onOk: () => api('POST', `/api/crm/campaigns/${c.id}/levels/${l.level}/send`) });
    if (ans) { toast('The level is in line to be sent'); router(); }
  })));
  main.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const action = b.dataset.act;
    if (action === 'stop' && !await modal({ title: 'Stop sending this level?', body: 'Messages that went out stay sent. The people still waiting do not get it, and can be in another campaign later.', ok: 'Stop sending', okClass: 'danger', cancel: 'Keep' })) return;
    await api('POST', `/api/crm/campaigns/${c.id}/levels/${b.dataset.level}/sending`, { action });
    toast({ pause: 'Sending paused', continue: 'Sending continued', stop: 'Sending stopped' }[action]); router();
  })));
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
