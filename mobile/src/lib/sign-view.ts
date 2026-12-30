// The two web pages inside the Signatures screens, as HTML strings for a WebView: the document viewer (pages drawn
// with pdf.js from the server's own copy, the saved signatures on top, new ones dragged into place) and the pad the
// signature is drawn on. They are the website's SignDoc/sgPad (public/esign.js) made to fit a phone. The pages talk to
// the screen with window.ReactNativeWebView.postMessage; the screen calls window.sgAdd / sgSave / sgExport / sgPng.
import { jsonForScript, type SignMark } from './sign-core.ts';

export interface ViewerConfig {
  api: string; token: string; id: number; mime: string; marks: SignMark[]; canSign: boolean; lang: 'en' | 'ar';
  labels: { load: string; broken: string; remove: string; page: string };
}

// ReactNativeWebView is only there on the phone; in a browser the messages go to the console.
const BRIDGE = `const send = (m) => (window.ReactNativeWebView ? window.ReactNativeWebView.postMessage(JSON.stringify(m)) : console.log(m));`;

export function viewerHtml(c: ViewerConfig): string {
  return `<!DOCTYPE html><html lang="${c.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>
  html, body { margin: 0; padding: 0; background: #e9e4dc; -webkit-text-size-adjust: 100%; font-family: -apple-system, Roboto, sans-serif; }
  body { padding: 8px 8px 72px; direction: ltr; }
  .page { position: relative; background: #fff; margin: 0 auto 10px; box-shadow: 0 1px 4px rgba(0,0,0,.18); overflow: hidden; }
  .page canvas { display: block; width: 100%; height: 100%; }
  .layer { position: absolute; inset: 0; }
  .pn { position: absolute; right: 6px; bottom: 4px; font-size: 11px; color: #777; background: rgba(255,255,255,.8); padding: 1px 5px; border-radius: 8px; }
  .mark { position: absolute; }
  .mark img, .mark svg { width: 100%; height: 100%; display: block; pointer-events: none; }
  .mark.pend { outline: 2px dashed #b4232c; outline-offset: 2px; touch-action: none; }
  .mark.moving { outline-style: solid; }
  .x { position: absolute; top: -14px; right: -14px; width: 28px; height: 28px; border-radius: 14px; border: 0; background: #b4232c; color: #fff; font-size: 18px; line-height: 28px; text-align: center; padding: 0; }
  .hd { position: absolute; right: -10px; bottom: -10px; width: 22px; height: 22px; border-radius: 11px; background: #fff; border: 2px solid #b4232c; }
  .msg { padding: 40px 16px; text-align: center; color: #555; }
</style></head><body>
<div id="pages"><div class="msg">${c.labels.load}</div></div>
<script type="module">
${BRIDGE}
const C = ${jsonForScript({ api: c.api, token: c.token, id: c.id, mime: c.mime, marks: c.marks, canSign: c.canSign, remove: c.labels.remove, broken: c.labels.broken })};
const H = { Authorization: 'Bearer ' + C.token };
const $ = (s, r = document) => r.querySelector(s);
const pagesEl = $('#pages');
const pages = [], pending = [];
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const toDataUrl = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
const image = (src) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('picture')); im.src = src; });
const textSvg = (t) => '<svg viewBox="0 0 400 80" preserveAspectRatio="xMinYMid meet"><text x="4" y="56" font-size="54" font-family="-apple-system, Roboto, sans-serif" fill="#14213d">' + esc(t) + '</text></svg>';
const place = (el, m) => { el.style.left = m.x * 100 + '%'; el.style.top = m.y * 100 + '%'; el.style.width = m.w * 100 + '%'; el.style.height = m.h * 100 + '%'; };
const fail = (message) => { pagesEl.innerHTML = '<div class="msg">' + esc(C.broken) + '</div>'; send({ type: 'error', message }); };

try {
  const res = await fetch(C.api + '/api/sign/docs/' + C.id + '/file', { headers: H });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const buf = await res.arrayBuffer();
  if (C.mime === 'application/pdf') {
    const lib = await import(C.api + '/vendor/pdfjs/pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = C.api + '/vendor/pdfjs/pdf.worker.min.mjs';
    const pdf = await lib.getDocument({ data: new Uint8Array(buf), standardFontDataUrl: C.api + '/vendor/pdfjs/standard_fonts/', isEvalSupported: false }).promise;
    send({ type: 'pages', n: pdf.numPages });
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      pages.push({ n, pw: vp.width, ph: vp.height, draw: async (canvas, scale) => { const v = page.getViewport({ scale }); canvas.width = Math.round(v.width); canvas.height = Math.round(v.height); await page.render({ canvasContext: canvas.getContext('2d'), viewport: v }).promise; } });
    }
  } else {
    const im = await image(URL.createObjectURL(new Blob([buf], { type: C.mime })));
    pages.push({ n: 1, pw: im.naturalWidth, ph: im.naturalHeight, draw: async (canvas, scale) => { canvas.width = Math.round(im.naturalWidth * scale); canvas.height = Math.round(im.naturalHeight * scale); canvas.getContext('2d').drawImage(im, 0, 0, canvas.width, canvas.height); } });
  }
} catch (e) { fail(e && e.message || String(e)); }

if (pages.length) {
  pagesEl.innerHTML = pages.map((p) => '<div class="page" data-page="' + p.n + '" style="aspect-ratio:' + p.pw + ' / ' + p.ph + '"><canvas></canvas><div class="layer"></div><div class="pn">' + p.n + ' / ' + pages.length + '</div></div>').join('');
  for (const p of pages) { p.el = $('.page[data-page="' + p.n + '"]'); p.canvas = $('canvas', p.el); p.layer = $('.layer', p.el); }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = () => pagesEl.clientWidth || 360;
  for (const p of pages) await p.draw(p.canvas, (width() * dpr) / p.pw);
  // the saved signatures and stamps, where they were placed (the pictures need the sign-in, so they are fetched)
  for (const m of C.marks) {
    const p = pages[m.page - 1]; if (!p) continue;
    const el = document.createElement('div'); el.className = 'mark';
    if (m.kind === 'TEXT') el.innerHTML = textSvg(m.text || '');
    else { const r = await fetch(C.api + '/api/sign/marks/' + m.id + '/image', { headers: H }).catch(() => null); if (r && r.ok) el.innerHTML = '<img src="' + URL.createObjectURL(await r.blob()) + '" alt="">'; }
    place(el, m); p.layer.appendChild(el);
  }
  send({ type: 'ready' });
}

// ── placing a new signature or stamp (dragged to move, the corner handle to change the size) ──
const tell = () => send({ type: 'pending', n: pending.length });
const visiblePage = () => { const mid = window.innerHeight / 2; let best = pages[0], dist = Infinity; for (const p of pages) { const r = p.el.getBoundingClientRect(); const d = r.top <= mid && r.bottom >= mid ? 0 : Math.abs((r.top + r.bottom) / 2 - mid); if (d < dist) { dist = d; best = p; } } return best; };
function addPending(m) {
  const p = pages[m.page - 1];
  const el = document.createElement('div'); el.className = 'mark pend';
  el.innerHTML = (m.kind === 'TEXT' ? textSvg(m.text) : '<img src="' + m.image + '" alt="">') + '<button type="button" class="x" aria-label="' + esc(C.remove) + '">×</button><span class="hd"></span>';
  place(el, m); p.layer.appendChild(el); m.el = el; pending.push(m); tell();
  $('.x', el).addEventListener('click', () => { el.remove(); pending.splice(pending.indexOf(m), 1); tell(); });
  let drag = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.x')) return;
    e.preventDefault(); el.setPointerCapture(e.pointerId);
    drag = { resize: !!e.target.closest('.hd'), sx: e.clientX, sy: e.clientY, x: m.x, y: m.y, w: m.w, h: m.h, r: p.el.getBoundingClientRect() };
    el.classList.add('moving');
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = (e.clientX - drag.sx) / drag.r.width, dy = (e.clientY - drag.sy) / drag.r.height, k = (drag.r.width / drag.r.height) * m.aspect;
    if (drag.resize) {
      m.w = Math.min(1, Math.max(0.04, drag.w + dx)); m.h = m.w * k;
      if (m.h > 1 - m.y) { m.h = 1 - m.y; m.w = m.h / k; }
      if (m.x + m.w > 1) { m.w = 1 - m.x; m.h = m.w * k; }
    } else { m.x = Math.min(1 - m.w, Math.max(0, drag.x + dx)); m.y = Math.min(1 - m.h, Math.max(0, drag.y + dy)); }
    place(el, m);
  });
  const end = () => { drag = null; el.classList.remove('moving'); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
// a new mark lands in the middle of the page on the screen, 30% of the page wide (a stamp 22%)
// kind SIGNATURE with a stamp id is the company stamp: the picture is shown here, the server copies it from the stamp
window.sgAdd = async (kind, imageOrText, stampId) => {
  if (!pages.length || !C.canSign) return;
  const p = visiblePage();
  const aspect = kind === 'TEXT' ? 0.2 : (await image(imageOrText).then((im) => im.naturalHeight / im.naturalWidth));
  const w = kind === 'TEXT' ? 0.22 : stampId ? 0.26 : 0.3, h = w * (p.pw / p.ph) * aspect;
  addPending({ kind, page: p.n, x: 0.5 - w / 2, y: Math.min(1 - h, 0.5 - h / 2), w, h, image: kind === 'TEXT' ? undefined : imageOrText, text: kind === 'TEXT' ? imageOrText : undefined, aspect, stamp_id: stampId || undefined });
  p.el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
};
window.sgSave = () => { send({ type: 'save', marks: pending.map((m) => ({ kind: m.kind, page: m.page, x: m.x, y: m.y, w: m.w, h: m.h, stamp_id: m.stamp_id, image: m.stamp_id ? undefined : m.image, text: m.text })) }); };
window.sgClearPending = () => { for (const m of pending) m.el.remove(); pending.length = 0; tell(); };

// ── the signed copy: each page drawn with its signatures, as a PDF of page pictures (the website's sgFlatten) ──
window.sgExport = async () => {
  try {
    const images = {};
    for (const m of C.marks) if (m.kind === 'SIGNATURE' && !images[m.id]) { const r = await fetch(C.api + '/api/sign/marks/' + m.id + '/image', { headers: H }); images[m.id] = await image(URL.createObjectURL(await r.blob())); }
    const out = [];
    for (const p of pages) {
      const scale = Math.min(1800, Math.max(1200, p.pw * 2)) / p.pw;
      const cv = document.createElement('canvas'); await p.draw(cv, scale);
      const ctx = cv.getContext('2d');
      for (const m of C.marks.filter((x) => x.page === p.n)) {
        const x = m.x * cv.width, y = m.y * cv.height, w = m.w * cv.width, h = m.h * cv.height;
        if (m.kind === 'SIGNATURE') { if (images[m.id]) ctx.drawImage(images[m.id], x, y, w, h); }
        else { ctx.fillStyle = '#14213d'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; let size = h * 0.68; ctx.font = size + 'px -apple-system, Roboto, sans-serif'; const tw = ctx.measureText(m.text || '').width; if (tw > w * 0.98) { size *= (w * 0.98) / tw; ctx.font = size + 'px -apple-system, Roboto, sans-serif'; } ctx.fillText(m.text || '', x + w * 0.01, y + h / 2); }
      }
      const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.86));
      out.push({ w: cv.width, h: cv.height, pw: p.pw, ph: p.ph, jpeg: new Uint8Array(await blob.arrayBuffer()) });
    }
    const pdf = pdfWrite(out);
    send({ type: 'pdf', base64: (await toDataUrl(pdf)).split(',')[1] });
  } catch (e) { send({ type: 'error', message: e && e.message || String(e) }); }
};
function pdfWrite(list) {
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const push = (b) => { if (typeof b === 'string') b = enc.encode(b); parts.push(b); len += b.length; };
  const obj = (id, body) => { offs[id] = len; push(id + ' 0 obj\\n'); (Array.isArray(body) ? body : [body]).forEach(push); push('\\nendobj\\n'); };
  const num = (v) => Number(v).toFixed(2).replace(/\\.?0+$/, '');
  push('%PDF-1.4\\n'); push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [' + list.map((_, i) => (3 + 3 * i) + ' 0 R').join(' ') + '] /Count ' + list.length + ' >>');
  list.forEach((p, i) => {
    const pid = 3 + 3 * i, cid = pid + 1, iid = pid + 2;
    const pw = p.pw > 2000 ? 595.28 : p.pw, ph = p.pw > 2000 ? (595.28 * p.ph) / p.pw : p.ph;
    obj(pid, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + num(pw) + ' ' + num(ph) + '] /Resources << /XObject << /Im0 ' + iid + ' 0 R >> >> /Contents ' + cid + ' 0 R >>');
    const content = 'q ' + num(pw) + ' 0 0 ' + num(ph) + ' 0 0 cm /Im0 Do Q';
    obj(cid, '<< /Length ' + content.length + ' >>\\nstream\\n' + content + '\\nendstream');
    obj(iid, ['<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpeg.length + ' >>\\nstream\\n', p.jpeg, '\\nendstream']);
  });
  const total = 3 + 3 * list.length, xref = len;
  push('xref\\n0 ' + total + '\\n0000000000 65535 f \\n' + Array.from({ length: total - 1 }, (_, i) => String(offs[i + 1]).padStart(10, '0') + ' 00000 n \\n').join(''));
  push('trailer\\n<< /Size ' + total + ' /Root 1 0 R >>\\nstartxref\\n' + xref + '\\n%%EOF\\n');
  return new Blob(parts, { type: 'application/pdf' });
}
</script></body></html>`;
}

/** The pad: a white canvas with a line to sign above; the screen asks for the drawing with window.sgPng(). */
export function padHtml(lang: 'en' | 'ar'): string {
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>
  html, body { margin: 0; height: 100%; background: #fff; overflow: hidden; }
  canvas { display: block; width: 100%; height: 100%; touch-action: none; }
  .line { position: absolute; left: 8%; right: 8%; bottom: 26%; border-top: 1px dashed #b8b2a8; pointer-events: none; }
</style></head><body><canvas id="pad"></canvas><div class="line"></div>
<script>
${BRIDGE}
const canvas = document.getElementById('pad');
const dpr = Math.min(3, window.devicePixelRatio || 1);
const ctx = canvas.getContext('2d');
let drawing = false, last = null, box = null, strokes = 0;
const size = () => { const r = canvas.getBoundingClientRect(); canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#14213d'; ctx.fillStyle = '#14213d'; ctx.lineWidth = 2.6 * dpr; box = null; strokes = 0; };
size();
const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * dpr, y: (e.clientY - r.top) * dpr }; };
const grow = (p) => { const pad = 4 * dpr; box = box ? { x0: Math.min(box.x0, p.x - pad), y0: Math.min(box.y0, p.y - pad), x1: Math.max(box.x1, p.x + pad), y1: Math.max(box.y1, p.y + pad) } : { x0: p.x - pad, y0: p.y - pad, x1: p.x + pad, y1: p.y + pad }; };
canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); canvas.setPointerCapture(e.pointerId); drawing = true; last = pos(e); grow(last); ctx.beginPath(); ctx.arc(last.x, last.y, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill(); strokes++; send({ type: 'strokes', n: strokes }); });
canvas.addEventListener('pointermove', (e) => {
  if (!drawing) return;
  const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of events) { const p = pos(ev); const mid = { x: (last.x + p.x) / 2, y: (last.y + p.y) / 2 }; ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.quadraticCurveTo(last.x, last.y, mid.x, mid.y); ctx.lineTo(p.x, p.y); ctx.stroke(); grow(p); last = p; }
});
const up = () => { drawing = false; last = null; };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
window.sgClear = () => { ctx.clearRect(0, 0, canvas.width, canvas.height); box = null; strokes = 0; send({ type: 'strokes', n: 0 }); };
// the drawing cropped to the strokes, as a transparent PNG
window.sgPng = () => {
  if (!box || !strokes) { send({ type: 'png', image: null }); return; }
  const x0 = Math.max(0, Math.floor(box.x0)), y0 = Math.max(0, Math.floor(box.y0)), x1 = Math.min(canvas.width, Math.ceil(box.x1)), y1 = Math.min(canvas.height, Math.ceil(box.y1));
  const out = document.createElement('canvas'); out.width = Math.max(1, x1 - x0); out.height = Math.max(1, y1 - y0);
  out.getContext('2d').drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  send({ type: 'png', image: out.toDataURL('image/png') });
};
</script></body></html>`;
}
