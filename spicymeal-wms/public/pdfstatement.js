'use strict';
/* Reads a bank statement PDF in the browser and returns its table as one sheet of rows of text, like SheetReader does for Excel.
   The words and their places on the page come from pdf.js (kept in /vendor, loaded only when a PDF is chosen); the file itself is
   sent nowhere. Nothing here decides that a figure is right: a line this file leaves out or puts in the wrong column breaks the
   running balance, and the server refuses a PDF whose balance does not run from the opening to the closing one (src/bank.js). */
const PdfStatement = (() => {
  const MAX_BYTES = 15e6, MAX_PAGES = 200;
  const fail = (m) => { throw new Error(m); };
  const isPdf = (u8) => { for (let i = 0; i < Math.min(1024, u8.length - 4); i++) if (u8[i] === 0x25 && u8[i + 1] === 0x50 && u8[i + 2] === 0x44 && u8[i + 3] === 0x46) return true; return false; }; // %PDF

  // ── words with their places ──
  /** pages of {x0, x1, y, h, t}; y grows upwards. lib is pdf.js; askPassword(wrongBefore) returns the password, or nothing to stop. */
  async function words(lib, u8, askPassword) {
    if (u8.length > MAX_BYTES) fail('The file is too large (at most 15 MB)');
    const task = lib.getDocument({ data: u8, verbosity: 0, useSystemFonts: false, disableFontFace: true });
    let stopped = false;
    task.onPassword = async (give, reason) => {
      const pw = askPassword ? await askPassword(reason === lib.PasswordResponses.INCORRECT_PASSWORD) : null;
      if (pw) give(pw); else { stopped = true; task.destroy(); }
    };
    let doc;
    try { doc = await task.promise; } catch (e) { fail(stopped || e?.name === 'PasswordException' ? 'The PDF needs its password to be opened' : 'The PDF is damaged and cannot be read'); }
    try {
      if (doc.numPages > MAX_PAGES) fail('The PDF has too many pages. Ask the bank for a shorter period.');
      const pages = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n), view = page.getViewport({ scale: 1 }), list = [];
        for (const i of (await page.getTextContent()).items) {
          if (!i.str || !i.str.trim()) continue;
          const [x, y] = view.convertToViewportPoint(i.transform[4], i.transform[5]), h = i.height || Math.hypot(i.transform[2], i.transform[3]) || 8;
          list.push({ x0: x, x1: x + i.width, y: -y, h, t: i.str.trim() });
        }
        pages.push(list);
      }
      return pages;
    } finally { task.destroy(); }
  }

  // ── lines and cells ──
  const ARABIC = /[\u0600-\u06ff\ufb50-\ufdff\ufe70-\ufeff]/;
  /** The words of a cell in reading order: Arabic runs from right to left, the rest from left to right. */
  const join = (parts) => {
    const runs = [];
    for (const p of [...parts].sort((a, b) => a.x0 - b.x0)) {
      const ar = ARABIC.test(p.t), r = runs[runs.length - 1];
      if (r && r.ar === ar) r.list[ar ? 'unshift' : 'push'](p); else runs.push({ ar, list: [p] });
    }
    const all = parts.map((p) => p.t).join(''), count = (re) => (all.match(re) || []).length;
    if (count(/[\u0600-\u06ff\ufb50-\ufdff\ufe70-\ufeff]/g) > count(/[a-z]/gi)) runs.reverse();
    const gap = (p, q) => Math.max(p.x0 - q.x1, q.x0 - p.x1);
    return runs.flatMap((r) => r.list).reduce((t, p, i, o) => t + (i && gap(p, o[i - 1]) > p.h * 0.12 ? ' ' : '') + p.t, '').normalize('NFKC');
  };
  const box = (parts) => ({ x0: Math.min(...parts.map((p) => p.x0)), x1: Math.max(...parts.map((p) => p.x1)) });
  /** The lines of a page, top to bottom, each cut into cells where there is a clear gap. */
  function lines(list) {
    const out = [];
    for (const w of [...list].sort((a, b) => b.y - a.y)) {
      const l = out[out.length - 1];
      if (l && l.y - w.y <= Math.min(l.h, w.h) * 0.4) l.parts.push(w); else out.push({ y: w.y, h: w.h, parts: [w] });
    }
    for (const l of out) {
      const groups = [];
      for (const p of l.parts.sort((a, b) => a.x0 - b.x0)) {
        const g = groups[groups.length - 1];
        if (g && p.x0 - Math.max(...g.map((q) => q.x1)) <= p.h * 0.5) g.push(p); else groups.push([p]);
      }
      l.cells = groups.map((g) => ({ ...box(g), t: join(g) }));
    }
    return out;
  }

  // ── the table ──
  const norm = (s) => String(s || '').toLowerCase().replace(/[\s_\-./#:()]+/g, ' ').trim();
  const overlap = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const MONEY = /^[-+(]?\s*(?:SAR|SR)?\s*[-+]?[\d٠-٩][\d٠-٩,٬' ]*[.٫,][\d٠-٩]{2}\s*\)?\s*-?\s*(?:CR|DR|SAR|SR)?$/i;
  const DATE = /^[\d٠-٩]{1,4}\s?[-/.\s]\s?(?:[\d٠-٩]{1,2}|[^\d\s\-/.,]{3,9})\s?[-/.,\s]\s?[\d٠-٩]{2,4}(?:\s.*)?$/;
  const TEXT_FIELDS = ['description', 'beneficiary', 'reference'];
  const fieldsOf = (cols, fields) => {
    const map = {}, used = new Set();
    for (const exact of [true, false]) for (const [k, names] of Object.entries(fields)) {
      if (map[k] !== undefined) continue;
      const c = cols.findIndex((col, i) => !used.has(i) && names.some((n) => (exact ? norm(col.t) === norm(n) : norm(n).length >= 4 && ` ${norm(col.t)} `.includes(` ${norm(n)} `))));
      if (c >= 0) { map[k] = c; used.add(c); }
    }
    return map;
  };
  /** The headings of the table on a page: one to three lines that name at least a date, money and the balance. */
  function headings(ls, fields) {
    let best = null;
    for (let i = 0; i < ls.length; i++) for (let n = 1; n <= 3 && i + n <= ls.length; n++) {
      const block = ls.slice(i, i + n);
      if (block.some((l, k) => k && block[k - 1].y - l.y > l.h * 2.5) || block.some((l) => l.cells.some((c) => MONEY.test(c.t)))) break;
      const cols = [];
      for (const c of block.flatMap((l) => l.cells)) {
        const near = cols.filter((k) => overlap(k, c) > 0);
        if (near.length > 1) { cols.length = 0; break; } // a title across several columns is not a heading
        if (near.length) { near[0].x0 = Math.min(near[0].x0, c.x0); near[0].x1 = Math.max(near[0].x1, c.x1); near[0].t += ` ${c.t}`; } else cols.push({ ...c });
      }
      cols.sort((a, b) => a.x0 - b.x0);
      const map = fieldsOf(cols, fields), score = Object.keys(map).length;
      if (map.date === undefined || map.balance === undefined || (map.debit === undefined && map.credit === undefined && map.amount === undefined)) continue;
      if (!best || score > best.score) best = { cols, map, score, end: i + n };
    }
    return best;
  }
  const columnOf = (cols, c) => {
    let at = 0, most = -Infinity;
    cols.forEach((k, i) => { const o = overlap(k, c); if (o > most) { most = o; at = i; } }); // the most overlap, or else the smallest gap
    return at;
  };
  /** Pages of words → { rows } with the headings first. fields: the known heading names (BK_FIELDS). */
  function table(pages, fields) {
    if (!pages.some((p) => p.length)) fail('This PDF is a picture (a scan or a photo), so its figures cannot be read safely. Download the statement from the bank’s website or app, or ask for Excel or CSV.');
    let head = null; const rows = [];
    for (const page of pages) {
      const ls = lines(page), h = headings(ls, fields);
      if (h && (!head || h.cols.length === head.cols.length)) head = { ...h, cols: h.cols.map((c, i) => ({ ...c, t: head ? head.cols[i].t : c.t })), map: head ? head.map : h.map };
      if (!head) continue;
      const { cols, map } = head, isText = (i) => TEXT_FIELDS.some((k) => map[k] === i);
      const money = ['debit', 'credit', 'amount', 'balance'].map((k) => map[k]).filter((i) => i !== undefined);
      let last = null, lastY = 0;
      for (const l of ls.slice(h ? h.end : 0)) {
        const cells = cols.map(() => []);
        for (const c of l.cells) cells[columnOf(cols, c)].push(c.t);
        const row = cells.map((c) => c.join(' '));
        if (DATE.test(row[map.date]) && money.some((i) => i !== map.balance && row[i])) { rows.push(row); last = row; lastY = l.y; continue; }
        // the rest of a long description, right under its row
        if (last && lastY - l.y <= l.h * 2.2 && row.every((t, i) => !t || isText(i))) { row.forEach((t, i) => { if (t) last[i] = `${last[i]} ${t}`.trim(); }); lastY = l.y; } else last = null;
      }
    }
    if (!head) fail('The headings of the statement’s table (date, money out, money in, balance) were not found in this PDF. Ask the bank for Excel or CSV.');
    if (!rows.length) fail('No bank lines were found in this PDF');
    return { rows: [head.cols.map((c) => c.t), ...rows], map: head.map };
  }

  let lib = null;
  async function load() {
    if (!lib) { try { lib = await import('/vendor/pdfjs/pdf.min.js'); } catch { fail('The PDF reader could not be loaded. Check the internet connection, or use a newer browser.'); } lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.js'; }
    return lib;
  }
  async function read(u8, fields, askPassword) {
    const t = table(await words(await load(), u8, askPassword), fields);
    return [{ name: 'PDF', hidden: false, pdf: true, rows: t.rows, width: t.rows[0].length, map: t.map, truncated: false }];
  }
  return { isPdf, read, words, table };
})();
if (typeof module !== 'undefined') module.exports = PdfStatement;
