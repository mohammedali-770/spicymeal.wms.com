'use strict';
/* SpicyMeal ERP — App Delivery Map: every branch's delivery areas in the customer app on one map.
   A tap adds a pin joined to the one before it, a closed shape is an area, and each area belongs to a branch. Nothing
   reaches the app until Save, which writes only the branches whose areas changed. Areas of different branches may overlap:
   the app gives the order to the nearest open branch that covers the address, and "Try a customer" follows that rule.
   It is Google Maps, drawn and used exactly as the delivery map of the app's own console (the owner's wish, 29 Dec 2026).
   The browser key is GOOGLE_MAPS_KEY on the server; Google must be told to accept it from this site's address. */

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
/** Which rings must be drawn backwards, so that every hole turns the other way from its border. */
function smapBack(rings) {
  const turn = rings.map((r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + (p[0] - r[0][0]) * (q[1] - r[0][1]) - (q[0] - r[0][0]) * (p[1] - r[0][1]); }, 0) > 0);
  return turn.map((t, k) => k > 0 && t === turn[0]);
}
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

// ───────────── the map itself: Google Maps ─────────────
const SMAP_INK = '#171412', SMAP_RED = '#E02D3D';
const SMAP_PIN = 'M0 0C-7 -9 -10 -13 -10 -19A10 10 0 1 1 10 -19C10 -13 7 -9 0 0Z'; // a place mark whose tip is the place
const smapLL = ([lng, lat]) => ({ lng, lat });
const smapPin = (l) => [Number(l.lng().toFixed(6)), Number(l.lat().toFixed(6))]; // 6 decimals, about 10 cm; stored pins are never rounded
const smapY = (lat) => { const s = Math.sin((lat * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); }; // where the map puts a latitude

let smapReady = null, smapRefused = false;
/** Google's script, once per visit. */
function smapGoogle(key) {
  return smapReady ||= new Promise((resolve, reject) => {
    window.smapLoaded = resolve;
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key, v: 'weekly', loading: 'async', language: LANG, callback: 'smapLoaded' })}`;
    s.async = true; s.onerror = () => { smapReady = null; s.remove(); reject(new Error('maps')); };
    document.head.append(s);
  }).then(() => google.maps.importLibrary('maps'));
}
/** Places by name, asked when the person presses Enter: around the Eastern Province first, Saudi Arabia preferred. */
async function smapPlaces(text, key) {
  const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST', referrerPolicy: 'strict-origin-when-cross-origin', credentials: 'omit', signal: AbortSignal.timeout(8000),
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.location' },
    body: JSON.stringify({ textQuery: text, languageCode: LANG, regionCode: 'SA', pageSize: 5, locationBias: { circle: { center: { latitude: 26.42, longitude: 50.05 }, radius: 50000 } } }),
  });
  if (!r.ok) throw new Error('search');
  return ((await r.json()).places || []).map((x) => ({ name: [x.displayName?.text, x.formattedAddress].filter(Boolean).join(' — '), p: [x.location?.longitude, x.location?.latitude] })).filter((x) => x.name && x.p.every(Number.isFinite));
}
/** Streets nobody delivers to, in red lines, under every area. A canvas, because "streets minus every area" is one step there. */
function smapGaps(map, cells, size) {
  const canvas = document.createElement('canvas'), o = new google.maps.OverlayView();
  canvas.style.cssText = 'position:absolute;pointer-events:none';
  let areas = null, hatch = null;
  o.onAdd = () => o.getPanes().mapPane.append(canvas);
  o.onRemove = () => canvas.remove();
  o.draw = () => {
    const pr = o.getProjection(), c = map.getCenter()?.toJSON(), mid = c && pr?.fromLatLngToDivPixel(new google.maps.LatLng(c)), far = mid && pr.fromLatLngToDivPixel(new google.maps.LatLng(c.lat + 0.1, c.lng + 0.1));
    if (!far) return;
    canvas.hidden = !areas;
    if (!areas) return;
    const { offsetWidth: w, offsetHeight: h } = map.getDiv(), left = Math.round(mid.x - w), top = Math.round(mid.y - h), ctx = canvas.getContext('2d'); // twice the visible size, so moving the map does not run off its edge
    if (canvas.width !== w * 2 || canvas.height !== h * 2) { canvas.width = w * 2; canvas.height = h * 2; hatch = null; }
    canvas.style.left = `${left}px`; canvas.style.top = `${top}px`;
    const kx = (far.x - mid.x) / 0.1, ky = (far.y - mid.y) / (smapY(c.lat + 0.1) - smapY(c.lat));
    const x = (lng) => mid.x - left + (lng - c.lng) * kx, y = (lat) => mid.y - top + (smapY(lat) - smapY(c.lat)) * ky;
    ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = SMAP_INK;
    for (const { p } of cells) { const x0 = Math.floor(x(p[0] - size / 2)), y0 = Math.floor(y(p[1] + size / 2)); ctx.fillRect(x0, y0, Math.ceil(x(p[0] + size / 2)) - x0, Math.ceil(y(p[1] - size / 2)) - y0); }
    ctx.globalCompositeOperation = 'destination-out';
    for (const a of areas) {
      ctx.beginPath();
      for (const r of a.rings) { r.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](x(p[0]), y(p[1]))); ctx.closePath(); }
      ctx.fill('evenodd');
    }
    ctx.globalCompositeOperation = 'source-in';
    if (!hatch) {
      const tile = document.createElement('canvas'), t = tile.getContext('2d');
      tile.width = tile.height = 9;
      t.globalAlpha = 0.14; t.fillStyle = SMAP_RED; t.fillRect(0, 0, 9, 9);
      t.globalAlpha = 0.6; t.strokeStyle = SMAP_RED; t.lineWidth = 1.6; t.beginPath();
      for (const k of [-9, 0, 9]) { t.moveTo(k - 1, 10); t.lineTo(k + 10, -1); }
      t.stroke(); hatch = ctx.createPattern(tile, 'repeat');
    }
    ctx.fillStyle = hatch; ctx.fillRect(0, 0, canvas.width, canvas.height);
  };
  o.setMap(map); map.addListener('idle', o.draw);
  return (next) => { areas = next; o.draw(); };
}
/** The map in `box`. It paints what draw() is given and reports taps, chosen pins and moved pins; what they mean is the screen's business. */
function smapView(box, cells, size, on) {
  const g = google.maps, circle = (scale, fillColor, strokeColor) => ({ path: g.SymbolPath.CIRCLE, scale, fillColor, fillOpacity: 1, strokeColor, strokeWeight: 3 });
  const mark = (fillColor, more) => ({ path: SMAP_PIN, fillColor, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2, ...more });
  const map = new g.Map(box, { center: { lat: 26.42, lng: 50.05 }, zoom: 11, gestureHandling: 'greedy', clickableIcons: false, streetViewControl: false, mapTypeControl: false, fullscreenControl: false });
  const gaps = smapGaps(map, cells, size), shapes = new Map(), tap = (e) => on.tap([e.latLng.lng(), e.latLng.lat()]);
  let things = [], marks = [], marksKey = '', toMouse = null, last = null, now = null;
  map.addListener('click', tap);
  map.addListener('mousemove', (e) => { if (last) toMouse?.setPath([smapLL(last), e.latLng]); });
  map.addListener('zoom_changed', () => { if (now) branchMarks(); });
  const load = (id, rings) => {
    const shape = shapes.get(id);
    shape.rings = rings; shape.back = smapBack(rings); // Google cuts a hole out only when it turns the other way from its border
    shape.poly.setPaths(rings.map((r, k) => (shape.back[k] ? [...r].reverse() : r).map(smapLL)));
    // only the pin that moved is read: an untouched stretch of border is saved with the very numbers it had
    shape.poly.getPaths().forEach((path, k) => {
      const moved = (edit) => {
        const next = shape.rings.map((r, i) => (i === k ? [...r] : r));
        edit(next[k]);
        if (on.shape(id, next)) shape.rings = next;
        else setTimeout(() => { if (shapes.has(id)) load(id, shape.rings); }, 0); // after Google ends its own drag, or the refused shape stays drawn
      };
      path.addListener('set_at', (i) => moved((r) => { r[shape.back[k] ? r.length - 1 - i : i] = smapPin(path.getAt(i)); }));
      path.addListener('insert_at', (i) => moved((r) => { r.splice(shape.back[k] ? r.length - i : i, 0, smapPin(path.getAt(i))); }));
    });
  };
  const branchMarks = () => {
    const named = map.getZoom() >= 12, key = `${named}|${!!now.draft}`; // below that zoom the names would lie on each other
    if (key === marksKey) return;
    marksKey = key; marks.forEach((m) => m.setMap(null));
    marks = now.branches.map((b) => {
      const m = new g.Marker({ map, position: smapLL(b.p), title: b.name, clickable: !now.draft, zIndex: 10, icon: mark(b.color, { labelOrigin: new g.Point(0, 11) }), label: named ? { text: b.name, color: SMAP_INK, fontSize: '13px', fontWeight: '700', className: 'smap-name' } : undefined });
      m.addListener('click', tap); return m;
    });
  };
  const draw = (m) => {
    now = m;
    const drawing = !!m.draft;
    map.setOptions({ draggableCursor: drawing || m.asking ? 'crosshair' : null, disableDoubleClickZoom: drawing });
    gaps(m.covered);
    for (const [id, { poly }] of shapes) if (!m.areas.some((a) => a.id === id)) { poly.setMap(null); shapes.delete(id); }
    for (const a of m.areas) {
      const on1 = a.id === m.selected;
      if (!shapes.has(a.id)) {
        const poly = new g.Polygon({ map });
        poly.addListener('click', (e) => { if (e.vertex !== undefined) { const k = e.path || 0, { rings, back } = shapes.get(a.id); on.pin(k, back[k] ? rings[k].length - 1 - e.vertex : e.vertex); } else if (e.latLng && e.edge === undefined) tap(e); });
        shapes.set(a.id, { poly, rings: [] });
      }
      const shape = shapes.get(a.id);
      if (JSON.stringify(shape.rings) !== JSON.stringify(a.rings)) load(a.id, a.rings);
      shape.poly.setOptions({ fillColor: a.color, strokeColor: a.color, fillOpacity: on1 ? 0.34 : a.works ? 0.24 : 0.1, strokeWeight: on1 ? 4 : 2.5, strokeOpacity: a.works || on1 ? 1 : 0.55, zIndex: on1 ? 2 : 1, clickable: !drawing, editable: on1 && m.editable && !drawing });
    }
    branchMarks();
    things.forEach((x) => x.setMap(null)); things = []; toMouse = null; last = m.draft?.at(-1);
    const put = (x) => { things.push(x); return x; };
    if (drawing) {
      put(new g.Polyline({ map, path: m.draft.map(smapLL), strokeColor: SMAP_INK, strokeWeight: 3, clickable: false, zIndex: 20 }));
      toMouse = put(new g.Polyline({ map, clickable: false, strokeOpacity: 0, zIndex: 20, icons: [{ icon: { path: 'M 0,-1 0,1', strokeColor: SMAP_INK, strokeOpacity: 0.8, scale: 3 }, offset: '0', repeat: '14px' }] }));
      m.draft.forEach((p, i) => {
        const first = i === 0 && m.draft.length > 2;
        const x = put(new g.Marker({ map, position: smapLL(p), clickable: first, zIndex: 30, title: first ? tr('Close the area') : undefined, icon: first ? circle(11, SMAP_INK, '#fff') : circle(6, '#fff', SMAP_INK) }));
        if (first) x.addListener('click', on.close);
      });
    }
    if (m.pin) put(new g.Marker({ map, position: smapLL(m.pin), clickable: false, zIndex: 30, icon: circle(9, SMAP_RED, '#fff') }));
    if (m.customer) {
      put(new g.Marker({ map, position: smapLL(m.customer.p), clickable: false, zIndex: 40, icon: mark(SMAP_RED, { scale: 1.25 }) }));
      if (m.customer.to) put(new g.Polyline({ map, path: [m.customer.p, m.customer.to].map(smapLL), strokeColor: SMAP_INK, strokeWeight: 3, clickable: false, zIndex: 20 }));
    }
  };
  const fit = (points, zoom = 14) => {
    if (points.length < 2) { if (points.length) { map.setCenter(smapLL(points[0])); map.setZoom(zoom); } return; }
    const b = new g.LatLngBounds(); points.forEach((p) => b.extend(smapLL(p))); map.fitBounds(b, 40);
  };
  return { draw, fit };
}

// ───────────── the screen ─────────────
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
  let draft = null, pending = null, picked = null, pin = null, asking = false, customer = null, hint = '', failures = [], done = false, tab = 'branches', showGaps = true, found = [], view = null;

  main.innerHTML = head('App Delivery Map', 'Every branch’s delivery areas in the customer app, on one map', `<a class="btn" href="#/sma-branches">All branches</a>${ed ? '<button class="btn" data-undo>Undo</button><button class="btn primary" data-save>Save</button>' : ''}`)
    + `${ed ? '' : smaNoEdit}<div data-msg></div>
    <div class="card smap"><div class="smap-side" data-side></div>
      <div class="smap-main"><div class="row smap-tools no-print">${ed ? '<button class="btn" data-draw>Draw an area</button>' : ''}<button class="btn" data-ask>Try a customer</button><label class="chk"><input type="checkbox" data-gaps data-nodirty checked> <span>Show streets without delivery</span></label>
        <form class="smap-find" role="search" data-find><input class="input" type="search" data-nodirty autocomplete="off" dir="auto" maxlength="100" placeholder="Search address or place…" aria-label="Search address or place"><div class="smap-found" data-found hidden></div></form></div>
        <div data-hint></div>
        <div class="note warn" data-nomap hidden></div>
        <div class="smap-box" data-map data-no-pull data-noi18n aria-label="${esc(tr('Map of the delivery areas'))}"></div></div></div>`;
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
  /** The new border of an area, or false when it is refused and the map must put the pin back. */
  const reshape = (id, rings) => {
    const old = areas.find((a) => a.id === id);
    if (!old || !ed || busyNow) return false;
    pin = null;
    // a saved border may already cut itself: only a new cut is refused, or it could never be repaired
    const bad = rings.some((r, i) => smapSelfCuts(r) && !smapSelfCuts(old.rings[i]));
    if (bad) hint = 'The pin was put back, because the border cut itself.';
    else change(areas.map((a) => (a === old ? { ...a, rings } : a)));
    show(bad); return !bad;
  };
  const tap = (p) => {
    if (busyNow) return;
    const at = [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))];
    if (draft) {
      if (draft.length && smapKm(at, draft.at(-1)) < 0.003) return; // a double tap is one pin
      if (smapNextCuts(draft, at)) hint = 'That line cuts another line. Choose another place.';
      else { draft = [...draft, at]; hint = ''; }
    } else if (asking) customer = at;
    else if (pending) return; // choose its branch first
    else {
      const hits = areas.filter((a) => smapIn(at, a)); // a second tap on an overlap picks the next one
      picked = hits.length ? hits[(hits.findIndex((a) => a.id === picked) + 1) % hits.length].id : null; pin = null; hint = '';
    }
    show();
  };
  const paint = () => {
    if (!view) return;
    const a = areas.find((x) => x.id === picked), at = a && pin && pin.split(':').map(Number);
    const win = customer && byId.get(smapWho(customer, branches, areas).find((r) => r.why === 'serves')?.id);
    view.draw({
      areas: all().map((x) => { const b = byId.get(x.branch); return { ...x, color: b ? color.get(b.id) : SMAP_INK, works: !b || (b.delivery_enabled && b.is_active && !b.delivery_temporarily_closed) }; }),
      branches: placed.map((b) => ({ p: smapAt(b), name: LANG === 'ar' ? b.name_ar || b.name_en : b.name_en || b.name_ar, color: color.get(b.id) })),
      selected: pending?.id || picked, editable: ed && !busyNow && !pending && !asking, pin: at ? a.rings[at[0]]?.[at[1]] : null,
      draft, asking, customer: customer && { p: customer, to: win ? smapAt(win) : null }, covered: showGaps ? working() : null,
    });
  };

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
  function show(keepMap) {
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
    $('.smap', main).classList.toggle('drawing', work);
    if (!keepMap) paint();
  }
  const closeFound = () => { found = []; $('[data-found]', main).hidden = true; };
  async function search(form) {
    const text = $('input', form).value.trim(), out = $('[data-found]', main);
    if (text.length < 2) { closeFound(); return; }
    let failed = false;
    found = []; out.hidden = false; out.innerHTML = '<p class="muted" role="status">Searching…</p>';
    const list = await smapPlaces(text, d.google_key).catch(() => { failed = true; return []; });
    if (!form.isConnected || $('input', form).value.trim() !== text) return; // something else was typed meanwhile
    found = list;
    out.innerHTML = found.map((f, i) => `<button type="button" class="smap-row" data-place="${i}"><span class="grow" data-noi18n dir="auto">${esc(f.name)}</span></button>`).join('')
      || `<p class="muted" role="status">${failed ? 'The place search did not answer. Try again.' : 'No place found. Try another name.'}</p>`;
  }
  const startDraw = () => { settle(); draft = []; show(); };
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
    if (s.place) { view?.fit([found[+s.place].p], 15); closeFound(); } else if ('save' in s) save();
    else if ('undo' in s) { areas = history.pop() || areas; pin = null; hint = ''; if (!areas.some((a) => a.id === picked)) picked = null; recount(); show(); } else if ('draw' in s) startDraw();
    else if ('ask' in s) { const on = !asking; settle(); asking = on; show(); } else if ('settle' in s) { settle(); show(); } else if ('close' in s) close();
    else if ('back' in s) back();
    else if ('give' in s) give(pending, pending.branch, areas);
    else if ('delarea' in s) { change(areas.filter((a) => a.id !== picked)); picked = null; pin = null; show(); } else if ('delpin' in s) {
      const [r, i] = pin.split(':').map(Number);
      reshape(picked, areas.find((a) => a.id === picked).rings.map((ring, k) => (k === r ? ring.filter((_, n) => n !== i) : ring)));
    } else if (s.tab) { tab = s.tab; show(); } else if (s.go) view?.fit(pointsOf([s.go]));
    else if (s.gap) { showGaps = true; $('[data-gaps]', main).checked = true; paint(); view?.fit([cover.gaps[+s.gap].p]); }
  });
  main.addEventListener('change', (e) => {
    if (e.target.matches('[data-gaps]')) { showGaps = e.target.checked; paint(); }
    if (e.target.name === 'smap-b') { pending = { ...pending, branch: e.target.value }; recount(); paint(); }
    if (e.target.matches('[data-owner]')) { const a = areas.find((x) => x.id === picked); give(a, e.target.value, areas.filter((x) => x !== a)); }
  });
  $('[data-find]', main).addEventListener('submit', (e) => { e.preventDefault(); search(e.currentTarget); });
  $('[data-find] input', main).addEventListener('input', closeFound);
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
  const noMap = (text) => { box.hidden = true; const n = $('[data-nomap]', main); n.hidden = false; n.textContent = tr(text); view = null; for (const b of $$('.smap-tools button, .smap-tools input', main)) b.disabled = true; };
  if (!d.google_key) { noMap('This map needs a Google Maps key in the site’s settings.'); return; }
  const refused = () => { smapRefused = true; if (box.isConnected) noMap('Google did not accept the map’s key for this site.'); };
  if (smapRefused) { refused(); return; } // Google says it once per visit
  window.gm_authFailure = refused; // Google calls this name
  // Google checks which site asks, and this site's own rule is to tell nobody: once the map is opened, this tab tells the site's address, never the page.
  if (!$('meta[name=referrer]')) { const tell = document.createElement('meta'); tell.name = 'referrer'; tell.content = 'strict-origin-when-cross-origin'; document.head.append(tell); }
  try {
    await smapGoogle(d.google_key);
    if (!box.isConnected) return;
    view = smapView(box, cells, streets.cell, { tap, close, shape: reshape, pin: (r, i) => { if (ed) { pin = `${r}:${i}`; show(); } } });
    view.fit(pointsOf(byId.has(q.branch) ? [q.branch] : branches.map((b) => b.id)));
    show();
  } catch { if (box.isConnected) noMap('Google Maps did not load. Check the internet connection, then refresh.'); }
}
