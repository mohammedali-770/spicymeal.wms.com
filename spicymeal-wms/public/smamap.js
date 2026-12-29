'use strict';
/* SpicyMeal ERP — App Delivery Map: every branch's delivery areas in the customer app on one map.
   A tap adds a pin joined to the one before it, a closed shape is an area, and each area belongs to a branch. Nothing
   reaches the app until Save, which writes only the branches whose areas changed. Areas of different branches may overlap:
   the app gives the order to the nearest open branch that covers the address, and "Try a customer" follows that rule.
   The street pictures and the place search come from openstreetmap.org (the only outside addresses the page may reach,
   see the CSP in src/server.js); everything else is drawn here. It works as the delivery map of the app's own console. */

// ───────────── the model (no page, no network: tested in test/sma-map.test.js) ─────────────
// An area is { id, branch, rings }: rings are open lists of [longitude, latitude]; ring 0 is the border, others are holes.
const SMAP_COLORS = ['#0F8B8D', '#2F5FD0', '#7A3FC4', '#C77700', '#4F7D1F', '#B0308A', '#1D86C9', '#8A5A2B', '#3C4AA8', '#0B8F5A', '#A3456B', '#6B7A00'];
const SMAP_OFF = '#8A8192'; // a branch whose delivery is switched off
const SMAP_KM = 111.195; // kilometres in one degree of latitude
let smapSeq = 0;
const smapId = () => `a${++smapSeq}`;
const smapPlaced = (b) => b.latitude != null && b.longitude != null && !(+b.latitude === 0 && +b.longitude === 0);
const smapAt = (b) => [+b.longitude, +b.latitude];

function smapAreas(zones) {
  const open = (r) => (r.length > 1 && r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1] ? r.slice(0, -1) : r.slice());
  return zones.flatMap((z) => {
    const g = z.zone_geojson, polys = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
    return polys.map((rings) => ({ id: smapId(), branch: z.branch_id, rings: rings.map(open) }));
  });
}
/** The one shape a branch's areas are saved as, or null when it has none. */
function smapGeometry(areas, branch) {
  const polys = areas.filter((a) => a.branch === branch).map((a) => a.rings.map((r) => [...r, r[0]]));
  return !polys.length ? null : polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys };
}
/** The branches whose areas differ from the saved ones. */
function smapChanged(saved, now) {
  const key = (areas, b) => areas.filter((a) => a.branch === b).map((a) => JSON.stringify(a.rings)).sort().join('|');
  return [...new Set([...saved, ...now].map((a) => a.branch))].filter((b) => key(saved, b) !== key(now, b));
}
const smapTurn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const smapCut = (a, b, c, d) => smapTurn(a, b, c) * smapTurn(a, b, d) < 0 && smapTurn(c, d, a) * smapTurn(c, d, b) < 0;
/** Would the line from the last pin to `next` cut a line already drawn? */
const smapNextCuts = (pins, next) => pins.slice(0, -2).some((p, i) => smapCut(p, pins[i + 1], pins.at(-1), next));
/** Does the closed border cut itself? */
function smapSelfCuts(r) {
  const n = r.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) if (!(i === 0 && j === n - 1) && smapCut(r[i], r[i + 1], r[j], r[(j + 1) % n])) return true;
  return false;
}
function smapInRing([x, y], r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  return inside;
}
const smapIn = (p, a) => smapInRing(p, a.rings[0]) && !a.rings.slice(1).some((r) => smapInRing(p, r));
/** Do two areas share ground? The app's database reads the shared part of ONE branch's areas as a hole, so they may not. */
function smapOverlap(a, b) {
  const lines = (x) => x.rings.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]]));
  const lb = lines(b);
  return lines(a).some(([p, q]) => lb.some(([s, t]) => smapCut(p, q, s, t))) || smapIn(a.rings[0][0], b) || smapIn(b.rings[0][0], a) || JSON.stringify(a.rings) === JSON.stringify(b.rings);
}
/** A branch's areas with the overlapping ones joined into one, as the app's console does. Areas that touch nothing stay
    exactly as they are. `lib` is public/vendor/polygon-clipping; without it, or when it fails, this throws. */
function smapJoin(areas, branch, lib) {
  const own = areas.filter((a) => a.branch === branch), over = own.filter((a) => own.some((x) => x !== a && smapOverlap(a, x)));
  if (!over.length) return areas;
  const [first, ...rest] = over.map((a) => [a.rings.map((r) => [...r, r[0]])]);
  return [...areas.filter((a) => !over.includes(a)), ...lib.union(first, ...rest).map((rings) => ({ id: smapId(), branch, rings: rings.map((r) => r.slice(0, -1)) }))];
}
/** Names compared as people type them: no hamza, no marks, one form of each letter, no "al-". */
const smapWord = (t) => String(t || '').toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/(^|\s)(ال|al[- ])/g, '$1').trim();
/** The branches and neighbourhoods whose name holds the words. */
function smapFind(text, branches, hoods) {
  const w = smapWord(text);
  if (w.length < 2) return [];
  return [...branches.filter((b) => smapPlaced(b) && [b.name_en, b.name_ar].some((n) => smapWord(n).includes(w))).map((b) => ({ branch: b.id, p: smapAt(b) })),
    ...hoods.filter(([n]) => smapWord(n).includes(w)).map(([name, lng, lat]) => ({ name, p: [lng, lat] }))].slice(0, 5);
}
function smapKm(a, b) {
  const rad = Math.PI / 180, s = Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}
/** Square kilometres of an area, its holes taken off. */
function smapSize(rings) {
  const one = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + (p[0] - r[0][0]) * (q[1] - r[0][1]) - (q[0] - r[0][0]) * (p[1] - r[0][1]); }, 0) / 2) * SMAP_KM ** 2 * Math.cos((r[0][1] * Math.PI) / 180);
  return rings.reduce((t, r, i) => (i ? t - one(r) : one(r)), 0);
}
const smapCenter = (a) => [0, 1].map((k) => a.rings[0].reduce((s, p) => s + p[k], 0) / a.rings[0].length);
/** Every branch whose area holds the point, nearest first, and why it does or does not get the order. */
function smapWho(p, branches, areas) {
  const rows = branches.filter((b) => smapPlaced(b) && areas.some((a) => a.branch === b.id && smapIn(p, a)))
    .map((b) => ({ id: b.id, km: smapKm(p, smapAt(b)), why: !b.delivery_enabled ? 'off' : !b.is_active ? 'closed' : b.delivery_temporarily_closed ? 'paused' : 'farther' })).sort((a, b) => a.km - b.km);
  const first = rows.find((r) => r.why === 'farther');
  if (first) first.why = 'serves';
  return rows;
}
/** Where people live around the branches: small squares that hold residential streets (public/sma-streets.json). */
function smapCells(d) {
  return d.neighbourhoods.flatMap(([, , , runs], hood) => {
    const out = [];
    for (let k = 0; k < runs.length; k += 3) for (let i = 0; i < runs[k + 2]; i++) out.push({ p: [d.origin[0] + (runs[k + 1] + i + 0.5) * d.cell, d.origin[1] + (runs[k] + 0.5) * d.cell], hood });
    return out;
  });
}
/** Which squares no area covers, the share covered, and the neighbourhoods with a real gap. An estimate, never a rule. */
function smapCoverage(d, cells, areas) {
  const boxed = areas.map((a) => { const xs = a.rings[0].map((p) => p[0]), ys = a.rings[0].map((p) => p[1]); return [a, Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; });
  const total = d.neighbourhoods.map(() => 0), missing = d.neighbourhoods.map(() => 0);
  const open = cells.filter((c) => {
    total[c.hood]++;
    if (boxed.some(([a, x0, x1, y0, y1]) => c.p[0] >= x0 && c.p[0] <= x1 && c.p[1] >= y0 && c.p[1] <= y1 && smapIn(c.p, a))) return false;
    missing[c.hood]++; return true;
  });
  return { open, percent: cells.length ? Math.round((1 - open.length / cells.length) * 100) : 0,
    gaps: d.neighbourhoods.map(([name, lng, lat], i) => ({ name, p: [lng, lat], missing: missing[i], share: missing[i] / total[i] })).filter((h) => h.missing >= 15 && h.share > 0.25).sort((a, b) => b.missing - a.missing) };
}

// ───────────── the map itself: street pictures, moving and zooming ─────────────
const smapWorld = ([lng, lat]) => { const s = Math.sin((lat * Math.PI) / 180); return [(lng + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)]; };
const smapLngLat = ([x, y]) => [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI];
/** A map in `box`. `on.draw(ctx, svg, view)` paints over it; a press that did not move is on.tap(point, target); a dragged pin is on.pin(target, point, done). */
function smapView(box, on) {
  const tiles = $('.smap-tiles', box), canvas = $('canvas', box), svg = $('svg', box), shown = new Map(), down = new Map();
  const v = { c: smapWorld([50.05, 26.42]), z: 11 };
  let W = 0, H = 0, due = false, pinch = null, act = null, failed = 0;
  const scale = (z = v.z) => 256 * 2 ** z;
  v.px = (p) => { const [x, y] = smapWorld(p); return [(x - v.c[0]) * scale() + W / 2, (y - v.c[1]) * scale() + H / 2]; };
  v.at = (x, y) => smapLngLat([v.c[0] + (x - W / 2) / scale(), v.c[1] + (y - H / 2) / scale()]);
  v.zoom = (dz, x = W / 2, y = H / 2) => {
    const z = Math.max(8, Math.min(18.5, v.z + dz)), k = 1 / scale() - 1 / scale(z);
    v.c = [v.c[0] + (x - W / 2) * k, v.c[1] + (y - H / 2) * k]; v.z = z; v.draw();
  };
  v.fit = (points, most = 15) => {
    if (!points.length) return;
    const w = points.map(smapWorld), xs = w.map((p) => p[0]), ys = w.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    v.c = [(x0 + x1) / 2, (y0 + y1) / 2];
    v.z = Math.max(8, Math.min(most, Math.log2(Math.min(Math.max(W - 90, 60) / Math.max(x1 - x0, 1e-9), Math.max(H - 90, 60) / Math.max(y1 - y0, 1e-9)) / 256)));
    v.draw();
  };
  const drawTiles = () => {
    const z = Math.min(19, Math.round(v.z)), n = 2 ** z, size = scale() / n, left = v.c[0] * scale() - W / 2, top = v.c[1] * scale() - H / 2, need = new Set();
    for (let x = Math.floor(left / size); x * size < left + W; x++) {
      for (let y = Math.max(0, Math.floor(top / size)); y < n && y * size < top + H; y++) {
        const key = `${z}/${x}/${y}`; need.add(key);
        if (shown.has(key)) continue;
        const img = new Image(); // sent with the site's address only: OpenStreetMap asks who is using its pictures
        img.referrerPolicy = 'strict-origin-when-cross-origin'; img.alt = ''; img.draggable = false;
        img.onload = () => { img.dataset.ok = '1'; failed = 0; note(); v.draw(); };
        img.onerror = () => { failed++; note(); };
        img.src = `https://tile.openstreetmap.org/${key}.png`;
        shown.set(key, img); tiles.append(img);
      }
    }
    const ready = [...need].every((k) => shown.get(k).dataset.ok);
    for (const [key, img] of shown) {
      const [tz, x, y] = key.split('/').map(Number);
      if (!need.has(key) && (ready || tz === z)) { img.remove(); shown.delete(key); continue; } // the old zoom stays under until the new one is in
      const s = scale() / 2 ** tz;
      img.style.cssText = `width:${s + 0.5}px;height:${s + 0.5}px;transform:translate(${x * s - left}px,${y * s - top}px);z-index:${tz === z ? 1 : 0}`;
    }
  };
  const note = () => { $('.smap-fail', box).hidden = failed < 4; };
  v.draw = () => {
    if (due) return;
    due = true;
    requestAnimationFrame(() => {
      due = false;
      if (!box.isConnected || !W) return;
      drawTiles();
      const r = window.devicePixelRatio || 1, ctx = canvas.getContext('2d');
      if (canvas.width !== Math.round(W * r) || canvas.height !== Math.round(H * r)) { canvas.width = Math.round(W * r); canvas.height = Math.round(H * r); }
      ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, W, H);
      on.draw(ctx, svg, v, W, H);
    });
  };
  const xy = (e) => { const b = box.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  box.addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest('button, a')) return;
    box.setPointerCapture(e.pointerId);
    down.set(e.pointerId, xy(e));
    if (down.size === 2) { if (act?.pin && act.moved) on.pin(act.pin, null, true); act = null; const [a, b] = [...down.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); return; }
    act = { x: xy(e), target: e.target, pin: e.target.closest('[data-pin], [data-mid]'), moved: false };
  });
  box.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') on.hover(v.at(...xy(e)));
    if (!down.has(e.pointerId)) return;
    const was = down.get(e.pointerId), p = xy(e);
    down.set(e.pointerId, p);
    if (down.size === 2 && pinch) { const [a, b] = [...down.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); v.zoom(Math.log2(d / pinch), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; return; }
    if (!act) return;
    if (!act.moved && Math.hypot(p[0] - act.x[0], p[1] - act.x[1]) < 5) return;
    if (act.pin) { act.moved = true; on.pin(act.pin, v.at(...p), false); return; }
    const from = act.moved ? was : act.x;
    act.moved = true;
    v.c = [v.c[0] - (p[0] - from[0]) / scale(), v.c[1] - (p[1] - from[1]) / scale()]; v.draw();
  });
  const end = (e) => {
    if (!down.delete(e.pointerId)) return;
    if (down.size < 2) pinch = null;
    const a = act; act = null;
    if (!a) return;
    if (a.moved) { if (a.pin) on.pin(a.pin, e.type === 'pointerup' ? v.at(...xy(e)) : null, true); } else if (e.type === 'pointerup') on.tap(v.at(...xy(e)), a.target);
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
  box.addEventListener('wheel', (e) => { e.preventDefault(); v.zoom(Math.max(-1, Math.min(1, -e.deltaY / (e.deltaMode ? 6 : 240))), ...xy(e)); }, { passive: false });
  box.addEventListener('dblclick', (e) => { if (!on.busy() && !e.target.closest('button, a, [data-pin], [data-mid]')) v.zoom(1, ...xy(e)); });
  for (const b of $$('[data-zoom]', box)) b.onclick = () => v.zoom(+b.dataset.zoom);
  v.pan = (dx, dy) => { v.c = [v.c[0] + dx / scale(), v.c[1] + dy / scale()]; v.draw(); };
  let started = false;
  new ResizeObserver(() => { W = box.clientWidth; H = box.clientHeight; if (W && !started) { started = true; on.start(v); } v.draw(); }).observe(box);
  return v;
}

// ───────────── the screen ─────────────
/** Red lines over a light red: streets without delivery. */
function smapHatch(ctx) {
  const tile = document.createElement('canvas'), t = tile.getContext('2d');
  tile.width = tile.height = 18; t.scale(2, 2);
  t.globalAlpha = 0.14; t.fillStyle = SMAP_RED; t.fillRect(0, 0, 9, 9);
  t.globalAlpha = 0.6; t.strokeStyle = SMAP_RED; t.lineWidth = 1.6; t.beginPath();
  for (const o of [-9, 0, 9]) { t.moveTo(o - 1, 10); t.lineTo(o + 10, -1); }
  t.stroke();
  const p = ctx.createPattern(tile, 'repeat');
  p.setTransform(new DOMMatrix().scale(0.5));
  return p;
}
const SMAP_INK = '#171412', SMAP_RED = '#c8102e';
const SMAP_PIN = 'M0 0C-7 -9 -10 -13 -10 -19A10 10 0 1 1 10 -19C10 -13 7 -9 0 0Z'; // a place mark whose tip is the place
/** Places by name from OpenStreetMap, asked only when the person presses Enter (its rules allow no search while typing). */
async function smapPlaces(text) {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: text, format: 'jsonv2', limit: 5, countrycodes: 'sa', viewbox: '49.4,27.2,50.7,25.8', 'accept-language': LANG })}`, { referrerPolicy: 'strict-origin-when-cross-origin', credentials: 'omit', signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('search');
  return (await r.json()).map((x) => ({ name: x.display_name, p: [+x.lon, +x.lat] })).filter((x) => x.name && x.p.every(Number.isFinite));
}
const SMAP_WHY = { serves: 'Gets the order', farther: 'Farther', closed: 'Closed now', paused: 'Delivery paused', off: 'Delivery is off' };
const smapKmText = (km) => (km < 1 ? `${Math.round(km * 100) * 10} ${say('m', 'م')}` : `${km.toFixed(1)} ${say('km', 'كم')}`);
const smapSizeText = (a) => `${smapSize(a.rings).toFixed(1)} ${say('km²', 'كم²')}`;
const smapCount = (n) => say(n === 0 ? 'No area' : n === 1 ? '1 area' : `${n} areas`, n === 0 ? 'بدون منطقة' : n === 1 ? 'منطقة واحدة' : n === 2 ? 'منطقتان' : n <= 10 ? `${n} مناطق` : `${n} منطقة`);

async function SmaMap(main, _p, q) {
  const st = await smaReady(main, 'App Delivery Map');
  if (!st) return;
  const [d, streets] = await Promise.all([GET('/api/sma/delivery-map'), fetch('/sma-streets.json').then((r) => r.json()).catch(() => ({ origin: [0, 0], cell: 0.001, neighbourhoods: [] })), import('/vendor/polygon-clipping/polygon-clipping.umd.min.js').catch(() => {})]);
  const ed = st.can_edit, branches = d.branches, cells = smapCells(streets), byId = new Map(branches.map((b) => [b.id, b]));
  const placed = branches.filter(smapPlaced).sort((a, b) => b.delivery_enabled - a.delivery_enabled || smaName(a).localeCompare(smaName(b), LANG));
  const color = new Map(branches.map((b) => [b.id, SMAP_OFF]));
  branches.filter((b) => b.delivery_enabled).forEach((b, i) => color.set(b.id, SMAP_COLORS[i % SMAP_COLORS.length]));
  const seen = new Map(d.zones.map((z) => [z.branch_id, z.id])); // the zone each branch's areas were read from
  let saved = smapAreas(d.zones), areas = saved, history = [], cover = null, busyNow = false;
  let draft = null, pending = null, picked = null, pin = null, asking = false, customer = null, hint = '', failures = [], done = false, tab = 'branches', showGaps = true, live = null, mouse = null, hatch = null, found = [];

  main.innerHTML = head('App Delivery Map', 'Every branch’s delivery areas in the customer app, on one map', `<a class="btn" href="#/sma-branches">All branches</a>${ed ? '<button class="btn" data-undo>Undo</button><button class="btn primary" data-save>Save</button>' : ''}`)
    + `${ed ? '' : smaNoEdit}<div data-msg></div>
    <div class="card smap"><div class="smap-side" data-side></div>
      <div class="smap-main"><div class="row smap-tools no-print">${ed ? '<button class="btn" data-draw>Draw an area</button>' : ''}<button class="btn" data-ask>Try a customer</button><label class="chk"><input type="checkbox" data-gaps data-nodirty checked> <span>Show streets without delivery</span></label>
        <form class="smap-find" role="search" data-find><input class="input" type="search" data-nodirty autocomplete="off" dir="auto" maxlength="100" placeholder="Search address or place…" aria-label="Search address or place"><div class="smap-found" data-found hidden></div></form></div>
        <div data-hint></div>
        <div class="smap-box" data-map data-no-pull tabindex="0" dir="ltr" role="application" aria-label="${esc(tr('Map of the delivery areas'))}"><div class="smap-tiles"></div><canvas></canvas><svg></svg>
          <div class="smap-zoom"><button class="btn sm" type="button" data-zoom="1" aria-label="${esc(tr('Closer'))}">+</button><button class="btn sm" type="button" data-zoom="-1" aria-label="${esc(tr('Farther away'))}">−</button></div>
          <div class="note warn smap-fail" dir="${LANG === 'ar' ? 'rtl' : 'ltr'}" hidden>The street pictures did not load. The areas and branches are still shown.</div>
          <a class="smap-credit" data-noi18n href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a></div></div></div>`;
  const box = $('[data-map]', main), side = $('[data-side]', main);

  const all = () => (pending ? [...areas, pending] : areas);
  const working = () => all().filter((a) => byId.get(a.branch)?.delivery_enabled);
  const near = (p) => [...placed].sort((a, b) => b.delivery_enabled - a.delivery_enabled || smapKm(p, smapAt(a)) - smapKm(p, smapAt(b)));
  const pointsOf = (ids) => [...placed.filter((b) => ids.includes(b.id)).map(smapAt), ...areas.filter((a) => ids.includes(a.branch)).flatMap((a) => a.rings[0])];
  const recount = () => { cover = smapCoverage(streets, cells, working()); };
  const change = (next) => { history.push(areas); areas = next; hint = ''; done = false; failures = []; recount(); };
  const settle = () => { if (pending) { pending = null; recount(); } draft = null; picked = null; pin = null; asking = false; customer = null; hint = ''; };
  const give = (area, branch, others) => {
    try {
      const next = smapJoin([...others, { ...area, branch }], branch, globalThis.polygonClipping), at = smapCenter(area);
      change(next); pending = null; pin = null;
      picked = (next.find((a) => a.id === area.id) || next.find((a) => a.branch === branch && smapIn(at, a)))?.id || null;
    } catch { hint = 'This area could not be joined with another one of the same branch. Adjust its border and try again.'; }
    show();
  };
  const close = () => {
    if (!draft || draft.length < 3) return;
    if (smapSelfCuts(draft)) hint = 'The closing line cuts another line. Delete the last pin and try another place.';
    else if (smapSize([draft]) < 0.001) hint = 'This area is too small. Put the pins further apart.';
    else {
      const a = { id: smapId(), branch: null, rings: [draft] };
      const want = byId.get(q.branch);
      a.branch = (want && smapPlaced(want) ? want : near(smapCenter(a))[0])?.id || null;
      draft = null; hint = ''; pending = a; recount();
    }
    show();
  };
  const back = () => { if (draft?.length) { draft = draft.slice(0, -1); hint = ''; show(); } };
  const reshape = (rings) => {
    const old = areas.find((a) => a.id === picked);
    // a saved border may already cut itself: only a new cut is refused, or it could never be repaired
    if (rings.some((r, i) => smapSelfCuts(r) && !smapSelfCuts(old.rings[i]))) hint = 'The pin was put back, because the border cut itself.';
    else change(areas.map((a) => (a === old ? { ...a, rings } : a)));
    pin = null; show();
  };

  const view = smapView(box, {
    busy: () => !!draft,
    hover: (p) => { if (draft?.length) { mouse = p; view.draw(); } },
    start: (v) => v.fit(pointsOf(byId.has(q.branch) ? [q.branch] : branches.map((b) => b.id))),
    tap: (p, target) => {
      if (busyNow) return;
      const mark = !draft && target.closest('[data-mark]'), at = mark ? smapAt(byId.get(mark.dataset.mark)) : [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))];
      if (draft) {
        if (target.closest('[data-first]')) { close(); return; }
        if (draft.length && smapKm(at, draft.at(-1)) < 0.003) return; // a double tap is one pin
        if (smapNextCuts(draft, at)) hint = 'That line cuts another line. Choose another place.';
        else { draft = [...draft, at]; hint = ''; }
      } else if (asking) customer = at;
      else if (pending) return; // choose its branch first
      else if (target.closest('[data-pin]')) pin = target.closest('[data-pin]').dataset.pin;
      else {
        const hits = areas.filter((a) => smapIn(at, a)); // a second tap on an overlap picks the next one
        picked = hits.length ? hits[(hits.findIndex((a) => a.id === picked) + 1) % hits.length].id : null; pin = null; hint = '';
      }
      show();
    },
    pin: (target, p, end) => {
      const a = areas.find((x) => x.id === picked);
      if (!a || busyNow) return;
      const [r, i] = (target.dataset.pin || target.dataset.mid).split(':').map(Number);
      if (p) {
        const at = [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))];
        live = a.rings.map((ring, k) => (k !== r ? ring : target.dataset.pin ? ring.map((x, n) => (n === i ? at : x)) : [...ring.slice(0, i + 1), at, ...ring.slice(i + 1)]));
      }
      if (!end) { view.draw(); return; }
      const rings = live; live = null;
      if (p && rings) reshape(rings); else view.draw(); // given up half way: nothing changes
    },
    draw: (ctx, svg, v, W, H) => {
      const pts = (r) => r.map((p) => v.px(p).map((n) => n.toFixed(1)).join(',')).join(' ');
      if (showGaps && cover) { // every street square, the delivering areas cut out of them, and red lines over what is left
        const o = smapWorld([streets.origin[0], streets.origin[1]]), e = smapWorld([streets.origin[0] + streets.cell, streets.origin[1] + streets.cell]);
        const w = Math.abs(e[0] - o[0]) * 256 * 2 ** v.z + 0.6, h = Math.abs(e[1] - o[1]) * 256 * 2 ** v.z + 0.6;
        ctx.fillStyle = SMAP_INK;
        for (const c of cells) { const [x, y] = v.px(c.p); if (x > -w && y > -h && x < W + w && y < H + h) ctx.fillRect(x - w / 2, y - h / 2, w, h); }
        ctx.globalCompositeOperation = 'destination-out';
        for (const a of working()) {
          ctx.beginPath();
          for (const r of a.id === picked && live ? live : a.rings) { r.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...v.px(p))); ctx.closePath(); }
          ctx.fill('evenodd');
        }
        ctx.globalCompositeOperation = 'source-in';
        ctx.fillStyle = hatch ||= smapHatch(ctx);
        ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'source-over';
      }
      const sel = pending?.id || picked;
      const shape = (a) => {
        const rings = a.id === picked && live ? live : a.rings, c = color.get(a.branch) || SMAP_OFF, on = a.id === sel, b = byId.get(a.branch);
        const works = !b || (b.delivery_enabled && b.is_active && !b.delivery_temporarily_closed); // a branch that takes no order now is paler
        return `<path d="${rings.map((r) => `M${pts(r)}Z`).join('')}" fill="${c}" fill-opacity="${on ? 0.34 : works ? 0.24 : 0.1}" stroke="${c}" stroke-opacity="${on || works ? 1 : 0.55}" stroke-width="${on ? 4 : 2.5}" fill-rule="evenodd"/>`;
      };
      const list = all(), on = list.find((a) => a.id === picked);
      let s = list.filter((a) => a.id !== sel).map(shape).join('') + list.filter((a) => a.id === sel).map(shape).join('');
      const placeMark = ([x, y], fill, more = '', size = 1) => `<path d="${SMAP_PIN}" transform="translate(${x} ${y}) scale(${size})" fill="${fill}" stroke="#fff" stroke-width="2" ${more}`;
      for (const b of placed) {
        const [x, y] = v.px(smapAt(b));
        if (x < -80 || y < -40 || x > W + 80 || y > H + 60) continue;
        s += `${placeMark([x, y], color.get(b.id), `data-mark="${esc(b.id)}"><title>${smaName(b)}</title></path>`)}${v.z >= 12 ? `<text x="${x}" y="${y + 16}">${smaName(b)}</text>` : ''}`;
      }
      if (customer) {
        const to = v.px(customer), win = byId.get(smapWho(customer, branches, areas).find((r) => r.why === 'serves')?.id);
        if (win) s += `<path d="M${to}L${v.px(smapAt(win))}" stroke="${SMAP_INK}" stroke-width="3" fill="none"/>`;
        s += placeMark(to, SMAP_RED, '/>', 1.25);
      }
      if (on && ed && !pending && !asking) {
        (live || on.rings).forEach((r, k) => r.forEach((p, i) => {
          const a = v.px(p), b = v.px(r[(i + 1) % r.length]), c = color.get(on.branch);
          if (!live && Math.hypot(a[0] - b[0], a[1] - b[1]) > 34) s += `<circle data-mid="${k}:${i}" cx="${(a[0] + b[0]) / 2}" cy="${(a[1] + b[1]) / 2}" r="5" fill="#fff" fill-opacity=".85" stroke="${c}" stroke-width="1.5"/>`;
          s += `<circle data-pin="${k}:${i}" cx="${a[0]}" cy="${a[1]}" r="${pin === `${k}:${i}` ? 9 : 8}" fill="${pin === `${k}:${i}` ? SMAP_RED : c}" stroke="#fff" stroke-width="2.5"/>`;
        }));
      }
      if (draft) {
        s += `<polyline points="${pts(draft)}" fill="none" stroke="${SMAP_INK}" stroke-width="3"/>`;
        if (mouse && draft.length) s += `<path d="M${v.px(draft.at(-1))}L${v.px(mouse)}" stroke="${SMAP_INK}" stroke-opacity=".8" stroke-width="3" stroke-dasharray="7 7" fill="none" pointer-events="none"/>`; // where the next line would go
        s += draft.map((p, i) => { const [x, y] = v.px(p), first = i === 0 && draft.length > 2; return `<circle ${first ? 'data-first' : ''} cx="${x}" cy="${y}" r="${first ? 11 : 6}" fill="${first ? SMAP_INK : '#fff'}" stroke="${first ? '#fff' : SMAP_INK}" stroke-width="3">${first ? `<title>${esc(tr('Close the area'))}</title>` : ''}</circle>`; }).join('');
      }
      svg.innerHTML = s;
    },
  });

  const dot = (b) => `<i class="smap-dot" style="background:${color.get(b.id)}"></i>`;
  const badge = (why) => `<span class="badge b-${why === 'serves' || why === 'open' ? 'RECEIVED' : 'DRAFT'}">${why === 'open' ? `<span data-noi18n>${say('Open', 'مفتوح')}</span>` : SMAP_WHY[why]}</span>`;
  const nameOf = (bid) => `<span data-noi18n dir="auto">${smaName(byId.get(bid) || {})}</span>`;
  function panel() {
    if (draft) {
      return `<div class="card-b"><h2>Draw the area</h2><p>${draft.length < 3 ? 'Tap the map. Every tap adds a pin joined to the one before it.' : 'Add more pins, or tap the first pin to close the area.'}</p><p class="muted"><span>Pins</span>: <b data-noi18n>${draft.length}</b></p>
        <div class="smap-acts"><button class="btn primary" data-close ${draft.length < 3 ? 'disabled' : ''}>Close the area</button><button class="btn" data-back ${draft.length ? '' : 'disabled'}>Delete the last pin</button><button class="btn ghost" data-settle>Cancel drawing</button></div></div>`;
    }
    if (pending) {
      const c = smapCenter(pending);
      return `<div class="card-b"><h2>Which branch is this area for?</h2><p class="muted" data-noi18n>${smapSizeText(pending)}</p></div>
        ${near(c).map((b) => `<label class="smap-row"><input type="radio" name="smap-b" value="${esc(b.id)}" data-nodirty ${b.id === pending.branch ? 'checked' : ''}>${dot(b)}<span class="grow">${nameOf(b.id)}</span><span class="muted">${b.delivery_enabled ? `<span data-noi18n>${smapKmText(smapKm(c, smapAt(b)))}</span>` : 'Delivery is off'}</span></label>`).join('')}
        <div class="card-b smap-acts"><button class="btn primary" data-give ${pending.branch ? '' : 'disabled'}>Give the area to this branch</button><button class="btn ghost" data-settle>Discard this drawing</button></div>`;
    }
    if (asking) {
      const rows = customer ? smapWho(customer, branches, areas) : null, win = rows?.find((r) => r.why === 'serves');
      return `<div class="card-b"><h2>${!rows ? 'Tap the customer’s location' : win ? `<span>The order goes to</span> ${nameOf(win.id)}` : rows.length ? 'No branch delivers here right now' : 'No delivery at this location'}</h2>
        <p class="muted">When several branches cover a location, the nearest open one gets the order.</p></div>
        ${(rows || []).map((r) => `<div class="smap-row">${dot(byId.get(r.id))}<span class="grow">${nameOf(r.id)} <span class="muted" data-noi18n>${smapKmText(r.km)}</span></span>${badge(r.why)}</div>`).join('')}
        <div class="card-b smap-acts">${rows && !rows.length && ed ? '<button class="btn primary" data-draw>Draw an area here</button>' : ''}<button class="btn" data-settle>Finish trying</button></div>`;
    }
    const a = areas.find((x) => x.id === picked);
    if (a) {
      const few = pin && a.rings[+pin.split(':')[0]].length <= 3;
      return `<div class="card-b"><h2>${dot(byId.get(a.branch) || {})} ${nameOf(a.branch)}</h2><p class="muted" data-noi18n>${smapSizeText(a)}</p>
        ${ed ? `<p>Drag any pin to move the border, or drag a small point between two pins to add one.</p>
          <label class="f">Branch<select class="input" data-owner data-nodirty>${near(smapCenter(a)).map((b) => `<option value="${esc(b.id)}" data-noi18n ${b.id === a.branch ? 'selected' : ''}>${smaName(b)}${b.delivery_enabled ? '' : ` (${esc(tr('Delivery is off'))})`}</option>`).join('')}</select></label>` : ''}
        <div class="smap-acts">${ed ? `<button class="btn" data-delpin ${pin && !few ? '' : 'disabled'}>${pin ? 'Delete the chosen pin' : 'To delete a pin, tap it'}</button><button class="btn danger" data-delarea>Delete the area</button>` : ''}<button class="btn ghost" data-settle>Back to the branches</button></div></div>`;
    }
    const rows = tab === 'branches'
      ? placed.map((b) => `<button type="button" class="smap-row" data-go="${esc(b.id)}">${dot(b)}<span class="grow">${nameOf(b.id)}<br><span class="muted" data-noi18n>${smapCount(areas.filter((x) => x.branch === b.id).length)}</span></span>${badge(!b.delivery_enabled ? 'off' : !b.is_active ? 'closed' : b.delivery_temporarily_closed ? 'paused' : 'open')}</button>`)
      : cover.gaps.map((h, i) => `<button type="button" class="smap-row" data-gap="${i}"><span class="grow"><span data-noi18n dir="auto">${esc(h.name)}</span><br><span class="muted">${h.share > 0.97 ? 'No delivery at all' : `<span data-noi18n>${Math.round(h.share * 100)}%</span> <span>without delivery</span>`}</span></span></button>`);
    return `${cells.length ? `<div class="card-b"><div class="row"><span class="grow">Residential streets covered</span><b data-noi18n>${cover.percent}%</b></div><div class="smap-bar"><i style="width:${cover.percent}%"></i></div>
        <p class="muted">An estimate around the branches, from <span data-noi18n>© OpenStreetMap, Overture Maps (ODbL)</span></p></div>` : ''}
      <div class="row smap-tabs"><button type="button" class="btn sm ${tab === 'branches' ? 'primary' : ''}" data-tab="branches" aria-pressed="${tab === 'branches'}">Branches</button><button type="button" class="btn sm ${tab === 'gaps' ? 'primary' : ''}" data-tab="gaps" aria-pressed="${tab === 'gaps'}"><span>Without delivery</span> <span data-noi18n>(${cover.gaps.length})</span></button></div>
      <div class="smap-list">${rows.join('') || '<p class="card-b muted">Every neighbourhood around the branches is covered.</p>'}</div>`;
  }
  /** Draws everything again from what is true now. */
  function show() {
    const changed = smapChanged(saved, areas), work = !!draft || !!pending;
    state.dirty = changed.length > 0 || !!draft?.length || !!pending;
    side.innerHTML = panel();
    $('[data-hint]', main).innerHTML = hint ? `<div class="note warn" role="status">${hint}</div>` : '';
    $('[data-msg]', main).innerHTML = failures.length ? `<div class="note bad" role="alert"><b>Some branches were not saved.</b> <span>Your drawing is still here.</span>${failures.map((f) => `<div>${nameOf(f.id)}: ${esc(tr(f.text))}</div>`).join('')}</div>`
      : done ? '<div class="note ok" role="status">Saved. The new areas work in the app now.</div>' : changed.length ? '<div class="note" role="status">Changes reach customers only after you save.</div>' : '';
    if (ed) {
      const sv = $('[data-save]', main);
      sv.disabled = !changed.length || work || busyNow; sv.innerHTML = `<span>Save</span>${changed.length ? ` <span data-noi18n>(${changed.length})</span>` : ''}`;
      $('[data-undo]', main).disabled = !history.length || work || busyNow;
      $('.smap-tools [data-draw]', main).disabled = work || busyNow;
    }
    $('[data-ask]', main).disabled = work || busyNow; $('[data-ask]', main).classList.toggle('primary', asking);
    $('.smap', main).classList.toggle('drawing', work); box.classList.toggle('aim', !!draft || asking);
    view.draw();
  }
  const closeFound = () => { found = []; $('[data-found]', main).hidden = true; };
  async function search(form) {
    const text = $('input', form).value.trim(), out = $('[data-found]', main);
    if (text.length < 2) { closeFound(); return; }
    const near = smapFind(text, branches, streets.neighbourhoods);
    let failed = false;
    const list = () => {
      out.hidden = false;
      out.innerHTML = found.map((f, i) => `<button type="button" class="smap-row" data-place="${i}"><span class="grow">${f.branch ? nameOf(f.branch) : `<span data-noi18n dir="auto">${esc(f.name)}</span>`}</span></button>`).join('')
        || `<p class="muted" role="status">${failed ? 'The place search did not answer. Try again.' : 'No place found. Try another name.'}</p>`;
    };
    found = near; out.hidden = false;
    if (near.length) list(); else out.innerHTML = '<p class="muted" role="status">Searching…</p>';
    const more = await smapPlaces(text).catch(() => { failed = true; return []; });
    if (!form.isConnected || $('input', form).value.trim() !== text || (near.length && out.hidden)) return; // moved on, or already chosen
    found = [...near, ...more]; list();
  }
  const startDraw = () => { settle(); mouse = null; draft = []; show(); box.focus({ preventScroll: true }); };
  async function save() {
    const ids = smapChanged(saved, areas), gone = ids.filter((b) => !smapGeometry(areas, b));
    let next = areas;
    try { for (const b of ids) next = smapJoin(next, b, globalThis.polygonClipping); } catch { hint = 'Two overlapping areas of one branch could not be joined. Adjust their borders, then save.'; show(); return; }
    const names = (l) => l.map((b) => `<b>${nameOf(b)}</b>`).join(say(', ', '، '));
    const kept = ids.filter((b) => !gone.includes(b));
    if (!await modal({ title: 'Save the delivery areas?', body: `${kept.length ? `<p><span>New areas for</span>: ${names(kept)}</p>` : ''}${gone.length ? `<p class="note warn"><span>No area is left for</span>: ${names(gone)}. <span>The app will refuse every delivery order from there.</span></p>` : ''}<p>It works in the customer app at once. Customers outside the areas can no longer order delivery.</p>`, ok: 'Save', okClass: gone.length ? 'danger' : 'primary' })) return;
    busyNow = true; settle(); areas = next; recount(); failures = []; done = false; show();
    for (const b of ids) {
      try {
        const r = await api('PUT', `/api/sma/branches/${encodeURIComponent(b)}/zone`, { geojson: smapGeometry(areas, b), seen: seen.get(b) || null });
        seen.set(b, r.zone_id);
        saved = [...saved.filter((a) => a.branch !== b), ...areas.filter((a) => a.branch === b)];
      } catch (e) { failures.push({ id: b, text: e.message }); }
    }
    busyNow = false; history = []; done = !failures.length; show();
  }
  main.addEventListener('click', (e) => {
    if (!e.target.closest('[data-find]')) closeFound();
    const b = e.target.closest('button');
    if (!b || busyNow) return;
    const s = b.dataset;
    if (s.place) { view.fit([found[+s.place].p], 15); closeFound(); } else if ('save' in s) save();
    else if ('undo' in s) { areas = history.pop() || areas; pin = null; hint = ''; if (!areas.some((a) => a.id === picked)) picked = null; recount(); show(); } else if ('draw' in s) startDraw();
    else if ('ask' in s) { const on = !asking; settle(); asking = on; show(); } else if ('settle' in s) { settle(); show(); } else if ('close' in s) close();
    else if ('back' in s) back();
    else if ('give' in s) give(pending, pending.branch, areas);
    else if ('delarea' in s) { change(areas.filter((a) => a.id !== picked)); picked = null; pin = null; show(); } else if ('delpin' in s) {
      const [r, i] = pin.split(':').map(Number);
      reshape(areas.find((a) => a.id === picked).rings.map((ring, k) => (k === r ? ring.filter((_, n) => n !== i) : ring)));
    } else if (s.tab) { tab = s.tab; show(); } else if (s.go) view.fit(pointsOf([s.go]));
    else if (s.gap) { showGaps = true; $('[data-gaps]', main).checked = true; view.fit([cover.gaps[+s.gap].p], 14); }
  });
  main.addEventListener('change', (e) => {
    if (e.target.matches('[data-gaps]')) { showGaps = e.target.checked; view.draw(); }
    if (e.target.name === 'smap-b') { pending = { ...pending, branch: e.target.value }; recount(); view.draw(); }
    if (e.target.matches('[data-owner]')) { const a = areas.find((x) => x.id === picked); give(a, e.target.value, areas.filter((x) => x !== a)); }
  });
  $('[data-find]', main).addEventListener('submit', (e) => { e.preventDefault(); search(e.currentTarget); });
  $('[data-find] input', main).addEventListener('input', closeFound);
  box.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] }[e.key];
    if (e.target !== box) return;
    if (step) view.pan(...step);
    else if (e.key === '+' || e.key === '=') view.zoom(0.5);
    else if (e.key === '-') view.zoom(-0.5);
    else return;
    e.preventDefault();
  });
  // the drawing keys work wherever the person last clicked, as long as they are not typing or answering a question
  const onKey = (e) => {
    if (!box.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (e.defaultPrevented || busyNow || $('.modal-bg')) return;
    if (e.key === 'Escape') {
      if (!$('[data-found]', main).hidden) closeFound();
      else if (draft || pending || asking || picked) { settle(); show(); } else return;
    } else if (!draft || e.target.closest?.('input, select, textarea, button, a')) return;
    else if (e.key === 'Enter') close();
    else if (e.key === 'Backspace') back();
    else return;
    e.preventDefault();
  };
  document.addEventListener('keydown', onKey);
  recount(); show();
}
