// The factory screens in the app (the website's #/production, #/plan, #/recipes, #/yield-check, #/labels and the
// finance #/yield): recording a production batch, the plan for a day, recipes with their versions, each batch checked
// against its recipes, and the labels of a batch. No value imports, so the tests run in node.
import type { NativeRoute } from './orders-core';

const FAC_SEE = ['WAREHOUSE_MANAGER', 'ACCOUNTANT', 'CFO', 'ADMIN'];
// which website links open these native screens, with their parameters. '#/plan' and '#/production' are only in the
// factory manager's menu (the server refuses anyone else), so the role is enough here.
export function prodRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const params = Object.fromEntries(new URLSearchParams(q));
  const r = role ?? '';
  if (path === '#/production') return r === 'WAREHOUSE_MANAGER' ? { pathname: '/prod', params } : null;
  if (path === '#/plan') return r === 'WAREHOUSE_MANAGER' ? { pathname: '/prod/plan', params } : null;
  if (path === '#/yield') return r === 'ACCOUNTANT' || r === 'CFO' ? { pathname: '/prod/yield', params } : null;
  if (!FAC_SEE.includes(r)) return null;
  if (path === '#/recipes') return { pathname: '/prod/recipes', params };
  if (path === '#/yield-check') return { pathname: '/prod/yield-check', params };
  // a menu recipe (the administrator and the CFO type them): its menu item and size travel in the address
  if (path === '#/recipes/menu') return r === 'CFO' || r === 'ADMIN' ? { pathname: '/prod/menu-recipe', params } : { pathname: '/prod/recipes', params: { tab: 'menu' } };
  const rec = /^#\/recipes\/(\d+)$/.exec(path);
  if (rec) return r === 'WAREHOUSE_MANAGER' ? { pathname: '/prod/recipe/[id]', params: { ...params, id: rec[1] } } : null;
  const lab = /^#\/labels\/(\d+)$/.exec(path);
  if (lab) return { pathname: '/prod/labels/[id]', params: { ...params, id: lab[1] } };
  return null;
}
export const isFactoryMgr = (u: { role?: string; warehouse_code?: string | null } | null | undefined) => u?.role === 'WAREHOUSE_MANAGER' && u.warehouse_code === 'FAC';

// ── what the server sends ──
export interface FacItem { id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string | null; category?: string; orderable?: number }
export interface RecipeLine { output_item_id: number; input_item_id: number; quantity: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string | null }
export interface Product extends FacItem { lines: RecipeLine[]; version: number | null }
export interface Recipes { products: Product[]; inputs: FacItem[] }
export interface RecipeVersion { version: number; created_at: string | null; created_by_name: string | null; lines: { input_item_id: number; quantity: number; item_code?: string; item_name?: string }[] }
export interface PlanLine extends FacItem { stock: number; ordered: number; ordered_earlier: number; accepted: number; usual: number | null; demand: number; produce: number; has_recipe: boolean }
export interface PlanRaw { item_id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string | null; needed: number; stock: number; short: number }
export interface Plan { date: string; based_on_days: number; lines: PlanLine[]; raw: PlanRaw[]; to_produce: number; missing_recipes: number }
export interface CheckInput { item_id: number; item_code: string; item_name: string; used: number; expected: number | null; difference: number | null; difference_pct: number | null; weight_g: number | null }
export interface CheckOutput { item_id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string | null; quantity: number; weight_g: number | null; expiry_date?: string | null }
export interface CheckBatch { id: number; production_date: string; notes: string | null; created_at: string; created_by_name: string; inputs: CheckInput[]; outputs: CheckOutput[];
  products_without_recipe: number; input_kg: number | null; output_kg: number | null; yield_pct: number | null; over: boolean; worst_pct: number | null; recipe_versions: Record<string, number> }
export interface CheckTotal { item_code: string; item_name: string; used: number; expected: number; difference: number; difference_pct: number | null }
export interface YieldCheck { from: string; to: string; tolerance_pct: number; batches: CheckBatch[]; totals: CheckTotal[]; flagged: number; yield_pct: number | null }
export interface Batch extends CheckBatch { company: Record<string, string> }
export interface ProdLine { item_code: string; item_name: string; direction: number; quantity: number; weight_g: number | null }
export interface ProdBatch { id: number; production_date: string; notes: string | null; created_at: string; created_by_name: string; lines: ProdLine[] }
export interface YieldItem { item_code: string; item_name: string; item_name_ar: string | null; quantity: number; value_h: number; per_raw_unit?: number | null }
export interface YieldBatch { id: number; production_date: string; notes: string | null; created_by_name: string; lines: (ProdLine & { item_id: number })[]; used: number; produced: number; per_unit: number | null }
export interface FactoryYield { from: string; to: string; batches: YieldBatch[]; inputs: YieldItem[]; outputs: YieldItem[];
  totals: { used: number; produced: number; per_raw_unit: number | null; input_value_h: number; output_value_h: number } }

// ── numbers ──
// Arabic and Persian digits typed on a phone keyboard, and the Arabic decimal comma, read as plain digits
export const plainDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٫،,]/g, '.').trim();
export const q3 = (n: number) => String(Math.round(n * 1000) / 1000);
export const kg = (g: number | null | undefined) => (g == null ? '—' : q3(g / 1000));
export const signedPct = (v: number | null | undefined) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v}%`);
export const recipeText = (lines: { quantity: number; item_name?: string }[]) => lines.map((l) => `${q3(l.quantity)} × ${l.item_name ?? ''}`).join(' + ');

// ── menu recipes (the website's Recipes › Menu items): what ONE portion of each menu item and size takes from stock ──
export interface MenuRecipeLine { item_id: number; quantity: number; item_code?: string; item_name?: string; item_name_ar?: string | null; unit?: string | null }
export interface MenuSize { size_key: string; size: string | null; price_h: number | null; lines: MenuRecipeLine[]; version: number | null }
export interface MenuItem { menu_item_id: string; name_en: string | null; name_ar: string | null; category_en: string | null; category_ar: string | null; sizes: MenuSize[] }
export interface MenuRecipes { can_edit: boolean; items: MenuItem[]; inputs: FacItem[]; without_recipe: number }
export interface MenuRecipeVersion { version: number; created_at: string | null; created_by_name: string | null; lines: MenuRecipeLine[] }
export interface MenuRow { key: string; item: MenuItem; size: MenuSize }
export const q4 = (n: number | string) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 4 });
export const menuRecipeText = (lines: MenuRecipeLine[]) => lines.map((l) => `${q4(l.quantity)} × ${l.item_name || ''}`).join(' + ');
// One row per menu item and size, narrowed by what was typed (menu item, category, size or ingredient) and by "without a recipe".
export function menuRows(d: Pick<MenuRecipes, 'items'>, search = '', onlyNone = false): MenuRow[] {
  const s = search.trim().toLowerCase();
  const out: MenuRow[] = [];
  for (const item of d.items) for (const size of item.sizes) {
    if (onlyNone && size.lines.length) continue;
    const hay = [item.name_en, item.name_ar, item.category_en, item.category_ar, size.size, ...size.lines.flatMap((l) => [l.item_code, l.item_name, l.item_name_ar])].filter(Boolean).join(' ').toLowerCase();
    if (s && !hay.includes(s)) continue;
    out.push({ key: `${item.menu_item_id}|${size.size_key}`, item, size });
  }
  return out;
}

// ── recipe lines being edited: an ingredient and a quantity for ONE unit (decimals up to 3; a menu recipe takes 4) ──
export interface RecipeEdit { key: number; item: string; qty: string }
export function readRecipe(lines: RecipeEdit[], decimals = 3) {
  const out: { item_id: number; quantity: string }[] = [];
  const bad: number[] = [];
  const seen = new Set<string>();
  let twice = false;
  for (const l of lines) {
    const v = plainDigits(l.qty);
    if (!l.item && !v) continue;
    if (!l.item || !new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`).test(v) || Number(v) <= 0) { bad.push(l.key); continue; }
    if (seen.has(l.item)) twice = true;
    seen.add(l.item);
    out.push({ item_id: Number(l.item), quantity: v });
  }
  return { lines: out, bad, twice };
}

// ── a production batch being entered: each side's lines with a whole quantity and an optional weight in kg ──
export interface ProdEdit { key: number; item: string; qty: string; kg: string }
export function readSide(lines: ProdEdit[]) {
  const out: { item_id: number; quantity: number; weight_kg: string | null }[] = [];
  const bad: number[] = [];
  for (const l of lines) {
    const q = plainDigits(l.qty), w = plainDigits(l.kg);
    const qtyBad = q !== '' && !(/^\d+$/.test(q) && Number(q) > 0);
    const kgBad = w !== '' && !/^\d+(\.\d{1,3})?$/.test(w);
    if (qtyBad || kgBad || (!l.item && q !== '')) { bad.push(l.key); continue; }
    if (l.item && q !== '') out.push({ item_id: Number(l.item), quantity: Number(q), weight_kg: w || null }); // an item with no quantity is left out, as on the website
  }
  return { lines: out, bad, units: out.reduce((a, l) => a + l.quantity, 0) };
}

// What the recipes expect for what is being produced, against what was entered as used (the website's live hint).
export interface Expect { item_id: number; name: string; expected: number; used: number; over: number | null }
export function expectFor(outputs: { item_id: number; quantity: number }[], inputs: { item_id: number; quantity: number }[], recipeOf: Map<number, RecipeLine[]>) {
  const exp = new Map<number, { name: string; q: number }>();
  let noRecipe = 0;
  for (const o of outputs) {
    const rl = recipeOf.get(o.item_id) ?? [];
    if (!rl.length) noRecipe++;
    for (const r of rl) exp.set(r.input_item_id, { name: r.item_name, q: (exp.get(r.input_item_id)?.q ?? 0) + o.quantity * r.quantity });
  }
  const rows: Expect[] = [...exp].map(([k, e]) => {
    const used = inputs.filter((x) => x.item_id === k).reduce((a, x) => a + x.quantity, 0);
    return { item_id: k, name: e.name, expected: Math.round(e.q * 100) / 100, used, over: used && e.q ? Math.round(((used - e.q) / e.q) * 100) : null };
  });
  return { rows, noRecipe };
}

// ── labels: Code 39 barcodes (letters, digits, dash) drawn as SVG, as on the website ──
const C39: Record<string, string> = { 0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn', 4: 'nnnwwnnnw', 5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw', 8: 'wnnwnnwnn', 9: 'nnwwnnwnn',
  A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn',
  K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn',
  U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn', '-': 'nwnnnnwnw', '*': 'nwnnwnwnn' };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function barcode39(text: string, height = 34): string {
  const chars = `*${String(text).toUpperCase().replace(/[^0-9A-Z-]/g, '')}*`;
  let x = 0;
  const bars: string[] = [];
  for (const ch of chars) {
    [...C39[ch]].forEach((w, i) => { const wd = w === 'w' ? 3 : 1; if (i % 2 === 0) bars.push(`<rect x="${x}" y="0" width="${wd}" height="${height}"/>`); x += wd; });
    x += 1;
  }
  return `<svg class="bc" viewBox="0 0 ${x} ${height}" preserveAspectRatio="none" fill="#000">${bars.join('')}</svg>`;
}
// how many labels of each product: a whole number from 0 to 500
export const labelCount = (v: string) => Math.min(500, Math.max(0, Math.floor(Number(plainDigits(v)) || 0)));
export function batchLabelsHtml(b: Batch, counts: number[], words: { batch: string; produced: string; useBy: string }, date: (d: string) => string): string {
  const css = 'body{margin:0;padding:12px;font:12px -apple-system,system-ui,Roboto,sans-serif;color:#1f1a17}.g{display:flex;flex-wrap:wrap;gap:8px}'
    + '.l{width:60mm;height:40mm;box-sizing:border-box;border:1px dashed #bbb;border-radius:6px;padding:6px 8px;display:flex;flex-direction:column;break-inside:avoid;overflow:hidden}'
    + '.co{font-size:10px;color:#b0102a;font-weight:700}.n{font-weight:700;font-size:13px;line-height:1.15}.ar{direction:rtl;font-size:12px}'
    + '.k{display:grid;grid-template-columns:auto 1fr;gap:0 6px;font-size:10px;margin:2px 0}.k b{font-weight:700}.bc{width:100%;height:28px;margin-top:auto}.c{font:10px monospace;text-align:center}'
    + '@media print{body{padding:0}.l{border:none;border-radius:0;page-break-after:always}}';
  const one = (o: CheckOutput) => `<div class="l"><div class="co">${esc(b.company.company_name || 'SpicyMeal')}</div><div class="n">${esc(o.item_name)}</div><div class="ar">${esc(o.item_name_ar ?? '')}</div>`
    + `<div class="k"><span>${esc(words.batch)}</span><b>#${b.id}</b><span>${esc(words.produced)}</span><b>${esc(date(b.production_date))}</b><span>${esc(words.useBy)}</span><b>${o.expiry_date ? esc(date(o.expiry_date)) : '—'}</b></div>`
    + `${barcode39(`${o.item_code}-${b.id}`)}<div class="c">${esc(o.item_code)}-${b.id}</div></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div class="g">`
    + b.outputs.map((o, i) => one(o).repeat(counts[i] ?? 0)).join('') + '</div></body></html>';
}
