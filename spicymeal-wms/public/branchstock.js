'use strict';
/* SpicyMeal ERP — branch stock: counts, waste, transfers, usage; photos; expiry list; head-office branch reports. */

const WASTE_REASON = { EXPIRED: 'Expired', DAMAGED: 'Damaged', SPILLED: 'Spilled or dropped', OVERCOOKED: 'Overcooked or badly prepared', RETURNED: 'Returned by a customer', OTHER: 'Other' };
const TRANSFER_STATE = { SENT: ['On its way', 'SUBMITTED'], RECEIVED: ['Received', 'RECEIVED'], REJECTED: ['Refused', 'REJECTED'], CANCELLED: ['Cancelled', 'REJECTED'] };
const trBadge = (s) => `<span class="badge b-${TRANSFER_STATE[s][1]}">${TRANSFER_STATE[s][0]}</span>`;

// ───────────────────────── photos ─────────────────────────
// Phone photos are several MB: shrink to 1280px JPEG in the browser before sending.
function shrinkPhoto(file, size = 1280) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, size / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); // a see-through picture would turn black as JPEG
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not a photo')); };
    img.src = url;
  });
}
// A photo chooser: returns { html, wire(root), get() }. Up to 3 photos, shown as thumbnails before sending.
function photoPicker(label) {
  let photos = [];
  const html = `<div class="photos"><label class="btn"><input type="file" accept="image/*" multiple hidden data-photo-in>${label}</label><span class="thumbs" data-photo-list></span></div>`;
  const draw = (root) => {
    $('[data-photo-list]', root).innerHTML = photos.map((p, i) => `<span class="thumb"><img src="${p}" alt=""><button type="button" class="thumb-x" data-photo-rm="${i}" aria-label="Remove photo">×</button></span>`).join('');
  };
  return { html, get: () => photos,
    wire(root) {
      $('[data-photo-in]', root).onchange = async (e) => {
        for (const f of [...e.target.files]) {
          if (photos.length >= 3) { toast('At most 3 photos', true); break; }
          try { photos.push(await shrinkPhoto(f)); } catch (err) { toast(err.message, true); }
        }
        e.target.value = ''; draw(root);
      };
      root.addEventListener('click', (e) => { const i = e.target.dataset.photoRm; if (i !== undefined) { photos = photos.filter((_, k) => k !== Number(i)); draw(root); } });
    } };
}
async function uploadPhotos(kind, refId, photos) {
  let failed = 0;
  for (const data of photos) { try { await api('POST', '/api/photos', { kind, ref_id: refId, data }); } catch { failed++; } }
  if (failed) toast(`${failed} photo(s) could not be saved`, true);
}
const photoStrip = (ids) => (ids && ids.length ? `<span class="thumbs">${ids.map((i) => `<a class="thumb" href="/api/photos/${i}" target="_blank" rel="noopener"><img src="/api/photos/${i}" alt="Photo" loading="lazy"></a>`).join('')}</span>` : '');

// ───────────────────────── item pictures ─────────────────────────
// Items with a picture show it small beside the name; a tap opens it large. Items without one look as before.
const itemPicUrl = (l) => `/api/items/${l.item_id ?? l.id}/photo?v=${encodeURIComponent(l.photo)}`;
const itemPic = (l) => (l.photo ? `<button type="button" class="item-pic no-print" data-itempic="${itemPicUrl(l)}" data-name="${esc(l.item_name)}" aria-label="Show the picture"><img src="${itemPicUrl(l)}" alt="" loading="lazy" decoding="async"></button>` : '');
const withPic = (l, name, wrap = 'div') => (l.photo ? `<div class="with-pic">${itemPic(l)}<div>${name}</div></div>` : wrap ? `<${wrap}>${name}</${wrap}>` : name);
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-itempic]'); if (!b) return;
  e.preventDefault();
  dialog({ title: b.dataset.name, rawTitle: true, ok: 'Close', cancel: null, body: `<img class="item-pic-big" src="${esc(b.dataset.itempic)}" alt="">` });
});
// The picture field of an item form: { html, wire(form), save(itemId) }. Nothing is sent until the form is saved.
function itemPicField(it) {
  let next; // undefined = unchanged, null = removed, text = a new picture
  const html = `<div class="f" style="margin-bottom:12px"><span>Picture (optional)</span><div class="row" style="align-items:center;gap:12px"><span class="item-pic big" data-pic-now></span>
    <label class="btn"><input type="file" accept="image/*" hidden data-pic-in><span data-pic-label></span></label><button type="button" class="btn ghost" data-pic-rm>Remove picture</button></div></div>`;
  return { html,
    wire(form, h) {
      const draw = () => {
        const src = next === undefined ? (it?.photo ? itemPicUrl(it) : '') : next || '';
        $('[data-pic-now]', form).innerHTML = src ? `<img src="${esc(src)}" alt="">` : '';
        $('[data-pic-now]', form).hidden = !src;
        $('[data-pic-label]', form).textContent = src ? 'Change picture' : 'Choose picture';
        $('[data-pic-rm]', form).hidden = !src;
      };
      $('[data-pic-in]', form).onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { next = await shrinkPhoto(f, 640); h.touch(); } catch { toast('That file is not a picture', true); }
        e.target.value = ''; draw();
      };
      $('[data-pic-rm]', form).onclick = () => { next = it?.photo ? null : undefined; h.touch(); draw(); };
      draw();
    },
    async save(itemId) {
      if (next === undefined) return;
      if (next) await api('PUT', `/api/items/${itemId}/photo`, { photo: next });
      else await api('DELETE', `/api/items/${itemId}/photo`);
    } };
}
// Only the picture, for the warehouse and factory managers on an item's own page.
async function editItemPicture(it) {
  const pic = itemPicField(it);
  const v = await dialog({ title: `${it.item_code} · ${it.item_name}`, rawTitle: true, ok: 'Save', body: pic.html, onOpen: pic.wire, onOk: async () => { await pic.save(it.id); return true; } });
  if (v) { state.items = null; toast('Saved'); }
  return v;
}

// ───────────────────────── branch: stock & waste ─────────────────────────
const stockTabs = (tab) => `<div class="seg" style="margin-bottom:14px">${[['count', 'Stock count'], ['waste', 'Waste'], ['transfers', 'Transfers'], ['returns', 'Returns'], ['usage', 'Usage']].map(([k, l]) => `<a class="${k === tab ? 'on' : ''}" href="#/stock?tab=${k}">${l}</a>`).join('')}</div>`;

async function BranchStock(main, params, query) {
  const tab = ['count', 'waste', 'transfers', 'returns', 'usage'].includes(query.tab) ? query.tab : 'count';
  return { count: BranchCount, waste: BranchWaste, transfers: BranchTransfers, returns: BranchReturns, usage: BranchUsage }[tab](main, query);
}

async function bothSources() { const srcs = await sources(); return (await Promise.all(srcs.map((s) => items(s.id)))).flat(); }

async function BranchCount(main) {
  const [list, counts] = await Promise.all([bothSources(), GET('/api/branch-stock/counts')]);
  const today = counts.find((c) => c.count_date === state.me.today);
  const have = new Map(today ? (await GET('/api/branch-stock/counts/' + today.id)).lines.map((l) => [l.item_id, l.quantity]) : []);
  const groups = categoriesOf(list).map((c) => [c, list.filter((i) => i.category === c)]);
  main.innerHTML = head('Stock & Waste', 'Count what is in the branch, record waste, and move stock between branches') + stockTabs('count') + `<div class="stack">
    <div class="note">Count at closing time. Enter only the items you counted; leave the others empty. A count shows how much the branch really used.</div>
    <div class="card"><div class="card-h no-print"><input class="input grow" id="search" placeholder="Search item or code… / بحث" style="min-width:180px">
      <label class="row" style="gap:6px;font-weight:600"><input type="checkbox" id="only"> Only items I entered</label></div>
    <div class="order-list">${groups.map(([c, arr]) => `<div class="grp"><div class="cat"><span>${esc(c)}</span></div>
      ${arr.map((i) => `<div class="irow ${have.has(i.id) ? 'has' : ''}" data-id="${i.id}" data-s="${esc((i.item_code + ' ' + i.item_name + ' ' + (i.item_name_ar || '')).toLowerCase())}">
        ${withPic(i, `<div class="iname">${esc(i.item_name)} <span class="code">${esc(i.item_code)}</span></div><div class="ar">${esc(i.item_name_ar || '')}</div>`)}
        <div class="stepper"><input class="qty" inputmode="numeric" pattern="[0-9]*" value="${have.has(i.id) ? have.get(i.id) : ''}" placeholder="—" aria-label="${esc(i.item_name)} quantity"></div></div>`).join('')}</div>`).join('')}
    </div></div>
    <div class="actionbar"><div class="grow" id="sum"></div><button class="btn primary lg" id="csave">${today ? 'Update today’s count' : 'Save today’s count'}</button></div>
    <div class="card"><div class="card-h"><h2>Earlier counts</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th class="num">Items counted</th><th>By</th></tr></thead><tbody>
    ${counts.map((c) => `<tr><td><b>${fmtDate(c.count_date)}</b></td><td class="num">${c.items}</td><td class="muted">${esc(c.created_by_name)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">No counts yet.</td></tr>'}</tbody></table></div></div></div>`;
  const read = () => {
    const lines = []; let bad = 0;
    for (const r of $$('.irow', main)) {
      const inp = $('.qty', r), s = inp.value.trim();
      const ok = s === '' || (Number.isInteger(Number(s)) && Number(s) >= 0);
      inp.classList.toggle('err', !ok); r.classList.toggle('has', ok && s !== '');
      if (!ok) bad++; else if (s !== '') lines.push({ item_id: Number(r.dataset.id), quantity: Number(s) });
    }
    $('#sum', main).innerHTML = bad ? '<span class="note bad">Whole numbers only</span>' : `<b>${lines.length}</b> item${lines.length === 1 ? '' : 's'} counted`;
    $('#csave', main).disabled = !!bad || !lines.length;
    return lines;
  };
  const filter = () => {
    const s = $('#search', main).value.trim().toLowerCase(), only = $('#only', main).checked;
    for (const r of $$('.irow', main)) r.hidden = (s && !r.dataset.s.includes(s)) || (only && !r.classList.contains('has'));
    for (const g of $$('.grp', main)) g.hidden = !$$('.irow', g).some((r) => !r.hidden);
  };
  main.addEventListener('input', (e) => { if (e.target.matches('.qty')) { state.dirty = true; read(); } if (e.target.id === 'search') filter(); });
  $('#only', main).onchange = filter;
  $('#csave', main).onclick = (e) => busy(e.target, async () => {
    const r = await api('POST', '/api/branch-stock/counts', { date: state.me.today, lines: read() });
    state.dirty = false; toast(`Count saved — ${r.items} item${r.items === 1 ? '' : 's'}`); router();
  });
  read();
}

async function cancelWasteEntry(btn) {
  const reason = await modal({ title: 'Cancel this waste record?', body: '<p>It leaves the waste report and the books. The record itself is kept with your reason.</p>', ok: 'Cancel the record', okClass: 'danger', cancel: 'Keep', input: 'Why is it cancelled?' });
  if (!reason) return;
  await busy(btn, async () => { await api('POST', `/api/branch-stock/waste/${btn.dataset.wcancel}/cancel`, { reason }); toast('Waste record cancelled'); router(); });
}
async function BranchWaste(main) {
  const [list, rows] = await Promise.all([bothSources(), GET('/api/branch-stock/waste')]);
  const pick = photoPicker('Add photo');
  main.innerHTML = head('Stock & Waste', 'Count what is in the branch, record waste, and move stock between branches') + stockTabs('waste') + `<div class="stack">
    <form class="card" id="wf"><div class="card-h"><h2>Record waste</h2></div>${itemPicker(list)}
      <div class="card-b filters">
        <label class="f grow">Item<input class="input" id="witem" list="items-dl" placeholder="Type code or name…" required autocomplete="off"></label>
        <label class="f">Quantity<input class="input" id="wqty" inputmode="numeric" pattern="[0-9]*" style="width:110px" required></label>
        <label class="f">Reason<select class="input" id="wreason">${Object.entries(WASTE_REASON).map(([k, l]) => opt(k, l)).join('')}</select></label>
        <label class="f">Date<input class="input" type="date" id="wdate" value="${state.me.today}" max="${state.me.today}" min="${addDays(state.me.today, -7)}"></label></div>
      <div class="card-b filters"><label class="f grow">Note<input class="input" id="wnote" placeholder="What happened"></label>${pick.html}</div>
      <div class="card-b"><button class="btn primary">Save waste</button></div></form>
    <div class="card"><div class="card-h"><h2>Last 30 days</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Item</th><th class="num">Quantity</th><th>Reason</th><th>Photos</th><th>By</th><th></th></tr></thead><tbody>
    ${rows.map((w) => `<tr><td>${fmtDate(w.waste_date)}</td><td><span class="code">${esc(w.item_code)}</span> ${esc(w.item_name)}</td><td class="num"><b>${n0(w.quantity)}</b></td>
      <td>${WASTE_REASON[w.reason] || esc(w.reason)}${w.note ? `<div class="muted">${esc(w.note)}</div>` : ''}</td><td>${photoStrip(w.photo_ids)}</td><td class="muted">${esc(w.created_by_name)}</td>
      <td>${w.waste_date >= addDays(state.me.today, -7) ? `<button class="btn sm" data-wcancel="${w.id}">Cancel</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No waste recorded.</td></tr>'}
    </tbody></table></div></div></div>`;
  pick.wire(main);
  main.addEventListener('click', (e) => { if (e.target.dataset.wcancel) cancelWasteEntry(e.target); });
  $('#wf', main).onsubmit = async (e) => {
    e.preventDefault();
    const it = findItem(list, $('#witem', main).value);
    if (!it) return toast('Unknown item — pick from the list', true);
    await busy($('button.primary', e.target), async () => {
      const r = await api('POST', '/api/branch-stock/waste', { date: $('#wdate', main).value, item_id: it.id, quantity: $('#wqty', main).value, reason: $('#wreason', main).value, note: $('#wnote', main).value });
      await uploadPhotos('WASTE', r.id, pick.get());
      toast('Waste recorded'); router();
    });
  };
}

const REQUEST_STATE = { WAITING: ['Waiting for approval', 'SUBMITTED'], APPROVED: ['Approved — to send', 'ACCEPTED'], SENT: ['Sent', 'RECEIVED'], REFUSED: ['Refused', 'REJECTED'], CANCELLED: ['Cancelled', 'REJECTED'] };
const rqBadge = (s) => `<span class="badge b-${REQUEST_STATE[s][1]}">${REQUEST_STATE[s][0]}</span>`;
// One line of a transfer: what was sent, and when less arrived, what arrived, came back and was lost
function trLine(l) {
  const short = l.received_quantity != null && l.received_quantity < l.quantity;
  const back = l.lost_quantity == null ? null : l.quantity - l.received_quantity - l.lost_quantity;
  return `<div><span class="code">${esc(l.item_code)}</span> ${esc(l.item_name)} — <b>${l.quantity}</b>${short ? `<span class="muted"> · <span>arrived</span> ${l.received_quantity}${l.lost_quantity == null ? '' : `, <span>came back</span> ${back}, <span>lost</span> ${l.lost_quantity}`}</span>` : ''}</div>`;
}
const rqLine = (l) => `<div><span class="code">${esc(l.item_code)}</span> ${esc(l.item_name)} — <b>${l.approved_quantity ?? l.quantity}</b>${l.approved_quantity != null && l.approved_quantity !== l.quantity ? `<span class="muted"> · <span>asked</span> ${l.quantity}</span>` : ''}</div>`;
const rqWho = (r) => (r.from_name ? `${esc(r.from_name)} → ${esc(r.to_name)}` : `<span>For</span> ${esc(r.to_name)} · <span class="muted">from any branch</span>`);
// A table of quantities to type, one per line: { html, read(form) → [{ item_id, [key]: n }] }
function qtyRows(lines, key, label, most) {
  return { html: `<div class="tbl-wrap"><table class="t"><thead><tr><th>Item</th><th class="num">${label}</th></tr></thead><tbody>
      ${lines.map((l) => `<tr><td><span class="code">${esc(l.item_code)}</span> ${esc(l.item_name)}<div class="muted">${most.label} ${most.of(l)}</div></td>
        <td class="num"><input class="qty" name="q${l.item_id}" inputmode="numeric" pattern="[0-9]*" required min="0" max="${most.of(l)}" type="number" value="${most.start(l)}" aria-label="${esc(l.item_name)}"></td></tr>`).join('')}</tbody></table></div>`,
    read: (form) => lines.map((l) => ({ item_id: l.item_id, [key]: Number(form.elements[`q${l.item_id}`].value) })) };
}
// Warns when a branch is about to send more than it can have (its last count plus what came in since, less what went out).
async function overMost(lines, most, list) {
  const over = lines.filter((l) => most && most[l.item_id] !== undefined && l.quantity > most[l.item_id]);
  if (!over.length) return true;
  const name = (id) => { const it = list.find((i) => i.id === id); return it ? `${it.item_code} ${it.item_name}` : id; };
  return modal({ title: 'More than the branch has?', ok: 'Send anyway', cancel: 'Go back',
    body: `<p>By your counts and deliveries, your branch cannot have this much:</p><ul>${over.map((l) => `<li>${esc(name(l.item_id))}: <b>${l.quantity}</b> — <span>at most</span> ${most[l.item_id]}</li>`).join('')}</ul><p class="muted">Check the quantities, or send anyway if your count is out of date.</p>` });
}

async function BranchTransfers(main) {
  const [list, rows, reqs, branches, most] = await Promise.all([bothSources(), GET('/api/branch-stock/transfers'), GET('/api/branch-stock/requests'), GET('/api/branch-list'), GET('/api/branch-stock/most')]);
  const me = state.me.branch_id;
  const incoming = rows.filter((t) => t.status === 'SENT' && t.to_branch_id === me);
  const toSettle = rows.filter((t) => t.to_settle && t.from_branch_id === me);
  const toSend = reqs.filter((r) => r.status === 'APPROVED' && r.from_branch_id === me);
  const mine = reqs.filter((r) => r.asked_by_branch === me && ['WAITING', 'APPROVED'].includes(r.status));
  const lineText = (t) => t.lines.map(trLine).join('');
  const when = (t) => `<div class="muted">${fmtTime(t.created_at)}${t.note ? ' · ' + esc(t.note) : ''}</div>`;
  main.innerHTML = head('Stock & Waste', 'Count what is in the branch, record waste, and move stock between branches') + stockTabs('transfers') + `<div class="stack">
    ${incoming.length ? `<div class="card"><div class="card-h"><h2>Coming to you</h2></div><div class="tbl-wrap"><table class="t"><tbody>
      ${incoming.map((t) => `<tr><td><b>From ${esc(t.from_name)}</b>${when(t)}</td><td>${lineText(t)}</td>
        <td style="white-space:nowrap"><button class="btn primary sm" data-tr="${t.id}" data-a="receive">Received</button> <button class="btn sm" data-tr="${t.id}" data-a="refuse">Refuse</button></td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${toSettle.length ? `<div class="card"><div class="card-h"><h2>Arrived short: what happened to the rest?</h2></div><div class="tbl-wrap"><table class="t"><tbody>
      ${toSettle.map((t) => `<tr><td><b>To ${esc(t.to_name)}</b>${when(t)}</td><td>${lineText(t)}</td>
        <td style="white-space:nowrap"><button class="btn primary sm" data-tr="${t.id}" data-a="settle">Came back or lost</button></td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${toSend.length ? `<div class="card"><div class="card-h"><h2>Approved: send it</h2></div><div class="tbl-wrap"><table class="t"><tbody>
      ${toSend.map((r) => `<tr><td><b>To ${esc(r.to_name)}</b>${when(r)}${r.decide_note ? `<div class="muted">${esc(r.decide_note)}</div>` : ''}</td><td>${r.lines.map(rqLine).join('')}</td>
        <td style="white-space:nowrap"><button class="btn primary sm" data-rq="${r.id}" data-a="send">Sent</button> ${r.asked_by_branch !== me ? `<button class="btn sm" data-rq="${r.id}" data-a="cannot">Can’t send</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="card"><div class="card-h"><h2>Ask to move stock</h2></div>${itemPicker(list)}
      <div class="card-b"><div class="note">Management approves every move. To send stock, choose the branch; to ask for stock, choose <b>For my branch</b> and management picks who sends it.</div></div>
      <div class="card-b filters"><label class="f grow">To branch<select class="input" id="tto">${opt('', 'Select branch ▾')}${opt('ASK', 'For my branch (ask for stock)')}${branches.filter((b) => b.id !== me).map((b) => opt(b.id, b.branch_name)).join('')}</select></label>
        <label class="f grow">Note<input class="input" id="tnote" placeholder="e.g. Who is carrying it, or why you need it"></label></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th style="width:60%">Item</th><th class="num">Quantity</th><th></th></tr></thead><tbody id="tl"></tbody></table></div>
      <div class="card-b row"><button class="btn" id="tadd">+ Add line</button><span class="grow"></span><button class="btn primary" id="tsend">Send for approval</button></div></div>
    ${mine.length ? `<div class="card"><div class="card-h"><h2>Your requests</h2></div><div class="tbl-wrap"><table class="t"><tbody>
      ${mine.map((r) => `<tr><td><b>${rqWho(r)}</b>${when(r)}</td><td>${r.lines.map(rqLine).join('')}</td><td>${rqBadge(r.status)}${r.decide_note ? `<div class="muted">${esc(r.decide_note)}</div>` : ''}</td>
        <td><button class="btn sm" data-rq="${r.id}" data-a="cancel">Cancel</button></td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="card"><div class="card-h"><h2>Transfers</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>From → To</th><th>Items</th><th>Status</th><th></th></tr></thead><tbody>
    ${rows.map((t) => `<tr><td>${fmtTime(t.created_at)}</td><td><b>${esc(t.from_name)} → ${esc(t.to_name)}</b>${t.note ? `<div class="muted">${esc(t.note)}</div>` : ''}</td><td>${lineText(t)}</td>
      <td>${trBadge(t.status)}${t.missing ? `<div class="muted"><span>${t.missing}</span> <span>missing</span>${t.to_settle ? ' · <span>not answered yet</span>' : ''}</div>` : ''}${t.decide_note ? `<div class="muted">${esc(t.decide_note)}</div>` : ''}${t.settle_note ? `<div class="muted">${esc(t.settle_note)}</div>` : ''}</td>
      <td>${t.status === 'SENT' && t.from_branch_id === me ? `<button class="btn sm" data-tr="${t.id}" data-a="cancel">Cancel</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No transfers yet.</td></tr>'}
    </tbody></table></div></div>
    ${reqs.length ? `<div class="card"><div class="card-h"><h2>Requests</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>From → To</th><th>Items</th><th>Status</th></tr></thead><tbody>
      ${reqs.map((r) => `<tr><td>${fmtTime(r.created_at)}</td><td><b>${rqWho(r)}</b>${r.note ? `<div class="muted">${esc(r.note)}</div>` : ''}</td><td>${r.lines.map(rqLine).join('')}</td><td>${rqBadge(r.status)}${r.decide_note ? `<div class="muted">${esc(r.decide_note)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div></div>` : ''}</div>`;
  const addLine = () => {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td><input class="input it" list="items-dl" placeholder="Type code or name…" style="width:100%"></td><td class="num"><input class="qty" inputmode="numeric" pattern="[0-9]*" placeholder="0"></td><td><button class="btn sm ghost rm">Remove</button></td>';
    $('#tl', main).appendChild(tr); return tr;
  };
  addLine();
  $('#tadd', main).onclick = () => $('.it', addLine()).focus();
  const act = (btn, url, body, done) => busy(btn, async () => { await api('POST', url, body); toast(done); router(); });
  main.addEventListener('click', async (e) => {
    if (e.target.matches('.rm')) return e.target.closest('tr').remove();
    const a = e.target.dataset.a, tid = e.target.dataset.tr, rid = e.target.dataset.rq;
    if (tid) {
      const t = rows.find((x) => x.id === Number(tid));
      if (a === 'receive') {
        const q = qtyRows(t.lines, 'received_quantity', 'Arrived', { label: 'Sent', of: (l) => l.quantity, start: (l) => l.quantity });
        const v = await dialog({ title: 'What arrived?', ok: 'Received', body: `<p class="muted">Already filled with what was sent. Change only what is different; the sending branch then says what happened to the rest.</p>${q.html}`, onOk: (f) => q.read(f) });
        if (!v) return;
        return act(e.target, '/api/branch-stock/transfers/' + tid, { action: 'receive', lines: v }, 'Marked as received');
      }
      if (a === 'settle') {
        const short = t.lines.filter((l) => l.received_quantity != null && l.received_quantity < l.quantity);
        const q = qtyRows(short, 'back_quantity', 'Came back', { label: 'Missing', of: (l) => l.quantity - l.received_quantity, start: () => 0 });
        const v = await dialog({ title: 'What happened to the missing stock?', ok: 'Save', body: `<p class="muted">Type how much came back to your branch. The rest counts as lost, and management is told.</p>${q.html}<label class="f" style="margin-top:10px">What happened<textarea class="input" rows="2" name="why"></textarea></label>`,
          onOk: (f) => ({ lines: q.read(f), note: f.elements.why.value.trim() || null }) });
        if (!v) return;
        return act(e.target, '/api/branch-stock/transfers/' + tid, { action: 'settle', ...v }, 'Saved');
      }
      let note = null;
      if (a === 'refuse') { note = await modal({ title: 'Refuse this transfer?', input: 'Reason', ok: 'Refuse' }); if (!note) return; }
      if (a === 'cancel' && !await modal({ title: 'Cancel this transfer?', ok: 'Cancel transfer', cancel: 'Keep' })) return;
      return act(e.target, '/api/branch-stock/transfers/' + tid, { action: a, note }, { refuse: 'Transfer refused', cancel: 'Transfer cancelled' }[a]);
    }
    if (!rid) return;
    const r = reqs.find((x) => x.id === Number(rid));
    if (a === 'send') {
      const q = qtyRows(r.lines, 'quantity', 'Sending', { label: 'Approved', of: (l) => l.approved_quantity, start: (l) => l.approved_quantity });
      const v = await dialog({ title: `Send to ${r.to_name}`, ok: 'Sent', body: `<p class="muted">Lower a quantity if you cannot send all of it.</p>${q.html}<label class="f" style="margin-top:10px">Note<input class="input" name="why" placeholder="e.g. Who is carrying it"></label>`, onOk: (f) => ({ lines: q.read(f), note: f.elements.why.value.trim() || null }) });
      if (!v || !await overMost(v.lines, most, list)) return;
      return act(e.target, '/api/branch-stock/requests/' + rid, { action: 'send', ...v }, 'Transfer sent — the other branch must confirm it');
    }
    if (a === 'cannot') { const note = await modal({ title: 'You cannot send this?', body: '<p>Management will choose another branch.</p>', input: 'Why not', ok: 'Send back' }); if (!note) return; return act(e.target, '/api/branch-stock/requests/' + rid, { action: 'cannot', note }, 'Sent back to management'); }
    if (a === 'cancel') { if (!await modal({ title: 'Cancel this request?', ok: 'Cancel request', cancel: 'Keep' })) return; return act(e.target, '/api/branch-stock/requests/' + rid, { action: 'cancel' }, 'Request cancelled'); }
  });
  $('#tsend', main).onclick = (e) => busy(e.target, async () => {
    const lines = [];
    for (const tr of $$('#tl tr', main)) {
      const v = $('.it', tr).value.trim(), q = $('.qty', tr).value.trim();
      if (!v && !q) continue;
      const it = findItem(list, v);
      if (!it || !(Number.isInteger(Number(q)) && Number(q) > 0)) throw new Error('Complete or remove incomplete lines');
      lines.push({ item_id: it.id, quantity: Number(q) });
    }
    const to = $('#tto', main).value, note = $('#tnote', main).value;
    if (!to) throw new Error('Choose the branch');
    if (to === 'ASK') { await api('POST', '/api/branch-stock/requests', { note, lines }); toast('Sent for approval — management chooses who sends it'); return router(); }
    if (!await overMost(lines, most, list)) return;
    await api('POST', '/api/branch-stock/transfers', { to_branch_id: to, note, lines });
    toast('Sent for approval — you can send it once management approves'); router();
  });
}

// What the sales explain, under the usage table: how the expected figure is worked out, and how much of what was sold has no recipe yet.
function usageSalesNote(u, money) {
  const s = u.sales;
  if (!s) return '';
  const how = '<span>Expected from sales = portions sold between the two counts × the menu recipes. Difference = used − expected from sales. — under Expected from sales means no recipe of what was sold uses the item.</span>';
  if (!s.linked) return `${how} <span class="neg">No till is linked to this branch, so there are no sales to compare with.</span>`;
  const unread = s.orders_unread ? ` <span class="neg">The items of ${n0(s.orders_unread)} of ${n0(s.orders)} orders are not read from the till yet, so the expected figures are too low.</span>` : '';
  if (!s.portions) return unread ? how + unread : `${how} <span>No sales were found between the two counts.</span>`;
  if (!s.without_recipe) return `${how}${unread} <span>${n0(s.portions)} portions sold, all with a recipe.</span>`;
  const top = s.missing.slice(0, 5).map((m) => `<span data-noi18n dir="auto" style="display:inline-block">${esc((LANG === 'ar' && m.name_ar) || m.name || '—')}${m.size ? ` (${esc(m.size)})` : ''}: ${n0(m.portions)}</span>`).join(' · ');
  return `${how}${unread} <span class="neg">${n0(s.without_recipe)} of ${n0(s.portions)} portions sold have no menu recipe, so the expected figures may be too low.</span>
    <span>Most sold without a recipe:</span> ${top}${money ? ' <a href="#/recipes?tab=menu">Menu recipes</a>' : ''}`;
}
const usageGap = (v, f) => (v == null ? '—' : `<span dir="ltr">${v > 0 ? '+' : ''}${f(v)}</span>`); // the sign stays before the number in Arabic too

function usageTable(u, money) {
  const red = (l) => u.sales?.enough && l.gap >= 1; // counts are whole numbers, so less than 1 is only rounding; with recipes missing nothing is judged
  if (!u.ready) return '<div class="note">Usage appears after two stock counts. Count today, count again later, and the system works out what was used in between.</div>';
  return `<div class="card"><div class="card-h"><h2>${esc(u.branch.branch_name)} · ${fmtDate(u.from)} → ${fmtDate(u.to)}</h2>
      ${money ? `<span class="muted">Used SAR ${sar(u.used_value_h)} · Waste SAR ${sar(u.waste_value_h)}${u.over_value_h ? ` · <span class="${u.lines.some(red) ? 'neg' : ''}">Used above expected SAR ${sar(u.over_value_h)}</span>` : ''}${u.under_value_h ? ` · Used below expected SAR ${sar(u.under_value_h)}` : ''}</span>` : ''}</div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Item</th><th class="num">Used</th><th class="num">Expected from sales</th><th class="num">Difference</th>${money ? '<th class="num">Difference SAR</th><th class="num">Used SAR</th>' : ''}<th class="num">Opening count</th><th class="num">Received</th><th class="num">Transfers in</th><th class="num">Transfers out</th><th class="num">Waste</th><th class="num">Returned</th><th class="num">Closing count</th></tr></thead><tbody>
    ${u.lines.map((l) => `<tr><td><span class="code">${esc(l.item_code)}</span> ${esc(l.item_name)}</td><td class="num ${l.used < 0 ? 'neg' : ''}"><b>${n0(l.used)}</b></td><td class="num">${n0(l.expected)}</td>
      <td class="num ${red(l) ? 'neg' : ''}">${usageGap(l.gap, n0)}</td>${money ? `<td class="num ${red(l) ? 'neg' : ''}">${usageGap(l.gap_value_h, sar)}</td><td class="num">${l.used_value_h == null ? '—' : sar(l.used_value_h)}</td>` : ''}
      <td class="num">${n0(l.opening)}</td><td class="num">${n0(l.received)}</td><td class="num">${l.transfers_in || '—'}</td><td class="num">${l.transfers_out || '—'}</td><td class="num ${l.waste ? 'neg' : ''}">${l.waste || '—'}</td><td class="num">${l.returned || '—'}</td><td class="num">${n0(l.closing)}</td></tr>`).join('') || `<tr><td colspan="${money ? 13 : 11}" class="empty">No item was counted in both counts.</td></tr>`}
    </tbody></table></div>
    <div class="card-b muted"><div>Used = opening count + received + transfers in − transfers out − waste − returned to the warehouse or factory − closing count.${u.negative ? ` <span class="neg">${u.negative} item(s) show a negative figure: a count or a receipt is probably wrong.</span>` : ''}${u.not_comparable ? ` ${u.not_comparable} item(s) were not in the earlier count.` : ''}</div>
      <div>${usageSalesNote(u, money)}</div></div></div>`;
}

async function BranchUsage(main, query) {
  const u = await GET('/api/branch-stock/usage' + (query.count_id ? '?count_id=' + query.count_id : ''));
  main.innerHTML = head('Stock & Waste', 'Count what is in the branch, record waste, and move stock between branches') + stockTabs('usage') + `<div class="stack">${usageTable(u, false)}</div>`;
}

// ───────────────────────── head office: branch stock reports ─────────────────────────
async function BranchStockReport(main, params, query) {
  const tab = ['waste', 'usage', 'transfers', 'returns', 'counts'].includes(query.tab) ? query.tab : 'waste';
  const tabs = `<div class="seg" style="margin-bottom:14px">${[['waste', 'Branch waste'], ['usage', 'Branch usage'], ['transfers', 'Transfers'], ['returns', 'Returns'], ['counts', 'Monthly counts']].map(([k, l]) => `<a class="${k === tab ? 'on' : ''}" href="#/branch-stock?tab=${k}">${l}</a>`).join('')}</div>`;
  const top = head('Branch Stock', 'What branches waste, use and pass to each other', tab === 'waste' ? mailButton('branch-waste') : '');
  if (tab === 'waste') {
    const f = { from: query.from || state.me.today.slice(0, 8) + '01', to: query.to || state.me.today };
    const r = await GET('/api/reports/branch-waste?' + qs(f));
    const tbl = (title, rows, first, label) => `<div class="card"><div class="card-h"><h2>${title}</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>${first}</th><th class="num">Entries</th><th class="num">Quantity</th><th class="num">Value SAR</th></tr></thead><tbody>
      ${rows.map((x) => `<tr><td>${label(x)}</td><td class="num">${x.entries}</td><td class="num">${n0(x.quantity)}</td><td class="num">${sar(x.value_h)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">No waste recorded in this period.</td></tr>'}</tbody></table></div></div>`;
    main.innerHTML = top + tabs + `<div class="stack">
      <form class="card card-b filters no-print" id="wf"><label class="f">From<input class="input" type="date" name="from" value="${f.from}"></label><label class="f">To<input class="input" type="date" name="to" value="${f.to}"></label><button class="btn primary">Show</button>
        <span class="grow"></span><b>Total SAR ${sar(r.total_h)}</b></form>
      ${tbl('By branch', r.by_branch, 'Branch', (x) => esc(x.label))}${tbl('By reason', r.by_reason, 'Reason', (x) => WASTE_REASON[x.key] || esc(x.key))}${tbl('By item', r.by_item, 'Item', (x) => esc(x.label))}
      <div class="card"><div class="card-h"><h2>Every entry</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Branch</th><th>Item</th><th class="num">Quantity</th><th class="num">Value SAR</th><th>Reason</th><th>Photos</th></tr></thead><tbody>
      ${r.rows.map((w) => `<tr><td>${fmtDate(w.waste_date)}</td><td>${esc(w.branch_name)}</td><td><span class="code">${esc(w.item_code)}</span> ${esc(w.item_name)}</td><td class="num">${n0(w.quantity)}</td><td class="num">${w.unit_cost_h == null ? '—' : sar(w.unit_cost_h * w.quantity)}</td>
        <td>${WASTE_REASON[w.reason] || esc(w.reason)}${w.note ? `<div class="muted">${esc(w.note)}</div>` : ''}</td><td>${photoStrip(w.photo_ids)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No waste recorded in this period.</td></tr>'}</tbody></table></div></div></div>`;
    $('#wf', main).onsubmit = (e) => { e.preventDefault(); location.hash = '#/branch-stock?' + qs({ tab: 'waste', ...Object.fromEntries(new FormData(e.target)) }); };
    return;
  }
  if (tab === 'usage') {
    const branches = await GET('/api/branch-list');
    const u = query.branch_id ? await GET('/api/branch-stock/usage?' + qs({ branch_id: query.branch_id, count_id: query.count_id })) : null;
    main.innerHTML = top + tabs + `<div class="stack">
      <form class="card card-b filters no-print" id="uf"><label class="f grow">Branch<select class="input" name="branch_id">${opt('', 'Select branch ▾', query.branch_id)}${branches.map((b) => opt(b.id, b.branch_name, query.branch_id)).join('')}</select></label>
        ${u && u.counts.length > 1 ? `<label class="f">Up to the count of<select class="input" name="count_id">${u.counts.slice(0, -1).map((c) => opt(c.id, fmtDate(c.count_date), u.count_id)).join('')}</select></label>` : ''}<button class="btn primary">Show</button></form>
      ${u ? usageTable(u, true) : '<div class="note">Select a branch to see what it used between its last two stock counts.</div>'}</div>`;
    $('#uf', main).onsubmit = (e) => { e.preventDefault(); location.hash = '#/branch-stock?' + qs({ tab: 'usage', ...Object.fromEntries(new FormData(e.target)) }); };
    return;
  }
  if (tab === 'returns') { main.innerHTML = top + tabs + returnsTable(await GET('/api/branch-stock/returns'), false); return; }
  if (tab === 'counts') return CountBoard(main, top + tabs, query);
  const [rows, reqs] = await Promise.all([GET('/api/branch-stock/transfers'), GET('/api/branch-stock/requests')]);
  const boss = ['ADMIN', 'CFO'].includes(state.me.role);
  const waiting = reqs.filter((r) => r.status === 'WAITING');
  main.innerHTML = top + tabs + `<div class="stack">
    ${waiting.length ? `<div class="card"><div class="card-h"><h2>Waiting for approval</h2></div><div class="tbl-wrap"><table class="t"><tbody>
      ${waiting.map((r) => `<tr><td><b>${rqWho(r)}</b><div class="muted">${fmtTime(r.created_at)} · ${esc(r.created_by_name)}${r.note ? ' · ' + esc(r.note) : ''}</div>${r.decide_note ? `<div class="muted">${esc(r.decide_note)}</div>` : ''}</td><td>${r.lines.map(rqLine).join('')}</td>
        <td style="white-space:nowrap">${boss ? `<button class="btn primary sm" data-rq="${r.id}" data-a="approve">Approve</button> <button class="btn sm" data-rq="${r.id}" data-a="refuse">Refuse</button>` : rqBadge(r.status)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="card"><div class="card-h"><h2>Transfers</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>From → To</th><th>Items</th><th>Status</th></tr></thead><tbody>
    ${rows.map((t) => `<tr><td>${fmtTime(t.created_at)}</td><td><b>${esc(t.from_name)} → ${esc(t.to_name)}</b>${t.note ? `<div class="muted">${esc(t.note)}</div>` : ''}</td>
      <td>${t.lines.map(trLine).join('')}</td><td>${trBadge(t.status)}${t.missing ? `<div class="muted"><span>${t.missing}</span> <span>missing</span>${t.to_settle ? ' · <span>not answered yet</span>' : ''}</div>` : ''}${t.decide_note ? `<div class="muted">${esc(t.decide_note)}</div>` : ''}${t.settle_note ? `<div class="muted">${esc(t.settle_note)}</div>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">No transfers yet.</td></tr>'}
    </tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Requests</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>From → To</th><th>Items</th><th>Status</th></tr></thead><tbody>
    ${reqs.map((r) => `<tr><td>${fmtTime(r.created_at)}</td><td><b>${rqWho(r)}</b>${r.note ? `<div class="muted">${esc(r.note)}</div>` : ''}</td><td>${r.lines.map(rqLine).join('')}</td><td>${rqBadge(r.status)}${r.decide_note ? `<div class="muted">${esc(r.decide_note)}</div>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">No requests yet.</td></tr>'}
    </tbody></table></div></div></div>`;
  main.addEventListener('click', async (e) => {
    const a = e.target.dataset.a, rid = e.target.dataset.rq;
    if (!rid) return;
    const r = reqs.find((x) => x.id === Number(rid));
    if (a === 'refuse') {
      const note = await modal({ title: 'Refuse this request?', input: 'Reason', ok: 'Refuse' });
      if (!note) return;
      return busy(e.target, async () => { await api('POST', '/api/branch-stock/requests/' + rid, { action: 'refuse', note }); toast('Request refused'); router(); });
    }
    if (a !== 'approve') return;
    const options = await GET(`/api/branch-stock/requests/${rid}/options`);
    const asks = !r.from_branch_id;
    const mostOf = (b, l) => (b ? b.most[l.item_id] ?? 0 : '—');
    const body = `${asks ? `<p class="muted">Choose the branch that sends it. Beside each branch: the most it can have of the first item asked for.</p>
      <label class="f">Sending branch<select class="input" name="from" required>${opt('', 'Select branch ▾')}${options.map((b) => opt(b.id, `${b.branch_name} — ${mostOf(b, r.lines[0])}`)).join('')}</select></label>` : `<p class="muted"><span>${esc(r.from_name)}</span> <span>asks to send this.</span> <span>Lower a quantity to approve less.</span></p>`}
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Item</th><th class="num">Asked</th><th class="num">Sender can have</th><th class="num">Approve</th></tr></thead><tbody>
      ${r.lines.map((l) => `<tr><td><span class="code">${esc(l.item_code)}</span> ${esc(l.item_name)}</td><td class="num">${l.quantity}</td><td class="num" data-most="${l.item_id}">${mostOf(asks ? null : options[0], l)}</td>
        <td class="num"><input class="qty" type="number" name="q${l.item_id}" min="0" max="${l.quantity}" value="${l.quantity}" required aria-label="${esc(l.item_name)}"></td></tr>`).join('')}</tbody></table></div>
      <label class="f" style="margin-top:10px">Note for the branches<input class="input" name="why"></label>`;
    const v = await dialog({ title: 'Approve this request', ok: 'Approve', body, wide: true,
      onOpen: (form) => { const sel = form.elements.from; if (sel) sel.onchange = () => { const b = options.find((x) => x.id === Number(sel.value)); for (const td of $$('[data-most]', form)) td.textContent = mostOf(b, { item_id: Number(td.dataset.most) }); }; },
      onOk: (f) => ({ from_branch_id: f.elements.from ? Number(f.elements.from.value) : undefined, note: f.elements.why.value.trim() || null, lines: r.lines.map((l) => ({ item_id: l.item_id, quantity: Number(f.elements[`q${l.item_id}`].value) })) }) });
    if (!v) return;
    busy(e.target, async () => { await api('POST', '/api/branch-stock/requests/' + rid, { action: 'approve', ...v }); toast('Approved — the sending branch is told'); router(); });
  });
}

// ───────────────────────── warehouse / factory: expiry list ─────────────────────────
async function ExpiryList(main, params, query) {
  const days = Number(query.days) || 7;
  const rows = await GET('/api/expiring?days=' + days);
  main.innerHTML = head('Expiry Dates', 'Stock that has expired or will soon — use or write it off first', '<a class="btn" href="#/adjust">Write off stock</a>') + `<div class="stack">
    <div class="card"><div class="card-h no-print"><div class="seg">${[7, 14, 30].map((d) => `<a class="${d === days ? 'on' : ''}" href="#/expiry?days=${d}">Next ${d} days</a>`).join('')}</div></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Item</th><th>Lot</th><th>Expires</th><th>Time left</th><th class="num">Quantity (estimated)</th><th>Received</th></tr></thead><tbody>
    ${rows.map((r) => `<tr class="${r.expired ? 'flag' : ''}"><td class="code">${esc(r.item_code)}</td><td>${itemCell(r)}</td><td class="code">${esc(r.lot_code || '')}${r.supplier_lot ? `<div class="muted" data-noi18n>${esc(r.supplier_lot)}</div>` : ''}</td><td><b>${fmtDate(r.expiry_date)}</b></td>
      <td>${r.expired ? '<span class="badge b-REJECTED">Expired</span>' : r.days_left === 0 ? '<span class="badge b-REORDER">Today</span>' : `<span class="badge ${r.days_left <= 3 ? 'b-REORDER' : ''}">${r.days_left} days</span>`}</td>
      <td class="num"><b>${n0(r.quantity)}</b></td><td class="muted">${fmtDate(r.lot_date)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Nothing is expiring in this period.</td></tr>'}
    </tbody></table></div>
    <div class="card-b muted">Quantities are an estimate: the system assumes the stock that expires first leaves first. Lot D = a supplier delivery number, P = a production batch number. The picking sheet says which lots to pick from, and the bell warns 3 days before a lot expires. Enter an expiry date when receiving goods or recording production to see items here.</div></div></div>`;
}

// ───────────────────────── returns to the warehouse or factory ─────────────────────────
// The branch starts a return with the reason and photos; the manager of the source confirms what arrived (it goes back
// into stock) or refuses it.
const RETURN_REASON = { NOT_NEEDED: 'Not needed', WRONG_ITEM: 'Wrong item', DAMAGED: 'Damaged', OTHER: 'Other' };
const RETURN_STATE = { SENT: ['On its way', 'SUBMITTED'], RECEIVED: ['Received', 'RECEIVED'], REFUSED: ['Refused', 'REJECTED'], CANCELLED: ['Cancelled', 'CANCELLED'] };
const rtBadge = (s) => `<span class="badge b-${RETURN_STATE[s][1]}">${RETURN_STATE[s][0]}</span>`;
const returnLines = (r) => r.lines.map((l) => `<div><span class="code">${esc(l.item_code)}</span> ${esc(l.item_name)} — <b>${l.quantity}</b>${r.status === 'RECEIVED' && l.received_quantity !== l.quantity ? ` <span class="neg">(${l.received_quantity ?? 0} arrived)</span>` : ''}</div>`).join('');
function returnsTable(rows, forBranch) {
  return `<div class="card"><div class="card-h"><h2>Returns</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>When</th>${forBranch ? '' : '<th>Branch</th>'}<th>To</th><th>Items</th><th>Reason</th><th>Photos</th><th>Status</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${fmtTime(r.created_at)}</td>${forBranch ? '' : `<td data-noi18n>${esc(r.branch_name)}</td>`}<td>${srcTag(r.source_code, r.source_name)}</td><td>${returnLines(r)}</td>
      <td>${RETURN_REASON[r.reason] || esc(r.reason)}${r.note ? `<div class="muted" data-noi18n>${esc(r.note)}</div>` : ''}</td><td>${photoStrip(r.photo_ids)}</td>
      <td>${rtBadge(r.status)}${r.decide_note ? `<div class="muted" data-noi18n>${esc(r.decide_note)}</div>` : ''}${r.decided_by_name ? `<div class="muted" data-noi18n>${esc(r.decided_by_name)}</div>` : ''}</td></tr>`).join('') || `<tr><td colspan="${forBranch ? 6 : 7}" class="empty">No returns yet.</td></tr>`}
    </tbody></table></div></div>`;
}

async function BranchReturns(main) {
  const [list, rows] = await Promise.all([bothSources(), GET('/api/branch-stock/returns')]);
  const pick = photoPicker('Add photo');
  main.innerHTML = head('Stock & Waste', 'Count what is in the branch, record waste, and move stock between branches') + stockTabs('returns') + `<div class="stack">
    <div class="note">Send goods back to the warehouse or the factory: say why, add a photo, and give them to the driver. The manager confirms what arrives.</div>
    <div class="card"><div class="card-h"><h2>Return goods</h2></div>${itemPicker(list)}
      <div class="card-b filters"><label class="f">Reason<select class="input" id="rreason">${Object.entries(RETURN_REASON).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
        <label class="f grow">Note<input class="input" id="rnote" placeholder="What is wrong with it, or who is carrying it"></label>${pick.html}</div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th style="width:60%">Item</th><th class="num">Quantity</th><th></th></tr></thead><tbody id="rl"></tbody></table></div>
      <div class="card-b row"><button class="btn" id="radd">+ Add line</button><span class="grow"></span><button class="btn primary" id="rsend">Send return</button></div></div>
    ${returnsTable(rows, true)}</div>`;
  pick.wire(main);
  const addLine = () => {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td><input class="input it" list="items-dl" placeholder="Type code or name…" style="width:100%"></td><td class="num"><input class="qty" inputmode="numeric" pattern="[0-9]*" placeholder="0"></td><td><button type="button" class="btn sm ghost rm">Remove</button></td>';
    $('#rl', main).appendChild(tr); return tr;
  };
  addLine();
  $('#radd', main).onclick = () => $('.it', addLine()).focus();
  main.addEventListener('click', (e) => { if (e.target.matches('.rm')) e.target.closest('tr').remove(); });
  $('#rsend', main).onclick = (e) => busy(e.target, async () => {
    const lines = [];
    for (const tr of $$('#rl tr', main)) {
      const v = $('.it', tr).value.trim(), q = $('.qty', tr).value.trim();
      if (!v && !q) continue;
      const it = findItem(list, v);
      if (!it || !(Number.isInteger(Number(q)) && Number(q) > 0)) throw new Error('Complete or remove incomplete lines');
      lines.push({ item_id: it.id, quantity: Number(q) });
    }
    if (!await modal({ title: 'Send this return?', body: '<p>Give the goods to the driver. The manager confirms what arrives.</p>', ok: 'Send return' })) return;
    const r = await api('POST', '/api/branch-stock/returns', { reason: $('#rreason', main).value, note: $('#rnote', main).value, lines });
    for (const id of r.ids) await uploadPhotos('RETURN', id, pick.get());
    toast('Return sent — the manager confirms it when it arrives'); router();
  });
}

// Manager: confirm what came back from a branch, or refuse it.
async function ManagerReturns(main) {
  const rows = await GET('/api/branch-stock/returns');
  const waiting = rows.filter((r) => r.status === 'SENT');
  main.innerHTML = head('Branch Returns', 'Goods branches send back to you. Confirm what arrives: it goes back into stock.') + `<div class="stack">
    ${waiting.length ? `<div class="card"><div class="card-h"><h2>On the way to you</h2></div><div class="tbl-wrap"><table class="t"><tbody>
      ${waiting.map((r) => `<tr><td><b data-noi18n>${esc(r.branch_name)}</b><div class="muted">${fmtTime(r.created_at)} · ${RETURN_REASON[r.reason] || esc(r.reason)}${r.note ? ` · <span data-noi18n>${esc(r.note)}</span>` : ''}</div></td><td>${returnLines(r)}</td><td>${photoStrip(r.photo_ids)}</td>
        <td style="white-space:nowrap"><button class="btn primary sm" data-rt="${r.id}" data-a="receive">Arrived</button> <button class="btn sm" data-rt="${r.id}" data-a="refuse">Refuse</button></td></tr>`).join('')}</tbody></table></div></div>` : '<div class="card empty">No return is on its way to you.</div>'}
    ${returnsTable(rows.filter((r) => r.status !== 'SENT'), false)}</div>`;
  main.addEventListener('click', async (e) => {
    const a = e.target.dataset.a, r = rows.find((x) => String(x.id) === e.target.dataset.rt);
    if (!r) return;
    if (a === 'refuse') {
      const note = await modal({ title: 'Refuse this return?', body: '<p>Nothing goes back into stock. The branch sees the reason.</p>', input: 'Reason', ok: 'Refuse' });
      if (note === false) return;
      if (!note) return toast('A reason is required', true);
      return busy(e.target, async () => { await api('POST', `/api/branch-stock/returns/${r.id}`, { action: 'refuse', note }); toast('Return refused'); router(); });
    }
    const ok = await dialog({ title: `Return from ${r.branch_name}`, rawTitle: true, ok: 'Confirm', body: `<p>Enter what arrived. It goes back into stock.</p><table class="t"><tbody>${r.lines.map((l) => `<tr><td>${esc(l.item_name)} <span class="code">${esc(l.item_code)}</span></td><td class="num muted">${l.quantity}</td><td class="num"><input class="qty" name="q${l.item_id}" inputmode="numeric" pattern="[0-9]*" value="${l.quantity}" aria-label="Arrived ${esc(l.item_name)}"></td></tr>`).join('')}</tbody></table>
      <label class="f" style="margin-top:10px">Note (optional)<input class="input" name="note" maxlength="300" placeholder="e.g. One bag missing"></label>`,
      onOk: async (f) => {
        const received = r.lines.map((l) => ({ item_id: l.item_id, quantity: f.elements[`q${l.item_id}`].value.trim() || 0 }));
        if (received.some((x) => !Number.isInteger(Number(x.quantity)) || Number(x.quantity) < 0)) throw new Error('Whole numbers only');
        return api('POST', `/api/branch-stock/returns/${r.id}`, { action: 'receive', received, note: f.elements.note.value });
      } });
    if (ok) { toast(ok.units ? `Return received — ${ok.units} units back into stock` : 'Return received — nothing arrived'); router(); }
  });
}

// Head office: which branches counted their stock in a month (branches count once a month).
async function CountBoard(main, top, query) {
  const b = await GET('/api/branch-stock/count-board' + (query.month ? '?month=' + query.month : ''));
  main.innerHTML = top + `<div class="stack">
    <form class="card card-b filters no-print" id="cf"><label class="f">Month<input class="input" type="month" name="month" value="${b.month}"></label><button class="btn primary">Show</button>
      <span class="grow"></span><b>${b.counted} counted</b> · <b class="${b.missing ? 'neg' : ''}">${b.missing} did not count</b></form>
    <div class="note">Every branch counts its stock once a month. Branches are reminded in the last 3 days of the month; on the 1st, the warehouse manager and the administrator are told who did not count.</div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Counted</th><th>Last count this month</th><th class="num">Items counted</th><th>By</th></tr></thead><tbody>
    ${b.branches.map((r) => `<tr class="${r.count_id ? '' : 'flag'}"><td data-noi18n><b>${esc(r.branch_name)}</b></td><td>${r.count_id ? '<span class="badge b-RECEIVED">Counted</span>' : '<span class="badge b-REJECTED">Not counted</span>'}</td>
      <td>${r.count_date ? fmtDate(r.count_date) : '—'}</td><td class="num">${r.count_id ? n0(r.items) : '—'}</td><td class="muted" data-noi18n>${esc(r.created_by_name || '')}</td></tr>`).join('')}</tbody></table></div></div></div>`;
  $('#cf', main).onsubmit = (e) => { e.preventDefault(); location.hash = '#/branch-stock?' + qs({ tab: 'counts', ...Object.fromEntries(new FormData(e.target)) }); };
}
