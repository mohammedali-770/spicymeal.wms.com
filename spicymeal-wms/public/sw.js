/* SpicyMeal ERP — service worker. Its only job is to make the system installable as a phone app
   and to open instantly: the screens (not the data) are kept on the phone. Data always comes
   from the server — nothing under /api is ever stored here. (The menu screens keep their pictures and videos in
   their own store, menu-screen-media, which screen.js fills and empties; it is left alone here.) */
const CACHE = 'wms-shell-v144';
const SHELL = ['/', '/css/tokens.css', '/css/base.css', '/css/components.css', '/css/shell.css', '/css/screens.css', '/css/tables.css', '/css/motion.css', '/css/print.css', '/css/polish.css', '/i18n.js', '/i18n-people.js', '/i18n-audit.js', '/ui.js', '/xlsx.js', '/xlsxread.js', '/finance.js', '/history.js', '/maintenance.js', '/assets.js', '/admin.js', '/purchasing.js', '/shortages.js', '/quotes.js', '/directsales.js', '/companysales.js', '/supplierload.js', '/branchinvoices.js', '/setupload.js', '/branchstock.js', '/factory.js', '/pricecheck.js', '/owner.js', '/checklists.js', '/handbook.js', '/recurring.js', '/bank.js', '/payreports.js', '/ledger.js', '/bookkeeping.js', '/claims.js', '/lazywait.js', '/locate.js', '/cardmachines.js', '/apppayments.js', '/moneyin.js', '/drivertrack.js', '/salesintel.js', '/ai.js', '/sma.js', '/smamap.js', '/customers.js', '/instagram.js', '/complaints.js', '/ratings.js', '/social.js', '/apkinfo.js', '/menuscreens.js', '/menuslides.js', '/screen.html', '/screen.js', '/css/screen.css', '/cash.js', '/pos.js', '/tillwatch.js', '/reportmail.js', '/calls.js', '/stamps.js', '/tables.js', '/charts.js', '/staff.js', '/schedules.js', '/scan.js', '/comms.js', '/mail.js', '/help.js', '/hr.js', '/gov.js', '/esign.js', '/launcher.js', '/app.js', '/fx.js', '/logo.png', '/icon-192.png', '/words.png', '/words-bar.png', '/fonts/inter-latin-opsz.woff2', '/fonts/plex-arabic-400.woff2', '/fonts/plex-arabic-500.woff2', '/fonts/plex-arabic-600.woff2', '/fonts/plex-arabic-700.woff2'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'menu-screen-media').map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || /^\/(card|wallet)(\/|$)/.test(url.pathname)) return; // straight to the server; a customer's loyalty card is never kept here
  // Newest version first; the stored copy is only used when the server cannot be reached.
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {}); }
    return res;
  }).catch(() => caches.match(e.request).then((hit) => hit || (e.request.mode === 'navigate' ? caches.match('/') : Response.error()))));
});
