// Reads an .xlsx or .csv file on the phone and returns its sheets as rows of text, the way the website's
// public/xlsxread.js does (the server takes the rows, not the file). Text is kept exactly as stored, so codes keep
// their leading zeros; a number cell formatted in Excel as 0000 is padded the same way. Pure functions (no phone APIs),
// so it can be tested with Node.
import { strFromU8, unzipSync } from 'fflate';

export interface Sheet { name: string; hidden: boolean; rows: string[][]; truncated: boolean; width?: number }
const MAX_ROWS = 10000, MAX_COLS = 60, MAX_BYTES = 8e6;
const fail = (m: string): never => { throw new Error(m); };

// ── tiny XML reading (the parts of the Excel format these files use) ──
const unescape = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#x[0-9a-f]+|#\d+);/gi, (_, e: string) =>
  e === 'lt' ? '<' : e === 'gt' ? '>' : e === 'quot' ? '"' : e === 'apos' ? "'" : e === 'amp' ? '&' : String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))));
const attr = (tag: string, name: string) => { const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return m ? unescape(m[1]) : null; };
// every element with this local name (any prefix): [the opening tag, its inside]
function elements(xml: string, name: string): [string, string][] {
  const out: [string, string][] = [];
  const re = new RegExp(`<(?:\\w+:)?${name}(?=[\\s/>])([^>]*?)(/?)>`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    if (m[2] === '/') { out.push([m[0], '']); continue; }
    const close = new RegExp(`</(?:\\w+:)?${name}>`, 'g');
    close.lastIndex = re.lastIndex;
    const c = close.exec(xml);
    if (!c) break;
    out.push([m[0], xml.slice(re.lastIndex, c.index)]);
    re.lastIndex = close.lastIndex;
  }
  return out;
}
// The text of a shared string or inline string: rich-text runs joined, phonetic guides (rPh) left out.
const siText = (inner: string) => elements(inner.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, ''), 't').map(([, x]) => unescape(x)).join('');
const colIndex = (ref: string) => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + (c - 64); } return n - 1; };

export function readXlsx(u8: Uint8Array): Sheet[] {
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(u8); } catch { return fail('This is not a valid Excel file'); }
  const text = (p: string) => (files[p] ? strFromU8(files[p]) : null);
  const wb = text('xl/workbook.xml') ?? fail('This is not a valid Excel file');
  const rels = new Map<string, string>();
  for (const [tag] of elements(text('xl/_rels/workbook.xml.rels') ?? '', 'Relationship')) rels.set(attr(tag, 'Id') ?? '', attr(tag, 'Target') ?? '');
  const shared = elements(text('xl/sharedStrings.xml') ?? '', 'si').map(([, inner]) => siText(inner));
  // number formats: remember the ones that are only zeros (0000) and the ones that are dates
  const pad: number[] = [], isDate: boolean[] = [];
  const st = text('xl/styles.xml');
  if (st) {
    const fmts = new Map(elements(st, 'numFmt').map(([tag]) => [attr(tag, 'numFmtId') ?? '', attr(tag, 'formatCode') ?? '']));
    const xfs = elements(st, 'cellXfs')[0];
    if (xfs) for (const [tag] of elements(xfs[1], 'xf')) {
      const fid = attr(tag, 'numFmtId') ?? '0', code = fmts.get(fid) ?? '';
      pad.push(/^0+$/.test(code) ? code.length : 0);
      isDate.push((Number(fid) >= 14 && Number(fid) <= 22) || (!!code && /[dmy]/i.test(code.replace(/\[[^\]]*\]|"[^"]*"/g, '')) && !/^0+$/.test(code)));
    }
  }
  const date1904 = elements(wb, 'workbookPr').some(([tag]) => attr(tag, 'date1904') === '1' || attr(tag, 'date1904') === 'true');
  const serialDate = (n: number) => { const d = new Date(Math.round((n - (date1904 ? -1462 : 0) - 25569) * 86400000)); return isNaN(+d) ? String(n) : d.toISOString().slice(0, n % 1 ? 16 : 10).replace('T', ' '); };
  const sheets: Sheet[] = [];
  for (const [tag] of elements(wb, 'sheet')) {
    const target = rels.get(attr(tag, 'r:id') ?? '');
    if (!target) continue;
    const xml = text(target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, ''));
    if (!xml) continue;
    const rows: string[][] = []; let truncated = false, auto = 0;
    for (const [rowTag, rowInner] of elements(xml, 'row')) {
      const r = Number(attr(rowTag, 'r')) || auto + 1; auto = r;
      if (r > MAX_ROWS) { truncated = true; break; }
      const cells: string[] = []; let ci = 0;
      for (const [cTag, cInner] of elements(rowInner, 'c')) {
        const ref = attr(cTag, 'r'); const col = ref ? colIndex(ref) : ci; ci = col + 1;
        if (col >= MAX_COLS) continue;
        const t = attr(cTag, 't'), v = unescape(elements(cInner, 'v')[0]?.[1] ?? ''), style = Number(attr(cTag, 's') ?? 0);
        let val: string;
        if (t === 's') val = shared[Number(v)] ?? '';
        else if (t === 'inlineStr') val = siText(elements(cInner, 'is')[0]?.[1] ?? '');
        else if (t === 'str' || t === 'e') val = v;
        else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
        else if (v === '') val = '';
        else if (isDate[style] && isFinite(Number(v))) val = serialDate(Number(v));
        else { val = /^-?\d+$/.test(v) ? v : isFinite(Number(v)) ? String(Number(Number(v).toPrecision(15))) : v; if (pad[style] && /^\d+$/.test(val)) val = val.padStart(pad[style], '0'); }
        cells[col] = val.trim();
      }
      rows[r - 1] = Array.from(cells, (x) => x ?? '');
    }
    sheets.push({ name: attr(tag, 'name') ?? `Sheet ${sheets.length + 1}`, hidden: !!attr(tag, 'state') && attr(tag, 'state') !== 'visible', rows: Array.from(rows, (x) => x ?? []), truncated });
  }
  if (!sheets.length) fail('The Excel file has no sheets');
  return sheets;
}

export function parseCsv(input: string): Sheet[] {
  let text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const head = text.slice(0, 5000).split(/\r?\n/)[0] || '';
  const delim = ([',', ';', '\t', '|'] as const).map((d) => [d, head.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = []; let row: string[] = [], field = '', quoted = false, truncated = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) { if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += ch; }
    else if (ch === '"' && field === '') quoted = true;
    else if (ch === delim) { row.push(field.trim()); field = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(field.trim()); field = ''; rows.push(row.slice(0, MAX_COLS)); row = []; if (rows.length >= MAX_ROWS) { truncated = true; break; } }
    else field += ch;
  }
  if (!truncated && (field !== '' || row.length)) { row.push(field.trim()); rows.push(row.slice(0, MAX_COLS)); }
  text = '';
  return [{ name: 'CSV', hidden: false, rows, truncated }];
}

// The file's bytes (from a data: address or plain base64) → its sheets, squared up, empty rows at the end dropped.
export function readSheets(u8: Uint8Array, name: string): Sheet[] {
  if (u8.length > MAX_BYTES) fail('The file is too large (at most 8 MB)');
  let sheets: Sheet[];
  if (u8[0] === 0x50 && u8[1] === 0x4b) sheets = readXlsx(u8);
  else if (/\.xls$/i.test(name) || (u8[0] === 0xd0 && u8[1] === 0xcf)) return fail('Old .xls files cannot be read. Open the file in Excel, save it as .xlsx or CSV and upload that.');
  else sheets = parseCsv(strFromU8(u8));
  for (const s of sheets) {
    while (s.rows.length && s.rows[s.rows.length - 1].every((c) => !c)) s.rows.pop();
    const w = s.rows.reduce((a, r) => Math.max(a, r.length), 0);
    s.rows = s.rows.map((r) => Array.from({ length: w }, (_, i) => r[i] ?? ''));
    s.width = w;
  }
  return sheets;
}
export const bytesOf = (data: string) => {
  const b64 = data.replace(/^data:[^,]*,/, '');
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
};

// Finds the header row (within the first 20 rows) and which column is which, from a list of known names.
const norm = (s: string) => String(s || '').toLowerCase().replace(/[\s_\-./#:()]+/g, ' ').trim();
export function detect(rows: string[][], fields: Record<string, string[]>) {
  let best = { header_row: 0, mapping: Object.fromEntries(Object.keys(fields).map((k) => [k, ''])) as Record<string, number | ''>, score: 0 };
  rows.slice(0, 20).forEach((row, ri) => {
    const mapping: Record<string, number | ''> = {}, used = new Set<number>(); let score = 0;
    for (const [k, names] of Object.entries(fields)) {
      const want = names.map(norm);
      let col = row.findIndex((c, i) => !used.has(i) && want.includes(norm(c)));
      if (col < 0) col = row.findIndex((c, i) => !used.has(i) && !!norm(c) && want.some((w) => norm(c).includes(w) && w.length >= 4));
      mapping[k] = col < 0 ? '' : col;
      if (col >= 0) { used.add(col); score++; }
    }
  if (score > best.score) best = { header_row: ri, mapping, score };
  });
  // A heading over a merged cell (some banks join two columns): its values sit in the empty-headed column to its right.
  const under = (c: number) => rows.slice(best.header_row + 1, best.header_row + 40).some((r) => r[c]);
  for (const [k, c] of Object.entries(best.mapping)) {
    if (c === '' || under(c) || rows[best.header_row]?.[c + 1] || !under(c + 1) || Object.values(best.mapping).includes(c + 1)) continue;
    best.mapping[k] = c + 1;
  }
  return best;
}
export const colName = (i: number) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
