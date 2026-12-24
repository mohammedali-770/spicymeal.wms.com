// Menu Screens: text slides and PDF pages. Both are turned into pictures here, in the office's browser, and uploaded as
// pictures: every TV can show them, with no internet too, and nothing new is needed on the TV.

// ───────────────────────── text slides ─────────────────────────
const mslLooks = () => [['RED', say('Red', 'أحمر')], ['DARK', say('Dark', 'داكن')], ['LIGHT', say('Light', 'فاتح')], ['GOLD', say('Gold', 'ذهبي')]];
const MSL_SHAPES = { WIDE: 'Wide (lying screen)', TALL: 'Tall (standing screen)' };
const MSL_PAINT = {
  RED: { bg: ['#e31837', '#a50f25', '#4a0612'], title: '#ffffff', body: '#f9f0d9', rule: '#d4af37' },
  DARK: { bg: ['#2a2623', '#171412', '#0d0b0a'], title: '#f3e5ab', body: '#ffffff', rule: '#d4af37' },
  LIGHT: { bg: ['#ffffff', '#f8f5f0', '#f3e5ab'], title: '#a50f25', body: '#2a2623', rule: '#c9a227' },
  GOLD: { bg: ['#f3e5ab', '#e7cf7c', '#c9a227'], title: '#4a0612', body: '#2a2623', rule: '#a50f25' },
};
const MSL_FONT = '"SM Inter", "SM Plex Arabic", sans-serif';
let mslLogo = null;
const mslLogoReady = () => (mslLogo ??= new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => { mslLogo = null; res(null); }; i.src = '/logo.png'; }));

// Text cut into lines that fit the width; a word longer than a line is cut too.
function mslLines(c, words, width) {
  const out = [];
  for (const para of String(words).split('\n')) {
    let line = '';
    for (const word of para.trim().split(/\s+/)) {
      let w = word;
      const next = line ? `${line} ${w}` : w;
      if (c.measureText(next).width <= width) { line = next; continue; }
      if (line) out.push(line);
      while (c.measureText(w).width > width && w.length > 1) {
        let n = w.length - 1;
        while (n > 1 && c.measureText(w.slice(0, n)).width > width) n -= 1;
        out.push(w.slice(0, n)); w = w.slice(n);
      }
      line = w;
    }
    out.push(line);
  }
  return out;
}

// Draws the slide on a canvas, full size (1920 x 1080, or standing). Long texts get smaller until they fit.
async function mslDraw(canvas, s) {
  const tall = s.shape === 'TALL', W = tall ? 1080 : 1920, H = tall ? 1920 : 1080, u = 10.8;
  const all = `${s.title} ${s.body} `;
  await Promise.all([700, 500].map((w) => document.fonts.load(`${w} 60px ${MSL_FONT}`, all))).catch(() => {});
  const logo = s.logo ? await mslLogoReady() : null;
  const p = MSL_PAINT[s.look] || MSL_PAINT.RED;
  const draw = document.createElement('canvas'); draw.width = W; draw.height = H;
  const c = draw.getContext('2d');
  const g = c.createLinearGradient(0, 0, W, H); p.bg.forEach((x, i) => g.addColorStop(i / (p.bg.length - 1), x));
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  const width = W - 16 * u, room = H - 14 * u;
  const lh = logo ? 20 * u : 0, lw = logo ? lh * logo.width / logo.height : 0, gap = 4.5 * u;
  let k = 1, title, body, ts, bs, tall2;
  for (;; k *= 0.94) {
    ts = 10 * u * k; bs = 5.8 * u * k;
    c.font = `700 ${ts}px ${MSL_FONT}`; title = s.title ? mslLines(c, s.title, width) : [];
    c.font = `500 ${bs}px ${MSL_FONT}`; body = s.body ? mslLines(c, s.body, width) : [];
    tall2 = (lh ? lh + gap : 0) + title.length * ts * 1.25 + (title.length && body.length ? gap * 2 + 0.6 * u : 0) + body.length * bs * 1.5;
    if (tall2 <= room || k < 0.25) break;
  }
  let y = (H - tall2) / 2;
  if (logo) { c.drawImage(logo, (W - lw) / 2, y, lw, lh); y += lh + gap; }
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const put = (lines, size, line, font, colour) => {
    c.font = `${font} ${size}px ${MSL_FONT}`; c.fillStyle = colour;
    for (const t of lines) {
      const first = /[A-Za-z\u0590-\u08ff]/.exec(t)?.[0];   // the first letter says which way the line reads
      c.direction = first && /[\u0590-\u08ff]/.test(first) ? 'rtl' : 'ltr';
      c.fillText(t, W / 2, y + size * line / 2); y += size * line;
    }
  };
  put(title, ts, 1.25, 700, p.title);
  if (title.length && body.length) { y += gap; c.fillStyle = p.rule; c.fillRect((W - 20 * u) / 2, y, 20 * u, 0.6 * u); y += 0.6 * u + gap; }
  put(body, bs, 1.5, 500, p.body);
  canvas.width = W; canvas.height = H;
  canvas.getContext('2d').drawImage(draw, 0, 0);
}

const mslBlob = (canvas, type, quality) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('The picture could not be made'))), type, quality));
const mslName = (s) => (s.title || s.body).split('\n')[0].slice(0, 80).trim();

// New text slide, or the words of one that is there (it changes in every playlist that has it).
async function mslEditor(m, info) {
  const s = m?.slide || { title: '', body: '', look: 'RED', shape: 'WIDE', logo: true };
  const read = (form) => ({ title: form.elements.title.value.trim(), body: form.elements.body.value.trim(), look: form.elements.look.value, shape: form.elements.shape.value, logo: form.elements.logo.checked });
  let made = null, sent = false, working = null;   // the picture that went up already, when only the last step failed; the saving that is going on
  const drop = () => { if (made && !sent) api('POST', `/api/menu-screens/media/${made}/remove`).catch(() => {}); made = null; sent = false; };
  const ans = await dialog({ title: m ? 'Edit text slide' : 'New text slide', wide: true,
    body: `<label class="f">Title<input class="input" name="title" maxlength="80" dir="auto" data-noi18n value="${esc(s.title)}"></label>
      <label class="f">Text<textarea class="input" name="body" rows="4" maxlength="600" dir="auto" data-noi18n>${esc(s.body)}</textarea></label>
      <div class="form-grid"><label class="f">Colours<select class="input" name="look">${mslLooks().map(([k, v]) => opt(k, v, s.look)).join('')}</select></label>
        <label class="f">Shape<select class="input" name="shape">${Object.entries(MSL_SHAPES).map(([k, v]) => opt(k, v, s.shape)).join('')}</select></label></div>
      <label class="chk"><input type="checkbox" name="logo" ${s.logo ? 'checked' : ''}> <span>Show the logo</span></label>
      <div class="f"><span>How it looks on the TV</span><div style="background:var(--p-stone-950);border-radius:var(--r-md);display:grid;place-items:center;padding:8px"><canvas id="msl-see" style="max-width:100%;max-height:300px;display:block" role="img" aria-label="${esc(tr('How it looks on the TV'))}"></canvas></div></div>
      ${m?.playlists ? '<div class="muted">The change reaches every playlist that has this slide.</div>' : ''}`,
    onOpen: (form) => {
      const see = $('#msl-see', form);
      let going = false, again = false;
      const draw = async () => {
        if (going) { again = true; return; }
        going = true;
        do { again = false; await mslDraw(see, read(form)); } while (again);
        going = false;
      };
      form.addEventListener('input', () => { drop(); draw(); }); draw();
    },
    onOk: (form) => (working = (async () => {
      const v = read(form);
      if (!v.title && !v.body) throw new Error('Write a title or a text');
      if (!made) {
        const canvas = document.createElement('canvas');
        await mslDraw(canvas, v);
        // a name given by hand in the list stays
        const title = m && m.title !== mslName(m.slide) ? m.title : mslName(v);
        made = await msUpload(new File([await mslBlob(canvas, 'image/png')], 'slide.png', { type: 'image/png' }), info, () => {}, { title, slide: v });
      }
      if (m) { sent = true; await api('POST', `/api/menu-screens/media/${m.id}/swap`, { with: made }); }
      return true;
    })()) });
  // closed while it was being saved: what happened is told all the same; a picture that ended up nowhere goes again
  const saved = ans || (working && await working.catch(() => false));
  if (saved) toast('Saved'); else if (!sent) drop();   // once sent, it may have taken the old one's place without us hearing it
  if (saved || sent) router();
}

// ───────────────────────── PDF pages ─────────────────────────
const MSL_PDF = '/vendor/pdfjs/', MSL_PAGES = 50, MSL_LONG = 1920;
const mslIsPdf = (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

async function mslOpenPdf(file) {
  const lib = await import(`${MSL_PDF}pdf.min.mjs`).catch(() => { throw new Error('The PDF reader could not be loaded. Check the internet and load the page again.'); });
  lib.GlobalWorkerOptions.workerSrc = `${MSL_PDF}pdf.worker.min.mjs`;
  try {
    return await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), useWasm: false, isEvalSupported: false, enableXfa: false,
      standardFontDataUrl: `${MSL_PDF}standard_fonts/`, wasmUrl: `${MSL_PDF}wasm/` }).promise;
  } catch (e) {
    throw new Error(e?.name === 'PasswordException' ? 'This PDF is locked with a password. Save it without one first.' : 'This PDF could not be read');
  }
}
// One page as a picture whose longer side is `long`.
async function mslPage(doc, n, long) {
  const page = await doc.getPage(n);
  const one = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: long / Math.max(one.width, one.height) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport, background: '#ffffff' }).promise;
  page.cleanup();
  return canvas;
}

// Pick the pages of a PDF; each becomes a picture, and together a playlist if asked. Says whether pictures were added.
async function mslPdf(file, info) {
  const doc = await mslOpenPdf(file);
  let stopped = false;
  try {
    if (doc.numPages > MSL_PAGES) throw new Error('A PDF can have 50 pages at most. Split it first.');
    const pages = Array.from({ length: doc.numPages }, (_, i) => i + 1), up = new Map();
    let working = null;
    const ans = await dialog({ title: 'Pages of the PDF', wide: true, ok: 'Add the pages',
      body: `<div class="note">Each page you tick becomes a picture. Pages that are wide (16:9) fill a lying screen; other pages show with black at the sides.</div>
        <label class="f">Name<input class="input" name="name" maxlength="80" required value="${esc(file.name.replace(/\.pdf$/i, '').slice(0, 80))}"></label>
        <div class="f"><span>Pages</span>${pages.length > 1 ? `<div class="row" style="gap:6px;margin-bottom:8px"><button type="button" class="btn" data-all="1">${esc(say('All', 'الكل'))}</button><button type="button" class="btn" data-all="">${esc(say('None', 'إلغاء التحديد'))}</button></div>` : ''}<div style="display:flex;flex-wrap:wrap;gap:8px;max-height:300px;overflow:auto">${pages.map((n) => `<label class="btn" style="height:auto;padding:6px;flex-direction:column;gap:4px;cursor:pointer"><span data-page="${n}" style="width:120px;height:90px;display:grid;place-items:center;background:var(--p-stone-950);border-radius:6px;overflow:hidden"></span>
          <span><input type="checkbox" name="page" value="${n}" checked> <span data-noi18n>${n}</span></span></label>`).join('')}</div></div>
        <div class="f"><span>Playlist</span><div><label class="chk"><input type="checkbox" name="list" ${pages.length > 1 ? 'checked' : ''}> <span>Make a playlist of these pages too</span></label></div></div>
        <label class="f" id="msl-sec">Seconds for each page<input class="input" name="seconds" type="number" min="3" max="3600" required value="10"></label>
        <div class="muted" id="msl-say" role="status"></div>`,
      onOpen: (form) => {
        const list = form.elements.list, show = () => { $('#msl-sec', form).hidden = !list.checked; };
        list.addEventListener('change', show); show();
        form.querySelectorAll('[data-all]').forEach((b) => b.addEventListener('click', () => { form.querySelectorAll('[name=page]').forEach((x) => { x.checked = !!b.dataset.all; }); }));
        (async () => {   // small pictures of the pages, one after the other
          for (const n of pages) {
            if (stopped) return;
            const canvas = await mslPage(doc, n, 160).catch(() => null);
            if (canvas) { canvas.style.cssText = 'max-width:120px;max-height:90px'; $(`[data-page="${n}"]`, form)?.replaceChildren(canvas); }
          }
        })();
      },
      onOk: (form) => (working = (async () => {
        const chosen = [...form.querySelectorAll('[name=page]:checked')].map((b) => Number(b.value));
        const name = form.elements.name.value.trim(), say = $('#msl-say', form);
        if (!name) throw new Error('Name is required');
        if (!chosen.length) throw new Error('Tick at least one page');
        const list = form.elements.list.checked, seconds = Number(form.elements.seconds.value);
        form.dataset.touched = '1';
        try {
          for (const [i, n] of chosen.entries()) {
            if (stopped) return null;  // closed meanwhile
            if (up.has(n)) continue;   // went up at the first try
            say.textContent = `${tr('Uploading')} ${i + 1}/${chosen.length}`;
            const canvas = await mslPage(doc, n, MSL_LONG);
            up.set(n, await msUpload(new File([await mslBlob(canvas, 'image/jpeg', 0.92)], 'page.jpg', { type: 'image/jpeg' }), info, () => {}, { title: pages.length > 1 ? `${name} ${n}` : name }));
          }
          if (stopped) return null;
          if (list) await api('POST', '/api/menu-screens/playlists', { name, items: chosen.map((n) => ({ media_id: up.get(n), seconds })) });
        } finally { say.textContent = ''; }
        return { list };
      })()) });
    if (!ans) stopped = true;
    const done = ans || (working && await working.catch(() => null));
    if (done) toast(done.list ? 'The pages were added, with a playlist' : 'The pages were added');
    else if (up.size) toast(`${tr('Stopped. Pages added before that')}: ${up.size}`, true);
    return up.size > 0;
  } finally { stopped = true; doc.destroy(); }
}
