'use strict';
/* Marketing → Ratings: what customers answered when they were asked, the day after, how their order was (src/ratings.js).
   The request itself is one WhatsApp message with the same buttons as the come-back messages (public/customers.js). */

const RT_REASON = { FOOD: 'Taste or quality', WRONG: 'Missing or wrong item', SLOW: 'It took too long', STAFF: 'The staff', DELIVERY: 'The delivery' };
const rtAvg = (n) => (n == null ? '—' : Number(n).toFixed(1));
const rtStars = (n) => `<span class="stars" role="img" aria-label="${n} / 5" dir="ltr" data-noi18n>${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`;
const rtWho = (s) => `Customers who ordered yesterday, picked at random from every branch. The same customer is asked again after ${s.gap} days at the earliest`;

async function mktRatings(main, top, q) {
  const days = ['7', '30', '90'].includes(q.days) ? q.days : '30', low = q.low === '1';
  const r = await GET(`/api/ratings?days=${days}${low ? '&low=1' : ''}`), t = r.totals;
  const go = (d, l) => `#/instagram?tab=ratings&days=${d}${l ? '&low=1' : ''}`;
  const seg = (list) => `<div class="seg no-print">${list.map(([on, href, l]) => `<a class="${on ? 'on' : ''}" href="${href}">${l}</a>`).join('')}</div>`;
  const rows = r.ratings.map((x) => `<tr><td data-noi18n>${fmtDate(dayOf(x.rated_at))}</td><td>${rtStars(x.stars)}</td>
    <td>${x.reason ? `<div>${RT_REASON[x.reason]}</div>` : ''}${x.comment ? `<span dir="auto" data-noi18n style="white-space:pre-wrap">${esc(x.comment)}</span>` : x.reason ? '' : '<span class="muted">No comment</span>'}</td>
    <td><span dir="auto" data-noi18n>${esc(x.branch_name)}</span><div class="muted"><span>Order</span>: <span dir="auto" data-noi18n>${esc(x.order_number)}</span> · <span data-noi18n>${fmtDate(x.order_day)}</span></div></td>
    <td>${x.complaint ? cpBadge(x.complaint) : x.stars <= 3 && x.open ? '<span class="muted">The complaint opens in 30 minutes at most</span>' : ''}</td>
    <td class="no-print"><button class="btn sm" data-number="${x.id}">Show full number (logged)</button></td></tr>`).join('');
  main.innerHTML = top + `<div class="stack">
    <div class="row no-print">${seg([['7', '7 days'], ['30', '30 days'], ['90', '90 days']].map(([d, l]) => [days === d, go(d, low), l]))}</div>
    <div class="tiles"><div class="card tile"><div class="v" data-noi18n>${rtAvg(t.average)}</div><div class="l">Average rating, out of 5</div></div>
      <div class="card tile"><div class="v" data-noi18n>${igNum(t.asked)}</div><div class="l">Customers asked</div></div>
      <div class="card tile"><div class="v" data-noi18n>${igNum(t.rated)}</div><div class="l">Ratings received</div></div>
      <div class="card tile"><div class="v" data-noi18n>${igNum(t.low)}</div><div class="l">3 stars or less</div></div></div>
    ${rtCard(r.setup)}
    <div class="card"><div class="card-h"><h2>By branch, lowest first</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Average rating</th><th class="num">Ratings received</th><th class="num">3 stars or less</th><th class="num">Customers asked</th></tr></thead><tbody>
      ${r.branches.map((b) => `<tr><td dir="auto" data-noi18n>${esc(b.branch_name)}</td><td class="num" data-noi18n><b>${rtAvg(b.average)}</b></td><td class="num" data-noi18n>${igNum(b.rated)}</td><td class="num" data-noi18n>${igNum(b.low)}</td><td class="num" data-noi18n>${igNum(b.asked)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Nobody was asked in this period</td></tr>'}</tbody></table></div>
      <div class="card-b muted">A few ratings say little about a branch: compare branches over 90 days.</div></div>
    <div class="card"><div class="card-h"><h2>What customers said</h2>${seg([[!low, go(days, false), 'All'], [low, go(days, true), '3 stars or less']])}</div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Rating</th><th>Comment</th><th>Branch</th><th>Complaint</th><th class="no-print"></th></tr></thead>
      <tbody>${rows || `<tr><td colspan="6" class="empty">${low ? 'No rating of 3 stars or less in this period' : 'No ratings in this period'}</td></tr>`}</tbody></table></div>
      ${(low ? t.low : t.rated) > r.shown ? `<div class="card-b muted"><span>Only the newest are listed</span>: <span data-noi18n>${igNum(r.shown)} / ${igNum(low ? t.low : t.rated)}</span></div>` : ''}
      <div class="card-b muted"><span>3 stars or less opens a complaint by itself.</span> <span>When the customer chose no reason, its subject is “Food or taste complaint” until somebody changes it.</span> <a href="#/instagram?tab=complaints&status=FOLLOW">Complaints to settle</a></div></div></div>`;
  rtWire(main, r.setup);
  main.querySelectorAll('[data-number]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const n = await api('POST', `/api/ratings/${b.dataset.number}/number`), cell = b.parentElement;
    b.outerHTML = `<a class="btn sm" href="tel:${esc(n.phone)}" dir="ltr" data-noi18n>${esc(n.phone)}</a>`;
    cell.querySelector('a').focus();
  })));
}

/** The request: the message, whether it is on, and how it goes out. */
function rtCard(s) {
  const m = s.message, act = [], btn = (k, l, c = '') => act.push(`<button class="btn sm ${c}" data-rate="${k}">${l}</button>`), ready = s.sending.ready;
  if (m && s.state === 'on') btn('see', 'See the message');
  if (s.state !== 'off') btn('off', 'Switch off', 'danger');
  if (s.state !== 'on') btn('edit', m ? 'Change' : 'Write the message', m || !ready ? '' : 'primary');
  if (s.state !== 'on' && m && ready) btn('test', 'Send me a test', m.tested_at ? '' : 'primary');
  if (s.state === 'off' && m?.tested_at && ready && s.can_switch) btn('on', 'Switch on', 'primary');
  if (s.state === 'paused' && m?.tested_at && ready) btn('continue', 'Continue sending', 'primary');
  const line = [`<span>People a day</span>: <span data-noi18n>${igNum(s.daily)}</span>`];
  if (m) line.push(`<span data-noi18n>${esc(m.template)}</span>`, `<span>${CRM_LANG[m.lang]}</span>`, m.tested_at ? `<span>Tested</span> <span data-noi18n>${fmtTime(m.tested_at)}</span>` : '<span>Not tested yet</span>');
  const next = s.state !== 'on' || !ready ? '' : s.full ? '<div class="muted">The most messages for 24 hours went out. The rest follow by themselves.</div>'
    : s.next_day ? `<div class="muted"><span>Next messages from</span> <span data-noi18n>${fmtDate(s.next_day)} · ${esc(s.sending.from)}</span></div>` : '';
  return `<div class="card" id="rt-card"><div class="card-b stack"><div class="row"><h2>Rating request on WhatsApp</h2><span class="badge ${s.state === 'on' ? 'b-DONE' : ''}">${CRM_BACK[s.state]}</span></div>
      <div>${esc(rtWho(s))}</div>
      <div class="muted">People who opted out, shared numbers, delivery app orders and customers who just got an offer are left out. The message goes out in the sending hours, under the same limit as campaigns.</div>
      <div class="muted">${line.join(' · ')}</div>${next}
      ${s.waiting ? `<div class="muted"><span>People waiting for the message</span>: <span data-noi18n>${igNum(s.waiting)}</span></div>` : ''}
      ${s.reasons.length ? `<div class="muted"><span>Not sent in 30 days</span> · ${s.reasons.map((y) => `<span>${esc(CRM_WHY[y.reason] || CRM_WHY.other)}</span>: <span data-noi18n>${igNum(y.n)}</span>`).join(' · ')}</div>` : ''}
      ${s.state === 'paused' && s.pause_reason ? `<div class="note warn">${esc(CRM_FIX[s.pause_reason] || CRM_WHY.other)}</div>` : ''}
      ${!ready ? (s.state === 'on' ? '<div class="note warn">Nothing goes out now: sending from the ERP is switched off or not ready.</div>' : '<div class="muted">First the administrator switches on Sending from the ERP.</div>') : ''}
      ${s.state === 'off' && m?.tested_at && ready && !s.can_switch ? '<div class="muted">Ready. The administrator switches it on.</div>' : ''}
      <div class="row no-print">${act.join('')}</div></div></div>`;
}

function rtWire(main, s) {
  main.querySelectorAll('[data-rate]').forEach((el) => el.addEventListener('click', () => busy(el, async () => {
    const k = el.dataset.rate;
    if (k === 'edit') {
      const tpl = crmTemplate(s.message, s.text_ar, s.text_en, s.places), num = (name, label, v, lo, hi) => `<label class="f">${label}<input class="input" type="number" name="${name}" min="${lo}" max="${hi}" step="1" value="${v}" required></label>`;
      const ans = await dialog({ title: 'Rating request on WhatsApp', ok: 'Save', wide: true, onOpen: tpl.onOpen, body: `<div class="stack">${tpl.body}
        <div class="form-grid">${num('daily', 'People a day', s.daily, 1, 1000)}${num('gap', 'Days before the same customer is asked again', s.gap, 7, 365)}</div></div>`,
        onOk: (f) => api('PUT', '/api/ratings/message', { template: f.elements.template.value, lang: f.elements.lang.value, text: f.elements.text.value, daily: f.elements.daily.value, gap: f.elements.gap.value }) });
      if (ans) { toast('Saved'); router(); }
      return;
    }
    if (k === 'see') { await modal({ title: 'Rating request on WhatsApp', body: `<div class="stack">${crmWords(s.message, s.text_ar, s.text_en)}<div class="muted">To change it, switch it off first.</div></div>`, ok: 'Close', cancel: null }); return; }
    if (k === 'off' && !await modal({ title: 'Stop asking for ratings?', body: 'The people still waiting do not get it. Only the administrator can switch it on again.', ok: 'Switch off', okClass: 'danger', cancel: 'Keep' })) return;
    if (k === 'test') { await api('POST', '/api/ratings/test'); toast('Test sent to your phone'); router(); return; }
    if (k === 'on') {
      const ok = await dialog({ title: 'Ask customers for a rating?', ok: 'Switch on', body: `<div class="stack"><p>${esc(rtWho(s))}</p>
        ${crmWords(s.message, s.text_ar, s.text_en)}
        <div class="muted"><span>People a day</span>: <span data-noi18n>${igNum(s.daily)}</span> · <span>Sending hours</span>: <span data-noi18n>${esc(s.sending.from)} – ${esc(s.sending.to)}</span></div>
        <p>It goes out every day by itself until somebody switches it off.</p></div>`, onOk: () => api('POST', '/api/ratings/switch', { action: 'on' }) });
      if (ok) { toast('Switched on'); router(); }
      return;
    }
    await api('POST', '/api/ratings/switch', { action: k }); toast(k === 'off' ? 'Switched off' : 'Sending continued'); router();
  })));
}
