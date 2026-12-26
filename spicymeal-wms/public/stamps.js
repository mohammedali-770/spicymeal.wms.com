'use strict';
/* SpicyMeal ERP — Loyalty Cards: the stamp card of customers who do not use the Spicy Meal app (src/stamps.js).
   A branch scans the customer's card or types the number, gives a stamp for a receipt and gives the reward of a full card.
   Marketing and the administrator set the rules, see what the cards bring and cost, and look at stamps whose receipt the till
   does not know. The customer's own pages (/card) are made by the server. */

const LC_TABS = [['results', 'Results'], ['cards', 'Find a card'], ['rules', 'Rules']];
const LC_CHECK = { WAITING: ['Waiting for the till', ''], OK: ['Found in the till', 'b-DONE'], SMALL: ['Order too small', 'b-REJECTED'], MISSING: ['Not in the till', 'b-REJECTED'], USED: ['Order already gave a stamp', ''] };
const LC_KIND = { BRANCH: 'Branch', TILL: 'From the till', CORRECTION: 'Correction' };
const LC_BACK = { UNDO: 'Taken back by the branch', REFUND: 'Order refunded or cancelled', USED: 'The order had already given a stamp' };
const LC_REWARD = { READY: ['Ready to use', 'b-SUBMITTED'], USED: ['Reward given', 'b-DONE'], ENDED: ['Expired', ''], BACK: ['Taken back', ''] };
const lcNum = (n) => `<span data-noi18n>${Number(n || 0).toLocaleString('en-US')}</span>`;
const lcText = (s) => (s ? `<span dir="auto" data-noi18n>${esc(s)}</span>` : '<span class="muted">—</span>');
const lcL = (o, k) => (LANG === 'ar' ? o[`${k}_ar`] : o[`${k}_en`]) || o[`${k}_en`];
const lcPhone = (p) => (p ? `<span dir="ltr" data-noi18n>${esc(p)}</span>` : '<span class="muted">—</span>');
// a number, unless there is a letter in it: every card code has one
const lcLook = (v) => (/[A-Za-z]/.test(v) ? { code: v } : { phone: v });
const lcCheck = (m) => { const [l, c] = LC_CHECK[m.check_state] || LC_CHECK.WAITING; return `<span class="badge ${c}">${l}</span>`; };
const lcBack = (w) => (LC_BACK[w] ? `<span>${LC_BACK[w]}</span>` : lcText(w));
const lcWho = (c) => (c.name || c.phone ? `<p>${[c.name ? lcText(c.name) : '', c.phone ? lcPhone(c.phone) : ''].filter(Boolean).join(' · ')}</p>` : '');
const lcStamps = (n, need) => `<div class="lc-row" role="img" aria-label="${n} / ${need}" data-noi18n>${Array.from({ length: need }, (_, i) => `<span class="${i < n ? 'on' : ''}">${i < n ? '★' : i + 1}</span>`).join('')}</div>`;

const LoyaltyCards = (main, p, q) => (state.me.role === 'BRANCH' ? lcBranch(main) : lcOffice(main, q));

// ───────────────────────── the branch ─────────────────────────
async function lcBranch(main) {
  const o = await GET('/api/stamps/branch');
  const top = head('Loyalty Cards', 'Scan the customer’s card, or type the mobile number.', o.active ? '<button class="btn" data-poster>Counter sheet</button>' : '');
  let card = null, asked = '', on = 0;               // the card on the screen; the number that has none; the card drawn last
  const list = () => `<div class="card"><div class="card-h"><h2>Stamps given today</h2></div>${o.marks.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Time</th><th>Customer</th><th>Receipt number</th><th>Given by</th><th>Check</th></tr></thead><tbody>
      ${o.marks.map((m) => `<tr><td class="nowrap" data-noi18n>${fmtTime(m.at)}</td><td>${lcText(m.name)}<div class="muted">${lcPhone(m.phone)}</div></td><td data-noi18n dir="ltr">${esc(m.receipt || '')}</td><td>${lcText(m.by_name)}</td><td>${m.void_at ? `<span class="muted">${lcBack(m.void_why)}</span>` : lcCheck(m)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No stamp yet today.</div>'}
      <div class="card-b muted">Each receipt number is compared with the till’s orders during the day.</div></div>
    ${o.rewards.length ? `<div class="card"><div class="card-h"><h2>Rewards given today</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Time</th><th>Customer</th><th>Reward</th><th>Given by</th></tr></thead><tbody>
      ${o.rewards.map((r) => `<tr><td class="nowrap" data-noi18n>${fmtTime(r.at)}</td><td>${lcText(r.name)}<div class="muted">${lcPhone(r.phone)}</div></td><td>${lcText(lcL(r, 'reward'))}</td><td>${lcText(r.by_name)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
  const panel = () => {
    if (asked) return `<div class="card" id="lc-card"><form class="card-b stack" data-open><h2 tabindex="-1">This number has no loyalty card</h2>
      <div><span>Mobile number</span>: <b dir="ltr" data-noi18n>${esc(asked)}</b></div>
      ${o.active ? `<label class="f">First name (optional)<input class="input" name="name" maxlength="60" autocomplete="off" dir="auto"></label>
        <label class="f">Language of the card<select class="input" name="lang"><option value="ar">Arabic</option><option value="en">English</option></select></label>
        <div class="muted">Ask the customer first. The number is kept encrypted, and the customer can delete the card at any time.</div>
        <div class="row"><button class="btn primary">Open a card for this customer</button></div>` : '<div class="muted">The loyalty card is switched off, so no new card can be opened.</div>'}</form></div>`;
    if (!card) return '';
    const c = card;
    return `<div class="card" id="lc-card"><div class="card-h"><h2 tabindex="-1">${c.name ? `<span dir="auto" data-noi18n>${esc(c.name)}</span>` : 'Loyalty card'}</h2><span class="muted">${lcPhone(c.phone)}</span></div><div class="card-b stack">
      ${c.unproven ? '<div class="note warn">This card was opened without a cashier, and its number is not confirmed yet. Ask the customer to show the card. If they never opened one, press “Replace a lost card”.</div>' : ''}
      ${lcStamps(c.stamps, c.need)}<div><span>Stamps</span>: <b dir="ltr" data-noi18n>${c.stamps} / ${c.need}</b></div>
      ${c.rewards.map((r) => `<div class="note ok lc-ready"><div class="grow"><b>A reward is ready</b><div>${lcText(lcL(r, 'reward'))}</div><div class="muted"><span>Valid until</span> <span data-noi18n>${fmtDate(r.ends_on)}</span></div></div><button class="btn primary" data-use="${r.id}">Give the reward</button></div>`).join('')}
      ${!o.active ? '<div class="note">The loyalty card is switched off: no new stamps. Rewards that are ready can still be given.</div>' : c.day_full ? '<div class="note">This card already has all its stamps for today.</div>'
    : '<form class="row lc-give" data-give><label class="f grow">Number on the receipt<input class="input" name="receipt" maxlength="40" autocomplete="off" autocapitalize="characters" dir="ltr" required></label><button class="btn primary">Give a stamp</button></form>'}
      ${c.undo.map((u) => `<div class="row"><span class="grow muted">${u.kind === 'stamp' ? `<span>Stamp given for receipt</span> <span dir="ltr" data-noi18n>${esc(u.receipt || '')}</span>` : `<span>Reward given</span>: ${lcText(lcL(u, 'reward'))}`} · <span data-noi18n>${fmtTime(u.at)}</span></span><button class="btn sm" data-undo="${u.kind}" data-id="${u.id}">Take back</button></div>`).join('')}
      <div class="row lc-more"><button class="btn sm" data-link>Show the card to the customer</button><button class="btn sm" data-fresh>Replace a lost card</button></div></div></div>`;
  };
  const draw = (focus = true) => {
    const was = main.querySelector('[data-give] input'), kept = was && card && on === card.id ? was.value : '';      // the number being typed stays
    on = card?.id ?? 0;
    main.querySelector('#lc-main').innerHTML = `${!o.keys ? '<div class="note warn">The keys that protect customer numbers are not on the server yet. The administrator adds them.</div>' : ''}
      ${o.active ? `<div class="note"><b dir="auto" data-noi18n>${esc(lcL(o.program, 'name'))}</b> · <span>Stamps for one reward</span>: <span data-noi18n>${o.program.need}</span> · <span>Reward</span>: ${lcText(lcL(o.program, 'reward'))}${o.program.min_h ? ` · <span>Smallest order</span>: <span data-noi18n>${sar(o.program.min_h)}</span> <span>SAR</span>` : ''} · <span>Most stamps a day</span>: <span data-noi18n>${o.program.day_max}</span></div>` : '<div class="note">The loyalty card is switched off. Rewards that are ready can still be given.</div>'}
      <div class="card"><form class="card-b row lc-find" id="lc-find" data-find><label class="f grow">Mobile number or card code<input class="input" name="v" inputmode="text" autocomplete="off" dir="ltr" maxlength="30" placeholder="05XXXXXXXX" required></label><button class="btn primary">Find</button><button class="btn" type="button" data-scan>Scan the card</button></form></div>
      ${panel()}${o.active || o.marks.length || o.rewards.length ? list() : ''}`;
    const box = main.querySelector('[data-give] input'); if (box && kept) box.value = kept;
    const h = focus && main.querySelector('#lc-card h2'); if (h) h.focus();
  };
  const show = (r) => { card = r.card; asked = ''; draw(); };
  // the lists below are read again; what is on the screen stays
  const again = async (r, text) => { Object.assign(o, await GET('/api/stamps/branch')); show(r); toast(text); };
  const find = async (v, what = lcLook(v)) => {
    const r = await api('POST', '/api/stamps/branch/find', what);
    if (r.card) show(r); else { card = null; asked = v.trim(); draw(); }
  };
  const qr = async (r, note) => { if (r.card) { card = r.card; asked = ''; } await lcQr(r.qr, note); draw(); };
  main.innerHTML = top + '<div class="stack" id="lc-main"></div>';
  draw(false);
  main.onsubmit = (e) => {
    const f = e.target; e.preventDefault();
    const b = f.querySelector('button.primary');
    if (f.dataset.find !== undefined) busy(b, () => find(f.elements.v.value));
    if (f.dataset.open !== undefined) busy(b, async () => {
      const r = await api('POST', '/api/stamps/branch/open', { phone: asked, name: f.elements.name.value, lang: f.elements.lang.value }); toast('Card opened'); await qr(r, 'The customer scans this with the phone’s camera and keeps the page. The card is open already, so you can give the first stamp now.');
    });
    if (f.dataset.give !== undefined) busy(b, async () => { const r = await api('POST', `/api/stamps/branch/cards/${card.id}/stamp`, { code: card.code, receipt: f.elements.receipt.value }); f.elements.receipt.value = ''; await again(r, r.full ? 'The card is full: a reward is ready' : 'Stamp given'); });
  };
  main.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.scan !== undefined) return void openScanner().then((v) => { if (v) busy(b, () => find(v, { code: v })); });
    if (b.dataset.poster !== undefined) return void busy(b, async () => lcPoster(await GET('/api/stamps/branch/poster')));
    if (b.dataset.use) {
      const r = card.rewards.find((x) => String(x.id) === b.dataset.use);
      return void dialog({ title: 'Give the reward?', ok: 'Give the reward', body: `${lcWho(card)}<p><b dir="auto" data-noi18n>${esc(lcL(r, 'reward'))}</b></p><p>Enter it on the till the way you enter a free item, then press the button. The reward can be used once.</p>`,
        onOk: async () => { const x = await api('POST', `/api/stamps/branch/rewards/${r.id}/use`, { code: card.code }); await again(x, 'Reward given'); } });
    }
    if (b.dataset.undo) return void busy(b, async () => again(await api('POST', '/api/stamps/branch/undo', { kind: b.dataset.undo, id: b.dataset.id }), 'Taken back'));
    if (b.dataset.link !== undefined) return void busy(b, async () => qr(await api('POST', `/api/stamps/branch/cards/${card.id}/link`, { code: card.code }), 'The customer scans this with the phone’s camera and keeps the page. Show it only to the owner of the card.'));
    if (b.dataset.fresh !== undefined) return void dialog({ title: 'Replace this card?', ok: 'Replace the card', okClass: 'danger', body: `${lcWho(card)}<p>The customer gets a new card with the same stamps and rewards. The old page, its code and its wallet card stop working.</p><p>Do this only when the customer in front of you owns this mobile number.</p>`,
      onOk: async () => { const r = await api('POST', `/api/stamps/branch/cards/${card.id}/link`, { fresh: true, code: card.code }); setTimeout(() => qr(r, 'The customer scans this with the phone’s camera and keeps the page. The old card no longer works.'), 0); } });
  };
}
const lcQr = (qr, note) => dialog({ title: 'The customer’s card', ok: '', cancel: 'Close', body: `<div class="lc-qr"><img src="${esc(qr)}" alt="" width="240" height="240"><p>${note}</p></div>` });

const lcArStamps = (n) => (n === 2 ? 'كل ختمين' : n <= 10 ? `كل <b>${n}</b> أختام` : `كل <b>${n}</b> ختمًا`);
/** The sheet for the counter: the QR code that opens a card. It prints alone, in both languages. */
function lcPoster(p) {
  const min = p.min_h ? sar(p.min_h).replace(/\.00$/, '') : '';
  return dialog({ title: 'Counter sheet', ok: 'Print', cancel: 'Close', wide: true, onOk: () => { window.print(); return false; }, body: `<div class="lc-poster" data-noi18n>
    <div lang="ar" dir="rtl"><h2>${esc(p.name_ar)}</h2><p>${lcArStamps(p.need)} تعطيك: <b>${esc(p.reward_ar)}</b></p></div>
    <img src="${esc(p.qr)}" alt="" width="260" height="260">
    <div lang="ar" dir="rtl"><p><b>امسح الرمز بكاميرا جوالك وافتح بطاقتك</b></p>${min ? `<p>كل طلب من ${min} ريال فأكثر يعطيك ختمًا</p>` : ''}</div>
    <div lang="en" dir="ltr"><h2>${esc(p.name_en)}</h2><p><b>${p.need}</b> stamps bring you: <b>${esc(p.reward_en)}</b></p><p>Scan the code with your phone’s camera and open your card</p>${min ? `<p>Every order of ${min} riyals or more gives a stamp</p>` : ''}</div>
    ${p.branch_name ? `<small>${esc(p.branch_name)}</small>` : ''}</div>` });
}

// ───────────────────────── marketing and the administrator ─────────────────────────
async function lcOffice(main, q) {
  const days = ['7', '30', '90'].includes(q.days) ? q.days : '30';
  const o = await GET(`/api/stamps?days=${days}`), p = o.program;
  const tab = LC_TABS.some(([k]) => k === q.tab) ? q.tab : p ? 'results' : 'rules';
  const state = !p ? '' : `<button class="btn ${p.active ? '' : 'primary'}" data-switch="${p.active ? '' : '1'}">${p.active ? 'Switch off' : 'Switch on'}</button>`;
  const top = head('Loyalty Cards', 'The stamp card of customers who do not use the Spicy Meal app.', `${p?.active ? '<button class="btn" data-poster>Counter sheet</button>' : ''}${state}`);
  const tabs = `<div class="seg no-print">${LC_TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/loyalty-cards?${qs({ tab: k })}">${l}</a>`).join('')}</div>`;
  const notes = `${!o.keys ? '<div class="note warn">The keys that protect customer numbers are not on the server yet. The administrator adds them.</div>' : ''}
    ${!p ? '<div class="note">Set the rules of the card first. Nothing reaches a customer until you switch it on.</div>' : !p.active ? '<div class="note">The loyalty card is switched off: no new cards and no new stamps. Rewards that are ready can still be used.</div>' : ''}`;
  main.innerHTML = top + `<div class="stack">${tabs}${notes}<div id="lc-body" class="stack">${tab === 'rules' ? lcRules(o) : tab === 'cards' ? lcSearch() : lcResults(o, days)}</div></div>`;
  const sw = main.querySelector('[data-switch]');
  if (sw) sw.onclick = () => dialog(sw.dataset.switch ? { title: 'Switch on the loyalty card?', ok: 'Switch on', body: `<p>Customers can open a card from now on, and every branch can give stamps.</p>${lcTerms(p)}`, onOk: async () => { await api('POST', '/api/stamps/switch', { on: true }); toast('Switched on'); await reloadKeeping(); } }
    : { title: 'Switch off the loyalty card?', ok: 'Switch off', okClass: 'danger', cancel: 'Keep', body: '<p>No new cards and no new stamps. Customers keep their stamps, and rewards that are ready stay valid until their day.</p>', onOk: async () => { await api('POST', '/api/stamps/switch', { on: false }); toast('Switched off'); await reloadKeeping(); } });
  const ps = main.querySelector('[data-poster]');
  if (ps) ps.onclick = () => dialog({ title: 'Counter sheet', ok: 'Show the sheet', body: `<label class="f">For which branch?<select class="input" name="branch"><option value="">Every branch</option>${o.codes.map((b) => `<option value="${esc(b.code)}" data-noi18n>${esc(b.name)}</option>`).join('')}</select></label><p class="muted">With a branch, the results also show which branch the new cards came from.</p>`,
    onOk: async (f) => { const x = await GET(`/api/stamps/poster?${qs({ branch: f.elements.branch.value })}`); setTimeout(() => lcPoster(x), 0); } });
  if (tab === 'rules') lcRulesWire(main, o); else if (tab === 'cards') lcSearchWire(main);
}
const lcTerms = (p) => `<ul><li><span>Reward</span>: ${lcText(lcL(p, 'reward'))}</li><li><span>Stamps for one reward</span>: <span data-noi18n>${p.need}</span></li><li><span>Smallest order</span>: <span data-noi18n>${sar(p.min_h)}</span> <span>SAR</span></li><li><span>Most stamps a day</span>: <span data-noi18n>${p.day_max}</span></li><li><span>Days to use a reward</span>: <span data-noi18n>${p.valid_days}</span></li></ul>`;

function lcResults(o, days) {
  const t = o.totals, tile = (v, l, hot) => `<div class="card tile ${hot ? 'hot' : ''}"><div class="v">${v}</div><div class="l">${l}</div></div>`, stamps = t.stamps || 0;
  const table = (title, first, rows, cards) => `<div class="card"><div class="card-h"><h2>${title}</h2></div>${rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>${first}</th>${cards ? '<th class="num">New cards</th>' : ''}<th class="num">Stamps given by hand</th>${cards ? '<th class="num">Stamps from the till</th>' : ''}<th class="num">Not in the till</th><th class="num">Order too small</th><th class="num">Taken back by the branch</th><th class="num">Rewards given</th><th class="num">Cost SAR</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${r.name ? lcText(r.name) : '<span class="muted">No branch</span>'}</td>${cards ? `<td class="num">${lcNum(r.cards)}</td>` : ''}<td class="num">${lcNum(r.branch)}</td>${cards ? `<td class="num">${lcNum(r.till)}</td>` : ''}<td class="num">${r.missing ? `<b class="neg">${lcNum(r.missing)}</b>` : lcNum(0)}</td><td class="num">${r.small ? `<b class="neg">${lcNum(r.small)}</b>` : lcNum(0)}</td><td class="num">${lcNum(r.undone)}</td><td class="num">${lcNum(r.rewards)}</td><td class="num" data-noi18n>${sar(r.cost_h)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nothing in this period.</div>'}</div>`;
  return `<div class="row no-print"><div class="seg">${[['7', '7 days'], ['30', '30 days'], ['90', '90 days']].map(([d, l]) => `<a class="${days === d ? 'on' : ''}" href="#/loyalty-cards?tab=results&days=${d}">${l}</a>`).join('')}</div></div>
    <div class="tiles">${tile(lcNum(t.cards), 'Cards now')}${tile(lcNum(t.new_cards), 'New cards')}${tile(lcNum(stamps), 'Stamps given')}${tile(lcNum(t.rewards), 'Rewards given')}${tile(`<span data-noi18n>${sar(t.cost_h)}</span>`, 'Cost of the rewards, SAR')}${tile(lcNum(t.waiting), 'Rewards waiting now')}</div>
    <div class="card"><div class="card-h"><h2>Stamps to look at</h2></div>${o.doubt.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th>Branch</th><th>Given by</th><th>Receipt number</th><th>Why</th><th>Customer</th><th class="no-print"></th></tr></thead><tbody>
      ${o.doubt.map((m) => `<tr><td class="nowrap" data-noi18n>${fmtDate(m.biz_date)}</td><td>${lcText(m.branch_name)}</td><td>${lcText(m.by_name)}</td><td dir="ltr" data-noi18n>${esc(m.receipt || '')}</td><td>${lcCheck(m)}${m.total_h != null ? `<div class="muted"><span data-noi18n>${sar(m.total_h)}</span> <span>SAR</span></div>` : ''}</td><td>${lcText(m.name)}<div class="muted">${lcPhone(m.phone)}</div></td><td class="num no-print"><a class="btn sm" href="#/loyalty-cards/${m.card_id}">Open the card</a></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Every receipt checked so far is right.</div>'}
      ${t.to_check > o.shown ? `<div class="card-b muted"><span>Only the newest are listed</span>: <span data-noi18n>${o.shown} / ${t.to_check}</span></div>` : ''}
      <div class="card-b muted">A receipt number typed at a branch is compared with the till’s orders of that branch and day. One wrong number is a typing mistake; many from the same person are worth a question.</div></div>
    ${table('By branch', 'Branch', o.branches, true)}${table('By person', 'Person', o.people, false)}`;
}

function lcRules(o) {
  const p = o.program || o.defaults, num = (name, label, v, lo, hi, hint = '') => `<label class="f">${label}<input class="input" type="number" name="${name}" min="${lo}" max="${hi}" step="1" value="${v}" required>${hint ? `<span class="muted">${hint}</span>` : ''}</label>`;
  const txt = (name, label, max, dir) => `<label class="f">${label}<input class="input" name="${name}" maxlength="${max}" dir="${dir}" value="${esc(p[name])}" required></label>`, money = (name, label, v, hint) => `<label class="f">${label}<input class="input" name="${name}" inputmode="decimal" dir="ltr" value="${(v / 100).toFixed(2)}" required><span class="muted">${hint}</span></label>`;
  const wallet = (on, name) => `<div class="row"><span class="grow">${name}</span><span class="badge ${on ? 'b-DONE' : ''}">${on ? 'Ready' : 'Not set up'}</span></div>`;
  return `<form class="card" id="lc-rules"><div class="card-h"><h2>Rules of the card</h2></div><div class="card-b stack"><div class="form-grid lc-grid">
      ${txt('name_ar', 'Name in Arabic', 40, 'rtl')}${txt('name_en', 'Name in English', 40, 'ltr')}${txt('reward_ar', 'Reward in Arabic', 80, 'rtl')}${txt('reward_en', 'Reward in English', 80, 'ltr')}
      ${num('need', 'Stamps for one reward', p.need, 2, 30)}${money('min', 'Smallest order, SAR', p.min_h, 'VAT included. 0 means every order.')}${num('day_max', 'Most stamps a day on one card', p.day_max, 1, 10)}
      ${num('valid_days', 'Days to use a reward', p.valid_days, 1, 730)}${money('cost', 'Cost of one reward, SAR', p.cost_h, 'What it costs the company. Used in the results only.')}</div>
      <label class="chk"><input type="checkbox" name="auto_on" ${p.auto_on ? 'checked' : ''}> <span>Give stamps from till orders by themselves</span></label>
      <div class="muted">When the cashier types the customer’s number on the till, the order gives a stamp after the ERP has read it, usually by the next morning. It starts for a card once one stamped receipt carried the same number, so nobody collects stamps on another person’s number.</div>
      ${o.program ? '<div class="muted">A change counts for every card at once. Rewards that are ready keep the words and the day they had.</div>' : ''}
      <div class="row"><button class="btn primary">Save the rules</button></div></div></form>
    <div class="card"><div class="card-h"><h2>Phone wallets</h2></div><div class="card-b stack">${wallet(o.wallet.apple, 'Apple Wallet')}${wallet(o.wallet.google, 'Google Wallet')}
      <div class="muted">Without them the customer still has the card as a page on the phone. Apple Wallet needs the company’s Apple developer account and Google Wallet a free Google issuer account. Their keys go on the server, and the button then appears on the card.</div></div></div>`;
}
function lcRulesWire(main, o) {
  const f = main.querySelector('#lc-rules'), v = (k) => f.elements[k].value, guard = guardForms(f);
  f.onsubmit = (e) => {
    e.preventDefault();
    const save = async () => { await api('PUT', '/api/stamps/program', { ...Object.fromEntries(['name_ar', 'name_en', 'reward_ar', 'reward_en', 'need', 'min', 'day_max', 'valid_days', 'cost'].map((k) => [k, v(k)])), auto_on: f.elements.auto_on.checked }); guard.saved(f); toast('Saved'); router(); };
    if (o.program && o.totals.cards && Number(v('need')) > o.program.need) return void dialog({ title: 'More stamps for the same reward?', ok: 'Save the rules', body: `<p><span>Stamps for one reward</span>: <b data-noi18n>${o.program.need} → ${esc(v('need'))}</b></p><p>Customers who already collect will need more stamps than they were told. Tell the branches before you save.</p>`, onOk: save });
    busy(f.querySelector('button.primary'), save);
  };
}

function lcSearch() {
  return `<div class="card"><form class="card-b row lc-find" id="lc-search"><label class="f grow">Mobile number or card code<input class="input" name="v" autocomplete="off" dir="ltr" maxlength="30" placeholder="05XXXXXXXX" required></label><button class="btn primary">Find</button></form></div>
    <div id="lc-none" role="status"></div>`;
}
function lcSearchWire(main) {
  const f = main.querySelector('#lc-search');
  f.elements.v.focus();
  f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector('button'), async () => {
    const r = await api('POST', '/api/stamps/search', lcLook(f.elements.v.value));
    if (r.card) { location.hash = `#/loyalty-cards/${r.card.id}`; return; }
    main.querySelector('#lc-none').innerHTML = '<div class="card"><div class="empty">This number has no loyalty card.</div></div>';
  }); };
}

/** One card: what is on it, everything that happened, and the corrections. */
async function LoyaltyCard(main, p) {
  const c = await GET(`/api/stamps/cards/${p.id}`);
  main.innerHTML = head('Loyalty card', null, '<a class="btn" data-back href="#/loyalty-cards?tab=cards">Back</a><button class="btn" data-fix>Correct the stamps</button><button class="btn danger" data-del>Delete the card</button>') + `<div class="stack">
    <div class="card"><div class="card-b stack"><div class="info-grid"><div><div class="k">Customer</div><div>${lcText(c.name)}</div></div><div><div class="k">Mobile number</div><div>${lcPhone(c.phone)}</div></div><div><div class="k">Card code</div><div><span dir="ltr" data-noi18n>${esc(c.code)}</span></div></div>
      <div><div class="k">Opened</div><div><span data-noi18n>${fmtTime(c.since)}</span>${c.joined_branch ? ` · ${lcText(c.joined_branch)}` : ''}</div></div><div><div class="k">Stamps from the till</div><div>${c.confirmed ? 'The number is confirmed' : 'After the first stamped receipt with this number'}</div></div></div>
      ${lcStamps(c.stamps, c.need)}<div><span>Stamps</span>: <b dir="ltr" data-noi18n>${c.stamps} / ${c.need}</b></div>
      ${c.owes ? `<div class="note warn"><span>Stamps were taken back after their reward was used. The next stamps make up for them first</span>: <b data-noi18n>${c.owes}</b></div>` : ''}</div></div>
    <div class="card"><div class="card-h"><h2>Rewards</h2></div>${c.rewards.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Reward</th><th>Ready since</th><th>Valid until</th><th>Status</th><th>Given by</th></tr></thead><tbody>${c.rewards.map((r) => `<tr><td>${lcText(lcL(r, 'reward'))}</td><td class="nowrap" data-noi18n>${fmtTime(r.ready_at)}</td><td class="nowrap" data-noi18n>${fmtDate(r.ends_on)}</td>
      <td><span class="badge ${LC_REWARD[r.state][1]}">${LC_REWARD[r.state][0]}</span></td><td>${r.used_at ? `${lcText(r.by_name)}<div class="muted"><span data-noi18n>${fmtTime(r.used_at)}</span> · ${lcText(r.branch_name)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No reward yet.</div>'}</div>
    <div class="card"><div class="card-h"><h2>Stamps</h2></div>${c.marks.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th class="num">Stamps</th><th>How</th><th>Branch</th><th>Person</th><th>Check</th><th class="no-print"></th></tr></thead><tbody>${c.marks.map((m) => `<tr><td class="nowrap" data-noi18n>${fmtDate(m.biz_date)}</td>
      <td class="num" data-noi18n dir="ltr">${m.void_at ? `<s>${m.n > 0 ? '+' : ''}${m.n}</s>` : `${m.n > 0 ? '+' : ''}${m.n}`}</td><td>${LC_KIND[m.kind]}${m.receipt ? `<div class="muted"><span>Receipt number</span>: <span dir="ltr" data-noi18n>${esc(m.receipt)}</span></div>` : ''}${m.note ? `<div>${lcText(m.note)}</div>` : ''}</td>
      <td>${lcText(m.branch_name)}</td><td>${lcText(m.by_name)}</td><td>${m.void_at ? `<span class="badge">Taken back</span><div class="muted">${lcBack(m.void_why)}${m.void_by_name && !LC_BACK[m.void_why] ? ` · ${lcText(m.void_by_name)}` : ''}</div>` : m.kind === 'BRANCH' ? lcCheck(m) : ''}</td>
      <td class="num no-print">${m.void_at || m.kind === 'CORRECTION' ? '' : `<button class="btn sm" data-void="${m.id}">Take back</button>`}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No stamp yet.</div>'}</div></div>`;
  main.querySelector('[data-fix]').onclick = () => dialog({ title: 'Correct the stamps', ok: 'Save', body: `<div class="stack">${lcWho(c)}<label class="f">Add or take back<select class="input" name="way"><option value="1">Add stamps</option><option value="-1">Take stamps back</option></select></label><label class="f">How many?<input class="input" type="number" name="n" min="1" max="30" step="1" value="1" required></label><label class="f">Why?<input class="input" name="note" maxlength="200" dir="auto" required></label><p class="muted">Stamps taken back come off the card first. If there are too few, a reward that is not used yet goes too.</p></div>`,
    onOk: async (f) => { await api('POST', `/api/stamps/cards/${c.id}/correct`, { n: Number(f.elements.way.value) * Number(f.elements.n.value), note: f.elements.note.value }); toast('Saved'); router(); } });
  main.querySelector('[data-del]').onclick = () => dialog({ title: 'Delete this loyalty card?', ok: 'Delete the card', okClass: 'danger', cancel: 'Keep', body: `${lcWho(c)}<p>The customer’s name and number are erased, and the stamps and rewards are lost. This cannot be undone. The results keep their figures.</p>`, onOk: async () => { await api('DELETE', `/api/stamps/cards/${c.id}`); toast('Card deleted'); location.hash = '#/loyalty-cards?tab=cards'; } });
  main.querySelectorAll('[data-void]').forEach((b) => { const m = c.marks.find((x) => String(x.id) === b.dataset.void); b.onclick = () => dialog({ title: 'Take this stamp back?', ok: 'Take back', okClass: 'danger', cancel: 'Keep', body: `${lcWho(c)}<p><span data-noi18n>${fmtDate(m.biz_date)}</span>${m.receipt ? ` · <span>Receipt number</span>: <span dir="ltr" data-noi18n>${esc(m.receipt)}</span>` : ''}</p><label class="f">Why?<input class="input" name="note" maxlength="200" dir="auto" required></label><p class="muted">If it completed a reward that is not used yet, the reward goes too.</p>`, onOk: async (f) => { await api('POST', `/api/stamps/marks/${b.dataset.void}/void`, { note: f.elements.note.value }); toast('Taken back'); router(); } }); });
}
