'use strict';
// SpicyMeal ERP — the luxury look (v29: crimson lacquer, champagne gold, depth and motion). Records the tour video in three parts: en (desktop, English),
// phone (driver, English) and ar (desktop, Arabic), on a COPY of the demo database (TEST data only).
// See README.md in this folder. Needs Playwright with Chromium (not a dependency of the system).
//   DEMO_PW=<demo password> node tour.js <copy-of-demo.db> <outdir> [en phone ar]
// Each person's language is saved on the server, so record "ar" on its own fresh copy of the demo database.
const fs = require('fs'), path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const { createServer } = require(path.join(__dirname, '..', '..', 'src', 'server.js'));
const [dbFile, outDir, ...only] = process.argv.slice(2);
const PW = process.env.DEMO_PW;
if (!dbFile || !outDir || !PW) { console.error('Usage: DEMO_PW=<demo password> node tour.js <copy-of-demo.db> <outdir> [en phone ar]'); process.exit(1); }
if (path.resolve(dbFile).startsWith(path.resolve(__dirname, '..', '..', 'data') + path.sep)) { console.error('Use a copy of the demo database, never the real one in data/.'); process.exit(1); }
const want = (k) => !only.length || only.includes(k);

// ── overlay: caption, title card, pointer, spotlight (put into every page) ──
const INIT = ({ lang }) => {
  try { if (!sessionStorage.__t) { localStorage.setItem('wms_lang', lang); localStorage.setItem('wms_help_seen', '1'); sessionStorage.__t = '1'; } } catch { /* */ }
  const css = `
  #__tour{direction:ltr;position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:"SM Inter","SM Plex Arabic",system-ui,sans-serif}
  #__cur{position:fixed;left:0;top:0;opacity:0;transition:opacity .3s}
  #__cur svg{display:block;filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))}
  @media (pointer: coarse){#__cur{display:none}}
  .__rip{position:fixed;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:3px solid #e31837;animation:__rip .6s ease-out forwards}
  @keyframes __rip{from{transform:scale(.25);opacity:1}to{transform:scale(1.5);opacity:0}}
  .__spot{position:fixed;border:2px solid #d4af37;border-radius:18px;box-shadow:0 0 0 5px rgba(212,175,55,.2),0 0 26px rgba(212,175,55,.42);animation:__spot var(--d,2.4s) ease forwards}
  @keyframes __spot{0%{opacity:0;transform:scale(1.04)}14%{opacity:1;transform:none}82%{opacity:1}100%{opacity:0}}
  #__cap{position:fixed;inset-inline-start:24px;bottom:24px;max-width:640px;padding:13px 20px 15px;border-radius:14px;background:linear-gradient(180deg,rgba(46,38,33,.97),rgba(20,17,15,.97));color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.12),inset 0 0 0 1px rgba(212,175,55,.3),0 18px 44px rgba(30,10,6,.36);border-inline-start:3px solid #d4af37;opacity:0;transform:translateY(16px);transition:opacity .35s ease,transform .35s ease}
  #__cap.on{opacity:1;transform:none}
  #__cap i{font-style:normal;display:block;font-size:11.5px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:#e7cf7c;margin-bottom:3px}
  #__cap b{display:block;font-family:"SM Inter","SM Plex Arabic",sans-serif;font-size:22px;font-weight:600;letter-spacing:-.015em;line-height:1.25}
  #__cap span{display:block;margin-top:4px;font-size:15.5px;line-height:1.45;color:#d2d2d7}
  #__cap span:empty{display:none}
  #__card{position:fixed;inset:0;display:grid;place-content:center;justify-items:center;text-align:center;background:radial-gradient(120% 120% at 50% 30%,#f2395a 0%,#d51531 24%,#a50f25 56%,#5d0a18 100%);color:#fff;opacity:0;transition:opacity .45s ease}
  #__card.on{opacity:1}
  #__card img{box-sizing:border-box;width:136px;height:136px;object-fit:contain;padding:22px;margin-bottom:24px;border-radius:50%;background:#fff;box-shadow:0 0 0 3px #d4af37,0 0 0 4px rgba(255,255,255,.55),0 0 0 15px rgba(243,229,171,.14),0 26px 54px -18px rgba(40,0,8,.85)}
  #__card i{font-style:normal;font-size:14px;font-weight:600;letter-spacing:.28em;color:#f3e5ab;text-transform:uppercase}
  #__card b{display:block;font-family:"SM Inter","SM Plex Arabic",sans-serif;font-size:62px;font-weight:600;letter-spacing:-.035em;margin:10px 0 22px;line-height:1.08}
  #__card b::after{content:"";display:block;width:72px;height:3px;border-radius:2px;background:linear-gradient(90deg,#aa8236,#f3e5ab,#d4af37,#aa8236);margin:22px auto 0}
  #__card span{display:block;font-size:21px;color:rgba(255,255,255,.88);max-width:820px;line-height:1.55;white-space:pre-line}
  #__card.on img,#__card.on i{animation:__up .7s cubic-bezier(.2,.8,.2,1) both}
  #__card.on b{animation:__up .7s .08s cubic-bezier(.2,.8,.2,1) both}
  #__card.on span{animation:__up .7s .18s cubic-bezier(.2,.8,.2,1) both}
  #__tour.__ar #__cap,#__tour.__ar #__card{direction:rtl;font-family:"SM Plex Arabic","SM Inter",sans-serif}
  #__tour.__ar #__cap b,#__tour.__ar #__card b{font-family:"SM Plex Arabic","SM Inter",sans-serif;letter-spacing:0}
  #__tour.__ar #__cap i,#__tour.__ar #__card i{letter-spacing:0;font-size:13.5px}
  #__tour.__ar #__cap span{font-size:16.5px;line-height:1.6}
  @keyframes __up{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:none}}
  .pop-notice{display:none!important}`; // a reminder that slides in at its own time would land under the pointer in the middle of a click
  const mount = () => {
    if (document.getElementById('__tour')) return;
    const st = document.createElement('style'); st.textContent = css; document.documentElement.appendChild(st);
    const root = document.createElement('div'); root.id = '__tour'; root.setAttribute('data-noi18n', ''); if (lang === 'ar') root.className = '__ar';
    root.innerHTML = '<div id="__card"><img src="/logo.png" alt=""><i></i><b></b><span></span></div><div id="__cap"><i></i><b></b><span></span></div>'
      + '<div id="__cur"><svg width="24" height="24" viewBox="0 0 24 24"><path d="M5 2.5l14 10.2-6.6 1.2-3.6 6.4z" fill="#141010" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"/></svg></div>';
    document.documentElement.appendChild(root);
    const cur = root.querySelector('#__cur');
    const put = (x, y) => { cur.style.transform = `translate(${x - 4}px, ${y - 2}px)`; cur.style.opacity = 1; try { sessionStorage.__xy = x + ',' + y; } catch { /* */ } };
    try { const [x, y] = (sessionStorage.__xy || '').split(',').map(Number); if (x) put(x, y); } catch { /* */ }
    addEventListener('mousemove', (e) => put(e.clientX, e.clientY), true);
    addEventListener('pointerdown', (e) => { const r = document.createElement('div'); r.className = '__rip'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; root.appendChild(r); setTimeout(() => r.remove(), 700); }, true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
  const set = (el, k, t, s) => { el.querySelector('i').textContent = k || ''; el.querySelector('b').textContent = t || ''; el.querySelector('span').textContent = s || ''; };
  window.__cap = (k, t, s) => {
    const c = document.getElementById('__cap'); if (!c) return;
    if (c.classList.contains('on')) { c.classList.remove('on'); setTimeout(() => { set(c, k, t, s); c.classList.add('on'); }, 260); } else { set(c, k, t, s); requestAnimationFrame(() => c.classList.add('on')); }
  };
  window.__capOff = () => document.getElementById('__cap')?.classList.remove('on');
  window.__card = (k, t, s) => { const c = document.getElementById('__card'); set(c, k, t, s); c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); };
  window.__cardOff = () => document.getElementById('__card')?.classList.remove('on');
  window.__spot = (sel, ms) => {
    const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length); if (!e) return false;
    const r = e.getBoundingClientRect(), s = document.createElement('div'); s.className = '__spot';
    Object.assign(s.style, { left: r.left - 6 + 'px', top: r.top - 6 + 'px', width: r.width + 12 + 'px', height: r.height + 12 + 'px', '--d': ms + 'ms' });
    document.getElementById('__tour').appendChild(s); setTimeout(() => s.remove(), ms + 50); return true;
  };
};

(async () => {
  const { server } = createServer({ dbFile }); await new Promise((r) => server.listen(0, r));
  const B = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const errs = [];
  fs.mkdirSync(outDir, { recursive: true });

  async function record(name, opts, init, body) {
    const dir = path.join(outDir, name); fs.rmSync(dir, { recursive: true, force: true });
    const ctx = await browser.newContext({ ...opts, recordVideo: { dir, size: opts.viewport } });
    await ctx.addInitScript(INIT, init);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon|status of 401/.test(m.text())) errs.push(name + ' console: ' + m.text()); });
    p.on('dialog', (d) => d.accept());
    const t0 = Date.now(); const log = [];
    const h = helpers(p, (s) => log.push(`${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}  ${s}`), name);
    await body(h);
    const v = await p.video().path(); await ctx.close();
    fs.renameSync(v, path.join(outDir, name + '.webm'));
    console.log(`── ${name}: ${((Date.now() - t0) / 1000).toFixed(1)}s`); console.log(log.join('\n'));
  }

  function helpers(p, mark, name) {
    const sleep = (ms) => p.waitForTimeout(ms);
    const cap = async (k, t, s, hold = 0) => { mark(t); await p.evaluate(([a, b, c]) => window.__cap(a, b, c), [k, t, s]); if (hold) await sleep(hold); };
    const capOff = () => p.evaluate(() => window.__capOff());
    const card = async (k, t, s) => { mark('CARD ' + t); await p.evaluate(([a, b, c]) => window.__card(a, b, c), [k, t, s]); };
    const cardOff = () => p.evaluate(() => window.__cardOff());
    const spot = async (sel, ms = 2400) => { const ok = await p.evaluate(([s, m]) => window.__spot(s, m), [sel, ms]); if (!ok) mark('!! no spot ' + sel); return ok; };
    const glide = (x, y, steps = 22) => p.mouse.move(x, y, { steps });
    const settle = async (extra = 350) => {
      await p.waitForFunction(() => { const h = document.getElementById('hud'); return document.getElementById('main') && !(h && h.classList.contains('busy')) && !document.querySelector('.portal'); }, null, { timeout: 9000 }).catch(() => {});
      if (await p.locator('.quick-bg').count()) { mark('!! closing stray Go to'); await p.keyboard.press('Escape'); }
      await sleep(extra);
    };
    const vis = (sel) => p.locator(sel).filter({ visible: true }).first();
    const wipe = async (sel) => { const l = vis(sel); if (!(await l.count())) return; await l.evaluate((e) => { e.focus(); e.select(); }); await p.keyboard.press('Backspace'); };
    let dbg = 0; const shot = async (n) => { if (process.env.DBG) await p.screenshot({ path: `${outDir}/dbg-${name}-${String(++dbg).padStart(3, '0')}-${n}.png` }); };
    const tap = async (loc, hold = 160) => {
      if (!(await loc.count())) { mark('!! nothing to tap'); return false; }
      await loc.evaluate((e) => e.scrollIntoView({ block: 'nearest', behavior: 'smooth' })).catch(() => {}); await sleep(250);
      let bb = null;
      for (let i = 0; i < 25; i++) { const a = await loc.boundingBox(); await sleep(70); const b = await loc.boundingBox(); if (a && b && a.x === b.x && a.y === b.y) { bb = b; break; } }
      if (!bb) { mark('!! no box'); return false; }
      const x = bb.x + Math.min(bb.width / 2, 60 + bb.width / 4), y = bb.y + bb.height / 2;
      await glide(x, y, 16); await sleep(hold); await shot('tap'); await p.mouse.click(x, y); return true;
    };
    const leaveGuard = async () => { const ok = await p.waitForSelector('.modal .btn.danger', { timeout: 1000 }).catch(() => null); if (ok) { mark('leave guard'); await sleep(500); await tap(vis('.modal .btn.danger'), 150); } };
    // Where a screen sits for the person signed in: its application, and whether it is a tab in the row now,
    // a tab under "More", or in another section of the same application.
    const where = (hash) => p.evaluate((h) => {
      const a = typeof appOf === 'function' && state.me ? appOf(state.me, h) : null; if (!a) return null;
      const onPanel = document.body.classList.contains('on-panel');
      const t = document.querySelector(`#nav a.rail-t[href="${h}"]`);
      return { first: a.screens[0][0], onPanel, same: !onPanel && document.getElementById('app-btn')?.dataset.app === a.id, tab: t ? (t.classList.contains('off') ? 'more' : 'row') : 'sec' };
    }, hash);
    const pick = async (sel, hold = 520) => { const m = vis(sel); if (!(await m.count())) return false; await sleep(hold); await tap(m, 180); await leaveGuard(); return true; };
    // Go to a screen the way a person does: the card on the home page or the application menu in the top
    // bar, then the tab (or "More", or the sections menu). The address is typed only when nothing leads there.
    const go = async (hash, extra) => {
      if (await p.evaluate(() => window.scrollY > 0)) await top(450);
      const done = async () => { await settle(extra); await shot('go'); };
      if (hash === '#/panel') { await tap(vis('a.hud-logo')); await leaveGuard(); return done(); }
      for (let step = 0; step < 3; step++) {
        const w = await where(hash); if (!w) break;
        if (w.same) {
          if (w.tab === 'row') { await tap(vis(`#nav a.rail-t[href="${hash}"]`)); await leaveGuard(); return done(); }
          await tap(vis(w.tab === 'more' ? '#more-btn' : '#sec-btn'), 160);
          if (await pick(`.pop-menu a[href="${hash}"]`)) return done();
          await p.keyboard.press('Escape'); break;
        }
        if (w.onPanel) { if (!(await tap(vis(`#main a.app-card[href="${w.first}"]`)))) break; }
        else if (await vis('#app-btn').count()) { await tap(vis('#app-btn'), 160); if (!(await pick(`.pop-menu a[href="${w.first}"]`, 700))) { await p.keyboard.press('Escape'); break; } }
        else await tap(vis('a.hud-logo'));
        await leaveGuard(); await settle(420);
        if (w.first === hash) return done();
      }
      mark('(typed address ' + hash + ')');
      await p.evaluate((x) => { location.hash = x; }, hash); await done();
    };
    const scroll = async (y, ms = 900) => { await p.evaluate((d) => window.scrollBy({ top: d, behavior: 'smooth' }), y); await sleep(ms); };
    const top = async (ms = 500) => { await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' })); await sleep(ms); };
    const lean = async (loc, ms = 260) => {
      if (!(await loc.count())) { mark('!! nothing to lean on'); return; }
      await loc.first().evaluate((e) => e.scrollIntoView({ block: 'nearest', behavior: 'smooth' })).catch(() => {}); await sleep(250);
      const bb = await loc.first().boundingBox(); if (!bb) return;
      for (const [fx, fy] of [[0.5, 0.5], [0.2, 0.28], [0.8, 0.26], [0.82, 0.76], [0.22, 0.78], [0.5, 0.5]]) { await glide(bb.x + bb.width * fx, bb.y + bb.height * fy, 14); await sleep(ms); }
    };
    const sweep = async (sel, n = 3, ms = 260) => {
      const items = p.locator(sel).filter({ visible: true }); const c = Math.min(n, await items.count());
      for (let i = 0; i < c; i++) { const bb = await items.nth(i).boundingBox(); if (!bb || bb.y > 760 || bb.y < 70) continue; await glide(bb.x + bb.width * 0.45, bb.y + bb.height / 2, 14); await sleep(ms); }
    };
    // open a row of the list beside it (wide screens)
    const openBeside = async (sel, extra = 500) => {
      const ok = await tap(vis(sel)); if (!ok) return false;
      const r = await p.waitForSelector('#peek .peek-body #main', { timeout: 8000 }).catch(() => null);
      if (!r) mark('!! no side panel'); await settle(extra); await shot('peek'); return !!r;
    };
    const peekBtn = async (k, extra = 450) => { await tap(vis(`#peek [data-peek-${k}]`), 220); await settle(extra); await shot('peek-' + k); };
    const signIn = async (u, typed) => {
      await p.waitForSelector('[name=email]');
      if (typed) { await tap(vis('[name=email]'), 120); await p.keyboard.type(u, { delay: 75 }); await tap(vis('[name=password]'), 100); await p.keyboard.type(PW, { delay: 28 }); await tap(vis('button.primary'), 200); }
      else { await p.fill('[name=email]', u); await p.fill('[name=password]', PW); await p.click('button.primary'); }
      await p.waitForSelector('a.app-card', { timeout: 15000 }); await settle(300);
    };
    const switchTo = async (u, k, t, s, hold = 1500) => {
      await capOff(); await card(k, t, s); await sleep(600); // the caption of the scene before does not sit on the title card
      await p.evaluate(() => document.getElementById('logout')?.click());
      await p.waitForSelector('[name=email]'); await signIn(u, false); await top(0);
      await sleep(hold); await capOff(); await cardOff(); await sleep(800);
    };
    return { p, sleep, cap, capOff, card, cardOff, spot, glide, settle, vis, tap, go, scroll, top, sweep, lean, openBeside, peekBtn, signIn, switchTo, mark, shot, wipe };
  }

  const DESK = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
  const ROW = (base) => `#main tbody tr[data-href^="#/${base}/"], #main tbody a[href^="#/${base}/"]`;

  // ───────────────────────── English, desktop ─────────────────────────
  if (want('en')) await record('en', DESK, { lang: 'en' }, async (h) => {
    const { p, sleep, cap, capOff, card, cardOff, spot, glide, go, scroll, top, sweep, lean, openBeside, peekBtn, signIn, switchTo, vis, tap, settle, wipe } = h;
    const hoverChart = async (sel, n = 4) => { await p.locator(sel + ' .viz').first().evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'smooth' })).catch(() => {}); await sleep(900); const bars = p.locator(sel + ' .viz-hit').filter({ visible: true }); const c = await bars.count(); if (!c) { h.mark('!! no chart ' + sel); return; }
      for (let i = Math.max(0, c - n); i < c; i++) { const bb = await bars.nth(i).boundingBox(); if (bb) { await glide(bb.x + bb.width / 2, bb.y + bb.height * 0.6, 12); await sleep(620); } } };
    await p.goto(B); await p.waitForSelector('[name=email]'); await glide(1200, 730, 2);
    await card('The luxury look', 'SpicyMeal ERP', 'A short tour: English first, then Arabic.\nEverything you see is TEST demo data.');
    await sleep(4200); await cardOff(); await sleep(500);
    await cap('Sign in', 'Signing in, in your colours', 'Your logo on a red stage and one form. Everyone has their own login.');
    await sleep(1100); await signIn('warehouse', true);
    await cap('Opening', 'A short opening, each time you sign in', 'The red curtain lifts and your applications arrive one after another.');
    await sleep(2700);

    // home: the applications
    await cap('Home', 'Your applications, each in its own colour', 'One card for each part of the system you may open. No dashboard to read first.');
    await spot('.lx-hero', 2200); await lean(vis('.lx-hero'), 300); await sleep(200);
    await cap('Home · Depth', 'Cards lean toward the pointer', 'The icon lifts off the card and a line of gold light follows its edge.');
    for (const i of [0, 1, 2]) await lean(p.locator('a.app-card').nth(i), 250);
    await sleep(300);
    await cap('Home · Search', 'Type to find any screen', 'Screens you star and the ones you opened last also wait here.');
    await tap(vis('#lx-q'), 120); await p.keyboard.type('count', { delay: 120 }); await sleep(1700);
    await wipe('#lx-q'); await sleep(400);

    // an application: top bar and tabs
    await go('#/orders', 450);
    await cap('Navigation', 'No side menu, on any screen', 'The screens of an application are a row of tabs under the black top bar.');
    await spot('#nav', 2300); await sleep(2500);
    await cap('Navigation', 'Change application from the top bar', 'The open application sits beside the logo with its own icon and colour. Click it to jump to another.');
    await tap(vis('#app-btn'), 200); await sleep(700); await sweep('.pop-menu a', 4, 260); await sleep(1100);
    await p.keyboard.press('Escape'); await sleep(350);

    // tables
    await cap('Every screen · Tables', 'Sort by one column, or by several', 'Click a heading to sort. Hold Shift and click another for a second order. Type to find.');
    await spot('#main .tt', 1700); await sleep(800);
    await tap(vis('#main table.t thead th:nth-child(5)'), 120); await sleep(700);
    await p.keyboard.down('Shift'); await tap(vis('#main table.t thead th:nth-child(2)'), 120); await p.keyboard.up('Shift'); await sleep(1000);
    if (await tap(vis('#main .tt-find input'), 100)) { await p.keyboard.type('Mur', { delay: 130 }); await sleep(1000); await wipe('#main .tt-find input'); }
    await sleep(450);
    await cap('Every screen · Tables', 'Choose columns, tick rows, export', '"Columns" hides what you do not need. "Select" ticks rows to copy or send to Excel.');
    await tap(vis('#main .tt-colbtn'), 160); await sleep(800);
    await tap(p.locator('.tt-menu .tt-opt').filter({ visible: true }).nth(3), 220); await sleep(1100);
    await tap(vis('.tt-menu [data-tt-showall]'), 220); await sleep(600);
    await p.keyboard.press('Escape'); await sleep(300);
    await tap(vis('#main .tt-selbtn'), 160); await sleep(500);
    for (const i of [0, 1, 3]) { await tap(p.locator('#main table.t tbody td.tt-selc').filter({ visible: true }).nth(i), 120); await sleep(260); }
    await spot('#main .tt-bulk', 1700); await sleep(1700);
    await tap(vis('#main .tt-selbtn'), 160); await sleep(400);

    // side panel
    await cap('Lists · One item beside its list', 'Open an order without losing your place', 'On a wide screen it opens beside the list. The list keeps its rows, scroll and search.');
    await openBeside(ROW('orders'), 500); await sleep(2300);
    await cap('Lists · One item beside its list', '‹ › step to the next order', 'The open row stays marked in the list, so you always know which one you are on.');
    await peekBtn('next', 800); await peekBtn('next', 800); await peekBtn('prev', 700);
    await cap('Lists · One item beside its list', '⤢ opens it full screen · × or Esc goes back', 'The address is the order\'s own, so links, Back and Refresh work as before.');
    await spot('#peek .peek-bar', 2000); await sleep(1500);
    await peekBtn('full', 1200);
    await p.goBack(); await settle(700);

    // inventory
    await go('#/inventory', 450);
    await cap('Warehouse · Inventory', 'An item\'s history, beside the list', 'Every receipt, issue, count and write-off — with who did it.');
    await openBeside(ROW('inventory'), 500); await sleep(1100);
    await p.evaluate(() => document.querySelector('#peek .peek-body')?.scrollBy({ top: 260, behavior: 'smooth' })); await sleep(1500);
    await p.keyboard.press('Escape'); await settle(300);

    // branch
    await switchTo('safwa', 'Branch', 'A branch', 'Daily orders, receiving, stock and maintenance', 1300);
    await cap('Branch · Daily order', 'Order from the warehouse or the factory', 'Grouped by category. Every quantity is checked again on the server.');
    await go('#/order', 500);
    if (await vis('#main a.btn.primary[href^="#/order/"]').count()) await tap(vis('#main a.btn.primary[href^="#/order/"]'), 220); // an order still open: edit it
    else await tap(vis('#start2, #start'), 220);
    await settle(500);
    if (!(await p.waitForSelector('#main input.qty', { timeout: 2500 }).catch(() => null))) { h.mark('(typed address order/new)'); await p.keyboard.press('Escape'); await p.evaluate(() => { location.hash = '#/order/new?source=1'; }); await settle(600); }
    const q = p.locator('#main input.qty').filter({ visible: true });
    for (let i = 0; i < 2; i++) { if (await tap(q.nth(i), 90)) await p.keyboard.type(['12', '6'][i], { delay: 110 }); await sleep(200); }
    await scroll(330, 1000); await top(350);
    await tap(vis('#nav a.rail-t:not(.on):not(.off)')); await settle(150);
    const g = await p.waitForSelector('.modal .btn.danger', { timeout: 3000 }).catch(() => null);
    if (g) { await cap('Branch · Safe by default', 'Nothing typed is lost by accident', 'Leaving with unsaved changes always asks first.'); await sleep(2100); await tap(vis('.modal .btn.danger'), 160); }
    await settle(400);

    // factory
    await switchTo('factory', 'Factory', 'The factory', 'Production plan, recipes, yield and labels', 1300);
    await go('#/plan', 450);
    await cap('Factory · Production Plan', 'What to make today', 'Worked out from the branches\' orders and the stock on hand.');
    await sweep('#main tbody tr', 4, 260); await sleep(1100);
    await go('#/production', 500);
    if (await vis('#main a[href^="#/labels/"]').count()) { await tap(vis('#main a[href^="#/labels/"]'), 200); await settle(500); }
    else { h.mark('(typed address labels)'); await p.evaluate(() => { location.hash = '#/labels/1'; }); await settle(500); }
    await cap('Factory · Labels', 'Barcode labels for every batch', 'Batch, production date and use-by date — ready to print.');
    await sleep(1200); await scroll(300, 1200); await top(300);

    // accounts
    await switchTo('accounts', 'Accounts', 'Accounts', 'Invoices, payment requests, the bank and the books', 1300);
    await go('#/invoices', 450);
    await cap('Accounts · Supplier Invoices', 'Check an invoice beside the list', 'Prices and quantities are compared with what was really received.');
    await openBeside(ROW('invoices'), 500); await sleep(1700); await peekBtn('next', 1100); await p.keyboard.press('Escape'); await settle(300);
    await go('#/books', 700);
    await cap('Accounts · The books', 'The lead figure in gold, alerts lit in red', 'Number tiles lean a little under the pointer. Every figure is worked out from the books.');
    await lean(p.locator('#main .tiles .tile').first(), 300); await lean(vis('#main .tile.hot'), 300); await sleep(400);
    await cap('Accounts · Buttons answer you', 'A band of light while it works, a gold ring when it is done', 'Here the accountant brings the books up to date.');
    // (the answer is held back for a moment, only in this recording, so the band of light can be seen)
    await p.route('**/api/gl/refresh', async (r) => { await new Promise((k) => setTimeout(k, 1100)); const got = await r.fetch(); await r.fulfill({ response: got }); });
    await tap(vis('#bk-refresh'), 600); await sleep(3000); await p.unroute('**/api/gl/refresh'); await settle(300);
    await cap('Accounts · The books', 'A big application keeps its screens in sections', 'Statements, Bookkeeping and Closing sit in one menu beside the tabs.');
    await tap(vis('#sec-btn'), 200); await sleep(800); await sweep('.pop-menu .pm-col a', 5, 230); await sleep(1300);
    await p.keyboard.press('Escape'); await sleep(350);
    await cap('Accounts · The books', 'Charts draw themselves, then you can point at them', 'The books keep themselves from every payment. Point at a month to read it.');
    await hoverChart('#bk-trend', 4); await sleep(500);

    // CFO
    await switchTo('cfo', 'CFO', 'The CFO', 'Approvals and the whole picture', 1300);
    await go('#/requests', 450);
    await tap(vis('#main .seg a[href="#/requests?status="]'), 120); await settle(400);
    await cap('CFO · Payment approvals', 'Approve or return beside the list', 'Step through the requests one by one; the accountant is told straight away.');
    await openBeside(ROW('requests'), 500); await sleep(1500); await peekBtn('next', 1200); await p.keyboard.press('Escape'); await settle(300);
    await go('#/dashboard', 800);
    await cap('CFO · Dashboard', 'The whole business this month', 'Spending, suppliers, stock, losses and maintenance — against last month.');
    await hoverChart('#main', 3); await sleep(500);

    // maintenance + admin
    await switchTo('maintenance', 'Maintenance', 'Maintenance', 'Jobs, planned servicing and licences', 1300);
    await go('#/jobs', 450);
    await cap('Maintenance · Jobs', 'From request to done', 'Open a job beside the list: assign a technician, follow it, close it with the cost.');
    await openBeside(ROW('maintenance'), 500); await sleep(2100); await p.keyboard.press('Escape'); await settle(300);
    await switchTo('admin', 'Administrator', 'The administrator', 'Staff, schedules, users and settings', 1300);
    await go('#/staff', 450);
    await cap('Administrator · Staff', 'Staff — administrator only', 'Nobody is ever deleted: leaving is a status with a date. Salaries stay protected.');
    await sweep('#main tbody tr', 3, 260); await sleep(1300);
    if (await vis('#main a[href="#/staff/schedules"], #nav a[href="#/staff/schedules"]').count()) { await tap(vis('#main a[href="#/staff/schedules"], #nav a[href="#/staff/schedules"]'), 200); await settle(500); }
    else { h.mark('(typed address staff/schedules)'); await p.evaluate(() => { location.hash = '#/staff/schedules'; }); await settle(500); }
    await cap('Administrator · Schedules', 'Who works where, day by day', 'Every change is versioned and logged. The builder never guesses.');
    await sleep(2300);

    // everyone
    await go('#/inbox', 450);
    await cap('For everyone · Messages', 'Talk and ask inside the system', 'A conversation opens beside the inbox, too.');
    await openBeside('#main a.ib-row', 500); await sleep(1800); await p.keyboard.press('Escape'); await settle(300);
    await go('#/calendar', 450);
    await cap('For everyone · Calendar', 'One shared calendar', 'Private, team or company-wide entries, with invitations and reminders.');
    await sleep(2100);
    await tap(vis('#bell1')); await sleep(350);
    await cap('For everyone · Notifications', 'Told when something needs you', 'Every approval reaches the right person.');
    await sleep(2100); await p.keyboard.press('Escape'); await sleep(300);
    if (await vis('.bell-panel').count()) { await tap(vis('#bell1')); await sleep(300); }
    await cap('For everyone · Search', 'Find any screen from anywhere', 'Ctrl K on a keyboard, or the search box in the top bar.');
    await p.keyboard.press('Control+k'); await sleep(500); await p.keyboard.type('scorecard', { delay: 120 }); await sleep(800); await p.keyboard.press('Enter');
    await p.waitForSelector('.quick-bg', { state: 'detached', timeout: 2500 }).catch(() => {}); await settle(800);
    await cap('For everyone · Help', 'A guide on every screen', '"Show me" points at the right button. English and Arabic.');
    await tap(vis('#help1')); await sleep(1300); await tap(vis('.help-show')); await sleep(2200);
    await tap(vis('.help-x')); await sleep(400);
    await go('#/panel', 450);
    await sweep('a.app-card', 3, 360); await sleep(1100);
    await capOff(); await sleep(300);
  });

  // ───────────────────────── phone: driver ─────────────────────────
  if (want('phone')) await record('phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, { lang: 'en' }, async (h) => {
    const { p, sleep, settle, scroll, top, vis } = h;
    const touch = async (loc) => { await loc.evaluate((e) => e.scrollIntoView({ block: 'nearest', behavior: 'smooth' })).catch(() => {}); await sleep(400); const bb = await loc.boundingBox(); if (!bb) return; await p.evaluate(([x, y]) => { const r = document.createElement('div'); r.className = '__rip'; r.style.left = x + 'px'; r.style.top = y + 'px'; document.getElementById('__tour').appendChild(r); setTimeout(() => r.remove(), 700); }, [bb.x + bb.width / 2, bb.y + bb.height / 2]); await sleep(200); await p.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2); };
    await p.goto(B); await p.waitForSelector('[name=email]'); await sleep(900);
    await p.fill('[name=email]', 'driver1'); await sleep(300); await p.fill('[name=password]', PW); await sleep(300);
    await touch(vis('button.primary')); await p.waitForSelector('a.app-card'); await settle(2200);
    await scroll(360, 1400); await top(600);
    await touch(vis('a.app-card[href="#/home"]')); await settle(2000);
    await scroll(420, 1600); await top(600);
    await touch(vis('a.hud-logo')); await settle(900); await touch(vis('a.app-card[href="#/tasks"]')); await settle(2400);
  });

  // ───────────────────────── Arabic, desktop ─────────────────────────
  if (want('ar')) await record('ar', DESK, { lang: 'ar' }, async (h) => {
    const { p, sleep, cap, capOff, card, cardOff, spot, glide, go, scroll, top, sweep, lean, openBeside, peekBtn, signIn, vis, tap, settle } = h;
    await p.goto(B); await p.waitForSelector('[name=email]'); await glide(80, 730, 2);
    await card('العربية', 'النظام نفسه بالعربية', 'من اليمين إلى اليسار، مع التاريخ الهجري.\nكل ما يظهر بيانات تجريبية (TEST).');
    await sleep(4200); await cardOff(); await sleep(500);
    await cap('تسجيل الدخول', 'صفحة الدخول بالعربية', 'كل شخص يختار لغته، ويحفظها النظام له.');
    await sleep(1000); await signIn('cfo', true);
    await cap('الافتتاحية', 'افتتاحية قصيرة عند كل دخول', 'ترتفع الستارة الحمراء وتظهر تطبيقاتك واحدًا تلو الآخر.');
    await sleep(2700);
    await cap('الرئيسية', 'تطبيقاتك في مكان واحد، ولكل تطبيق لونه', 'بطاقة لكل جزء من النظام مسموح لك، مع البحث والمفضلة والشاشات الأخيرة.');
    await spot('.lx-hero', 2200); await lean(vis('.lx-hero'), 300); await sleep(200);
    await cap('الرئيسية · العمق', 'البطاقة تميل نحو المؤشر', 'ترتفع الأيقونة عن البطاقة ويضيء حدّها بخط ذهبي.');
    for (const i of [0, 1, 2]) await lean(p.locator('a.app-card').nth(i), 260);
    await sleep(400);
    await go('#/requests', 600);
    await cap('التنقل', 'بلا قائمة جانبية في أي شاشة', 'شاشات كل تطبيق صف من التبويبات تحت الشريط العلوي، واسم التطبيق المفتوح بجانب الشعار.');
    await spot('#nav', 2300); await sleep(2600);
    await tap(vis('#main .seg a[href="#/requests?status="]'), 120); await settle(400);
    await cap('القوائم · العنصر بجانب قائمته', 'افتح الطلب دون أن تغادر القائمة', 'في الشاشة العريضة يُفتح الطلب بجانب القائمة، وتبقى القائمة كما هي.');
    await openBeside(ROW('requests'), 600); await sleep(2500);
    await cap('القوائم · العنصر بجانب قائمته', '‹ › للطلب التالي أو السابق', '⤢ لفتحه بملء الشاشة، و× أو Esc للرجوع إلى القائمة.');
    await peekBtn('next', 1100); await peekBtn('next', 1100); await spot('#peek .peek-bar', 2000); await sleep(1500);
    await p.keyboard.press('Escape'); await settle(400);
    await go('#/books', 800);
    await cap('لوحة الدفاتر', 'الرقم الأهم بالذهبي، والتنبيهات مضاءة بالأحمر', 'كل الأرقام محسوبة من الدفاتر نفسها.');
    await lean(p.locator('#main .tiles .tile').first(), 300); await lean(vis('#main .tile.hot'), 300); await sleep(400);
    await cap('لوحة الدفاتر', 'رسوم بيانية ترسم نفسها ثم تتفاعل معك', 'الدفاتر تُسجَّل وحدها من كل دفعة. مرّر المؤشر على أي شهر لترى أرقامه.');
    await p.locator('#bk-trend').first().evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'smooth' })).catch(() => {}); await sleep(900);
    { const bars = p.locator('#bk-trend .viz-hit').filter({ visible: true }); const c = await bars.count(); if (!c) h.mark('!! no chart');
      for (let i = Math.max(0, c - 4); i < c; i++) { const bb = await bars.nth(i).boundingBox(); if (bb) { await glide(bb.x + bb.width / 2, bb.y + bb.height * 0.6, 12); await sleep(650); } } }
    await go('#/pay-dashboard', 700);
    await cap('لوحة المدفوعات', 'كل ما هو مستحق في مكان واحد', 'المتأخر، وهذا الأسبوع، والأسبوع القادم — مع المجاميع.');
    await sleep(1500); await scroll(320, 1300); await top(300);
    await go('#/inbox', 500);
    await cap('الرسائل', 'تحدّث واطلب داخل النظام', 'للطلب مسؤول وتاريخ استحقاق، وتبقى كل خطوة في المحادثة.');
    await openBeside('#main a.ib-row, ' + ROW('inbox'), 600); await sleep(2000); await p.keyboard.press('Escape'); await settle(300);
    await cap('المساعدة', 'دليل خطوة بخطوة في كل شاشة', 'زر «أرني» يشير إلى الزر الصحيح على الشاشة.');
    await tap(vis('#help1')); await sleep(1400); await tap(vis('.help-show')); await sleep(2300);
    await tap(vis('.help-x')); await sleep(400);
    await go('#/panel', 500);
    await sweep('a.app-card', 3, 380); await sleep(1600);
    await capOff();
    await card('شكراً', 'SpicyMeal ERP', 'بالعربية والإنجليزية · على الكمبيوتر والجوال\nالمظهر الفاخر الجديد · بيانات تجريبية فقط');
    await sleep(4400);
  });

  console.log(errs.length ? 'PAGE ERRORS:\n' + errs.join('\n') : 'no page errors');
  await browser.close(); server.close(); process.exit(0);
})();
