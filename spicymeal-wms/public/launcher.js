'use strict';
/* SpicyMeal ERP — the applications, the launcher and the navigation that hangs from the top bar.

   There is no side bar anywhere. Getting around works in three steps:
     1. the launcher (#/panel), the first screen after signing in: a stage with the logo and a welcome
        line, a search box, the person's favourites and recent screens on a dock, and one tile per
        application they may open. Every application has a tone (TONE below): the colour of its jewel,
        of the light on its tile and of its mark in the menus;
     2. the bar at the top of every screen: the logo (back to the launcher), the application you are
        in (a menu to change to another), where you are, search, notifications, language, your account;
     3. the row under the bar: the screens of the application as tabs. What does not fit goes under
        "More"; a long application (Finance) has sections, changed from a menu at the start of the row.

   Which screens a person has is decided by their role in app.js (NAV) and enforced by the server.
   APPS below only sorts those screens into applications: a person sees an application when it holds
   at least one screen of theirs, and nothing is shown that their role cannot open. The administrator
   can also hide a whole application from everyone else (Administration → Applications). */

const deck = { last: null, ink: null, portal: null };
const deckCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Every screen belongs to one application. `sections` only where an application is long. */
const APPS = [
  { id: 'day', name: 'My Day', icon: 'home', desc: 'Your overview, messages, email, calendar and signatures.', screens: ['home', 'inbox', 'mail', 'calendar', 'sign'] },
  { id: 'social', name: 'Customer Inbox', icon: 'chat', desc: 'Customers’ chats, comments and reviews, answered in one place.', screens: ['social'] },
  { id: 'orders', name: 'Orders & Delivery', icon: 'truck', desc: 'Branch orders, picking, drivers and receiving.', screens: ['order', 'orders', 'receiving', 'phone-orders', 'picking', 'drivers', 'tasks'] },
  { id: 'inventory', name: 'Inventory', icon: 'box', desc: 'Stock on hand, counts, expiry dates and losses.', screens: ['inventory', 'stock', 'count', 'expiry', 'adjust', 'direct-sales', 'losses', 'branch-stock', 'report', 'summary', 'stock-value', 'costs', 'food-cost'] },
  { id: 'purchasing', name: 'Purchasing', icon: 'file', desc: 'Purchase orders, supplier receiving and invoices.', screens: ['po', 'quotes', 'item-suppliers', 'supplier', 'invoices', 'statement-check'] },
  { id: 'production', name: 'Production', icon: 'cut', desc: 'The factory plan, batches, recipes and yield.', screens: ['plan', 'production', 'recipes', 'yield', 'yield-check'] },
  { id: 'finance', name: 'Finance & Accounting', icon: 'report', desc: 'Statements, journals, VAT and month-end.', sections: [
    ['Statements', ['books', 'balance-sheet', 'profit-loss', 'cash-flow', 'trial-balance', 'branch-results', 'profit-plan', 'parties', 'gl-journal']],
    ['Bookkeeping', ['journals', 'petty', 'receivables', 'selling-prices', 'fixed-assets', 'vat', 'lazywait', 'locate', 'money-received', 'cash', 'bank-book', 'books-check', 'chart', 'gl-mappings']],
    ['Closing', ['periods']],
  ] },
  // `pages`: the sections are two pages switched at the start of the one row of tabs, instead of a section menu (Ahmed, 29 Dec 2026)
  { id: 'payments', name: 'Payments', icon: 'money', desc: 'Payment requests, approvals, the bank and budgets.', pages: true, sections: [
    ['Payments', ['requests', 'supplier-accounts', 'opening-balances', 'payables', 'recurring', 'due-payments', 'change-requests']],
    ['Bank & budgets', ['bank', 'pay-dashboard', 'pay-reports', 'cost-centers', 'budgets', 'expense-categories']],
  ] },
  { id: 'maintenance', name: 'Maintenance', icon: 'tool', desc: 'Jobs, schedules, vehicles and equipment.', screens: ['maintenance', 'jobs', 'schedules', 'documents', 'assets', 'technicians', 'maint-costs', 'maint-bills'] },
  { id: 'complaints', name: 'Complaints', icon: 'chat', desc: 'What customers complained about in your branch, and what is being done.', screens: ['complaints'] },
  { id: 'pos', name: 'Branch POS', icon: 'money', desc: 'The test POS on branch iPads: sales, shifts and tills.', screens: ['pos'] },
  { id: 'reports', name: 'Reports', icon: 'grid', desc: 'The company dashboard, the branch scorecard and the reports sent by email.', screens: ['dashboard', 'scorecard', 'report-mail'] },
  { id: 'calls', name: 'Call Centre', icon: 'phone', desc: 'Who is calling, orders taken on the phone, and missed calls to ring back.', screens: ['calls'] },
  { id: 'checklists', name: 'Branch Checklists', icon: 'check', desc: 'Opening, closing and cleaning checklists of each branch, with photos.', screens: ['checklists'] },
  { id: 'handbook', name: 'Staff Handbook', icon: 'file', desc: 'The company’s rules and ways of working, and answers from them.', screens: ['handbook'] },
  { id: 'loyalty', name: 'Loyalty Cards', icon: 'star', desc: 'The stamp card of customers who do not use the app: stamps, rewards and results.', screens: ['loyalty-cards'] },
  { id: 'ai', name: 'AI', icon: 'star', desc: 'The daily business brief and Ask the ERP, written by Claude, and the AI settings.', screens: ['brief', 'ask', 'ai'] },
  { id: 'me', name: 'Me', icon: 'user', desc: 'Clock in and out, your attendance, leave, payslips and requests.', screens: ['me/clock', 'me/attendance', 'me/leave', 'me/swaps', 'me/payslips', 'me/requests'] },
  { id: 'hr', name: 'HR', icon: 'users', desc: 'Employees, attendance, leave, payroll and end of service.', screens: HR_SCREENS },
  { id: 'gr', name: 'Government Relations', icon: 'file', desc: 'Iqamas, licences and vehicle papers that expire, GR tasks and government fees.', screens: GR_SCREENS },
  { id: 'staff', name: 'Staff Scheduling', icon: 'cal', desc: 'The staff list and the schedules of each branch.', screens: ['staff', 'staff/schedules'] },
  { id: 'spicy', name: 'Spicy Meal App', icon: 'phone', desc: 'The customer ordering app: orders, menu, branches, sales and promotions.', screens: ['sma', 'sma-orders', 'sma-menu', 'sma-pos', 'sma-branches', 'sma-reports', 'sma-coupons', 'sma-comps', 'sma-banners', 'sma-push', 'sma-loyalty', 'sma-staff', 'sma-health', 'sma-settings', 'sma-payment', 'sma-messages', 'sma-legal'] },
  { id: 'admin', name: 'Administration', icon: 'gear', desc: 'Users, branches, items and settings.', screens: ['users', 'teams', 'whatsapp', 'applications', 'branches', 'items', 'settings', 'audit'] },
];

// ── applications the administrator has hidden (state.me.hidden_apps, from src/appvis.js) ──
const appKeys = (a) => (a.sections || [[null, a.screens]]).flatMap(([, l]) => l);
/** The application of a screen; a screen that is in none goes by its own address. */
const appIdOf = (href) => APPS.find((a) => appKeys(a).includes(href.slice(2)))?.id || href.slice(2);
const isAppHidden = (me, href) => (me.hidden_apps || []).includes(appIdOf(href));
/** Administrators keep every application, so they can go on working on a hidden one. */
const appHidden = (me, href) => me.role !== 'ADMIN' && isAppHidden(me, href);
/** Is this address (typed, a favourite, a link in a message) a screen of a hidden application, or a page inside
    one? Only the person's own menu entries count: a record they reach from another application still opens. */
function hiddenPath(me, path, page, table) {
  if (me.role === 'ADMIN' || !(me.hidden_apps || []).length) return false;
  const nav = navAll(me).map((n) => n[0]), own = nav.filter((h) => appHidden(me, h));
  if (own.some((h) => table[h.slice(2)] === page)) return true;
  const best = nav.filter((h) => `#/${path}`.startsWith(h + '/')).sort((a, b) => b.length - a.length)[0];
  // a customer's statement belongs to Customer Invoices, not to Customers & Campaigns
  return !!best && own.includes(best) && !/^customers\/\d+$/.test(path);
}

/** Administration → Applications: which applications the others see. */
async function AdminApps(main) {
  const people = Object.keys(NAV).filter((r) => r !== 'ADMIN' && r !== 'SCREEN' && r !== 'GENERAL_MANAGER');
  const uses = new Map(); // application → the roles that have at least one of its screens
  for (const role of people) for (const warehouse_code of role === 'WAREHOUSE_MANAGER' ? ['WH', 'FAC'] : [null]) {
    for (const [h] of navAll({ role, warehouse_code, staff_id: 1, team_size: 0 })) { const id = appIdOf(h); if (!uses.has(id)) uses.set(id, new Set()); uses.get(id).add(role); }
  }
  uses.get('pos')?.add('BRANCH'); // the till itself, in the phone app only
  const loose = new Map(['ADMIN', ...people].flatMap((r) => NAV[r]).filter(([h]) => appIdOf(h) === h.slice(2) && !APPS.some((a) => a.id === appIdOf(h))).map(([h, l, i]) => [h.slice(2), { id: h.slice(2), name: l, icon: i, desc: '' }]));
  const rows = [...APPS, ...loose.values()], locked = (id) => ['day', 'admin'].includes(id);
  const off = (id) => (state.me.hidden_apps || []).includes(id);
  const roles = (id) => [...(uses.get(id) || [])].map((r) => `<span>${esc(ROLE_LABEL[r])}</span>`).join('<span data-noi18n>, </span>');
  const status = (id) => (off(id) ? '<span class="badge b-SUBMITTED">Hidden</span>' : '<span class="badge b-RECEIVED">Shown</span>');
  main.innerHTML = head('Applications', 'Choose what the others see. A hidden application leaves their menus and search; administrators still see it.') + `<div class="stack">
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Application</th><th>Show it</th><th>Status</th><th>Who uses it</th></tr></thead><tbody>
    ${rows.map((a) => `<tr data-app="${esc(a.id)}"><td><div class="row" style="gap:10px;flex-wrap:nowrap"><span class="gem sm${toneOf(a.id)}" aria-hidden="true">${icon(a.icon)}</span><div><b>${esc(a.name)}</b>${a.desc ? `<div class="muted small">${esc(a.desc)}</div>` : ''}</div></div></td>
      <td>${locked(a.id) || !uses.has(a.id) ? '' : `<label class="switch"><input type="checkbox" data-nodirty data-show="${esc(a.id)}" aria-label="${esc(tr(a.name))}" ${off(a.id) ? '' : 'checked'}><span></span></label>`}</td>
      <td data-st>${locked(a.id) ? '<span class="badge">Always shown</span>' : uses.has(a.id) ? status(a.id) : '<span class="muted">—</span>'}</td>
      <td style="min-width:260px">${roles(a.id) || '<span class="muted">Only administrators</span>'}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="card-b muted">This changes what people see, not what their role is allowed to do. Nothing is deleted, and showing an application again brings it back as it was.</div></div></div>`;
  main.addEventListener('change', (e) => {
    const box = e.target, id = box.dataset.show;
    if (!id) return;
    const shown = box.checked;
    busy(box, async () => {
      try { state.me.hidden_apps = (await api('PUT', `/api/admin/apps/${id}`, { shown })).hidden; } catch (x) { box.checked = !shown; throw x; }
      $('[data-st]', box.closest('tr')).innerHTML = status(id);
      toast(shown ? 'Everyone who uses it sees it again' : 'Hidden from everyone but administrators');
    });
  });
}

/** The applications of the person signed in, each with only the screens of their role, in the order
    written above. A screen that is in no application lands in "More", so nothing can go missing. An
    application with one screen takes that screen's own name and picture. */
function appList(me) {
  const nav = navFor(me), byKey = new Map(nav.map((n) => [n[0].slice(2), n]));
  const used = new Set(), out = [];
  const add = (a, sections) => {
    const screens = sections.flatMap(([, l]) => l);
    const one = screens.length === 1 ? screens[0] : null;
    out.push({ id: a.id, name: one ? one[1] : a.name, icon: one ? one[2] : a.icon, desc: one ? '' : a.desc, single: !!one, sections, screens, pages: !!a.pages && sections.length > 1 });
  };
  for (const a of APPS) {
    const sections = (a.sections || [[null, a.screens]]).map(([g, keys]) => [g, keys.map((k) => byKey.get(k)).filter(Boolean)]).filter(([, l]) => l.length);
    if (!sections.length) continue;
    for (const [, l] of sections) for (const n of l) used.add(n[0]);
    add(a, sections);
  }
  const rest = nav.filter((n) => !used.has(n[0]));
  if (rest.length) add({ id: 'more', name: 'More', icon: 'grid', desc: 'Other screens you can open.' }, [[null, rest]]);
  return out;
}
/** The tone of each application: a class of the jewel (.gem) and of the tile. Crimson when not named. */
const TONE = { orders: 'wine', inventory: 'onyx', purchasing: 'gold', production: 'bronze', finance: 'champagne', payments: 'ruby', maintenance: 'graphite', complaints: 'ruby', reports: 'ivory', checklists: 'sand', handbook: 'champagne', loyalty: 'gold', staff: 'sand', spicy: 'wine', hr: 'bronze', gr: 'gold', pos: 'wine', me: 'ivory', admin: 'steel', more: 'ivory', social: 'ruby', calls: 'champagne' };
const toneOf = (id) => (TONE[id] ? ` t-${TONE[id]}` : '');
const appOf = (me, href) => appList(me).find((a) => a.screens.some((n) => n[0] === href));
/** The little red counts that ride on a link: messages waiting, items to reorder. */
const navCount = (h) => (h === '#/inventory' ? '<span class="badge count" data-reorder hidden></span>' : h === '#/inbox' ? '<span class="badge count" data-msgs hidden></span>' : '');

// ───────────────────────── the launcher ─────────────────────────
async function Launcher(main) {
  const me = state.me, quiet = main.hidden; // a quiet refresh builds the page out of sight: no entrance motion then
  const apps = appList(me), ar = LANG === 'ar', now = new Date();
  const hour = +now.toLocaleString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', hour12: false });
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const greg = now.toLocaleDateString(ar ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { timeZone: 'Asia/Riyadh', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const hijri = now.toLocaleDateString(ar ? 'ar-SA-u-ca-islamic-umalqura-nu-latn' : 'en-GB-u-ca-islamic-umalqura', { timeZone: 'Asia/Riyadh', day: 'numeric', month: 'long', year: 'numeric' });
  const who = [me.name === roleLabel(me) ? '' : tr(roleLabel(me)), me.branch_name || ''].filter(Boolean);
  const awards = awardCards(await awardsNow());
  const pins = pinnedScreens(), recent = recentScreens().filter((n) => !pins.some((p) => p[0] === n[0])).slice(0, 6);
  // a tile: its light and its mark lie on a layer of their own (clipped to the tile); the jewel, the words
  // and the arrow stand above it, so they can lift off the surface when the tile leans
  const card = (a, i) => `<a class="app-card${toneOf(a.id)}" href="${a.screens[0][0]}" data-app="${a.id}"${a.single ? ` data-key="${esc(a.screens[0][0].slice(2))}"` : ''} style="--i:${Math.min(i, 14)}">
      <span class="app-bg" aria-hidden="true"><i class="app-aura"></i><i class="app-mark">${icon(a.icon)}</i><i class="app-shine"></i></span>
      <span class="gem app-ic${toneOf(a.id)}" aria-hidden="true">${icon(a.icon)}</span>
      <span class="app-t"><b class="app-n">${esc(a.name)}</b><span class="app-d">${esc(a.desc)}</span></span>
      ${a.screens.map((n) => navCount(n[0])).join('')}<span class="app-f">${a.screens.every((n) => isAppHidden(me, n[0])) ? '<span class="badge b-SUBMITTED" title="Only administrators see it">Hidden</span>' : `<span class="app-c">${a.single ? '' : `${a.screens.length} screens`}</span>`}<span class="app-go" aria-hidden="true">${icon('chevR')}</span></span></a>`;
  const chip = ([h, l, ic], fav) => `<a class="lx-chip${fav ? ' fav' : ''}" href="${h}" data-key="${esc(h.slice(2))}">${icon(fav ? 'star' : ic)}<span>${esc(l)}</span></a>`;
  main.innerHTML = `<div class="lx${quiet || deckCalm() ? '' : ' lx-in'}">
      <header class="lx-hero">
        <div class="lx-copy">
          <p class="lx-eyebrow" data-noi18n>SpicyMeal ERP</p>
          <h1 class="lx-hi" data-noi18n>${esc(tr(hello))}${ar ? '،' : ','} <b>${esc(me.name)}</b></h1>
          <p class="lx-meta" data-noi18n>${[...who, greg, hijri].map((x) => `<span>${esc(x)}</span>`).join('')}</p>
          <label class="lx-search">${icon('search')}<input type="search" id="lx-q" placeholder="Search applications and screens" aria-label="Search applications and screens" autocomplete="off" spellcheck="false" enterkeyhint="go"><kbd data-noi18n aria-hidden="true">/</kbd></label>
        </div>
        <div class="lx-medal"><img class="lx-logo" src="/logo.png" alt="SpicyMeal"></div>
      </header>
      <div class="lx-body" id="lx-home">
        ${pins.length || recent.length ? `<div class="lx-dock">
          ${pins.length ? `<section class="lx-sec"><h2 class="lx-h">Favourites</h2><div class="lx-chips">${pins.map((n) => chip(n, true)).join('')}</div></section>` : ''}
          ${recent.length ? `<section class="lx-sec"><h2 class="lx-h">Recent</h2><div class="lx-chips">${recent.map((n) => chip(n, false)).join('')}</div></section>` : ''}
        </div>` : ''}
        ${awards}
        ${ffSees(me) ? `<section class="lx-sec" id="lx-ff">${ffCard(me)}</section>` : ''}
        <section class="lx-sec"><h2 class="lx-h">Applications</h2><div class="lx-grid">${apps.map(card).join('')}</div></section>
      </div>
      <div class="lx-body" id="lx-found" hidden></div>
    </div>`;
  deck.last = null;
  if (cm.last) applyCounts(cm.last);
  applyReorder();
  // the search: applications by name, and every screen of yours by its name (English or Arabic)
  const q = $('#lx-q', main), home = $('#lx-home', main), found = $('#lx-found', main);
  const has = (s, w) => s.toLowerCase().includes(w) || tr(s).toLowerCase().includes(w);
  const draw = () => {
    const w = q.value.trim().toLowerCase();
    home.hidden = !!w; found.hidden = !w;
    if (!w) { found.innerHTML = ''; return; }
    const hitApps = apps.filter((a) => has(a.name, w) || (a.desc && has(a.desc, w)));
    const hitScreens = apps.flatMap((a) => (a.single ? [] : a.screens.filter((n) => has(n[1], w)).map((n) => [n, a])));
    found.innerHTML = !hitApps.length && !hitScreens.length ? `<p class="lx-none">Nothing matches — try another word.</p>`
      : `${hitApps.length ? `<section class="lx-sec"><h2 class="lx-h">Applications</h2><div class="lx-grid">${hitApps.map(card).join('')}</div></section>` : ''}
         ${hitScreens.length ? `<section class="lx-sec"><h2 class="lx-h">Screens</h2><div class="lx-hits">${hitScreens.map(([[h, l, ic], a]) => `<a class="lx-hit" href="${h}"><span class="gem sm${toneOf(a.id)}" aria-hidden="true">${icon(ic)}</span><b>${esc(l)}</b><small>${esc(a.name)}</small><span class="app-go" aria-hidden="true">${icon('chevR')}</span></a>`).join('')}</div></section>` : ''}`;
    if (cm.last) applyCounts(cm.last);
    applyReorder();
  };
  q.addEventListener('input', draw);
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const a = $('a', found); if (a) location.hash = a.getAttribute('href'); }
    else if (e.key === 'Escape' && q.value) { e.stopPropagation(); q.value = ''; draw(); }
    else if (e.key === 'ArrowDown') { const a = $('a', found.hidden ? home : found); if (a) { e.preventDefault(); a.focus(); } }
  });
  lxDescribe(main);
  fixFirst(main);
}

// ───────────────────────── Fix First: what needs action, on top of the applications (administrator and CFO) ─────────────────────────
const FF_LEVEL = { NOW: ['Act now', 'REJECTED'], TODAY: ['Waiting for you', 'ACCEPTED'], SOON: ['Coming up', 'DRAFT'] };
const FF_TITLE = {
  TILLS: 'Tills and licences that need action now', EINVOICES: 'Invoices to companies that ZATCA has not accepted', EINVOICES_TILL: 'Tax invoices of till sales to companies that ZATCA has not accepted', ORDERS_LATE: 'Branch orders the warehouse has not accepted in time', RECURRING_LATE: 'Recurring payments past their due date',
  BILLS_LATE: 'Supplier bills past their due date', CASH_LATE: 'Branches with cash not collected for more than 3 days', TILL_DIFF: 'Till closings with cash short or over by SAR 100 or more, not reviewed yet',
  COMPLAINTS_LATE: 'Complaints past their deadline', PAPERS_ENDED: 'Documents that have expired', MY_REQUESTS_LATE: 'Requests to you past their due date', PAY_APPROVE: 'Payment requests waiting for your approval',
  PO_APPROVE: 'Purchase orders waiting for your approval', QUOTE_PRICES: 'Quotes waiting for you to approve the price', HANDBOOK: 'Handbook pages waiting for you to publish them',
  CHANGES: 'Changes to recurring payments waiting for your decision', CASH_CHANGED: 'Till closings that changed after their cash was collected',
  SALES_ALERTS: 'High sales alerts still open', LISTS_MISSED: 'Checklists missed yesterday', LISTS_PROBLEMS: 'Problems from yesterday’s checklists, with no maintenance job',
  PAPERS_SOON: 'Documents that expire within 7 days, with no GR task yet', TILLS_WATCH: 'Tills and licences to look at', BILLS_WEEK: 'Supplier bills due within 7 days', RECURRING_WEEK: 'Recurring payments due within 7 days',
};
const FF_TOP = 5;                                   // the rest opens with a press
const ff = { user: null, data: null, all: false, at: 0, old: false };  // kept while the page is open: coming back shows the last list at once
const ffSees = (me) => ['ADMIN', 'CFO'].includes(me.role);
/** A line whose application the administrator has hidden from this person is not shown to them. */
const ffOpen = (me, list) => { const open = new Set(navFor(me).map((n) => n[0])); return list.filter((l) => l.href.startsWith('#/inbox') || open.has('#/' + l.href.slice(2).split(/[/?]/)[0])); };
function ffRow(l) {
  const [label, cls] = FF_LEVEL[l.level], one = (LANG === 'ar' && l.title_ar) || l.title_en;
  const comma = LANG === 'ar' ? '، ' : ', ', word = (s, dir) => `<span data-noi18n dir="${dir}">${esc(s)}</span>`;
  // a sentence of ours has the direction of its language; a name is typed by people and finds its own
  const who = one ? word(one, one === l.title_ar ? 'rtl' : 'ltr') : l.names.map((n, i) => (l.labels[i] ? `<span>${esc(l.labels[i])}</span>${n ? ': ' : ''}` : '') + word(n, 'auto')).join(comma);
  const detail = [who + (l.more ? ` <span>and ${l.more} more</span>` : ''), l.date ? `<span>${l.level === 'SOON' ? 'First on' : 'Since'} ${fmtDate(l.date)}</span>` : '',
    l.no_amount ? `<span>${l.no_amount} without an amount yet</span>` : ''].filter(Boolean).join(' · ');
  return `<a class="lx-hit ff-l" href="${esc(l.href)}"><span class="ff-lv"><span class="badge b-${cls}">${label}</span></span>
      <span class="ff-t"><b>${FF_TITLE[l.key] || esc(l.key)}</b>
        ${detail ? `<span class="ff-d">${detail}</span>` : ''}</span>
      <span class="ff-n"><b data-noi18n>${l.n}</b>${l.amount_h ? `<span data-noi18n>SAR ${sar(l.amount_h)}</span>` : ''}</span><span class="app-go" aria-hidden="true">${icon('chevR')}</span></a>`;
}
function ffCard(me) {
  const h = '<h2 class="lx-h">Fix First</h2>';
  if (ff.user !== me.id) Object.assign(ff, { user: me.id, data: null, all: false, at: 0, old: false });
  if (!ff.data) return `${h}<div class="lx-hits"><p class="ff-none ff-wait">Looking for what needs you…</p></div>`;
  if (ff.data.error) return `${h}<div class="lx-hits"><p class="ff-none">The list could not be read. <button class="btn sm" type="button" data-ff-again>Try again</button></p></div>`;
  const lines = ffOpen(me, ff.data.lines), shown = ff.all ? lines : lines.slice(0, FF_TOP), miss = ffOpen(me, ff.data.failed);
  return `${h}<div class="lx-hits">${lines.length ? shown.map(ffRow).join('') : `<p class="ff-none">${miss.length ? 'Nothing else needs you now.' : 'Nothing needs you now.'}</p>`}
    ${miss.length ? `<p class="ff-none ff-miss"><span>Could not be checked now:</span> ${miss.map((k) => `<span>${FF_TITLE[k.key] || esc(k.key)}</span>`).join(' · ')}</p>` : ''}
    ${ff.old ? '<p class="ff-none ff-miss">Could not be refreshed just now. This is the last list. <button class="btn sm" type="button" data-ff-again>Try again</button></p>' : ''}
    ${lines.length > FF_TOP ? `<button class="ff-all" type="button" data-ff-all aria-expanded="${ff.all}">${ff.all ? 'Show only the first 5' : `Show all ${lines.length}`}</button>` : ''}</div>`;
}
async function fixFirst(main) {
  const box = $('#lx-ff', main), me = state.me;
  if (!box) return;
  const draw = () => {
    box.innerHTML = ffCard(me);
    const all = $('[data-ff-all]', box), again = $('[data-ff-again]', box);
    if (all) all.onclick = () => { ff.all = !ff.all; draw(); $('[data-ff-all]', box)?.focus(); };
    if (again) again.onclick = () => { ff.at = 0; if (ff.data.error) ff.data = null; else ff.old = false; fixFirst(main); };
  };
  draw();
  // the page redraws itself after any change in the ERP: when nobody touched it, a list read less than a minute ago stays,
  // and is read once when that minute is over, so no change is missed
  clearTimeout(ff.timer);
  if (main.hidden && ff.data && !ff.data.error && Date.now() - live.touched > 5000 && Date.now() - ff.at < 60000) {
    ff.timer = setTimeout(() => { if (box.isConnected) fixFirst(main); }, 60000 - (Date.now() - ff.at));
    return;
  }
  const seen = JSON.stringify([ff.data, ff.old]), data = await GET('/api/fix-first').catch(() => null);
  if (!box.isConnected || state.me?.id !== me.id) return;
  if (data) Object.assign(ff, { data, at: Date.now(), old: false });
  else if (!ff.data || ff.data.error) ff.data = { error: true };
  else ff.old = true;
  if (JSON.stringify([ff.data, ff.old]) !== seen) draw();
}
/** "/" puts the pointer in the launcher's search box. */
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const q = $('#lx-q');
  if (q) { e.preventDefault(); q.focus(); }
});

/** The jewel beside the title of a screen: the picture of the screen in the tone of its application.
    app.js calls this as soon as a screen is drawn (and drawn again), before it is shown. */
function pageJewel(main) {
  const h1 = main?.classList?.contains('main') ? $('.page-head h1', main) : null;
  if (!h1 || !deck.last || !state.me || $('.ph-gem', main)) return;
  const app = appOf(state.me, deck.last), cur = app?.screens.find((n) => n[0] === deck.last);
  if (!app) return;
  h1.parentElement.classList.add('ph-t');
  h1.parentElement.insertAdjacentHTML('afterbegin', `<span class="gem ph-gem${toneOf(app.id)}" aria-hidden="true">${icon(cur?.[2] || app.icon)}</span>`);
}

/** The app.js router calls this when a screen has been drawn: a page inside a screen (one order,
    one invoice) gets its own title at the end of the path in the top bar. */
function deckPortalDone() {
  deck.portal = null;
  const leaf = $('#crumb-leaf');
  if (!leaf) return;
  const t = ($('#main .page-head h1')?.textContent || '').trim();
  if (t && t !== leaf.previousElementSibling?.previousElementSibling?.textContent) { leaf.textContent = t; leaf.hidden = false; leaf.previousElementSibling.hidden = false; }
}

/** A card or chip that is one screen says what the screen is for: the first sentence of its help guide. */
async function lxDescribe(main) {
  try { await loadHelp(); } catch { return; }
  const first = (e) => hl(e.what).replace(/\*\*/g, '').split(/(?<=[.!?؟])\s/)[0];
  for (const c of $$('.app-card[data-key]', main)) {
    const e = helpFor(c.dataset.key), d = $('.app-d', c);
    if (e && d && !d.textContent) { d.dataset.noi18n = ''; d.textContent = first(e); }
  }
  for (const c of $$('.lx-chip[data-key]', main)) { const e = helpFor(c.dataset.key); if (e) c.title = first(e); }
}

// ───────────────────────── menus that drop from a button ─────────────────────────
let popOpen = null;
function popClose(refocus) {
  if (!popOpen) return;
  const { m, btn } = popOpen;
  popOpen = null;
  btn.setAttribute('aria-expanded', 'false');
  m.classList.add('out');
  m.inert = true;
  setTimeout(() => m.remove(), deckCalm() ? 0 : 130);
  if (refocus && btn.isConnected) btn.focus();
}
/** Opens `html` as a menu under `btn` (pressing the button again closes it). Arrow keys move through
    it, Escape closes it and gives the button back the pointer, a click outside closes it. */
function popMenu(btn, html, cls = '') {
  if (popOpen?.btn === btn) { popClose(); return null; }
  popClose();
  const m = document.createElement('div');
  m.className = `pop-menu ${cls}`;
  m.setAttribute('role', 'menu');
  m.innerHTML = html;
  document.body.append(m);
  const r = btn.getBoundingClientRect(), w = m.offsetWidth, rtl = document.documentElement.dir === 'rtl';
  const x = Math.max(8, Math.min(rtl ? r.right - w : r.left, innerWidth - w - 8));
  m.style.left = `${x}px`;
  m.style.top = `${r.bottom + 6}px`;
  m.style.maxHeight = `${Math.max(160, innerHeight - r.bottom - 18)}px`;
  m.style.transformOrigin = `${Math.round(r.left + r.width / 2 - x)}px top`;
  btn.setAttribute('aria-expanded', 'true');
  popOpen = { m, btn };
  const items = () => $$('a, button', m);
  ($('[aria-current]', m) || items()[0])?.focus({ preventScroll: true });
  m.addEventListener('keydown', (e) => {
    const it = items(), i = it.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); it[(i + 1) % it.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); it[(i - 1 + it.length) % it.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); it[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); it[it.length - 1]?.focus(); }
    else if (e.key === 'Tab') popClose();
  });
  m.addEventListener('click', (e) => { if (e.target.closest('a, button')) popClose(); });
  return m;
}
document.addEventListener('click', (e) => { if (popOpen && !e.target.closest('.pop-menu') && !popOpen.btn.contains(e.target)) popClose(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && popOpen) { e.stopPropagation(); popClose(true); } }, true);
window.addEventListener('hashchange', () => popClose());
window.addEventListener('resize', () => popClose());
document.addEventListener('scroll', (e) => { if (popOpen && !popOpen.m.contains(e.target)) popClose(); }, { passive: true, capture: true });

/** The menu of applications, from the name of the open one in the top bar. */
function appMenu() {
  const btn = $('#app-btn');
  popMenu(btn, `<a class="pm-all" role="menuitem" href="#/panel"><span class="gem t-onyx" aria-hidden="true">${icon('grid')}</span><span>All applications</span></a><div class="pm-sep" role="separator"></div>`
    + appList(state.me).map((a) => `<a role="menuitem" href="${a.screens[0][0]}"${a.id === btn.dataset.app ? ' class="on" aria-current="true"' : ''}><span class="gem${toneOf(a.id)}" aria-hidden="true">${icon(a.icon)}</span><span>${esc(a.name)}</span></a>`).join(''), 'app-menu');
}

// ───────────────────────── the top bar and the row of tabs ─────────────────────────
/** The left of the top bar: the open application (a menu), then the screen, then — on a page inside
    a screen — that page's own title, and the star that adds the screen to the favourites. */
function shellBar(app, cur, top, deep) {
  const b = $('#app-btn');
  b.hidden = !app;
  b.dataset.app = app ? app.id : '';
  if (app) b.innerHTML = `<span class="gem${toneOf(app.id)}" aria-hidden="true">${icon(app.icon)}</span><span class="hud-app-n">${esc(app.name)}</span><span class="hud-app-v" aria-hidden="true">${icon('chevD')}</span>`;
  const label = cur ? cur[1] : PAGE_LABEL[top] || '';
  const sep = (hid) => `<span class="crumb-s" aria-hidden="true"${hid ? ' hidden' : ''}>${icon('chevR')}</span>`;
  const here = !label || (cur && (app?.single || app?.name === label)) ? '' : deep && cur ? `<a class="crumb-a" href="${cur[0]}">${esc(label)}</a>` : `<b>${esc(label)}</b>`;
  $('#crumb').innerHTML = `${here && app ? sep() : ''}${here}${deep && cur ? `${sep(true)}<b id="crumb-leaf" hidden></b>` : ''}${cur ? pinButton(cur[0]) : ''}`;
}

/** The row under the bar: the screens of the application (of its section, when it has sections). */
function shellRail(app, cur, isOn) {
  const rail = $('#nav');
  const sec = app && cur ? app.sections.find(([, l]) => l.some((n) => n[0] === cur[0])) : null;
  const pages = !!(app?.pages && sec); // the sections as pages: press one, its tabs take the row
  const list = sec && app.screens.length > 1 ? sec[1] : [];
  const set = list.map((n) => n[0]).join(), sameSet = rail.dataset.set === set;
  rail.dataset.set = set;
  rail.hidden = !list.length;
  if (!list.length) { rail.innerHTML = ''; deck.ink = null; return; }
  const tab = ([h, l]) => `<a class="rail-t${isOn(h) ? ' on' : ''}" href="${h}"${isOn(h) ? ' aria-current="page"' : ''}><span>${esc(l)}</span>${navCount(h)}</a>`;
  const more = `<button type="button" class="rail-more" id="more-btn" aria-haspopup="menu" aria-expanded="false" hidden><span>More</span>${icon('chevD')}</button>`;
  // the pages: one button per section, the open one lit; the other opens its first screen, and the row shows its tabs
  const pageBar = pages ? `<nav class="rail-pages" aria-label="Pages of this application">${app.sections.map(([g, l]) => `<a class="rail-pg${g === sec[0] ? ' on' : ''}" href="${g === sec[0] ? cur[0] : l[0][0]}"${g === sec[0] ? ' aria-current="true"' : ''}>${esc(g)}</a>`).join('')}</nav>` : '';
  rail.innerHTML = `${pageBar}${app.sections.length > 1 && !pages ? `<button type="button" class="rail-sec" id="sec-btn" aria-haspopup="menu" aria-expanded="false" title="Sections of this application"><span>${esc(sec[0])}</span>${icon('chevD')}</button>` : ''}
    <div class="rail-tabs" id="rail-tabs"><span class="rail-ink" aria-hidden="true"></span>${list.map(tab).join('')}</div>${more}`;
  const sb = $('#sec-btn');
  if (sb) sb.onclick = () => popMenu(sb, `<div class="pm-cols">${app.sections.map(([g, l]) => `<div class="pm-col"><div class="pm-h">${esc(g)}</div>${l.map(([h, t]) => `<a role="menuitem" href="${h}"${isOn(h) ? ' class="on" aria-current="page"' : ''}>${esc(t)}</a>`).join('')}</div>`).join('')}</div>`, 'sec-menu');
  const mb = $('#more-btn');
  mb.onclick = () => popMenu(mb, (railFit.off || []).map((t) => `<a role="menuitem" href="${t.getAttribute('href')}">${t.innerHTML}</a>`).join(''), 'more-menu');
  railFit();
  railInk(rail, sameSet);
  if (window.ResizeObserver && railFit.el !== rail) { // a wider or narrower window: fit the tabs again
    railFit.ro?.disconnect();
    railFit.ro = new ResizeObserver(() => { cancelAnimationFrame(railFit.raf); railFit.raf = requestAnimationFrame(railFit); });
    railFit.ro.observe(rail);
    railFit.el = rail;
  }
}
/** Tabs that do not fit in the row go under "More". The row is one line high and lets its tabs wrap:
    whatever wrapped is out of sight, and that is the list of the menu. The open screen always stays. */
function railFit() {
  const rail = $('#nav'), boxes = rail ? $$('.rail-tabs', rail) : [], more = $('#more-btn');
  if (!boxes.length || !more) return;
  const tabs = boxes.flatMap((b) => $$('a.rail-t', b));
  for (const t of tabs) { t.classList.remove('lead', 'off'); t.removeAttribute('tabindex'); t.removeAttribute('aria-hidden'); }
  more.hidden = true;
  // a tab that wrapped sits lower than the top of the row
  const wrapped = () => tabs.filter((t) => t.getBoundingClientRect().top - t.parentElement.getBoundingClientRect().top > 6);
  let off = wrapped();
  if (off.length) {
    more.hidden = false; // the button takes room of its own: measure again
    const on = $('a.rail-t.on', rail);
    if (on && wrapped().includes(on)) on.classList.add('lead');
    off = wrapped();
  }
  for (const t of off) { t.classList.add('off'); t.tabIndex = -1; t.setAttribute('aria-hidden', 'true'); }
  railFit.off = off;
  if (cm.last) applyCounts(cm.last);
  const on = $('a.rail-t.on', rail);
  if (on && deck.ink) deck.ink = { x: on.offsetLeft, w: on.offsetWidth };
}
addEventListener('load', () => document.fonts?.ready?.then(() => railFit())); // the letters arrive a moment after the page: fit again

/** The number of items to reorder, on the Inventory tab and card (warehouse and factory). */
function loadReorder() {
  GET('/api/reorder-count').then((r) => { cm.reorder = r.count; applyReorder(); }).catch(() => {});
}
function applyReorder() {
  if (cm.reorder == null) return;
  $$('[data-reorder]').forEach((b) => { b.hidden = !cm.reorder; b.textContent = cm.reorder; b.title = `${cm.reorder} item(s) to reorder`; });
}

/** The open tab is underlined, and the line slides from the tab you were on when you move inside
    the same row. */
function railInk(rail, sameSet) {
  const on = $('a.rail-t.on', rail), ink = $('.rail-ink', rail);
  if (!on || !ink) { deck.ink = null; return; }
  const to = { x: on.offsetLeft, w: on.offsetWidth };
  const from = deck.ink;
  deck.ink = to;
  if (!sameSet || !from || deckCalm() || (from.x === to.x && from.w === to.w)) return;
  ink.style.transition = 'none';
  ink.style.transform = `translateX(${from.x}px)`; ink.style.width = `${from.w}px`;
  rail.classList.add('sliding');
  void ink.offsetWidth;
  ink.style.transition = '';
  ink.style.transform = `translateX(${to.x}px)`; ink.style.width = `${to.w}px`;
  clearTimeout(railInk.t);
  railInk.t = setTimeout(() => rail.classList.remove('sliding'), 420);
}
