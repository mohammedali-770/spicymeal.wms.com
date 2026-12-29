'use strict';
/* Signatures (e-signatures): anyone who signs in uploads a document (a PDF or a picture), draws their signature once,
   drags it onto the page and saves. They can ask other people to sign the same document; each signature is kept as
   a record (who, when, where on which page). The uploaded file itself is never changed: the signed copy is drawn
   from the file and the signatures whenever it is opened or downloaded.
   Server: src/esign.js. PDF pages are drawn by pdf.js (public/vendor/pdfjs, Apache 2.0). */

const SG_MAX_FILE = 3 * 1024 * 1024;
const SG_STATUS = { OPEN: ['Open', 'b-SUBMITTED'], DONE: ['Finished', 'b-DONE'], CANCELLED: ['Cancelled', 'b-CANCELLED'] };
const sgBadge = (s) => `<span class="badge ${SG_STATUS[s]?.[1] || ''}">${SG_STATUS[s]?.[0] || s}</span>`;
const sgShort = (hash) => `<code class="sg-hash" title="${esc(hash)}" data-noi18n>${esc(String(hash).slice(0, 12))}…</code>`;
const sgBlobUrl = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('The file could not be read')); r.readAsDataURL(blob); });
const sgImage = (src) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('A picture could not be loaded')); im.src = src; });

let sgPdfLib = null;
async function sgPdf() {
  if (!sgPdfLib) {
    sgPdfLib = await import('/vendor/pdfjs/pdf.min.mjs');
    sgPdfLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
  }
  return sgPdfLib;
}

// ───────────────────────── the list ─────────────────────────
async function SignDocs(main) {
  const r = await GET('/api/sign/docs');
  const tile = (v, l, hot) => `<a class="card tile ${hot ? 'hot' : ''}" href="#/sign"><div class="v">${v}</div><div class="l">${l}</div></a>`;
  const row = (d) => `<tr><td><a href="#/sign/${d.id}" data-noi18n><b>${esc(d.title)}</b></a>${d.to_sign ? ' <span class="badge b-ACCEPTED">Waiting for your signature</span>' : ''}</td>
    <td data-noi18n>${esc(d.created_by_name)}</td><td data-noi18n>${fmtDate(d.created_at)}</td>
    <td>${d.parties ? `<span data-noi18n>${d.signed}/${d.parties}</span> <span class="muted">signed</span>` : d.marks ? `<span data-noi18n>${d.marks}</span> <span class="muted">${d.marks === 1 ? 'signature' : 'signatures'}</span>` : '<span class="muted">Not signed yet</span>'}</td>
    <td>${sgBadge(d.status)}</td><td class="num"><a class="btn sm" href="#/sign/${d.id}">Open</a></td></tr>`;
  const table = (rows, empty) => (rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Document</th><th>From</th><th>Uploaded</th><th>Signatures</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>` : `<div class="empty">${empty}</div>`);
  const waiting = r.docs.filter((d) => d.to_sign), rest = r.docs.filter((d) => !d.to_sign);
  main.innerHTML = head('Signatures', 'Upload a document, put your signature on it, and ask others to sign it. Every signature is kept with who signed, when and where.',
    `${r.keeps_stamps ? `<button class="btn" id="sg-stamps">${icon('stamp')} Company stamps</button>` : ''}<button class="btn" id="sg-mine">${icon('user')} My signature</button><button class="btn primary" id="sg-up">${icon('plus')} Upload a document</button>`) + `<div class="stack">
    <div class="tiles">${tile(r.to_sign, 'Waiting for my signature', r.to_sign)}${tile(r.open, 'Open documents')}${tile(r.done, 'Finished')}</div>
    ${waiting.length ? `<div class="card"><div class="card-h"><h2>Waiting for my signature</h2></div>${table(waiting)}</div>` : ''}
    <div class="card"><div class="card-h"><h2>${waiting.length ? 'Other documents' : 'Documents'}</h2></div>${table(rest, 'No documents yet. Upload a PDF or a picture to sign it.')}</div>
    <div class="muted small">Only the person who uploaded a document and the people asked to sign it can open it${state.me.role === 'ADMIN' ? '' : '; the administrator sees all documents'}. A PDF or a picture (JPEG or PNG), at most 3 MB.</div></div>`;
  $('#sg-up', main).onclick = () => sgUploadDialog();
  $('#sg-mine', main).onclick = () => sgMySignature(r.has_signature);
  if (r.keeps_stamps) $('#sg-stamps', main).onclick = () => sgStampsDialog();
}

// ───────────────────────── the company's stamps (administrator) ─────────────────────────
// A stamp is a PNG with a see-through background. The administrator uploads it and chooses who may place it; each
// placing is recorded on the document like a signature. A stamp taken out of use stays on the documents it was put on.
async function sgStampsDialog() {
  const [r, dir] = await Promise.all([GET('/api/sign/stamps'), GET('/api/people')]);
  const row = (st) => `<div class="sg-stamp-row" data-id="${st.id}"><img src="/api/sign/stamps/${st.id}/image" alt="">
      <div class="grow"><b data-noi18n>${esc(st.name)}</b><div class="muted small"><span>Who may use it:</span> <span data-noi18n>${st.users.length ? esc(st.users.map((u) => u.name).join(', ')) : '—'}</span> <span class="muted">(the administrator always may)</span></div>
      <div class="muted small"><span>Placed</span> <span data-noi18n>${st.used}</span> <span>${st.used === 1 ? 'time' : 'times'}</span></div></div>
      <button type="button" class="btn sm" data-who>Who may use it</button><button type="button" class="btn sm danger" data-rm>Remove</button></div>`;
  const v = await dialog({ title: 'Company stamps', ok: 'Add a stamp', cancel: 'Close', wide: true,
    body: `<div class="stack">${r.stamps.length ? r.stamps.map(row).join('') : '<div class="muted">No stamp yet. Add the company stamp as a PNG picture with a see-through background.</div>'}
      <div class="muted small">A stamp is placed like a signature: only the people chosen here (and the administrator) can put it on a document, and each use is recorded with who, when and where.</div></div>`,
    onOpen: (form, { close }) => {
      for (const el of form.querySelectorAll('.sg-stamp-row')) {
        const st = r.stamps.find((x) => x.id === Number(el.dataset.id));
        $('[data-who]', el).onclick = async () => { if (await sgStampUsersDialog(st, dir)) close('changed'); };
        $('[data-rm]', el).onclick = async () => { if (await modal({ title: 'Take this stamp out of use?', body: '<div class="muted">Documents it was already placed on do not change.</div>', ok: 'Remove' })) { await api('DELETE', `/api/sign/stamps/${st.id}`); toast('Stamp removed'); close('changed'); } };
      }
    },
    onOk: () => 'add' });
  if (v === 'add') { if (await sgAddStampDialog(dir)) toast('Stamp added'); return sgStampsDialog(); }
  if (v === 'changed') return sgStampsDialog();
}
async function sgAddStampDialog(dir) {
  let pk = null;
  return dialog({ title: 'Add a company stamp', ok: 'Add',
    body: `<div class="form-grid">
      <label class="f full">Picture (PNG with a see-through background, at most 1 MB)<input class="input" type="file" name="file" accept="image/png" required></label>
      <label class="f full">Name<input class="input" name="name" maxlength="80" required placeholder="Company stamp"></label>
      <div class="f full"><span>Who may use it (the administrator always may)</span><div id="sg-pk3"></div></div></div>`,
    onOpen: (form) => { pk = peoplePicker($('#sg-pk3', form), dir, { groups: false, placeholder: 'Type a name…' }); },
    onOk: async (form) => {
      const f = form.file.files[0];
      if (!f) throw new Error('Choose a file');
      if (f.size > 1024 * 1024) throw new Error('The stamp picture is too large (at most 1 MB)');
      const image = await sgBlobUrl(f);
      await api('POST', '/api/sign/stamps', { name: form.name.value, image, users: pk.get().map((t) => t.user).filter(Boolean) });
      return true;
    } });
}
async function sgStampUsersDialog(st, dir) {
  let pk = null;
  return dialog({ title: 'Who may use this stamp', ok: 'Save',
    body: `<div class="form-grid"><label class="f full">Name<input class="input" name="name" maxlength="80" required value="${esc(st.name)}"></label>
      <div class="f full"><span>Who may use it (the administrator always may)</span><div id="sg-pk4"></div></div></div>`,
    onOpen: (form) => { pk = peoplePicker($('#sg-pk4', form), dir, { groups: false, placeholder: 'Type a name…', initial: st.users.map((u) => 'u' + u.id) }); },
    onOk: async (form) => { await api('PUT', `/api/sign/stamps/${st.id}`, { name: form.name.value, users: pk.get().map((t) => t.user).filter(Boolean) }); return true; } });
}

// Upload: the file, a title, a note, and (optional) who should sign. Then the document opens for placing a signature.
async function sgUploadDialog() {
  const dir = await GET('/api/people');
  let pk = null;
  const v = await dialog({ title: 'Upload a document to sign', ok: 'Upload',
    body: `<div class="form-grid">
      <label class="f full">File (PDF or picture, at most 3 MB)<input class="input" type="file" name="file" accept="application/pdf,image/jpeg,image/png" required></label>
      <label class="f full">Title<input class="input" name="title" maxlength="160" required placeholder="What this document is"></label>
      <label class="f full">Note for the signers (optional)<textarea class="input" name="note" rows="2" maxlength="500"></textarea></label>
      <div class="f full"><span>Who should sign it (optional, you can add people later)</span><div id="sg-pk"></div></div></div>`,
    onOpen: (form) => {
      pk = peoplePicker($('#sg-pk', form), dir, { groups: false, placeholder: 'Type a name…' });
      form.file.addEventListener('change', () => { if (!form.title.value && form.file.files[0]) form.title.value = form.file.files[0].name.replace(/\.(pdf|jpe?g|png)$/i, ''); });
    },
    onOk: async (form) => {
      const f = form.file.files[0];
      if (!f) throw new Error('Choose a file');
      if (f.size > SG_MAX_FILE) throw new Error('The file is too large (at most 3 MB)');
      const data = await sgBlobUrl(f);
      const { id } = await api('POST', '/api/sign/docs', { title: form.title.value, note: form.note.value, data });
      const users = pk.get().map((t) => t.user).filter(Boolean);
      if (users.length) await api('POST', `/api/sign/docs/${id}/ask`, { users });
      return { id };
    } });
  if (v?.id) { toast('Uploaded. Now place your signature on it.'); location.hash = `#/sign/${v.id}`; }
}

// "My signature": draw it once; after that it is placed with one press. It can be drawn again or removed.
async function sgMySignature(has) {
  const v = await dialog({ title: 'My signature', ok: has ? 'Draw it again' : 'Draw my signature', cancel: 'Close',
    body: `<div class="stack">${has ? `<div class="sg-saved"><img src="/api/sign/me/signature?t=${Date.now()}" alt="My signature"></div>` : '<div class="muted">You have no saved signature yet. Draw it once and it is ready whenever you sign a document.</div>'}
      <div class="muted small">Your signature is only placed where you put it yourself. Nobody else can use it.</div></div>`,
    extra: has ? '<button type="button" class="btn danger" data-rm>Remove</button>' : '',
    onOpen: (form, { close }) => { const rm = $('[data-rm]', form); if (rm) rm.onclick = () => busy(rm, async () => { await api('DELETE', '/api/sign/me/signature'); toast('Signature removed'); close('removed'); }); },
    onOk: () => 'draw' });
  if (v === 'draw') { const r = await sgPadDialog({ keep: true, forceKeep: true }); if (r) toast('Signature saved'); }
  if (v === 'draw' || v === 'removed') router();
}

// The drawing pad: a finger, a pen or the mouse. Returns { image } (a PNG, cropped to the strokes) or null.
async function sgPadDialog({ keep = true, forceKeep = false } = {}) {
  let pad = null;
  const v = await dialog({ title: 'Draw your signature', ok: 'Use this signature', wide: true,
    body: `<div class="sg-pad-wrap"><canvas class="sg-pad" aria-label="Signature pad"></canvas><div class="sg-pad-line"></div></div>
      <div class="row" style="justify-content:space-between;margin-top:8px"><span class="muted small">Sign above the line with your finger, a pen or the mouse.</span><button type="button" class="btn sm" data-clear>Clear</button></div>
      ${forceKeep ? '' : `<label class="chk" style="margin-top:10px"><input type="checkbox" name="keep" ${keep ? 'checked' : ''}> <span>Save as my signature for next time</span></label>`}`,
    onOpen: (form, { touch }) => { pad = sgPad($('.sg-pad', form), touch); $('[data-clear]', form).onclick = () => pad.clear(); },
    onOk: async (form) => {
      const image = pad.png();
      if (!image) throw new Error('Draw your signature first');
      if (forceKeep || form.keep?.checked) await api('PUT', '/api/sign/me/signature', { image });
      return { image };
    } });
  return v && v.image ? v : null;
}
function sgPad(canvas, touched) {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#14213d'; ctx.lineWidth = 2.6 * dpr;
  let drawing = false, last = null, box = null, strokes = 0;
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * dpr, y: (e.clientY - r.top) * dpr }; };
  const grow = (p) => { const pad = 4 * dpr; box = box ? { x0: Math.min(box.x0, p.x - pad), y0: Math.min(box.y0, p.y - pad), x1: Math.max(box.x1, p.x + pad), y1: Math.max(box.y1, p.y + pad) } : { x0: p.x - pad, y0: p.y - pad, x1: p.x + pad, y1: p.y + pad }; };
  canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); canvas.setPointerCapture(e.pointerId); drawing = true; last = pos(e); grow(last); ctx.beginPath(); ctx.arc(last.x, last.y, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fillStyle = ctx.strokeStyle; ctx.fill(); strokes++; touched?.(); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of events) { const p = pos(ev); const mid = { x: (last.x + p.x) / 2, y: (last.y + p.y) / 2 }; ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.quadraticCurveTo(last.x, last.y, mid.x, mid.y); ctx.lineTo(p.x, p.y); ctx.stroke(); grow(p); last = p; }
  });
  const up = () => { drawing = false; last = null; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  return {
    clear: () => { ctx.clearRect(0, 0, canvas.width, canvas.height); box = null; strokes = 0; },
    // the drawing cropped to the strokes, as a transparent PNG
    png: () => {
      if (!box || !strokes) return null;
      const x0 = Math.max(0, Math.floor(box.x0)), y0 = Math.max(0, Math.floor(box.y0)), x1 = Math.min(canvas.width, Math.ceil(box.x1)), y1 = Math.min(canvas.height, Math.ceil(box.y1));
      const out = document.createElement('canvas'); out.width = Math.max(1, x1 - x0); out.height = Math.max(1, y1 - y0);
      out.getContext('2d').drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
      return out.toDataURL('image/png');
    },
  };
}

// ───────────────────────── one document ─────────────────────────
async function SignDoc(main, { id }) {
  const d = await GET(`/api/sign/docs/${id}`);
  const me = state.me;
  const pending = [];                  // signatures placed but not saved yet: { kind, page, x, y, w, h, image?, text?, aspect }
  const pages = [];                    // { n, el, layer, canvas, pw, ph, draw(scale) }  (pw/ph: the page's own size, points or pixels)
  let signatureData = null;            // my saved signature as a data URL, fetched once
  const who = (p) => `<b data-noi18n>${esc(p.name)}</b>`;
  const partyLine = (p) => `<li>${who(p)} <span class="muted small" data-noi18n>${tr(ROLE_LABEL[p.role] || p.role)}</span><br>${p.signed_at ? `<span class="badge b-DONE">Signed</span> <span class="muted small" data-noi18n>${fmtTime(p.signed_at)}</span>`
    : p.declined_at ? `<span class="badge b-REJECTED">Declined</span> <span class="small" data-noi18n>${esc(p.decline_reason || '')}</span>` : '<span class="badge">Waiting</span>'}</li>`;
  const markLine = (m) => `<li>${who(m)} · <span>${m.stamp_id ? 'company stamp' : m.kind === 'TEXT' ? 'stamp' : 'signature'}</span>${m.stamp_id && m.stamp_name ? ` <span class="muted small" data-noi18n>(${esc(m.stamp_name)})</span>` : ''} · <span>page</span> <span data-noi18n>${m.page}</span><br><span class="muted small" data-noi18n>${fmtTime(m.signed_at)}${m.ip ? ` · ${esc(m.ip)}` : ''}</span> ${sgShort(m.sha256)}</li>`;
  const sideHtml = () => `<div class="card-h"><h2 data-noi18n>${esc(d.title)}</h2>${sgBadge(d.status)}</div>
    <div class="card-b stack sg-side-b">
      ${d.note ? `<div class="note" data-noi18n>${esc(d.note)}</div>` : ''}
      <div><div class="k">Uploaded by</div><div><span data-noi18n>${esc(d.created_by_name)}</span> · <span data-noi18n>${fmtTime(d.created_at)}</span></div></div>
      <div><div class="k">File</div><div>${d.mime === 'application/pdf' ? 'PDF' : 'Picture'}${d.pages ? ` · <span data-noi18n>${d.pages}</span> <span>${d.pages === 1 ? 'page' : 'pages'}</span>` : ''} · <span data-noi18n>${(d.size / 1024).toFixed(0)} KB</span> · <a href="/api/sign/docs/${d.id}/file" target="_blank" rel="noopener">Open the original</a></div>
        <div class="muted small">Fingerprint ${sgShort(d.sha256)}</div></div>
      <div><div class="k">Asked to sign</div>${d.parties.length ? `<ul class="sg-list">${d.parties.map(partyLine).join('')}</ul>` : '<div class="muted">Nobody yet. Only you sign it, or ask someone below.</div>'}</div>
      <div><div class="k">Signatures on the document</div>${d.marks.length ? `<ul class="sg-list">${d.marks.map(markLine).join('')}</ul>` : '<div class="muted">None yet.</div>'}</div>
      ${d.status === 'DONE' ? `<div class="note good">Finished <span data-noi18n>${fmtTime(d.done_at)}</span>. Nothing more can be added.</div>` : ''}
      ${d.status === 'CANCELLED' ? `<div class="note bad">Cancelled <span data-noi18n>${fmtTime(d.cancelled_at)}</span>: <span data-noi18n>${esc(d.cancel_reason || '')}</span></div>` : ''}
      <div class="row">
        ${d.marks.length ? '<button class="btn primary" id="sg-dl">Download the signed PDF</button>' : ''}
        ${d.can_manage ? '<button class="btn" id="sg-ask">Ask someone to sign</button>' : ''}
        ${d.can_manage && d.marks.length ? '<button class="btn" id="sg-finish">Mark as finished</button>' : ''}
        ${d.my_party && !d.my_party.signed_at && !d.my_party.declined_at && d.status === 'OPEN' ? '<button class="btn" id="sg-decline">Decline to sign</button>' : ''}
        ${d.can_manage ? '<button class="btn danger" id="sg-cancel">Cancel the document</button>' : ''}
      </div></div>`;
  main.innerHTML = head('Signatures', '', '<a class="btn" href="#/sign">All documents</a>') + `<div class="sg-wrap">
    <div class="sg-doc">
      <div class="sg-tools no-print">${d.can_sign ? `<button class="btn primary" id="sg-add">${icon('plus')} Add my signature</button>${d.stamps.length ? `<button class="btn" id="sg-stamp">${icon('stamp')} ${d.stamps.length === 1 ? 'Add the company stamp' : 'Add a company stamp'}</button>` : ''}<button class="btn" id="sg-date">Add the date</button><button class="btn" id="sg-name">Add my name</button>
        <span class="grow"></span><span class="sg-pend muted" hidden></span><button class="btn primary" id="sg-save" hidden>Save</button>`
        : `<span class="muted">${d.status === 'OPEN' ? 'Only the people asked may sign this document.' : 'This document is closed.'}</span>`}</div>
      <div class="sg-pages"><div class="sk-page" aria-busy="true"><div class="skel sk-h"></div><div class="skel"></div><div class="skel short"></div></div></div>
    </div>
    <div class="card sg-side">${sideHtml()}</div></div>`;
  const pagesEl = $('.sg-pages', main);

  // ── the pages ──
  let fileBuf;
  try { const res = await fetch(`/api/sign/docs/${d.id}/file`, { credentials: 'same-origin' }); if (!res.ok) throw new Error(); fileBuf = await res.arrayBuffer(); } catch { pagesEl.innerHTML = '<div class="empty">The file could not be loaded.</div>'; return; }
  if (!main.isConnected) return;
  const width = () => Math.min(1000, pagesEl.clientWidth || 700);
  if (d.mime === 'application/pdf') {
    let pdf;
    try { const lib = await sgPdf(); pdf = await lib.getDocument({ data: new Uint8Array(fileBuf), standardFontDataUrl: '/vendor/pdfjs/standard_fonts/', isEvalSupported: false }).promise; }
    catch (e) { pagesEl.innerHTML = `<div class="empty">This PDF could not be shown. <span class="muted small" data-noi18n>${esc(e.message || '')}</span></div>`; return; }
    if (d.pages == null) { api('PUT', `/api/sign/docs/${d.id}/pages`, { pages: pdf.numPages }).catch(() => {}); d.pages = pdf.numPages; }
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      pages.push({ n, pw: vp.width, ph: vp.height, draw: async (canvas, scale) => { const v = page.getViewport({ scale }); canvas.width = Math.round(v.width); canvas.height = Math.round(v.height); await page.render({ canvasContext: canvas.getContext('2d'), viewport: v }).promise; } });
    }
  } else {
    const im = await sgImage(URL.createObjectURL(new Blob([fileBuf], { type: d.mime })));
    pages.push({ n: 1, pw: im.naturalWidth, ph: im.naturalHeight, draw: async (canvas, scale) => { canvas.width = Math.round(im.naturalWidth * scale); canvas.height = Math.round(im.naturalHeight * scale); canvas.getContext('2d').drawImage(im, 0, 0, canvas.width, canvas.height); } });
  }
  if (!main.isConnected) return;
  pagesEl.innerHTML = pages.map((p) => `<div class="sg-page" data-page="${p.n}" style="aspect-ratio:${p.pw} / ${p.ph}"><canvas></canvas><div class="sg-layer"></div><div class="sg-pn muted small" data-noi18n>${p.n} / ${pages.length}</div></div>`).join('');
  for (const p of pages) { p.el = $(`.sg-page[data-page="${p.n}"]`, pagesEl); p.canvas = $('canvas', p.el); p.layer = $('.sg-layer', p.el); }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const drawAll = async () => { const w = width() * dpr; for (const p of pages) { if (!main.isConnected) return; await p.draw(p.canvas, w / p.pw); } };
  drawAll();
  let rt = 0, lastW = width();
  const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { if (!main.isConnected) { window.removeEventListener('resize', onResize); return; } if (Math.abs(width() - lastW) / lastW > 0.15) { lastW = width(); drawAll(); } }, 300); };
  window.addEventListener('resize', onResize);

  // saved signatures and stamps, drawn where they were placed
  const textSvg = (t) => `<svg class="sg-text" viewBox="0 0 400 80" preserveAspectRatio="xMinYMid meet"><text x="4" y="56" font-size="54" font-family="Inter, IBM Plex Sans Arabic, sans-serif" fill="#14213d">${esc(t)}</text></svg>`;
  const place = (el, m) => { el.style.left = `${m.x * 100}%`; el.style.top = `${m.y * 100}%`; el.style.width = `${m.w * 100}%`; el.style.height = `${m.h * 100}%`; };
  for (const m of d.marks) {
    const p = pages[m.page - 1]; if (!p) continue;
    const el = document.createElement('div'); el.className = 'sg-mark'; el.title = `${m.name} · ${fmtTime(m.signed_at)}`; el.dataset.noi18n = '';
    el.innerHTML = m.kind === 'TEXT' ? textSvg(m.text) : `<img src="/api/sign/marks/${m.id}/image" alt="Signature">`;
    place(el, m); p.layer.appendChild(el);
  }

  // ── placing a new signature ──
  const pendEl = $('.sg-pend', main), saveBtn = $('#sg-save', main);
  const refreshPend = () => { if (!saveBtn) return; saveBtn.hidden = !pending.length; pendEl.hidden = !pending.length; pendEl.textContent = pending.length === 1 ? tr('1 signature to save') : tr(`${pending.length} signatures to save`); state.dirty = pending.length > 0; };
  const visiblePage = () => { const mid = window.innerHeight / 2; let best = pages[0], dist = Infinity; for (const p of pages) { const r = p.el.getBoundingClientRect(); const c = (r.top + r.bottom) / 2; const dd = r.top <= mid && r.bottom >= mid ? 0 : Math.abs(c - mid); if (dd < dist) { dist = dd; best = p; } } return best; };
  function addPending(m) {
    const p = pages[m.page - 1];
    const el = document.createElement('div'); el.className = 'sg-mark pend'; el.dataset.noi18n = '';
    el.innerHTML = `${m.kind === 'TEXT' ? textSvg(m.text) : `<img src="${m.image}" alt="Signature">`}<button type="button" class="sg-x" aria-label="Remove">×</button><span class="sg-hd" aria-hidden="true"></span>`;
    place(el, m); p.layer.appendChild(el); m.el = el; pending.push(m); refreshPend();
    $('.sg-x', el).onclick = () => { el.remove(); pending.splice(pending.indexOf(m), 1); refreshPend(); };
    // drag to move; the corner handle changes the size (the shape stays the same)
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.sg-x')) return;
      e.preventDefault(); el.setPointerCapture(e.pointerId);
      const r = p.el.getBoundingClientRect();
      drag = { resize: !!e.target.closest('.sg-hd'), sx: e.clientX, sy: e.clientY, x: m.x, y: m.y, w: m.w, h: m.h, r };
      el.classList.add('moving');
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = (e.clientX - drag.sx) / drag.r.width, dy = (e.clientY - drag.sy) / drag.r.height;
      if (drag.resize) {
        const w = Math.min(1, Math.max(0.04, drag.w + dx));
        m.w = w; m.h = w * (drag.r.width / drag.r.height) * m.aspect;
        if (m.h > 1 - m.y) { m.h = 1 - m.y; m.w = m.h / ((drag.r.width / drag.r.height) * m.aspect); }
        if (m.x + m.w > 1) { m.w = 1 - m.x; m.h = m.w * (drag.r.width / drag.r.height) * m.aspect; }
      } else {
        m.x = Math.min(1 - m.w, Math.max(0, drag.x + dx)); m.y = Math.min(1 - m.h, Math.max(0, drag.y + dy));
      }
      place(el, m);
    });
    const end = () => { drag = null; el.classList.remove('moving'); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
  // a new mark lands in the middle of the page on the screen, 30% of the page wide
  const startMark = (kind, { image, text, aspect, stamp_id }) => {
    const p = visiblePage();
    const w = kind === 'TEXT' ? 0.22 : stamp_id ? 0.26 : 0.3, h = w * (p.pw / p.ph) * aspect;
    addPending({ kind, page: p.n, x: 0.5 - w / 2, y: Math.min(1 - h, 0.5 - h / 2), w, h, image, text, aspect, stamp_id });
    p.el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  if (d.can_sign) {
    $('#sg-add', main).onclick = (e) => busy(e.currentTarget, async () => {
      if (!signatureData && d.has_signature) {
        const res = await fetch('/api/sign/me/signature', { credentials: 'same-origin' });
        if (res.ok) signatureData = await sgBlobUrl(await res.blob());
      }
      if (!signatureData) { const r = await sgPadDialog({ keep: true }); if (!r) return; signatureData = r.image; d.has_signature = true; }
      const im = await sgImage(signatureData);
      startMark('SIGNATURE', { image: signatureData, aspect: im.naturalHeight / im.naturalWidth });
    });
    const stampBtn = $('#sg-stamp', main);
    if (stampBtn) stampBtn.onclick = (e) => busy(e.currentTarget, async () => {
      let st = d.stamps[0];
      if (d.stamps.length > 1) {
        st = await dialog({ title: 'Which stamp?', ok: 'Place it', body: `<div class="stack">${d.stamps.map((x, i) => `<label class="chk"><input type="radio" name="st" value="${x.id}" ${i ? '' : 'checked'}> <span data-noi18n>${esc(x.name)}</span></label>`).join('')}</div>`,
          onOk: (form) => d.stamps.find((x) => x.id === Number(form.st.value)) });
        if (!st) return;
      }
      const image = `/api/sign/stamps/${st.id}/image`;
      const im = await sgImage(image);
      startMark('SIGNATURE', { image, aspect: im.naturalHeight / im.naturalWidth, stamp_id: st.id });
    });
    $('#sg-date', main).onclick = () => startMark('TEXT', { text: fmtDate(me.today), aspect: 0.2 });
    $('#sg-name', main).onclick = () => startMark('TEXT', { text: me.name, aspect: 0.2 });
    saveBtn.onclick = (e) => busy(e.currentTarget, async () => {
      if (!pending.length) return;
      const marks = pending.map((m) => ({ kind: m.kind, page: m.page, x: m.x, y: m.y, w: m.w, h: m.h, stamp_id: m.stamp_id, image: m.kind === 'SIGNATURE' && !m.stamp_id ? m.image : undefined, text: m.kind === 'TEXT' ? m.text : undefined }));
      await api('POST', `/api/sign/docs/${d.id}/sign`, { marks });
      pending.length = 0; state.dirty = false;
      toast('Saved'); router();
    });
  }

  // ── the other actions ──
  const on = (sel, fn) => { const b = $(sel, main); if (b) b.onclick = (e) => busy(e.currentTarget, () => fn(b)); };
  on('#sg-ask', async () => {
    const dir = await GET('/api/people');
    let pk = null;
    const v = await dialog({ title: 'Ask someone to sign', ok: 'Send the request', body: '<div class="f"><span>Who</span><div id="sg-pk2"></div></div><div class="muted small" style="margin-top:8px">Each person gets a notification with a link to this document.</div>',
      onOpen: (form) => { pk = peoplePicker($('#sg-pk2', form), dir, { groups: false, placeholder: 'Type a name…' }); setTimeout(() => pk.input.focus(), 50); },
      onOk: async () => { const users = pk.get().map((t) => t.user).filter(Boolean); if (!users.length) throw new Error('Choose who should sign'); await api('POST', `/api/sign/docs/${d.id}/ask`, { users }); return true; } });
    if (v) { toast('Request sent'); router(); }
  });
  on('#sg-finish', async () => { if (await modal({ title: 'Mark this document as finished?', body: '<div class="muted">No more signatures can be added after this. Everyone asked to sign is told.</div>', ok: 'Finish' })) { await api('POST', `/api/sign/docs/${d.id}/finish`); toast('Finished'); router(); } });
  on('#sg-decline', async () => { const reason = await modal({ title: 'Decline to sign?', body: '', ok: 'Decline', input: 'Why (the person who asked sees this)' }); if (reason) { await api('POST', `/api/sign/docs/${d.id}/decline`, { reason }); toast('Declined'); router(); } });
  on('#sg-cancel', async () => { const reason = await modal({ title: 'Cancel this document?', body: '<div class="muted">The file and any signatures stay on record, marked as cancelled.</div>', ok: 'Cancel the document', input: 'Reason' }); if (reason) { await api('POST', `/api/sign/docs/${d.id}/cancel`, { reason }); toast('Cancelled'); router(); } });
  on('#sg-dl', async () => {
    toast('Preparing the signed PDF…');
    const blob = await sgFlatten(pages, d.marks);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${d.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'document'} - signed.pdf`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  });
}

// The signed copy: every page drawn with its signatures, as a PDF made of page pictures (no libraries).
async function sgFlatten(pages, marks) {
  const images = {};
  for (const m of marks) if (m.kind === 'SIGNATURE' && !images[m.id]) images[m.id] = await sgImage(`/api/sign/marks/${m.id}/image`);
  const out = [];
  for (const p of pages) {
    const scale = Math.min(2200, Math.max(1400, p.pw * 2)) / p.pw;
    const c = document.createElement('canvas');
    await p.draw(c, scale);
    const ctx = c.getContext('2d');
    for (const m of marks.filter((x) => x.page === p.n)) {
      const x = m.x * c.width, y = m.y * c.height, w = m.w * c.width, h = m.h * c.height;
      if (m.kind === 'SIGNATURE') ctx.drawImage(images[m.id], x, y, w, h);
      else {
        ctx.fillStyle = '#14213d'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        let size = h * 0.68; ctx.font = `${size}px Inter, "IBM Plex Sans Arabic", sans-serif`;
        const tw = ctx.measureText(m.text).width; if (tw > w * 0.98) { size *= (w * 0.98) / tw; ctx.font = `${size}px Inter, "IBM Plex Sans Arabic", sans-serif`; }
        ctx.fillText(m.text, x + w * 0.01, y + h / 2);
      }
    }
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.86));
    out.push({ w: c.width, h: c.height, pw: p.pw, ph: p.ph, jpeg: new Uint8Array(await blob.arrayBuffer()) });
  }
  return sgPdfWrite(out);
}
// A PDF with one JPEG picture per page. A picture page keeps its pixel size as points (72 per inch).
function sgPdfWrite(pages) {
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const push = (b) => { if (typeof b === 'string') b = enc.encode(b); parts.push(b); len += b.length; };
  const obj = (id, body) => { offs[id] = len; push(`${id} 0 obj\n`); (Array.isArray(body) ? body : [body]).forEach(push); push('\nendobj\n'); };
  const num = (v) => Number(v).toFixed(2).replace(/\.?0+$/, '');
  push('%PDF-1.4\n'); push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  pages.forEach((p, i) => {
    const pid = 3 + 3 * i, cid = pid + 1, iid = pid + 2;
    const pw = p.pw > 2000 ? 595.28 : p.pw, ph = p.pw > 2000 ? (595.28 * p.ph) / p.pw : p.ph; // a huge photo is fitted to A4 width
    obj(pid, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(pw)} ${num(ph)}] /Resources << /XObject << /Im0 ${iid} 0 R >> >> /Contents ${cid} 0 R >>`);
    const content = `q ${num(pw)} 0 0 ${num(ph)} 0 0 cm /Im0 Do Q`;
    obj(cid, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    obj(iid, [`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`, p.jpeg, '\nendstream']);
  });
  const total = 3 + 3 * pages.length, xref = len;
  push(`xref\n0 ${total}\n0000000000 65535 f \n${Array.from({ length: total - 1 }, (_, i) => `${String(offs[i + 1]).padStart(10, '0')} 00000 n \n`).join('')}`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
