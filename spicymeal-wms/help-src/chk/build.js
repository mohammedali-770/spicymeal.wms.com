'use strict';
// Draws every picture in pictures.js to public/chk/<key>.png. Run by hand after a drawing changes, on a computer that has
// Playwright with Chromium: node help-src/chk/build.js. The pictures are kept in the repository; the server never runs this.
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const { KEYS, svg } = require('./pictures');
const PUB = path.join(__dirname, '../../public'), OUT = path.join(PUB, 'chk');
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const font = fs.readFileSync(path.join(PUB, 'fonts/inter-latin-opsz.woff2')).toString('base64');
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 960, height: 470 } });
  for (const k of KEYS) {
    await p.setContent(`<style>@font-face{font-family:"SM Inter";font-weight:100 900;src:url(data:font/woff2;base64,${font})}body{margin:0;background:#fff}svg{display:block}</style>${svg(k)}`);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(OUT, `${k}.png`) });
  }
  await b.close();
  console.log(`${KEYS.length} pictures drawn`);
})();
