'use strict';
/* SpicyMeal ERP — factory screens: recipes, production plan, yield check, labels. */

const kg = (g) => (g == null ? '—' : (g / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 }));
const q3 = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 3 });
const rName = (l) => (LANG === 'ar' && l.item_name_ar ? l.item_name_ar : l.item_name || '');
const recipeText = (lines) => lines.map((l) => `${q3(l.quantity)} × ${iName(l)}`).join(' + ');

// ───────────────────────── recipes ─────────────────────────
const recipeTabs = (tab, extra = '') => `<div class="card-h no-print"><div class="seg"><a class="${tab === 'menu' ? '' : 'on'}" href="#/recipes">Factory products</a><a class="${tab === 'menu' ? 'on' : ''}" href="#/recipes?tab=menu">Menu items</a></div>${extra}</div>`;

async function Recipes(main, _p, query = {}) {
  if (query.tab === 'menu') return MenuRecipes(main);
  const r = await GET('/api/factory/recipes');
  const can = isFactoryMgr();
  const missing = r.products.filter((p) => !p.lines.length).length;
  main.innerHTML = head('Recipes', 'What one unit of each product should take — used to check every batch and to plan production') + `<div class="stack">
    ${missing ? `<div class="note warn"><b>${missing} product${missing > 1 ? 's' : ''} without a recipe.</b> Batches of those products cannot be checked, and the production plan cannot work out their raw material.</div>` : ''}
    <div class="card">${recipeTabs('products')}<div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Product</th><th>One unit takes</th><th></th></tr></thead><tbody>
    ${r.products.map((p) => `<tr><td class="code">${esc(p.item_code)}</td><td>${itemCell(p)}</td><td>${p.lines.length ? recipeText(p.lines) : '<span class="neg">No recipe yet</span>'}</td>
      <td class="nowrap">${can ? `<a class="btn sm" href="#/recipes/${p.id}">${p.lines.length ? 'Edit' : 'Set recipe'}</a> ` : ''}${p.version ? `<button class="btn sm ghost" data-ver="${p.id}">Version ${p.version}</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="card-b muted">Example: if one chicken makes 4 bags of nuggets, the nuggets recipe is 0.25 × Whole chicken. Every saved recipe is kept as a version: each batch is checked against the version in force when it was recorded.</div></div></div>`;
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ver]');
    if (!b) return;
    const p = r.products.find((x) => x.id === Number(b.dataset.ver));
    const v = await GET(`/api/factory/recipes/${p.id}/versions`);
    modal({ title: `${p.item_code} · ${p.item_name}`, ok: 'Close', cancel: null,
      body: `<table class="t compact"><thead><tr><th>Version</th><th>One unit takes</th><th>Saved</th></tr></thead><tbody>${v.map((x) => `<tr><td><b>${x.version}</b></td><td>${x.lines.map((l) => `${q3(l.quantity)} × ${esc(rName(l))}`).join(' + ') || '<span class="muted">No recipe</span>'}</td><td class="muted">${x.created_at ? `${esc(x.created_by_name || '')}<div>${fmtTime(x.created_at)}</div>` : 'Before versions were kept'}</td></tr>`).join('')}</tbody></table>` });
  });
}

async function RecipeEdit(main, { id }) {
  if (id === 'menu') { location.replace('#/recipes?tab=menu'); return; } // a menu recipe's address, opened by someone who only reads them
  const r = await GET('/api/factory/recipes');
  const p = r.products.find((x) => x.id === Number(id));
  if (!p) { location.replace('#/recipes'); return; }
  const inputs = r.inputs.filter((i) => i.id !== p.id);
  main.innerHTML = head('Recipe', `<b data-noi18n>${iName(p)}</b> <span class="code">${esc(p.item_code)}</span> · what ONE ${esc(p.unit || 'unit')} takes`, '<a class="btn" href="#/recipes">Back</a>') + `<div class="stack">
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th style="width:60%">Ingredient</th><th class="num">Quantity for one unit</th><th></th></tr></thead><tbody id="rc"></tbody></table></div>
    <div class="card-b row"><button class="btn" id="radd">+ Add ingredient</button><span class="grow"></span><span class="muted">Decimals are fine: 0.25 means a quarter.</span></div></div>
    <div class="actionbar"><div class="grow" id="rsum"></div><button class="btn primary lg" id="rsave">Save recipe</button></div></div>`;
  const addLine = (l) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><select class="input sel" style="width:100%">${opt('', 'Select ingredient ▾')}${inputs.map((i) => opt(i.id, `${i.item_code} · ${i.item_name}`, l?.input_item_id)).join('')}</select></td>
      <td class="num"><input class="money q" inputmode="decimal" placeholder="0.00" value="${l ? l.quantity : ''}"></td><td><button class="btn sm ghost rm">Remove</button></td>`;
    $('#rc', main).appendChild(tr); return tr;
  };
  const read = () => {
    const lines = []; let bad = 0;
    for (const tr of $$('#rc tr', main)) {
      const s = $('.sel', tr).value, v = $('.q', tr).value.trim();
      const ok = (!s && !v) || (s && /^\d+(\.\d{1,3})?$/.test(v) && Number(v) > 0);
      $('.q', tr).classList.toggle('err', !ok);
      if (!ok) bad++; else if (s) lines.push({ item_id: Number(s), quantity: v });
    }
    $('#rsum', main).innerHTML = bad ? '<span class="note bad">Choose an ingredient and a quantity above 0 on every line</span>' : `<b>${lines.length}</b> ingredient${lines.length === 1 ? '' : 's'}`;
    $('#rsave', main).disabled = !!bad;
    return lines;
  };
  if (p.lines.length) p.lines.forEach(addLine); else addLine();
  $('#radd', main).onclick = () => addLine();
  main.addEventListener('input', () => { state.dirty = true; read(); });
  main.addEventListener('change', read);
  main.addEventListener('click', (e) => { if (e.target.matches('.rm')) { e.target.closest('tr').remove(); read(); } });
  $('#rsave', main).onclick = (e) => busy(e.target, async () => { await api('PUT', '/api/factory/recipes/' + p.id, { lines: read() }); state.dirty = false; state.recipes = null; toast('Recipe saved'); location.hash = '#/recipes'; });
  read();
}

// ───────────────────────── menu recipes ─────────────────────────
// What ONE portion of each menu item (and of each of its sizes) takes from the stock items. The menu items are
// the till's; the recipes are typed here (menurecipes.js). Quantities are in the ingredient's own stock unit.
const menuName = (m) => `<div class="iname" data-noi18n dir="auto">${esc(m.name_en || m.name_ar || m.menu_item_id)}</div>${m.name_en && m.name_ar ? `<div class="ar" data-noi18n>${esc(m.name_ar)}</div>` : ''}`;
const menuRecipeText = (lines) => lines.map((l) => `<span data-noi18n dir="auto" style="display:inline-block">${Number(l.quantity).toLocaleString('en-US', { maximumFractionDigits: 4 })} × ${esc(l.item_name || '')}</span>`).join(' + ');
const menuRecipeHref = (m, z) => `#/recipes/menu?item=${encodeURIComponent(m.menu_item_id)}&size=${encodeURIComponent(z.size_key)}`;

async function MenuRecipes(main) {
  const r = await GET('/api/menu-recipes');
  const rows = r.items.flatMap((m, mi) => m.sizes.map((z, zi) => ({ m, z, k: `${mi}:${zi}` })));
  main.innerHTML = head('Recipes', 'What one portion of each menu item takes from stock') + `<div class="stack">
    ${r.without_recipe ? `<div class="note warn"><b>${r.without_recipe} menu item${r.without_recipe > 1 ? 's' : ''} or size${r.without_recipe > 1 ? 's' : ''} without a recipe.</b> <span>The stock a branch should have used, and the cost of a menu item, can only be worked out for menu items with a recipe.</span></div>` : ''}
    <div class="card">${recipeTabs('menu', `<input class="input grow" id="s" placeholder="Search menu item or ingredient…" style="min-width:180px"><label class="row" style="gap:6px;font-weight:600"><input type="checkbox" id="only"> <span>Only menu items without a recipe</span></label>`)}
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Menu item</th><th>Category</th><th>Size</th><th class="num">Price SAR</th><th>One portion takes</th><th></th></tr></thead><tbody>
    ${rows.map(({ m, z, k }) => `<tr data-none="${z.lines.length ? '' : 1}" data-s="${esc([m.name_en, m.name_ar, m.category_en, m.category_ar, z.size, ...z.lines.flatMap((l) => [l.item_code, l.item_name, l.item_name_ar])].filter(Boolean).join(' ').toLowerCase())}">
      <td>${menuName(m)}</td><td><span data-noi18n dir="auto">${esc((LANG === 'ar' && m.category_ar) || m.category_en || m.category_ar || '—')}</span></td><td>${z.size ? `<span data-noi18n dir="auto">${esc(z.size)}</span>` : '—'}</td><td class="num">${sar(z.price_h)}</td>
      <td>${z.lines.length ? menuRecipeText(z.lines) : '<span class="neg">No recipe yet</span>'}</td>
      <td class="nowrap">${r.can_edit ? `<a class="btn sm" href="${menuRecipeHref(m, z)}">${z.lines.length ? 'Edit' : 'Set recipe'}</a> ` : ''}${z.version ? `<button class="btn sm ghost" data-mver="${k}">Version ${z.version}</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No menu items yet. They arrive with the till’s menu.</td></tr>'}
    </tbody></table></div>
    <div class="card-b muted">Example: if a meal takes 150 grams of chicken and chicken is stocked by the kilogram, its recipe is 0.15 × Chicken. Quantities are in the ingredient’s own stock unit. Prices include VAT. Every saved recipe is kept as a version.</div></div></div>`;
  const filter = () => { const s = $('#s', main).value.trim().toLowerCase(), only = $('#only', main).checked; $$('tbody tr[data-s]', main).forEach((tr) => { tr.hidden = (s && !tr.dataset.s.includes(s)) || (only && !tr.dataset.none); }); };
  $('#s', main).oninput = filter; $('#only', main).onchange = filter;
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-mver]');
    if (!b) return;
    const { m, z } = rows.find((x) => x.k === b.dataset.mver);
    const v = await GET(`/api/menu-recipes/${encodeURIComponent(m.menu_item_id)}/versions?size=${encodeURIComponent(z.size_key)}`);
    modal({ title: `${m.name_en || m.name_ar || ''}${z.size ? ` · ${z.size}` : ''}`, ok: 'Close', cancel: null,
      body: `<table class="t compact"><thead><tr><th>Version</th><th>One portion takes</th><th>Saved</th></tr></thead><tbody>${v.map((x) => `<tr><td><b>${x.version}</b></td><td>${menuRecipeText(x.lines) || '<span class="muted">No recipe</span>'}</td><td class="muted"><span data-noi18n>${esc(x.created_by_name || '')}</span><div>${fmtTime(x.created_at)}</div></td></tr>`).join('')}</tbody></table>` });
  });
}

async function MenuRecipeEdit(main, _p, query = {}) {
  const r = await GET('/api/menu-recipes');
  const m = r.items.find((x) => x.menu_item_id === query.item);
  const z = m && m.sizes.find((x) => x.size_key === (query.size || ''));
  if (!z || !r.can_edit) { location.replace('#/recipes?tab=menu'); return; }
  main.innerHTML = head('Menu recipe', `<b data-noi18n dir="auto">${esc(m.name_en || m.name_ar || '')}</b>${z.size ? ` · <span data-noi18n dir="auto">${esc(z.size)}</span>` : ''} · <span>what ONE portion takes</span>`, '<a class="btn" href="#/recipes?tab=menu">Back</a>') + `<div class="stack">
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th style="width:60%">Ingredient</th><th class="num">Quantity for one portion</th><th></th></tr></thead><tbody id="rc"></tbody></table></div>
    <div class="card-b row"><button class="btn" id="radd">+ Add ingredient</button><span class="grow"></span><span class="muted">Quantities are in the ingredient’s own stock unit: 0.15 of an item stocked by the kilogram means 150 grams.</span></div></div>
    <div class="actionbar"><div class="grow" id="rsum"></div><button class="btn primary lg" id="rsave">Save recipe</button></div></div>`;
  const addLine = (l) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><select class="input sel" style="width:100%">${opt('', 'Select ingredient ▾')}${r.inputs.map((i) => opt(i.id, `${i.item_code} · ${i.item_name}${i.unit ? ` (${i.unit})` : ''}`, l?.item_id)).join('')}</select></td>
      <td class="num"><input class="money q" inputmode="decimal" placeholder="0.00" value="${l ? l.quantity : ''}"></td><td><button class="btn sm ghost rm">Remove</button></td>`;
    $('#rc', main).appendChild(tr); return tr;
  };
  const read = () => {
    const lines = []; let bad = 0;
    for (const tr of $$('#rc tr', main)) {
      const s = $('.sel', tr).value, v = $('.q', tr).value.trim();
      const ok = (!s && !v) || (s && /^\d+(\.\d{1,4})?$/.test(v) && Number(v) > 0);
      $('.q', tr).classList.toggle('err', !ok);
      if (!ok) bad++; else if (s) lines.push({ item_id: Number(s), quantity: v });
    }
    $('#rsum', main).innerHTML = bad ? '<span class="note bad">Choose an ingredient and a quantity above 0 on every line</span>' : `<b>${lines.length}</b> ingredient${lines.length === 1 ? '' : 's'}`;
    $('#rsave', main).disabled = !!bad;
    return lines;
  };
  if (z.lines.length) z.lines.forEach(addLine); else addLine();
  $('#radd', main).onclick = () => addLine();
  main.addEventListener('input', () => { state.dirty = true; read(); });
  main.addEventListener('change', read);
  main.addEventListener('click', (e) => { if (e.target.matches('.rm')) { e.target.closest('tr').remove(); state.dirty = true; read(); } });
  $('#rsave', main).onclick = (e) => busy(e.target, async () => { await api('PUT', '/api/menu-recipes/' + encodeURIComponent(m.menu_item_id), { size_key: z.size_key, lines: read() }); state.dirty = false; toast('Recipe saved'); location.hash = '#/recipes?tab=menu'; });
  read();
}

// ───────────────────────── production plan ─────────────────────────
async function ProductionPlan(main, params, query) {
  const p = await GET('/api/factory/plan' + (query.date ? '?date=' + query.date : ''));
  main.innerHTML = head('Production Plan', `What to produce for ${dayName(p.date)} · ${fmtDate(p.date)}`,
    `<input class="input no-print" type="date" id="pdate" value="${p.date}" min="${state.me.today}"><button class="btn" id="pprint">Print / PDF</button><a class="btn primary" href="#/production">Record production</a>`) + `<div class="stack">
    ${p.missing_recipes ? `<div class="note warn">${p.missing_recipes} product(s) to produce have no recipe, so their raw material is not counted. <a href="#/recipes">Set recipes</a></div>` : ''}
    <div class="card"><div class="card-h"><h2>To produce: ${n0(p.to_produce)} units</h2><span class="muted">${p.based_on_days ? `“Usual” = average of the last ${p.based_on_days} ${dayNameOnly(p.date)}s` : 'No earlier orders for this weekday yet'}</span></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Product</th><th class="num">Ordered, not accepted</th><th class="num">Already accepted</th><th class="num">Usual</th><th class="num">In stock</th><th class="num">To produce</th></tr></thead><tbody>
    ${p.lines.map((l) => `<tr class="${l.produce ? '' : 'dim'}"><td class="code">${esc(l.item_code)}</td><td>${itemCell(l)}${l.produce && !l.has_recipe ? ' <span class="badge b-REORDER">No recipe</span>' : ''}</td><td class="num">${l.ordered || '—'}${l.ordered_earlier ? `<div class="muted">incl. ${n0(l.ordered_earlier)} from earlier days</div>` : ''}</td><td class="num">${l.accepted || '—'}</td>
      <td class="num">${l.usual == null ? '—' : n0(l.usual)}</td><td class="num ${l.stock < 0 ? 'neg' : ''}">${n0(l.stock)}</td><td class="num"><b>${l.produce ? n0(l.produce) : '—'}</b></td></tr>`).join('') || emptyRow(7, 'Nothing to produce for this day yet. The plan fills in as the warehouse accepts branch orders for it.', canOpen('orders') ? '#/orders' : '', 'Branch orders')}
    </tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Raw material needed</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Item</th><th class="num">Needed</th><th class="num">In stock</th><th class="num">Short</th></tr></thead><tbody>
    ${p.raw.map((r) => `<tr><td class="code">${esc(r.item_code)}</td><td>${itemCell(r)}</td><td class="num"><b>${n0(r.needed)}</b></td><td class="num">${n0(r.stock)}</td><td class="num ${r.short ? 'neg' : ''}">${r.short ? n0(r.short) : '<span class="muted">Enough</span>'}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No raw material needed.</td></tr>'}
    </tbody></table></div>
    <div class="card-b muted">To produce = orders from earlier days not yet accepted + the larger of (orders for this day) and (the usual quantity for this weekday less what is already accepted), less what is in stock. Stock already has accepted orders taken out.</div></div></div>`;
  $('#pdate', main).onchange = (e) => { location.hash = '#/plan?date=' + e.target.value; };
  $('#pprint', main).onclick = () => window.print();
}

// ───────────────────────── yield check ─────────────────────────
async function YieldCheck(main, params, query) {
  const f = { from: query.from || addDays(state.me.today, -30), to: query.to || state.me.today };
  const y = await GET('/api/factory/yield-check?' + qs(f));
  const pct = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v}%`);
  main.innerHTML = head('Yield Check', 'Each production batch compared with its recipes', '<button class="btn" data-print>Print / PDF</button>') + `<div class="stack">
    <form class="card card-b filters no-print" id="yf"><label class="f">From<input class="input" type="date" name="from" value="${f.from}"></label><label class="f">To<input class="input" type="date" name="to" value="${f.to}"></label><button class="btn primary">Show</button>
      <span class="grow"></span>${y.flagged ? `<span class="badge b-REJECTED">${y.flagged} batch${y.flagged > 1 ? 'es' : ''} used more than ${y.tolerance_pct}% over the recipe</span>` : '<span class="badge b-RECEIVED">All batches within the recipe</span>'}</form>
    <div class="card"><div class="card-h"><h2>Raw material: used against recipe</h2>${y.yield_pct != null ? `<span class="muted">Yield by weight ${y.yield_pct}%</span>` : ''}</div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Item</th><th class="num">Used</th><th class="num">Recipe expects</th><th class="num">Difference</th><th class="num">%</th></tr></thead><tbody>
    ${y.totals.map((t) => `<tr><td><span class="code">${esc(t.item_code)}</span> ${iName(t)}</td><td class="num">${n0(t.used)}</td><td class="num">${q3(t.expected)}</td><td class="num ${t.difference > 0 ? 'neg' : ''}">${t.difference > 0 ? '+' : ''}${q3(t.difference)}</td><td class="num ${t.difference_pct > y.tolerance_pct ? 'neg' : ''}">${pct(t.difference_pct)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No batch with a recipe in this period. Set recipes first.</td></tr>'}
    </tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Batches</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Batch</th><th>Produced</th><th>Used · recipe expects</th><th class="num">Yield by weight</th><th>Check</th></tr></thead><tbody>
    ${y.batches.map((b) => `<tr class="${b.over ? 'flag' : ''}"><td>${fmtDate(b.production_date)}</td><td><b>#${b.id}</b>${b.notes ? `<div class="muted">${esc(b.notes)}</div>` : ''}</td>
      <td>${b.outputs.map((o) => `<div>${iName(o)} <b>${n0(o.quantity)}</b>${o.weight_g ? ` <span class="muted">${kg(o.weight_g)} kg</span>` : ''}</div>`).join('')}</td>
      <td>${b.inputs.map((x) => `<div>${iName(x)} <b>${n0(x.used)}</b>${x.weight_g ? ` <span class="muted">${kg(x.weight_g)} kg</span>` : ''} · ${x.expected == null ? '<span class="muted">no recipe</span>' : `${q3(x.expected)} <span class="${x.difference_pct > y.tolerance_pct ? 'neg' : 'muted'}">(${pct(x.difference_pct)})</span>`}</div>`).join('') || '—'}</td>
      <td class="num">${b.yield_pct == null ? '—' : b.yield_pct + '%'}</td>
      <td>${b.over ? `<span class="badge b-REJECTED">${pct(b.worst_pct)} over</span>` : b.worst_pct == null ? '<span class="muted">No recipe</span>' : '<span class="badge b-RECEIVED">OK</span>'}${b.products_without_recipe && b.worst_pct != null ? '<div class="muted">some products have no recipe</div>' : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No production in this period.</td></tr>'}
    </tbody></table></div>
    <div class="card-b muted">A batch is flagged when it used more than ${y.tolerance_pct}% above what its recipes expect. Yield by weight = kg produced ÷ kg of raw material, when both were entered.</div></div></div>`;
  $('#yf', main).onsubmit = (e) => { e.preventDefault(); location.hash = '#/yield-check?' + qs(Object.fromEntries(new FormData(e.target))); };
  wireExport(main, 'yield-check', () => []);
}

// ───────────────────────── labels ─────────────────────────
// Code 39 barcode as SVG (letters, digits, dash). Each character is 9 bars/spaces, 3 of them wide.
const C39 = { 0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn', 4: 'nnnwwnnnw', 5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw', 8: 'wnnwnnwnn', 9: 'nnwwnnwnn',
  A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn',
  K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn',
  U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn', '-': 'nwnnnnwnw', '*': 'nwnnwnwnn' };
function barcode39(text, height = 34) {
  const chars = `*${String(text).toUpperCase().replace(/[^0-9A-Z-]/g, '')}*`;
  let x = 0; const bars = [];
  for (const ch of chars) {
    [...C39[ch]].forEach((w, i) => { const wd = w === 'w' ? 3 : 1; if (i % 2 === 0) bars.push(`<rect x="${x}" y="0" width="${wd}" height="${height}"/>`); x += wd; });
    x += 1; // gap between characters
  }
  return `<svg class="barcode" viewBox="0 0 ${x} ${height}" preserveAspectRatio="none" role="img" aria-label="Barcode: ${esc(text)}" fill="#000">${bars.join('')}</svg>`;
}

async function BatchLabels(main, { id }) {
  const b = await GET('/api/factory/batches/' + id);
  const label = (o) => `<div class="label"><div class="label-co">${esc(b.company.company_name || 'SpicyMeal')}</div>
    <div class="label-name">${esc(o.item_name)}</div><div class="label-ar" lang="ar" dir="rtl">${esc(o.item_name_ar || '')}</div>
    <div class="label-grid"><span>Batch</span><b>#${b.id}</b><span>Produced</span><b>${fmtDate(b.production_date)}</b><span>Use by</span><b>${o.expiry_date ? fmtDate(o.expiry_date) : '—'}</b></div>
    ${barcode39(`${o.item_code}-${b.id}`)}<div class="label-code">${esc(o.item_code)}-${b.id}</div></div>`;
  main.innerHTML = head('Labels', `<b data-noi18n>#${b.id}</b> · ${fmtDate(b.production_date)} · choose how many of each to print`, '<a class="btn no-print" href="#/production">Back</a><button class="btn primary no-print" id="lprint">Print labels</button>') + `<div class="stack">
    <div class="card no-print"><div class="tbl-wrap"><table class="t"><thead><tr><th>Product</th><th class="num">Produced</th><th>Use by</th><th class="num">Labels to print</th></tr></thead><tbody>
    ${b.outputs.map((o, i) => `<tr><td><span class="code">${esc(o.item_code)}</span> ${iName(o)}</td><td class="num">${n0(o.quantity)}</td><td>${o.expiry_date ? fmtDate(o.expiry_date) : '<span class="muted">not entered</span>'}</td>
      <td class="num"><input class="qty copies" data-i="${i}" inputmode="numeric" value="1" aria-label="Number of labels: ${esc(o.item_name)}"> <button class="btn sm" data-all="${i}" data-n="${o.quantity}">One per unit</button></td></tr>`).join('')}</tbody></table></div>
    <div class="card-b muted">Labels are 60 × 40 mm. In the print window choose your label printer, or print on plain paper and cut.</div></div>
    <div class="labels" id="labels"></div></div>`;
  const draw = () => {
    $('#labels', main).innerHTML = b.outputs.map((o, i) => { const n = Math.min(500, Math.max(0, Math.floor(Number($(`.copies[data-i="${i}"]`, main).value) || 0))); return label(o).repeat(n); }).join('');
  };
  main.addEventListener('input', (e) => { if (e.target.matches('.copies')) draw(); });
  main.addEventListener('click', (e) => { const i = e.target.dataset.all; if (i !== undefined) { $(`.copies[data-i="${i}"]`, main).value = e.target.dataset.n; draw(); } });
  $('#lprint', main).onclick = () => { document.body.classList.add('print-labels'); window.print(); document.body.classList.remove('print-labels'); };
  draw();
}
