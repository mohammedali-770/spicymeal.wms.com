'use strict';
/* SpicyMeal ERP — charts you can point at (books dashboard, profit & loss, branch results, dashboard).
   - Columns over time, with an optional line (for example income and costs as columns, the result as
     a line). Point at a month (or tap it, or move to it with Tab) and a card shows every value for it;
     click it to open that period. The y-axis starts at zero and shows negative values below it.
   - Ranked bars: one bar per name, the biggest first, with the amount written at the end of each bar.
   The series differ by shape as well as colour (columns of onyx, columns of brushed gold, a line of
   crimson), so colour-blind readers can tell them apart, and every chart sits next to a table with the
   same numbers, so no number is only in a picture. A chart draws itself once when it arrives: the
   columns grow from the axis, the line is drawn from its start, its points land one after another.
   Chart labels are app text (names of months, branches, series), written in with textContent. */

let vizSeq = 0; // each chart's gradients need names of their own
const vizCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// A chart draws itself the first time it is on screen, not while it still waits further down the page.
const vizSeen = (el, run) => {
  if (!('IntersectionObserver' in window)) return run();
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); run(); } }, { rootMargin: '0px 0px -14% 0px' }); // a little way into the window, whatever its height
  io.observe(el);
};
const vizSAR = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** A month 'YYYY-MM' as a short and a long label, in the screen's language. */
function vizMonth(ym, withYear) {
  const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1));
  const loc = LANG === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB';
  const short = d.toLocaleDateString(loc, { month: 'short', timeZone: 'UTC' });
  return { short: withYear ? `${short} ${ym.slice(2, 4)}` : short, full: d.toLocaleDateString(loc, { month: 'long', year: 'numeric', timeZone: 'UTC' }) };
}
function vizStep(span) {
  const p = 10 ** Math.floor(Math.log10(span)), f = span / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
function vizTicks(lo, hi) {
  if (lo === hi) hi = lo + 1;
  const step = vizStep((hi - lo) / 4), out = [];
  for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step + step / 2; v += step) out.push(Math.round(v / step) * step);
  return out;
}
/** Axis numbers: in full under 10,000, short (10K, 1.2M) on an axis that reaches it — one style per axis. */
function vizAxisFmt(ticks) {
  const big = Math.max(...ticks.map(Math.abs)) >= 1e4;
  return (v) => {
    if (!big) return v.toLocaleString('en-US');
    const a = Math.abs(v), s = a >= 1e6 ? `${+(a / 1e6).toFixed(a % 1e6 ? 1 : 0)}M` : `${+(a / 1e3).toFixed(0)}K`;
    return (v < 0 ? '-' : '') + (a ? s : '0');
  };
}
function vizEl(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

/** The tooltip card: the title, then one row per series — the value first, then the name. */
function vizTipFill(tip, title, rows) {
  const h = vizEl('div', 'viz-tip-h', title); h.dataset.noi18n = ''; // a month (already in the screen's language) or a branch name
  tip.replaceChildren(h);
  for (const r of rows) {
    const row = vizEl('div', 'viz-tip-r');
    const key = vizEl('i', `viz-key ${r.kind || ''}`); if (r.slot) key.style.setProperty('--c', `var(--s${r.slot})`);
    const v = vizEl('b', null, r.value); v.dataset.noi18n = '';
    row.append(key, v, vizEl('span', null, r.name));
    tip.append(row);
  }
}
function vizLegend(series) {
  const lg = vizEl('div', 'viz-legend');
  for (const s of series) {
    const it = vizEl('span', 'viz-lg');
    const k = vizEl('i', `viz-key ${s.kind}`); k.style.setProperty('--c', `var(--s${s.slot})`);
    it.append(k, vizEl('span', null, tr(s.name)));
    lg.append(it);
  }
  return lg;
}

/** Columns over time with an optional line.
    o = { label, cats: [{ label, short, href?, notes?: [[name, text]] }], bars: [{ name, values }], line?: { name, values }, fmt? }
    Values are in SAR (or a count); fmt writes a value for the tooltip. */
function vizColumns(host, o) {
  if (!host) return;
  const write = o.fmt || vizSAR, fmt = (v) => (Number.isFinite(v) ? write(v) : '—');
  const series = [...o.bars.map((b, i) => ({ ...b, slot: i + 1, kind: 'bar' })), ...(o.line ? [{ ...o.line, slot: o.bars.length + 1, kind: 'line' }] : [])];
  const fig = vizEl('figure', 'viz');
  fig.setAttribute('aria-label', tr(o.label));
  if (series.length > 1) fig.append(vizLegend(series));
  const plot = vizEl('div', 'viz-plot'), tip = vizEl('div', 'viz-tip');
  tip.hidden = true; tip.setAttribute('role', 'status');
  plot.append(tip);
  fig.append(plot);
  host.replaceChildren(fig);
  const n = o.cats.length, uid = `vz${++vizSeq}`;
  let geo = null, active = -1, touch = false, before = -1, drawnW = 0;
  if (!vizCalm()) { // held empty until it is on screen, then it draws itself once (never again on a resize)
    plot.classList.add('wait');
    vizSeen(plot, () => { plot.classList.replace('wait', 'grow'); setTimeout(() => plot.classList.remove('grow'), 1900); });
  }

  const show = (i, focus) => {
    if (!geo || i < 0 || i >= n) return hide();
    active = i;
    const c = o.cats[i];
    vizTipFill(tip, c.label, [...series.map((s) => ({ kind: s.kind, slot: s.slot, value: fmt(s.values[i]), name: tr(s.name) })), ...(c.notes || []).map(([nm, v]) => ({ kind: 'none', value: v, name: tr(nm) }))]);
    tip.hidden = false;
    const band = plot.querySelector('.viz-band');
    band.setAttribute('x', geo.x0 + geo.band * i); band.style.opacity = 1;
    const cx = geo.x0 + geo.band * (i + 0.5), tw = tip.offsetWidth, W = plot.clientWidth;
    tip.style.left = `${Math.max(4, Math.min(W - tw - 4, cx + 14 + tw > W ? cx - tw - 14 : cx + 14))}px`;
    tip.style.top = `${geo.top}px`;
    if (focus) plot.querySelectorAll('.viz-hit')[i]?.focus({ preventScroll: true });
  };
  const hide = () => { active = -1; tip.hidden = true; const b = plot.querySelector('.viz-band'); if (b) b.style.opacity = 0; };
  const open = (i) => { const h = o.cats[i]?.href; if (h) location.hash = h; };

  const draw = () => {
    const W = Math.round(plot.clientWidth);
    if (!W || W === drawnW) return;
    drawnW = W;
    const H = W < 520 ? 190 : 230, top = 14, bot = 26;
    const all = series.flatMap((s) => s.values).filter(Number.isFinite);
    const ticks = vizTicks(Math.min(0, ...all), Math.max(0, ...all)), af = vizAxisFmt(ticks);
    const lo = ticks[0], hi = ticks[ticks.length - 1];
    const left = Math.max(...ticks.map((t) => af(t).length)) * 6.6 + 14, right = 10;
    const y = (v) => top + ((hi - v) / (hi - lo)) * (H - top - bot);
    const band = (W - left - right) / n, k = o.bars.length, gap = 2;
    const bw = Math.max(3, Math.min(24, (band * 0.7 - gap * (k - 1)) / Math.max(1, k)));
    const cx = (i) => left + band * (i + 0.5);
    const y0 = y(0);
    geo = { x0: left, band, top };
    const lw = Math.max(...o.cats.map((c) => (c.short || c.label).length)) * 6.4 + 8, every = Math.max(1, Math.ceil(lw / band));
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" data-noi18n style="direction:ltr">`;
    // each column is lit from above: a lighter head, a deeper foot; the line has a soft glow under it
    s += `<defs>${o.bars.map((b, j) => `<linearGradient id="${uid}-${j + 1}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--s${j + 1}a)"/><stop offset=".5" style="stop-color:var(--s${j + 1})"/><stop offset="1" style="stop-color:var(--s${j + 1}b)"/></linearGradient>`).join('')}`
      + `<linearGradient id="${uid}-a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--s${o.bars.length + 1});stop-opacity:.2"/><stop offset="1" style="stop-color:var(--s${o.bars.length + 1});stop-opacity:0"/></linearGradient></defs>`;
    s += `<rect class="viz-band" x="${left}" y="${top}" width="${band}" height="${H - top - bot}" rx="6" style="opacity:0"/>`;
    for (const t of ticks) s += `<line class="viz-grid" x1="${left}" x2="${W - right}" y1="${y(t)}" y2="${y(t)}"/><text class="viz-tick" x="${left - 8}" y="${y(t)}" dy="0.32em" text-anchor="end">${esc(af(t))}</text>`;
    s += '<g class="viz-bars">';
    o.bars.forEach((b, j) => b.values.forEach((v, i) => {
      if (!v) return;
      const x = cx(i) - (k * bw + (k - 1) * gap) / 2 + j * (bw + gap), yt = y(v), h = Math.abs(yt - y0), r = Math.min(4, bw / 2, h);
      const d = v > 0 ? `M${x},${y0}V${yt + r}Q${x},${yt} ${x + r},${yt}H${x + bw - r}Q${x + bw},${yt} ${x + bw},${yt + r}V${y0}Z`
        : `M${x},${y0}V${yt - r}Q${x},${yt} ${x + r},${yt}H${x + bw - r}Q${x + bw},${yt} ${x + bw},${yt - r}V${y0}Z`;
      s += `<path class="viz-bar ${v < 0 ? 'neg' : ''}" style="fill:url(#${uid}-${j + 1});--d:${i * 28}ms" d="${d}"/>`;
    }));
    s += `</g><line class="viz-axis" x1="${left}" x2="${W - right}" y1="${y0}" y2="${y0}"/>`;
    if (o.line) {
      // a day without a figure is left out of the line: missing is not zero
      const at = o.line.values.map((v, i) => i).filter((i) => Number.isFinite(o.line.values[i])), pts = at.map((i) => [cx(i), y(o.line.values[i])]), m = pts.length;
      if (m > 1) s += `<path class="viz-area" fill="url(#${uid}-a)" d="M${pts[0][0]},${y0}L${pts.map((p) => p.join(',')).join('L')}L${pts[m - 1][0]},${y0}Z"/>`;
      if (m) s += `<path class="viz-line" pathLength="1" style="stroke:var(--s${k + 1})" d="M${pts.map((p) => p.join(',')).join('L')}"/>`;
      s += pts.map(([px, py], i) => `<circle class="viz-dot" style="fill:var(--s${k + 1});--d:${i * 36}ms" cx="${px}" cy="${py}" r="4"/>`).join('');
      if (m) {
        const [lx, ly] = pts[m - 1], last = o.line.values[at[m - 1]]; // the latest value, written at the end of the line
        const low = last < 0 && ly + 18 > H - bot - 2; // a lowest point at the foot of the plot: keep its figure off the month names
        s += `<text class="viz-end" x="${low && n > 1 ? lx - 10 : lx}" y="${low ? H - bot - 5 : ly + (last < 0 ? 18 : -10)}" text-anchor="${n > 1 ? 'end' : 'middle'}">${esc(af(last))}</text>`;
      }
    }
    o.cats.forEach((c, i) => { if (i % every === 0 || i === n - 1 && (n - 1) % every >= every / 2) s += `<text class="viz-x" x="${cx(i)}" y="${H - 8}" text-anchor="middle">${esc(c.short || c.label)}</text>`; });
    o.cats.forEach((c, i) => {
      const words = [c.label, ...series.map((sr) => `${tr(sr.name)} ${fmt(sr.values[i])}`), ...(c.notes || []).map(([nm, v]) => `${tr(nm)} ${v}`)].join(', ');
      s += `<rect class="viz-hit${c.href ? ' go' : ''}" x="${left + band * i}" y="${top}" width="${band}" height="${H - top}" tabindex="0" role="${c.href ? 'link' : 'img'}" aria-label="${esc(words)}"/>`;
    });
    s += '</svg>';
    const old = plot.querySelector('svg');
    plot.insertAdjacentHTML('afterbegin', s);
    old?.remove();
    if (active >= 0) show(active);
  };

  plot.addEventListener('pointerdown', (e) => { touch = e.pointerType !== 'mouse'; before = active; }); // (a tap also focuses the month, which shows it)
  plot.addEventListener('pointermove', (e) => {
    if (!geo || e.pointerType !== 'mouse') return;
    const r = plot.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - geo.x0) / geo.band);
    if (i !== active) show(i);
  });
  plot.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
  plot.addEventListener('click', (e) => {
    const hit = e.target.closest('.viz-hit');
    if (!hit) return;
    const i = [...plot.querySelectorAll('.viz-hit')].indexOf(hit);
    if (touch && before !== i) { before = i; show(i); return; } // on a phone the first tap shows the numbers, the second opens
    open(i);
  });
  plot.addEventListener('focusin', (e) => { const hit = e.target.closest('.viz-hit'); if (hit) show([...plot.querySelectorAll('.viz-hit')].indexOf(hit)); });
  plot.addEventListener('focusout', (e) => { if (!plot.contains(e.relatedTarget)) hide(); });
  plot.addEventListener('keydown', (e) => {
    if (active < 0) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(active); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); show(Math.max(0, Math.min(n - 1, active + (e.key === 'ArrowRight' ? 1 : -1))), true); }
    else if (e.key === 'Escape') { hide(); e.target.blur?.(); }
  });
  new ResizeObserver(() => requestAnimationFrame(draw)).observe(plot);
  draw();
}

/** Ranked bars: one per name, the biggest first, the amount at the end of each bar.
    o = { label, rows: [{ label, value, href?, notes?: [[name, text]] }], fmt? } */
function vizRanked(host, o) {
  if (!host) return;
  const fmt = o.fmt || vizSAR;
  const max = Math.max(1, ...o.rows.map((r) => Math.abs(r.value)));
  const fig = vizEl('figure', 'viz viz-ranked');
  fig.setAttribute('aria-label', tr(o.label));
  const list = vizEl('div', 'vr-list'), tip = vizEl('div', 'viz-tip');
  tip.hidden = true;
  o.rows.forEach((r, i) => {
    const row = vizEl(r.href ? 'a' : 'div', 'vr-row');
    if (r.href) row.href = r.href;
    row.tabIndex = r.href ? 0 : -1;
    const name = vizEl('span', 'vr-name', r.label); name.dataset.noi18n = '';
    const track = vizEl('span', 'vr-track'), bar = vizEl('i', `vr-bar${r.value < 0 ? ' neg' : ''}`);
    bar.style.width = `${Math.max(0.6, (Math.abs(r.value) * 100) / max)}%`;
    bar.style.setProperty('--d', `${i * 35}ms`);
    track.append(bar);
    const val = vizEl('b', 'vr-val', fmt(r.value)); val.dataset.noi18n = '';
    row.append(name, track, val);
    row.setAttribute('aria-label', `${r.label}: ${fmt(r.value)}${(r.notes || []).map(([n, v]) => `, ${tr(n)} ${v}`).join('')}`);
    const showTip = () => {
      if (!r.notes?.length) return;
      vizTipFill(tip, r.label, r.notes.map(([nm, v]) => ({ kind: 'none', value: v, name: tr(nm) })));
      tip.hidden = false;
      const fr = fig.getBoundingClientRect(), rr = row.getBoundingClientRect();
      tip.style.top = `${rr.bottom - fr.top + 4}px`;
      tip.style.left = `${Math.max(4, Math.min(fr.width - tip.offsetWidth - 4, rr.left - fr.left + track.offsetLeft))}px`;
    };
    row.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') showTip(); });
    row.addEventListener('pointerleave', () => { tip.hidden = true; });
    row.addEventListener('focus', showTip);
    row.addEventListener('blur', () => { tip.hidden = true; });
    list.append(row);
  });
  fig.append(list, tip);
  host.replaceChildren(fig);
  if (!vizCalm()) vizSeen(fig, () => requestAnimationFrame(() => fig.classList.add('grow')));
  else fig.classList.add('grow', 'calm');
}
