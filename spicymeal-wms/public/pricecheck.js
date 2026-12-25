'use strict';
// Price check (administrator and marketing): the till's prices beside the Spicy Meal App's and the delivery apps', size by
// size (src/pricecheck.js). Nothing here changes a price on the till or in an app: it shows where they differ. A delivery
// app's prices come from a file somebody uploads, or are typed one by one. What differs on purpose is marked with a reason.

const PRC_STATE = { DIFF: ['Different price', 'b-REJECTED'], MISSING: ['Not sold there', 'b-ACCEPTED'], SAME: ['Same price', 'b-RECEIVED'], NONE: ['No price list yet', 'b-DRAFT'] };
const PRC_SHOW = [['look', 'To look at'], ['purpose', 'On purpose'], ['all', 'Every item']];
const prcName = (x) => esc((LANG === 'ar' && x.name_ar) || x.name_en || x.name_ar || '');
const prcSize = (x) => esc((LANG === 'ar' && x.size_ar) || x.size_en || x.size || '');
const prcItem = (r) => `${menuName(r)}${r.size ? `<div class="muted" data-noi18n dir="auto">${esc(r.size)}</div>` : ''}`;
const prcTitle = (r) => `${(LANG === 'ar' && r.name_ar) || r.name_en || r.name_ar || ''}${r.size ? ` · ${r.size}` : ''}`;
const prcGap = (c) => c.price_h - c.expected_h;
const prcSigned = (h) => `<bdi data-noi18n>${h > 0 ? '+' : '−'}${sar(Math.abs(h))}</bdi>`;
const prcTabs = (tab, extra = '') => `<div class="card-h no-print"><div class="seg"><a class="${tab === 'places' ? '' : 'on'}" href="#/price-check">Prices</a><a class="${tab === 'places' ? 'on' : ''}" href="#/price-check?tab=places">Delivery apps</a></div>${extra}</div>`;
const prcLook = (p) => p.counts.diff + p.counts.missing + p.counts.extra;
const prcSel = { q: '', cat: '', place: '', show: 'look' }; // what the page shows, kept while its lists are worked through

async function PriceCheck(main, _p, query = {}) {
  if (query.tab === 'places') return PricePlaces(main);
  const v = await GET('/api/price-check');
  const live = v.places.filter((p) => p.state === 'OK');
  const byKey = new Map(v.places.map((p) => [p.key, p]));
  const app = byKey.get('APP');
  const again = () => PriceCheck(main, _p, query);
  if (prcSel.place && !live.some((p) => p.key === prcSel.place)) prcSel.place = '';
  const cats = [...new Map(v.rows.filter((r) => r.category_en || r.category_ar).map((r) => [r.category_en || r.category_ar, (LANG === 'ar' && r.category_ar) || r.category_en || r.category_ar])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const noList = v.places.filter((p) => p.state === 'NO_LIST');
  main.innerHTML = head('Price Check', 'What each item costs on the till, in the Spicy Meal App and in the delivery apps. All prices include VAT.', exportBtns()) + `<div class="stack">
    ${app.state === 'OK' ? '' : `<div class="note warn"><b>The Spicy Meal App’s prices are not shown.</b> <span>${app.state === 'NOT_CONNECTED' ? 'The app is not connected to the ERP yet.' : esc(app.error || '')}</span></div>`}
    ${noList.length ? `<div class="note"><b data-noi18n>${noList.map(prcName).join(LANG === 'ar' ? '، ' : ', ')}</b>: <span>no price list yet.</span> <a href="#/price-check?tab=places">Add the prices</a> <span>or press Details beside an item and type its price.</span></div>` : ''}
    ${live.length ? `<div class="tiles">${live.map((p) => `<div class="card tile ${prcLook(p) ? 'hot' : ''}"><div class="v" data-noi18n>${n0(prcLook(p))}</div><div class="l"><span data-noi18n>${prcName(p)}</span> · <span>to look at</span></div>
      <div class="delta muted"><span data-noi18n>${n0(p.counts.diff)}</span> <span>different</span> · <span data-noi18n>${n0(p.counts.missing)}</span> <span>not sold there</span> · <span data-noi18n>${n0(p.counts.extra)}</span> <span>only there</span></div></div>`).join('')}</div>` : ''}
    <div class="card">${prcTabs('prices', `<input class="input grow" id="pcq" value="${esc(prcSel.q)}" placeholder="Search menu item…" aria-label="Search menu item…" style="min-width:180px">
      <select class="input" id="pccat" aria-label="Category">${opt('', 'All categories', prcSel.cat)}${cats.map(([k, l]) => opt(k, l, prcSel.cat)).join('')}</select>
      <select class="input" id="pcplace" aria-label="Where">${opt('', 'Every app', prcSel.place)}${live.map((p) => opt(p.key, (LANG === 'ar' && p.name_ar) || p.name_en, prcSel.place)).join('')}</select>
      <select class="input" id="pcshow" aria-label="Show">${PRC_SHOW.map(([k, l]) => opt(k, l, prcSel.show)).join('')}</select>`)}
      <div id="pclist"></div>
      <div class="card-b muted"><span>The till is what the others are compared with. A delivery app’s markup is added first, and a difference as small as the one allowed for that app is fine.</span>${v.till.no_price ? ` <span data-noi18n>${n0(v.till.no_price)}</span> <span>item(s) or size(s) on the till have no price and are left out.</span>` : ''}${v.till.seen_at ? ` <span>Till prices read on</span> ${fmtTime(v.till.seen_at)}.` : ''}</div></div>
    <div id="pcextra"></div></div>`;

  const inPlace = () => live.filter((p) => !prcSel.place || p.key === prcSel.place);
  const open = (r) => inPlace().filter((p) => r.cells[p.key].state !== 'SAME' && !r.cells[p.key].note);
  const wanted = (hasOpen, hasNote) => (prcSel.show === 'all' || (!live.length && noList.length) ? true : prcSel.show === 'purpose' ? hasNote : hasOpen);
  const finds = (...t) => { const s = prcSel.q.trim().toLowerCase(); return !s || t.filter(Boolean).join(' ').toLowerCase().includes(s); };
  const rowsNow = () => v.rows.filter((r) => finds(r.name_en, r.name_ar, r.size) && (!prcSel.cat || (r.category_en || r.category_ar) === prcSel.cat) && wanted(open(r).length, inPlace().some((p) => r.cells[p.key].note)));
  const extrasNow = () => v.extras.filter((x) => (!prcSel.place || x.place === prcSel.place) && !prcSel.cat && finds(x.name_en, x.name_ar, x.size_en, x.size_ar) && wanted(!x.note, !!x.note));
  const cellHtml = (c) => {
    const purpose = c.note ? '<div class="muted">On purpose</div>' : '';
    if (c.state === 'MISSING') return `${c.note ? '<span class="muted">Not sold there</span>' : `<span class="badge ${PRC_STATE.MISSING[1]}">${c.hidden ? 'Hidden there' : 'Not sold there'}</span>`}${purpose}`;
    if (c.state === 'SAME') return `<span class="muted">${sar(c.price_h)}</span>`;
    return c.note ? `<span>${sar(c.price_h)}</span>${purpose}` : `<b class="neg">${sar(c.price_h)}</b><div class="muted">${prcSigned(prcGap(c))}</div>`;
  };

  const draw = () => {
    const rows = rowsNow(), cols = inPlace(), ex = extrasNow();
    const pick = prcSel.show !== 'purpose' && live.length > 0 && !TT_PHONE.matches; // on a phone the rows are cards, which cannot hold a tick box: mark one by one in Details
    const none = !v.rows.length ? 'No menu items yet. They arrive with the till’s menu.' : !live.length && !noList.length ? 'There is nothing to compare the till with yet. Add a delivery app and its prices.' : prcSel.q || prcSel.cat || prcSel.show === 'all' ? (ex.length ? 'No till item found. The items below are sold only there.' : prcSel.show === 'all' || !live.length ? 'No menu items found.' : 'Nothing in this list matches. Choose “Every item” to look through all of them.')
        : prcSel.show === 'purpose' ? (ex.length ? 'No till item is marked as on purpose. The items below are sold only there.' : 'Nothing is marked as on purpose.')
          : ex.length ? 'Every till item is as it should be. The items below were not found on the till.' : 'Nothing to look at. Every price is as it should be.';
    $('#pclist', main).innerHTML = `<div class="tbl-wrap"><table class="t"><thead><tr>${pick ? '<th class="no-print"><input type="checkbox" id="pcall" aria-label="Select all"></th>' : ''}<th>Menu item</th><th>Category</th><th class="num">Till</th>${cols.map((p) => `<th class="num" data-noi18n>${prcName(p)}</th>`).join('')}<th class="no-print"></th></tr></thead><tbody>
      ${rows.map((r) => `<tr>${pick ? `<td class="no-print">${open(r).length ? `<input type="checkbox" data-pick="${esc(r.id)}" aria-label="Select">` : ''}</td>` : ''}<td>${prcItem(r)}</td><td><span data-noi18n dir="auto">${esc((LANG === 'ar' && r.category_ar) || r.category_en || r.category_ar || '—')}</span></td><td class="num">${sar(r.price_h)}</td>
        ${cols.map((p) => `<td class="num">${cellHtml(r.cells[p.key])}</td>`).join('')}<td class="no-print nowrap"><button class="btn sm" data-open="${esc(r.id)}">Details</button></td></tr>`).join('') || `<tr><td colspan="${cols.length + 5}" class="empty">${none}</td></tr>`}</tbody></table></div>
      <div class="actionbar no-print" id="pcbar" hidden><div class="grow" id="pcn"></div><button class="btn primary lg" id="pcmark">Mark as on purpose</button></div>`;
    $('#pcextra', main).innerHTML = ex.length ? `<div class="card"><div class="card-h"><h2>Sold there, not found on the till</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Where</th><th>Item there</th><th>Size</th><th class="num">Price SAR</th><th>Till item</th><th class="no-print"></th></tr></thead><tbody>
      ${ex.map((x, i) => { const s = x.suggest && v.rows.find((r) => r.id === x.suggest);
        return `<tr><td data-noi18n>${prcName(byKey.get(x.place))}</td><td>${menuName({ ...x, menu_item_id: '' })}${x.note ? `<div class="muted"><span>On purpose</span>: <span data-noi18n dir="auto">${esc(x.note.reason)}</span></div>` : ''}</td><td><span data-noi18n dir="auto">${prcSize(x) || '—'}</span></td><td class="num">${sar(x.price_h)}</td>
          <td>${s && !x.note ? `<div class="muted">Perhaps this till item</div><span data-noi18n dir="auto">${esc(prcTitle(s))}</span> <span class="muted">${sar(s.price_h)}</span> <button class="btn sm no-print" data-yes="${i}">Yes, this one</button>` : '<span class="muted">—</span>'}</td>
          <td class="no-print nowrap">${x.note ? `<button class="btn sm ghost" data-end="${x.note.id}">Look at it again</button>` : `<button class="btn sm" data-find="${i}">Choose the till item</button> <button class="btn sm ghost" data-only="${i}">Mark as on purpose</button>`}</td></tr>`; }).join('')}
      </tbody></table></div><div class="card-b muted">Once you choose the till item, the ERP remembers it for every later price list.</div></div>` : '';
    count();
  };
  const picked = () => $$('[data-pick]:checked', main).map((c) => v.rows.find((r) => r.id === c.dataset.pick));
  const count = () => {
    const rows = picked(), n = rows.reduce((a, r) => a + open(r).length, 0), bar = $('#pcbar', main);
    bar.hidden = !rows.length;
    if (rows.length) $('#pcn', main).innerHTML = `<b>${n0(n)} difference(s) in ${n0(rows.length)} item(s)</b>`;
  };
  const mark = async (items, about) => {
    let got;
    const ok = await dialog({ title: 'Mark as on purpose', ok: 'Mark as on purpose', body: `<p>${about}</p><label class="f">Reason<textarea class="input" name="reason" rows="2" maxlength="300" required></textarea></label>
      <p class="muted">${items[0].other_key ? 'It stays marked until you press “Look at it again”.' : 'A different price is shown again when the till’s price or the other price changes. “Not sold there” is shown again when the item appears there with another price.'}</p>`,
      onOk: async (f) => { got = await api('POST', '/api/price-check/marks', { items, reason: f.elements.reason.value }); return true; } });
    if (ok) { toast(got.changed ? 'Some prices changed a moment ago and were not marked. Look at them again.' : 'Marked as on purpose', !!got.changed); again(); }
  };
  const seen = (p, r) => ({ place: p, id: r.id, till_h: r.price_h, price_h: r.cells[p].price_h }); // with the prices on the screen: the server refuses what changed since
  const setMatch = (place, key, id) => api('POST', '/api/price-check/matches', { place, other_key: key, id });
  const choose = async (x) => {
    const free = v.rows.filter((r) => !r.cells[x.place]?.key || r.cells[x.place].hidden || r.id === x.suggest);
    const ok = await dialog({ title: 'Which till item is it?', body: `<p><span data-noi18n>${prcName(byKey.get(x.place))}</span>: <b data-noi18n dir="auto">${prcName(x)}${prcSize(x) ? ` · ${prcSize(x)}` : ''}</b> · ${sar(x.price_h)}</p>
      <label class="f">Till item<select class="input" name="id" required>${opt('', 'Choose…')}${free.map((r) => opt(r.id, `${prcTitle(r)} · ${sar(r.price_h)}`, x.suggest)).join('')}</select></label>
      <p class="muted">Only till items that have no price there yet are in the list.</p>`,
      onOk: async (f) => { await setMatch(x.place, x.key, f.elements.id.value); return true; } });
    if (ok) { toast('Saved'); again(); }
  };
  const openRow = async (r) => {
    // a delivery app with no prices yet is here too, so the first one can be typed
    const parts = [...live, ...noList].map((p) => { const list = p.key !== 'APP', c = r.cells[p.key] || { state: 'NONE', price_h: null, expected_h: Math.round((r.price_h * (10000 + p.markup_bp)) / 10000) };
      return `<div class="card card-b stack" style="gap:8px"><div class="row"><b class="grow" data-noi18n>${prcName(p)}</b>${c.note ? '<span class="badge">On purpose</span>' : `<span class="badge ${PRC_STATE[c.state][1]}">${c.hidden ? 'Hidden there' : PRC_STATE[c.state][0]}</span>`}</div>
        <div class="summary"><div><div class="k">Price there</div><div class="v">${c.price_h == null ? '—' : sar(c.price_h)}</div></div><div><div class="k">Should be</div><div class="v">${sar(c.expected_h)}</div></div>${c.state === 'DIFF' ? `<div><div class="k">Difference</div><div class="v">${prcSigned(prcGap(c))}</div></div>` : ''}</div>
        ${c.key && (c.name_en || c.name_ar) ? `<div class="muted"><span>Its name there</span>: <span data-noi18n dir="auto">${prcName(c)}${prcSize(c) ? ` · ${prcSize(c)}` : ''}</span></div>` : ''}
        ${c.note ? `<div><span>Reason</span>: <span data-noi18n dir="auto">${esc(c.note.reason)}</span> <span class="muted" data-noi18n>${esc(c.note.by_name || '')} · ${fmtTime(c.note.at)}</span></div>` : ''}
        ${list ? `<label class="f">Price in the app (SAR, with VAT)<input class="input" name="p${esc(p.key)}" inputmode="decimal" value="${c.price_h == null ? '' : sarIn(c.price_h)}" placeholder="Empty: not sold there"></label>${c.state === 'NONE' ? '<div class="muted">After the first price, every item without a price there counts as not sold there.</div>' : ''}` : c.state === 'DIFF' && state.me.role === 'ADMIN' ? '<div class="muted"><span>To change the app’s price, open</span> <a href="#/sma-menu">App Menu</a></div>' : ''}
        <div class="row">${c.note ? `<button type="button" class="btn sm" data-do="end" data-id="${c.note.id}">Look at it again</button>` : c.state !== 'SAME' && c.state !== 'NONE' ? `<button type="button" class="btn sm" data-do="mark" data-place="${esc(p.key)}">Mark as on purpose</button>` : ''}
          ${c.key && !c.hidden && !c.typed ? `<button type="button" class="btn sm ghost" data-do="not" data-place="${esc(p.key)}">Not the same item</button>` : ''}</div></div>`; }).join('');
    const lists = [...live, ...noList].filter((p) => p.key !== 'APP');
    const typed = (f) => lists.filter((p) => f.elements[`p${p.key}`].value.trim() !== sarIn(r.cells[p.key]?.price_h));
    const got = await dialog({ title: prcTitle(r), rawTitle: true, wide: true, ok: lists.length ? 'Save prices' : null, cancel: lists.length ? 'Cancel' : 'Close',
      body: `<p><span>Price on the till</span>: <b>${sar(r.price_h)}</b></p><div class="stack">${parts}</div>`,
      onOpen: (f, h) => f.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (!b && !e.target.closest('a[href]')) return; if (typed(f).length) { e.preventDefault(); toast('Save the prices you typed first, then press this again.', true); } else h.close(b ? { ...b.dataset } : null); }),
      onOk: async (f) => {
        const now = typed(f);
        for (const p of now) await api('PUT', `/api/price-check/places/${p.id}/price`, { id: r.id, price: f.elements[`p${p.key}`].value.trim() });
        return now.length ? 'saved' : null;
      } });
    if (!got) return;
    if (got === 'saved') { toast('Prices saved'); again(); return; }
    if (got.do === 'mark') { mark([seen(got.place, r)], `<span data-noi18n>${prcName(byKey.get(got.place))}</span>: <b data-noi18n dir="auto">${esc(prcTitle(r))}</b>`); return; }
    if (got.do === 'end') { await end(got.id); return; }
    const c = r.cells[got.place];
    if (await modal({ title: 'Not the same item?', ok: 'Not the same item', body: `<p><span data-noi18n>${prcName(byKey.get(got.place))}</span>: <b data-noi18n dir="auto">${prcName(c)}</b></p><p>It moves to the list of items not found on the till, and is not compared with this till item any more.</p>` })) { try { await setMatch(got.place, c.key, null); toast('Saved'); again(); } catch (e) { toast(e.message, true); } }
  };
  const end = async (id) => { try { await api('DELETE', `/api/price-check/marks/${id}`); toast('It will be looked at again'); } catch (e) { toast(e.message, true); } again(); };

  for (const [id, k] of [['pcq', 'q'], ['pccat', 'cat'], ['pcplace', 'place'], ['pcshow', 'show']]) { const e = $('#' + id, main); e[k === 'q' ? 'oninput' : 'onchange'] = () => { prcSel[k] = e.value; draw(); }; }
  $('.stack', main).addEventListener('change', (e) => { if (e.target.id === 'pcall') $$('[data-pick]', main).forEach((c) => { c.checked = e.target.checked; }); if (e.target.matches('#pcall, [data-pick]')) count(); });
  $('.stack', main).addEventListener('click', (e) => {
    const b = e.target.closest('button'), d = b?.dataset;
    if (!b) return;
    const ex = extrasNow();
    if (d.open) openRow(v.rows.find((r) => r.id === d.open));
    else if (b.id === 'pcmark') { const rows = picked(); mark(rows.flatMap((r) => open(r).map((p) => seen(p.key, r))), $('#pcn', main).innerHTML); }
    else if (d.yes) busy(b, async () => { const x = ex[d.yes]; await setMatch(x.place, x.key, x.suggest); toast('Saved'); again(); });
    else if (d.find) choose(ex[d.find]);
    else if (d.only) { const x = ex[d.only]; mark([{ place: x.place, other_key: x.key, price_h: x.price_h }], `<span data-noi18n>${prcName(byKey.get(x.place))}</span>: <b data-noi18n dir="auto">${prcName(x)}</b>`); }
    else if (d.end) busy(b, () => end(d.end));
  });
  wireExport(main, 'price-check', () => {
    const said = (c) => (c.note ? `On purpose: ${c.note.reason}` : c.state === 'SAME' ? '' : c.hidden ? 'Hidden there' : PRC_STATE[c.state][0]);
    return [{ name: 'Prices', header: ['Item', 'Item (Arabic)', 'Category', 'Size', 'Till', ...inPlace().flatMap((p) => [p.name_en, `${p.name_en}: should be`, `${p.name_en}: check`])],
      rows: rowsNow().map((r) => [r.name_en || '', r.name_ar || '', r.category_en || '', r.size || '', sarNum(r.price_h), ...inPlace().flatMap((p) => { const c = r.cells[p.key]; return [sarNum(c.price_h), sarNum(c.expected_h), said(c)]; })]) },
    { name: 'Not on the till', header: ['Where', 'Item', 'Item (Arabic)', 'Size', 'Price', 'Check'], rows: extrasNow().map((x) => [byKey.get(x.place).name_en, x.name_en || '', x.name_ar || '', x.size_en || x.size_ar || '', sarNum(x.price_h), x.note ? `On purpose: ${x.note.reason}` : ''])}];
  });
  draw();
}

// ───────────────────────── the delivery apps ─────────────────────────
async function PricePlaces(main) {
  const v = await GET('/api/price-check');
  const list = v.places.filter((p) => p.key !== 'APP');
  const again = () => PricePlaces(main);
  main.innerHTML = head('Price Check', 'The delivery apps that sell our food, and each one’s own price list', '<button class="btn primary" id="pcadd">Add delivery app</button>') + `<div class="stack"><div class="card">${prcTabs('places')}
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Delivery app</th><th class="num">Markup</th><th class="num">Allowed difference (SAR)</th><th class="num">Prices</th><th>Last changed</th><th></th></tr></thead><tbody>
    ${list.map((p) => `<tr class="${p.active ? '' : 'dim'}"><td><b data-noi18n>${prcName(p)}</b>${p.active ? '' : ' <span class="badge">Switched off</span>'}</td><td class="num" data-noi18n>${p.markup_bp / 100}%</td><td class="num">${sar(p.allow_h)}</td><td class="num">${p.lines ? n0(p.lines) : '<span class="muted">None yet</span>'}</td>
      <td>${p.list_at ? `${fmtTime(p.list_at)}<div class="muted" data-noi18n dir="auto">${esc([p.list_by_name, p.file_name].filter(Boolean).join(' · '))}</div>` : '—'}</td>
      <td class="nowrap"><button class="btn sm" data-edit="${p.id}">Edit</button> <a class="btn sm" href="#/price-check/list/${p.id}">Upload prices</a></td></tr>`).join('') || '<tr><td colspan="6" class="empty">No delivery apps yet. Add the first one, for example HungerStation or Jahez.</td></tr>'}</tbody></table></div>
    <div class="card-b muted">Markup is what the delivery app’s prices should be above the till’s, 0 when they should be the same. A single price can also be typed on the Prices tab: press Details beside the item.</div></div></div>`;
  const edit = async (p) => {
    const ok = await dialog({ title: p ? 'Edit delivery app' : 'Add delivery app', body: `<div class="form-grid"><label class="f">Name (English)<input class="input" name="name_en" required maxlength="60" dir="ltr" value="${esc(p?.name_en || '')}"></label><label class="f">Name (Arabic)<input class="input" name="name_ar" required maxlength="60" dir="rtl" value="${esc(p?.name_ar || '')}"></label>
      <label class="f">Markup above the till (%)<input class="input" name="markup" inputmode="decimal" value="${p ? p.markup_bp / 100 : 0}"></label><label class="f">Allowed difference (SAR)<input class="input" name="allow" inputmode="decimal" value="${p ? sarIn(p.allow_h) : '0.50'}"></label></div>
      ${p ? `<label class="row" style="gap:6px"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}><span>Compare its prices with the till</span></label>` : ''}`,
      onOk: async (f) => { const b = { name_en: f.elements.name_en.value, name_ar: f.elements.name_ar.value, markup: f.elements.markup.value, allow: f.elements.allow.value, ...(p ? { active: f.elements.active.checked } : {}) };
        return p ? api('PUT', `/api/price-check/places/${p.id}`, b) : api('POST', '/api/price-check/places', b); } });
    if (!ok) return;
    toast('Saved'); if (p) again(); else location.hash = `#/price-check/list/${ok.id}`;
  };
  $('#pcadd', main).onclick = () => edit(null);
  $$('[data-edit]', main).forEach((b) => { b.onclick = () => edit(list.find((p) => p.id === Number(b.dataset.edit))); });
}

// ───────────────────────── a delivery app's price file ─────────────────────────
const PRC_FIELDS = { name_en: 'Item name', name_ar: 'Item name (Arabic)', size: 'Size', price: 'Price (SAR, with VAT)' };
const PRC_FIND = { price: ['price in the app', 'price', 'item price', 'selling price', 'price sar', 'السعر', 'سعر'], name_en: ['item', 'item name', 'name', 'name en', 'product', 'product name', 'english name', 'item (english)', 'اسم الصنف', 'الصنف', 'المنتج'],
  name_ar: ['item (arabic)', 'item name (arabic)', 'arabic name', 'name ar', 'name (arabic)', 'الاسم بالعربي', 'الاسم العربي'], size: ['size', 'variant', 'option', 'variation', 'الحجم'] };

async function PriceListUpload(main, { id }) {
  const v = await GET('/api/price-check');
  const p = v.places.find((x) => x.id === Number(id));
  if (!p) { location.replace('#/price-check?tab=places'); return; }
  const st = { file: null, sheets: null, sheet: 0, header: 0, map: {}, lines: null, result: null };
  const pickSheet = () => { const d = SheetReader.detect(st.sheets[st.sheet].rows, PRC_FIND); st.header = d.header_row; st.map = d.mapping; };
  const draw = () => {
    const sh = st.sheets?.[st.sheet], res = st.result, bad = res ? res.rows.filter((r) => r.problem) : [], moved = res ? res.rows.filter((r) => !r.problem && r.was_h != null && r.was_h !== r.price_h) : [];
    const colOpts = (cur) => `<option value="">Not in the file</option>${(sh.rows[st.header] || []).map((h, i) => `<option value="${i}" ${String(cur) === String(i) ? 'selected' : ''} data-noi18n>${esc(colName(i))}${h ? ' · ' + esc(String(h).slice(0, 40)) : ''}</option>`).join('')}`;
    main.innerHTML = head('Upload prices', `<b data-noi18n>${prcName(p)}</b> · <span>from an Excel (.xlsx) or CSV file. Nothing is saved until you confirm.</span>`, '<a class="btn" href="#/price-check?tab=places">Back</a><button class="btn" id="pctpl">Download the till’s menu to fill in</button>') + `<div class="stack">
      <div class="card card-b stack"><h3 style="margin:0"><span data-noi18n>1 · </span><span>Choose the file</span></h3><input type="file" id="pcfile" aria-label="Choose the file" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
        <div class="muted">${st.file ? `<span data-noi18n>${esc(st.file)}</span>` : 'The menu file from the delivery app’s own site works, or the till’s menu from the button above with a price written beside each item.'}</div></div>
      ${sh ? `<div class="card card-b stack"><h3 style="margin:0"><span data-noi18n>2 · </span><span>Tell us which column is which</span></h3><div class="form-grid">
          ${st.sheets.length > 1 ? `<label class="f">Sheet<select class="input" id="pcsheet">${st.sheets.map((s, i) => `<option value="${i}" ${i === st.sheet ? 'selected' : ''} data-noi18n>${esc(s.name)}</option>`).join('')}</select></label>` : ''}
          <label class="f">The headings are in row<select class="input" id="pchead">${sh.rows.slice(0, 20).map((_, i) => `<option value="${i}" ${i === st.header ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>
          ${Object.entries(PRC_FIELDS).map(([k, l]) => `<label class="f">${l}<select class="input pcmap" data-k="${k}">${colOpts(st.map[k])}</select></label>`).join('')}</div>
        <div class="tbl-wrap" style="max-height:260px;overflow:auto"><table class="t" data-noi18n><tbody>${sh.rows.slice(0, 8).map((row, i) => `<tr class="${i === st.header ? 'warnrow' : ''}"><td class="muted">${i + 1}</td>${row.map((c) => `<td dir="auto">${esc(String(c).slice(0, 60))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        <div class="row"><div class="grow muted"><span data-noi18n>${n0(Math.max(0, sh.rows.length - st.header - 1))}</span> <span>row(s) under the headings</span></div><button class="btn primary" id="pccheck">Check the prices</button></div></div>` : ''}
      ${res ? `<div class="card card-b stack" id="pcres"><h3 style="margin:0"><span data-noi18n>3 · </span><span>Look, then save</span></h3>
        <div class="tiles">${[['new', 'New'], ['changed', 'Changed price'], ['same', 'No change'], ['gone', 'No longer in the list'], ['no_price', 'Without a price: not sold there'], ['left_out', 'Left out']].map(([k, l]) => `<div class="card tile ${k === 'left_out' && res.counts[k] ? 'hot' : ''}"><div class="v" data-noi18n>${n0(res.counts[k])}</div><div class="l">${l}</div></div>`).join('')}</div>
        ${bad.length ? `<div class="note warn"><b>Some rows cannot be read and are left out.</b> <span>Correct them in the file and choose it again, or save without them.</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Row</th><th>Item there</th><th>Size</th><th>Price SAR</th><th>Problem</th></tr></thead><tbody>${bad.slice(0, 100).map((r) => `<tr><td class="muted" data-noi18n>${r.row}</td><td data-noi18n dir="auto">${esc(r.name_en || r.name_ar || '—')}</td><td data-noi18n dir="auto">${esc(r.size || '—')}</td><td data-noi18n dir="auto">${esc(r.price || '—')}</td><td class="neg">${esc(r.problem)}</td></tr>`).join('')}</tbody></table></div>` : ''}
        ${moved.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Changed price</th><th>Size</th><th class="num">Before</th><th class="num">Now</th></tr></thead><tbody>${moved.slice(0, 200).map((r) => `<tr><td data-noi18n dir="auto">${esc(r.name_en || r.name_ar)}</td><td data-noi18n dir="auto">${esc(r.size || '—')}</td><td class="num">${sar(r.was_h)}</td><td class="num"><b>${sar(r.price_h)}</b></td></tr>`).join('')}</tbody></table></div>` : ''}
        <div class="row"><div class="grow muted">Saving replaces this delivery app’s whole price list.</div><button class="btn primary" id="pcsave" ${res.counts.new + res.counts.changed + res.counts.same ? '' : 'disabled'}>Save the price list</button></div></div>` : ''}</div>`;
    $('#pctpl', main).onclick = () => { try { XLSX.download('price-list', [{ name: 'Prices', header: ['Item', 'Item (Arabic)', 'Size', 'Till price', 'Price in the app'], rows: v.rows.map((r) => [r.name_en || '', r.name_ar || '', r.size || '', sarNum(r.price_h), '']) }]); } catch (e) { toast(e.message, true); } };
    $('#pcfile', main).onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try { st.sheets = await SheetReader.read(file); } catch (x) { st.sheets = null; st.file = null; st.result = null; draw(); return toast(x.message, true); }
      st.file = file.name; st.sheet = Math.max(0, st.sheets.findIndex((s) => !s.hidden && s.rows.length)); st.result = null; pickSheet(); draw();
    };
    const sel = (q, fn) => { const e = $(q, main); if (e) e.onchange = () => { fn(Number(e.value)); st.result = null; draw(); }; };
    sel('#pcsheet', (n) => { st.sheet = n; pickSheet(); });
    sel('#pchead', (n) => { st.header = n; st.map = SheetReader.detect([st.sheets[st.sheet].rows[n]], PRC_FIND).mapping; });
    $$('.pcmap', main).forEach((e) => { e.onchange = () => { st.map[e.dataset.k] = e.value; if (st.result) { st.result = null; draw(); } }; });
    const send = (confirm) => api('PUT', `/api/price-check/places/${p.id}/list`, { file_name: st.file, lines: st.lines, confirm });
    const check = $('#pccheck', main);
    if (check) check.onclick = () => {
      const has = (k) => st.map[k] !== '' && st.map[k] != null;
      if (!has('price') || (!has('name_en') && !has('name_ar'))) return toast('Choose the columns for the item name and the price', true);
      const cols = Object.values(st.map).filter((x) => x !== '' && x != null).map(String);
      if (new Set(cols).size !== cols.length) return toast('Each column can be used only once', true);
      st.lines = [];
      st.sheets[st.sheet].rows.forEach((row, i) => { if (i <= st.header || row.every((c) => !c)) return; const o = { row: i + 1 }; for (const k of Object.keys(PRC_FIELDS)) if (has(k)) o[k] = row[Number(st.map[k])] ?? ''; st.lines.push(o); });
      if (!st.lines.length) return toast('The file has no rows to read', true);
      busy(check, async () => { st.result = await send(false); draw(); $('#pcres', main).scrollIntoView({ behavior: 'smooth' }); });
    };
    const save = $('#pcsave', main);
    if (save) save.onclick = () => busy(save, async () => { const r = await send(true); toast(tr('Price list saved')); prcSel.place = String(p.id); location.hash = '#/price-check'; return r; });
  };
  draw();
}
