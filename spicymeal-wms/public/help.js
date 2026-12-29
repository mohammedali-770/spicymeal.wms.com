/* SpicyMeal ERP — the how-to manual.
   Every screen has a Help button (the ? at the top, or press the ? key) that opens a side panel with
   the steps for that screen, written for the person's role, in English or Arabic. The full manual for
   a role is the "User manual" screen (#/help), which can also be printed.
   The text itself is in help/<role>.js (one file per role, made from the guides by a build step); it is
   only downloaded the first time someone opens Help. */

const HELP = []; // [route pattern, roles, entry] — filled by help/<role>.js
function H(pattern, roles, entry) { HELP.push([pattern, roles === '*' ? ['*'] : roles.split(/\s+/), entry]); }

let helpLoading = null, helpRole = null;
function loadHelp() {
  if (helpRole !== state.me.role) { HELP.length = 0; helpLoading = null; helpRole = state.me.role; } // someone else signed in on this device
  if (!helpLoading) {
    helpLoading = new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = `/help/${encodeURIComponent(state.me.role)}.js`;
      s.onload = ok;
      s.onerror = () => { helpLoading = null; s.remove(); fail(offlineError(false)); };
      document.head.append(s);
    }).then(async () => {
      for (const [p, r, e] of HELP) e.vkey ??= helpVideoKey(p, r);
      await loadHelpVideos();
    });
  }
  return helpLoading;
}

// ── Teaching videos (src/helpvideos.js): a short Arabic video per guide, shown above the written steps to the head office ──
const HELP_VIDEO_ROLES = ['ADMIN', 'CFO', 'ACCOUNTANT', 'CASH_COLLECTOR', 'HR_MANAGER', 'GR_OFFICER', 'MARKETING', 'MAINT_SUPERVISOR', 'CALL_CENTER', 'GENERAL_MANAGER'];
let helpVideos = null, helpVideosRole = null;
/** The name of a guide's video, the same as videoKey on the server: 'po/:id' for 'ADMIN' → 'po-id--ADMIN'. */
function helpVideoKey(pattern, roles) {
  const r = roles[0] === '*' ? 'all' : roles.join('-');
  return `${pattern}--${r}`.replace(/:/g, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-{3,}/g, '--').replace(/^-+|-+$/g, '').slice(0, 160);
}
/** Which guides have a video: asked once per sign-in, only for the head office. */
async function loadHelpVideos() {
  if (helpVideosRole !== state.me.role) { helpVideos = null; helpVideosRole = state.me.role; }
  if (helpVideos) return helpVideos;
  if (!HELP_VIDEO_ROLES.includes(state.me.role)) return (helpVideos = {});
  try { helpVideos = (await GET('/api/help/videos')).videos || {}; } catch { helpVideos = {}; }
  return helpVideos;
}
const fmtClip = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');
/** The video of a guide, when there is one. lazy = true in the long manual: nothing downloads until it is pressed. */
function helpVideoHtml(e, lazy) {
  const v = e && e.vkey && helpVideos && helpVideos[e.vkey];
  if (!v) return '';
  return `<figure class="help-video"><video controls playsinline preload="${lazy ? 'none' : 'metadata'}" src="/api/help/videos/${encodeURIComponent(e.vkey)}/file?v=${encodeURIComponent(v.v || '')}"></video>
    <figcaption>${icon('video')}<span>${esc(hl(HT.video))}</span>${v.seconds ? `<span class="muted" dir="ltr">${fmtClip(v.seconds)}</span>` : ''}</figcaption></figure>`;
}

const hl = (pair) => (Array.isArray(pair) ? pair[LANG === 'ar' ? 1 : 0] || pair[0] : pair);
const HT = { // the panel's own words, in both languages
  how: ['How to use this screen', 'طريقة استخدام هذه الشاشة'],
  steps: ['Step by step', 'خطوة بخطوة'],
  know: ['Good to know', 'معلومات مهمة'],
  show: ['Show me', 'أرني'],
  ask: ['Ask someone about this screen', 'اسأل أحد الزملاء عن هذه الشاشة'],
  manual: ['Open the full manual', 'فتح الدليل الكامل'],
  close: ['Close', 'إغلاق'],
  none: ['There is no written guide for this screen yet. Ask a colleague below — they will see a link to this exact screen.', 'لا يوجد دليل مكتوب لهذه الشاشة بعد. اسأل أحد الزملاء من الزر أدناه — سيرى رابطًا لهذه الشاشة نفسها.'],
  keys: ['Tip: press ? on the keyboard to open this guide on any screen.', 'نصيحة: اضغط ? في لوحة المفاتيح لفتح هذا الدليل في أي شاشة.'],
  subject: ['Question about: ', 'سؤال عن: '],
  video: ['Teaching video, in Arabic', 'فيديو تعليمي بالعربية'],
  videos: ['Teaching videos', 'الفيديوهات التعليمية'],
};
const helpMd = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

/** The roles to look for, most specific first: the factory manager has screens of their own. */
const helpRoles = () => [...(isFactoryMgr() ? ['FACTORY'] : []), state.me.role, '*'];

/** Every screen this person can open: those of the role, and the HR and government ones. */
const helpRoutes = () => ({ ...ROUTES[state.me.role], ...hrRoutes(state.me), ...grRoutes(state.me) });

/** The route pattern of a path, e.g. 'po/12/receive' → 'po/:id/receive' (the same matching as the router). */
function helpPattern(path) {
  for (const pat of Object.keys(helpRoutes())) {
    if (new RegExp('^' + pat.replace(/:(\w+)/g, '([^/]+)') + '$').test(path)) return pat;
  }
  return null;
}

function helpFor(pattern) {
  for (const r of helpRoles()) {
    const hit = HELP.find(([p, roles]) => p === pattern && roles.includes(r));
    if (hit) return hit[2];
  }
  return null;
}

/** An element on the screen that a step points at — only if it is really there and visible. */
function helpTarget(sel) {
  if (!sel) return null;
  try {
    const el = document.querySelector(`#main ${sel}`) || document.querySelector(sel);
    return el && !el.closest('.help-panel') && el.getClientRects().length ? el : null;
  } catch { return null; }
}

function showMe(el) {
  if (isPhone()) closeHelp(true); // on a phone the panel covers the screen
  el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  el.classList.remove('help-glow'); void el.offsetWidth; el.classList.add('help-glow');
  setTimeout(() => el.classList.remove('help-glow'), 2600);
}

/** One guide as HTML. live = true for the side panel: steps that point at something get a
    "Show me" button, shown only while that thing is on the screen (see helpSync). */
function helpBody(e, live) {
  const steps = (e.steps || []).map((s, i) => {
    const show = live && s[2] ? ` <button type="button" class="help-show" data-sel="${esc(s[2])}" hidden>${icon('search')}<span>${esc(hl(HT.show))}</span></button>` : '';
    return `<li><span class="help-n">${i + 1}</span><div>${helpMd(hl(s))}${show}</div></li>`;
  }).join('');
  const tips = (e.tips || []).map((t) => `<li>${helpMd(hl(t))}</li>`).join('');
  return `<p class="help-what">${helpMd(hl(e.what))}</p>
    ${helpVideoHtml(e, !live)}
    ${steps ? `<h3>${esc(hl(HT.steps))}</h3><ol class="help-steps">${steps}</ol>` : ''}
    ${tips ? `<div class="help-tips"><h3>${icon('help')}<span>${esc(hl(HT.know))}</span></h3><ul>${tips}</ul></div>` : ''}`;
}

/** Show the "Show me" buttons whose target is on the screen right now. Called after every screen is drawn. */
function helpSync() {
  $$('.help-panel .help-show').forEach((b) => { b.hidden = !helpTarget(b.dataset.sel); });
}

const isPhone = () => matchMedia('(max-width: 860px)').matches;
let helpOpener = null;
function openHelp() {
  if ($('.help-bg')) return closeHelp();
  helpOpener = document.activeElement;
  const bg = document.createElement('div');
  bg.className = 'help-bg';
  bg.innerHTML = `<aside class="help-panel" role="dialog" aria-labelledby="help-title" data-noi18n dir="${LANG === 'ar' ? 'rtl' : 'ltr'}">
      <header><span class="help-badge">${icon('help')}</span><div><small>${esc(hl(HT.how))}</small><h2 id="help-title"></h2></div>
        <button type="button" class="help-x" aria-label="${esc(hl(HT.close))}" title="${esc(hl(HT.close))}">${icon('x')}</button></header>
      <div class="help-body"></div>
      <footer>
        <a class="btn primary" id="help-ask">${icon('chat')}<span>${esc(hl(HT.ask))}</span></a>
        <a class="btn" href="#/help">${icon('list')}<span>${esc(hl(HT.manual))}</span></a>
      </footer>
    </aside>`;
  document.body.append(bg);
  document.body.classList.add('help-open');
  $('.help-x', bg).onclick = () => closeHelp();
  bg.addEventListener('click', (e) => { if (e.target === bg) closeHelp(); });
  $('.help-x', bg).focus();
  fillHelp();
}

/** Put the guide for the screen now showing into the panel (again after moving to another screen). */
async function fillHelp() {
  const panel = $('.help-panel');
  if (!panel) return;
  const hash = location.hash || '#/panel';
  const body = $('.help-body', panel);
  body.innerHTML = '<div class="skel"></div><div class="skel short"></div><div class="skel"></div>';
  let entry = null;
  try { await loadHelp(); entry = helpFor(helpPattern((hash.slice(2) || 'panel').split('?')[0])); } catch (err) { body.innerHTML = `<p class="note bad">${esc(tr(err.message))}</p>`; return; }
  if (!panel.isConnected || hash !== (location.hash || '#/panel')) return;
  const title = entry ? hl(entry.title) : ($('#main h1')?.textContent || '');
  $('#help-title', panel).textContent = title;
  $('#help-ask', panel).href = `#/inbox/new?kind=REQUEST&link=${encodeURIComponent(hash.slice(0, 200))}&subject=${encodeURIComponent((hl(HT.subject) + title).slice(0, 150))}`;
  body.innerHTML = (entry ? helpBody(entry, true) : `<p class="help-what">${esc(hl(HT.none))}</p>`)
    + (matchMedia('(hover: hover)').matches ? `<p class="help-key muted">${esc(hl(HT.keys))}</p>` : '');
  body.scrollTop = 0;
  $$('.help-show', panel).forEach((b) => { b.onclick = () => { const el = helpTarget(b.dataset.sel); if (el) showMe(el); }; });
  helpSync();
}

function closeHelp(keepFocus) {
  const bg = $('.help-bg');
  if (!bg || bg.classList.contains('closing')) return;
  bg.classList.add('closing');
  document.body.classList.remove('help-open');
  setTimeout(() => bg.remove(), 200);
  if (!keepFocus && helpOpener?.isConnected) helpOpener.focus();
}

document.addEventListener('keydown', (e) => {
  if (!state.me) return;
  if (e.key === 'Escape' && $('.help-bg') && !$('.modal-bg')) { e.preventDefault(); closeHelp(); return; }
  const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"]');
  if ((e.key === 'F1' || (e.key === '?' && !typing)) && !$('.modal-bg') && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); openHelp(); }
});
// On a computer the panel stays open beside the screen and follows you to the next screen; on a phone it closes.
window.addEventListener('hashchange', () => { if ($('.help-bg')) { if (isPhone()) closeHelp(true); else fillHelp(); } });
document.addEventListener('click', (e) => { if (e.target.closest('[data-help]')) { e.preventDefault(); openHelp(); } });

/** The Help buttons in the frame of every screen; the first time someone signs in, the button glows once. */
function helpButtons() {
  const btn = (id) => `<button type="button" class="bell help-btn" id="${id}" data-help aria-label="Help" title="Help (?)">${icon('help')}</button>`;
  $('#hud-tools')?.insertAdjacentHTML('beforeend', btn('help1'));
  let seen = true;
  try { seen = localStorage.getItem('wms_help_seen') === '1'; localStorage.setItem('wms_help_seen', '1'); } catch { /* private window */ }
  if (!seen) $$('.help-btn').forEach((b) => b.classList.add('pulse'));
}

// ───────────────────────── the full manual (#/help) ─────────────────────────
async function HelpManual(main) {
  main.innerHTML = head('User manual', 'Every screen you can open, step by step. Use the search box or open a screen below.',
    '<button class="btn" id="hm-print">Print</button>') + '<div class="card"><div class="skel"></div><div class="skel short"></div></div>';
  await loadHelp();
  const table = helpRoutes();
  const order = ['panel', ...navFor(state.me).map(([h]) => h.slice(2)), ...Object.keys(table)];
  const seen = new Set(), list = [];
  for (const pat of order) {
    if (seen.has(pat) || !table[pat] || hiddenPath(state.me, pat, table[pat], table)) continue;
    seen.add(pat);
    const e = helpFor(pat);
    if (!e || list.some((x) => x.e === e || (hl(x.e.title) === hl(e.title) && hl(x.e.what) === hl(e.what)))) continue;
    list.push({ pat, e });
  }
  const intro = helpFor('_intro');
  const card = ({ pat, e }, i) => `<details class="card help-card" data-text="${esc((hl(e.title) + ' ' + hl(e.what) + ' ' + (e.steps || []).map(hl).join(' ') + ' ' + (e.tips || []).map(hl).join(' ')).toLowerCase())}">
      <summary><span class="help-n">${i + 1}</span><span class="help-ct"><b>${esc(hl(e.title))}</b><span class="muted">${helpMd(hl(e.what))}</span></span>${icon('chevR')}</summary>
      <div class="help-body">${helpBody(e, false)}
        ${pat.includes(':') ? '' : `<a class="btn" href="#/${pat}">${icon('send')}<span>${esc(hl(['Open this screen', 'فتح هذه الشاشة']))}</span></a>`}</div>
    </details>`;
  main.innerHTML = head('User manual', 'Every screen you can open, step by step. Use the search box or open a screen below.',
    (state.me.role === 'ADMIN' ? `<a class="btn" href="#/help-videos">${icon('video')} Teaching videos</a>` : '') + '<button class="btn" id="hm-print">Print</button>')
    + `<div class="help-manual" data-noi18n dir="${LANG === 'ar' ? 'rtl' : 'ltr'}">
      ${intro ? `<div class="card help-intro"><h2>${esc(hl(intro.title))}</h2>${helpBody(intro, false)}</div>` : ''}
      <div class="no-print help-search">${icon('search')}<input class="input" type="search" id="hm-q" placeholder="${esc(hl(['Search the manual — e.g. receive, approve, password', 'ابحث في الدليل — مثل: استلام، موافقة، كلمة المرور']))}" aria-label="${esc(hl(['Search the manual', 'البحث في الدليل']))}"></div>
      <div id="hm-list">${list.map(card).join('')}</div>
      <p class="muted" id="hm-none" hidden>${esc(hl(['Nothing in the manual matches that. Try another word.', 'لا يوجد في الدليل ما يطابق ذلك. جرّب كلمة أخرى.']))}</p>
    </div>`;
  const q = $('#hm-q', main);
  q.oninput = () => {
    const words = q.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    let shown = 0;
    $$('.help-card', main).forEach((c) => {
      const hit = words.every((w) => c.dataset.text.includes(w));
      c.hidden = !hit; if (hit) shown++;
      c.open = hit && words.length > 0;
    });
    $('#hm-none', main).hidden = shown > 0;
  };
  $('#hm-print', main).onclick = () => { $$('.help-card', main).forEach((c) => { c.hidden = false; c.open = true; }); q.value = ''; $('#hm-none', main).hidden = true; print(); };
}
