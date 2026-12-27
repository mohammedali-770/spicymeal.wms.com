'use strict';
/* Light only: the system has one set of colours. A choice saved by an older version is forgotten. */
try { localStorage.removeItem('wms_theme'); } catch { /* private window */ }

/** A field that must be filled gets a red star after its name. Screens only mark the field itself
    (`required`); this adds the star wherever such a field appears, on screens and in pop-ups. */
function markRequired() {
  for (const c of document.querySelectorAll(':is(label.f, div.f):not([data-req]) > :is(input, select, textarea)[required]:not([type="hidden"]):not([hidden])')) {
    const f = c.parentElement, first = f.firstChild;
    f.dataset.req = '1';
    const star = document.createElement('span');
    star.className = 'req'; star.textContent = '*'; star.setAttribute('aria-hidden', 'true'); star.dataset.noi18n = '';
    if (first?.nodeType === 3 && first.textContent.trim()) { const wrap = document.createElement('span'); wrap.className = 'f-l'; first.before(wrap); wrap.append(first, star); }
    else if (first?.nodeType === 1 && first.tagName === 'SPAN') first.append(star);
  }
}
/** People who listen to the screen instead of looking at it hear the name of every field. A field in a table
    takes the name of its row and column; a field without words of its own takes the text before it. Lists that open
    under a field, and wide tables that scroll sideways, get a name and can be reached with the keyboard. */
const FIELD_NAMED = '[aria-label], [aria-labelledby], [title], [placeholder]:not([placeholder=""])';
function nameFields(root = document) {
  const words = (el) => (el?.innerText || el?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  for (const c of root.querySelectorAll(':is(input:not([type="hidden"]), select, textarea)')) {
    if (c.labels?.length || c.matches(FIELD_NAMED)) continue;
    const td = c.closest('td, th'), table = td?.closest('table');
    let name = '';
    if (table) {
      const row = td.parentElement, i = [...row.cells].indexOf(td), head = [...(table.tHead?.rows || [])].find((r) => r.cells.length > i)?.cells[i];
      const first = row.cells[0] !== td && !row.cells[0].querySelector('input, select, textarea') ? words(row.cells[0]) : '';
      name = [words(head), first].filter(Boolean).join(', ');
    }
    if (!name) {
      const before = c.previousElementSibling?.matches('input, select, textarea, button') ? null : c.previousElementSibling;
      name = words(before) || ({ date: tr('Date'), month: tr('Month') })[c.type] || (c.tagName === 'SELECT' ? words(c.options[0]) : '');
    }
    if (name) c.setAttribute('aria-label', name);
  }
  for (const l of root.querySelectorAll('[role="listbox"]:not([aria-label]):not([aria-labelledby])')) l.setAttribute('aria-label', tr('Choose'));
  for (const w of root.querySelectorAll('.tbl-wrap:not([tabindex])')) {
    if (w.scrollWidth > w.clientWidth + 1 && !w.querySelector('a[href], button, input, select, textarea, [tabindex]')) w.tabIndex = 0;
  }
}
{
  let raf = 0;
  new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { markRequired(); nameFields(); }); }).observe(document.documentElement, { childList: true, subtree: true });
}

/** A pop-up that closes fades and sinks away instead of vanishing. It stops being a pop-up at once —
    no ids, no keys, no clicks, not counted as open — so the screen and the next pop-up never see it. */
function popGone(bg) {
  if (!bg?.isConnected) return;
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { bg.remove(); return; }
  bg.className = 'modal-bye';
  bg.inert = true;
  bg.setAttribute('aria-hidden', 'true');
  for (const el of bg.querySelectorAll('[id]')) el.removeAttribute('id');
  setTimeout(() => bg.remove(), 220);
}

/* Shared pop-up window used by every screen.
   - It stays open while saving: if the server says no, the message shows inside the window and
     nothing typed is lost (it only closes when the save worked).
   - A click on the dimmed background or Escape closes it — but asks first when something was typed,
     and ignores the second click of a double-click that opened it.
   - The keyboard stays inside the window (Tab / Shift+Tab), and goes back to the button that opened it. */

function dialog({ title, rawTitle = false, body = '', ok = 'Save', okClass = 'primary', cancel = 'Cancel', wide = false, onOk, onOpen, extra = '' }) {
  if (cancel === 'Cancel' && /^(Cancel|Void)\b/.test(ok)) cancel = say('Cancel', 'تراجع');   // in Arabic both buttons would say إلغاء
  return new Promise((resolve) => {
    const opener = document.activeElement;
    const opened = Date.now();
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<form class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true" novalidate>
      <h3></h3><div class="mb">${body}<div class="note bad dlg-err" role="alert" hidden></div></div>
      <div class="mf">${extra}<span class="grow"></span>${cancel ? `<button type="button" class="btn" data-x>${esc(cancel)}</button>` : ''}${ok ? `<button class="btn ${okClass}" data-ok>${esc(ok)}</button>` : ''}</div></form>`;
    $('h3', bg).textContent = title;
    if (rawTitle) $('h3', bg).setAttribute('data-noi18n', ''); // a title someone typed
    const form = $('form', bg), err = $('.dlg-err', bg);
    const start = new Map();
    const snapshot = () => $$('input, select, textarea', form).forEach((el) => start.set(el, el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value));
    const touched = () => $$('input, select, textarea', form).some((el) => start.has(el) && start.get(el) !== (el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value)) || form.dataset.touched === '1';
    let done = false;
    const close = (v) => {
      if (done) return; done = true;
      popGone(bg); document.removeEventListener('keydown', key, true);
      if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
      resolve(v);
    };
    const tryCancel = () => {
      if (Date.now() - opened < 400) return; // the second click of the double-click that opened it
      if (touched() && !window.confirm(tr('Close without saving? What you typed here will be lost.'))) return;
      close(null);
    };
    const key = (e) => {
      if (!bg.isConnected) return;
      const all = $$('.modal-bg');
      if (all[all.length - 1] !== bg) return; // another pop-up is open on top of this one: it handles the keys
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        const list = $('.pk-list:not([hidden])', form); // a drop-down list is open: close only that
        if (list) { list.hidden = true; return; }
        tryCancel(); return;
      }
      if (e.key === 'Tab') {
        const f = $$('button:not([disabled]), [href], input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', form).filter((el) => el.offsetParent !== null);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || !form.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || !form.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
      }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && form.contains(document.activeElement)) { e.preventDefault(); form.requestSubmit(); }
    };
    let downOnBg = false;
    bg.addEventListener('pointerdown', (e) => { downOnBg = e.target === bg; });
    bg.addEventListener('click', (e) => {
      if (e.target === bg && downOnBg) tryCancel();
      else if (e.target.closest('[data-x]')) close(null);
    });
    let saving = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (saving) return;
      // required fields and number limits are checked by the browser first (only fields that can be seen)
      const invalid = $$('input, select, textarea', form).find((el) => !el.checkValidity() && el.offsetParent !== null);
      if (invalid) { invalid.reportValidity(); invalid.focus(); return; }
      if (!onOk) return close(true);
      const btn = $('[data-ok]', form);
      saving = true; err.hidden = true;
      if (btn) { btn.disabled = true; btn.classList.add('is-busy'); }
      try {
        const v = await onOk(form);
        if (v !== false) close(v === undefined ? true : v);
      } catch (x) {
        err.textContent = x.message || String(x); err.hidden = false;
        err.scrollIntoView({ block: 'nearest' });
      } finally {
        saving = false;
        if (btn && btn.isConnected) { btn.disabled = false; btn.classList.remove('is-busy'); }
      }
    });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(bg);
    if (onOpen) onOpen(form, { close, touch: () => { form.dataset.touched = '1'; } });
    snapshot();
    const firstField = $('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea', form);
    (firstField || $('[data-ok]', form) || form).focus();
  });
}

// Grow a text box with what is typed in it (up to a limit), like a chat app.
function autoGrow(ta, max = 260) {
  const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.min(max, ta.scrollHeight + 2) + 'px'; };
  ta.addEventListener('input', fit); fit();
}

// Every save carries a key. Pressed again after no answer, the same save carries the same key, so the server never does it
// twice (src/repeats.js). A save that was answered, or anything typed differently, gets a new key. The answer "already
// saved" keeps the key, so a third press is not a new save either; "may have been saved" keeps it for the minute the person is
// asked to wait (the server has stopped by then), after which pressing again is a new save.
const pressKeys = new Map();
function pressKey(method, path, body, now = Date.now()) {
  for (const [k, v] of pressKeys) if (now - v.at > 15 * 60e3 || now > v.until) pressKeys.delete(k);
  const what = `${method} ${path} ${JSON.stringify(body)}`, old = pressKeys.get(what);
  const key = old?.key || Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join('');
  if (!/login|password/.test(path)) pressKeys.set(what, { ...old, key, at: now }); // a password is not kept
  const answered = (repeat, at = Date.now()) => {
    const mine = pressKeys.get(what);
    if (mine?.key !== key) return;
    if (repeat === 'SAVED') mine.until = undefined;
    else if (repeat === 'UNKNOWN') mine.until ??= at + 60e3; else pressKeys.delete(what);
  };
  return { key, answered };
}

// A fault in our own code (not a refusal by the server, not a lost connection) is told to the server, at most three times a page
// load: what kind it was and where, never what is on the screen. Administrators see it under Settings, System health.
let problemsSent = 0;
function reportProblem(e, file, line) {
  if (!(e instanceof TypeError || e instanceof ReferenceError || e instanceof RangeError || e instanceof SyntaxError) || e.cause || problemsSent >= 3) return;
  problemsSent += 1;
  const at = file ? `${String(file).replace(/^.*\//, '')}:${line}` : /([\w.-]+\.js):(\d+)/.exec(String(e.stack || ''))?.slice(1).join(':') || '';
  fetch('/api/problem', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: `${e.name}: ${e.message}`.slice(0, 500), at }) }).catch(() => {});
}
window.addEventListener('error', (ev) => reportProblem(ev.error, ev.filename, ev.lineno));
window.addEventListener('unhandledrejection', (ev) => reportProblem(ev.reason));
