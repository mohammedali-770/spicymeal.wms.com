'use strict';
/* Reads an uploaded .xlsx or .csv file in the browser (no libraries) and returns its sheets as rows of text.
   Text is returned exactly as stored, so codes keep their leading zeros; a number cell formatted in Excel
   as 0000 is padded the same way. Nothing is sent anywhere by this file. */
const SheetReader = (() => {
  const MAX_ROWS = 10000, MAX_COLS = 60, MAX_BYTES = 8e6;
  const fail = (m) => { throw new Error(m); };

  // ── zip ──
  async function inflate(bytes) {
    if (typeof DecompressionStream === 'undefined') fail('This browser cannot open Excel files. Save the file as CSV and upload that instead.');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  function zipEntries(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) fail('This is not a valid Excel file');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const out = new Map(), dec = new TextDecoder();
    for (let i = 0; i < count && p + 46 <= u8.length; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
      const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
      out.set(dec.decode(u8.subarray(p + 46, p + 46 + nlen)), { method, csize, usize, lho });
      p += 46 + nlen + elen + clen;
    }
    return { dv, u8, out };
  }
  async function zipText(z, name) {
    const e = z.out.get(name);
    if (!e) return null;
    if (e.usize > 40e6) fail('The file is too large');
    const start = e.lho + 30 + z.dv.getUint16(e.lho + 26, true) + z.dv.getUint16(e.lho + 28, true);
    const raw = z.u8.subarray(start, start + e.csize);
    const data = e.method === 0 ? raw : e.method === 8 ? await inflate(raw) : fail('This Excel file uses a format that cannot be read. Save it as CSV and upload that instead.');
    return new TextDecoder().decode(data);
  }
  const xml = (s) => { const d = new DOMParser().parseFromString(s, 'application/xml'); if (d.getElementsByTagName('parsererror').length) fail('The Excel file is damaged and cannot be read'); return d; };
  const kids = (el, name) => [...el.children].filter((c) => c.localName === name);
  const colIndex = (ref) => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + (c - 64); } return n - 1; };
  const siText = (si) => { // rich text runs joined; phonetic guides (rPh) left out
    let t = '';
    for (const c of si.children) { if (c.localName === 't') t += c.textContent; else if (c.localName === 'r') for (const x of kids(c, 't')) t += x.textContent; }
    return t;
  };

  async function readXlsx(u8) {
    const z = zipEntries(u8);
    const wbText = await zipText(z, 'xl/workbook.xml');
    if (!wbText) fail('This is not a valid Excel file');
    const wb = xml(wbText);
    const rels = new Map();
    const relText = await zipText(z, 'xl/_rels/workbook.xml.rels');
    if (relText) for (const r of xml(relText).getElementsByTagName('*')) if (r.localName === 'Relationship') rels.set(r.getAttribute('Id'), r.getAttribute('Target'));
    const shared = [];
    const ssText = await zipText(z, 'xl/sharedStrings.xml');
    if (ssText) for (const si of xml(ssText).documentElement.children) if (si.localName === 'si') shared.push(siText(si));
    // number formats: remember the ones that are only zeros (0000) and the ones that are dates
    const pad = [], isDate = [];
    const stText = await zipText(z, 'xl/styles.xml');
    if (stText) {
      const st = xml(stText), fmts = new Map();
      for (const f of st.getElementsByTagName('*')) if (f.localName === 'numFmt') fmts.set(f.getAttribute('numFmtId'), f.getAttribute('formatCode') || '');
      const xfs = [...st.getElementsByTagName('*')].find((e) => e.localName === 'cellXfs');
      if (xfs) for (const xf of kids(xfs, 'xf')) {
        const fid = xf.getAttribute('numFmtId') || '0', code = fmts.get(fid) || '';
        pad.push(/^0+$/.test(code) ? code.length : 0);
        isDate.push((Number(fid) >= 14 && Number(fid) <= 22) || (!!code && /[dmy]/i.test(code.replace(/\[[^\]]*\]|"[^"]*"/g, '')) && !/^0+$/.test(code)));
      }
    }
    const date1904 = [...wb.getElementsByTagName('*')].some((e) => e.localName === 'workbookPr' && e.getAttribute('date1904') === '1');
    const serialDate = (n) => { const ms = Math.round((n - (date1904 ? -1462 : 0) - 25569) * 86400000); const d = new Date(ms); return isNaN(d) ? String(n) : d.toISOString().slice(0, n % 1 ? 16 : 10).replace('T', ' '); };
    const sheets = [];
    for (const s of [...wb.getElementsByTagName('*')].filter((e) => e.localName === 'sheet')) {
      const target = rels.get(s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
      if (!target) continue;
      const path = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
      const text = await zipText(z, path);
      if (!text) continue;
      const rows = []; let truncated = false, auto = 0;
      for (const row of [...xml(text).getElementsByTagName('*')].filter((e) => e.localName === 'row')) {
        const r = Number(row.getAttribute('r')) || auto + 1; auto = r;
        if (r > MAX_ROWS) { truncated = true; break; }
        const cells = []; let ci = 0;
        for (const c of kids(row, 'c')) {
          const ref = c.getAttribute('r'); const col = ref ? colIndex(ref) : ci; ci = col + 1;
          if (col >= MAX_COLS) continue;
          const t = c.getAttribute('t'), v = kids(c, 'v')[0]?.textContent ?? '', style = Number(c.getAttribute('s') || 0);
          let val;
          if (t === 's') val = shared[Number(v)] ?? '';
          else if (t === 'inlineStr') { const is = kids(c, 'is')[0]; val = is ? siText(is) : ''; }
          else if (t === 'str' || t === 'e') val = v;
          else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
          else if (v === '') val = '';
          else if (isDate[style] && isFinite(Number(v))) val = serialDate(Number(v));
          else { val = /^-?\d+$/.test(v) ? v : isFinite(Number(v)) ? String(Number(Number(v).toPrecision(15))) : v; if (pad[style] && /^\d+$/.test(val)) val = val.padStart(pad[style], '0'); }
          cells[col] = String(val).trim();
        }
        rows[r - 1] = Array.from(cells, (x) => x ?? '');
      }
      sheets.push({ name: s.getAttribute('name') || `Sheet ${sheets.length + 1}`, hidden: !!s.getAttribute('state') && s.getAttribute('state') !== 'visible', rows: Array.from(rows, (x) => x ?? []), truncated });
    }
    if (!sheets.length) fail('The Excel file has no sheets');
    return sheets;
  }

  // ── csv ──
  function parseCsv(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const head = text.slice(0, 5000).split(/\r?\n/)[0] || '';
    const delim = [',', ';', '\t', '|'].map((d) => [d, head.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = []; let row = [], field = '', quoted = false, truncated = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) { if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += ch; }
      else if (ch === '"' && field === '') quoted = true;
      else if (ch === delim) { row.push(field.trim()); field = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(field.trim()); field = ''; rows.push(row.slice(0, MAX_COLS)); row = []; if (rows.length >= MAX_ROWS) { truncated = true; break; } }
      else field += ch;
    }
    if (!truncated && (field !== '' || row.length)) { row.push(field.trim()); rows.push(row.slice(0, MAX_COLS)); }
    return [{ name: 'CSV', hidden: false, rows, truncated }];
  }

  async function read(file) {
    if (file.size > MAX_BYTES) fail('The file is too large (at most 8 MB)');
    const u8 = new Uint8Array(await file.arrayBuffer());
    let sheets;
    if (u8[0] === 0x50 && u8[1] === 0x4b) sheets = await readXlsx(u8);
    else if (/\.xls$/i.test(file.name) || (u8[0] === 0xd0 && u8[1] === 0xcf)) fail('Old .xls files cannot be read. Open the file in Excel, save it as .xlsx or CSV and upload that.');
    else {
      let text;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch { text = new TextDecoder('windows-1256').decode(u8); }
      sheets = parseCsv(text);
    }
    for (const s of sheets) { // drop empty rows at the end, square up the rest
      while (s.rows.length && s.rows[s.rows.length - 1].every((c) => !c)) s.rows.pop();
      const w = s.rows.reduce((a, r) => Math.max(a, r.length), 0);
      s.rows = s.rows.map((r) => Array.from({ length: w }, (_, i) => r[i] ?? ''));
      s.width = w;
    }
    return sheets;
  }

  // Finds the header row (within the first 20 rows) and which column is which, from a list of known names.
  const norm = (s) => String(s || '').toLowerCase().replace(/[\s_\-./#:()]+/g, ' ').trim();
  function detect(rows, fields) {
    let best = { header_row: 0, mapping: Object.fromEntries(Object.keys(fields).map((k) => [k, ''])), score: 0 };
    rows.slice(0, 20).forEach((row, ri) => {
      const mapping = {}, used = new Set(); let score = 0;
      for (const [k, names] of Object.entries(fields)) {
        const want = names.map(norm);
        let col = row.findIndex((c, i) => !used.has(i) && want.includes(norm(c)));
        if (col < 0) col = row.findIndex((c, i) => !used.has(i) && norm(c) && want.some((w) => norm(c).includes(w) && w.length >= 4));
        mapping[k] = col < 0 ? '' : col;
        if (col >= 0) { used.add(col); score++; }
      }
    if (score > best.score) best = { header_row: ri, mapping, score };
    });
    // A heading over a merged cell (some banks join two columns): its values sit in the empty-headed column to its right.
    const under = (c) => rows.slice(best.header_row + 1, best.header_row + 40).some((r) => r[c]);
    for (const [k, c] of Object.entries(best.mapping)) {
      if (c === '' || under(c) || rows[best.header_row][c + 1] || !under(c + 1) || Object.values(best.mapping).includes(c + 1)) continue;
      best.mapping[k] = c + 1;
    }
    return best;
  }
  return { read, detect, parseCsv };
})();
