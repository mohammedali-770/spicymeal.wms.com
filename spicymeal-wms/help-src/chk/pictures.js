'use strict';
// The pictures of the ready-made municipality checklists (public/chk/<key>.png): the right way on the right with a tick,
// the wrong way on the left with a cross, and no words, so one picture serves every language.
// Each scene is drawn on a 480 × 480 square. Build: see build.js beside this file.
const K = '#33291f', W = '#ffffff', ST = '#cfd8de', ST2 = '#aab6bf', RED = '#d7263d', GR = '#2f9e5b', GO = '#e0a526', BL = '#5aa9dd', SK = '#e9b58c', BR = '#a9713f', MT = '#d9545f', LF = '#6cb65a';
const S = `stroke="${K}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"`;
const r = (x, y, w, h, f = W, rx = 10, s = S) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}" ${s}/>`;
const c = (x, y, R, f = W, s = S) => `<circle cx="${x}" cy="${y}" r="${R}" fill="${f}" ${s}/>`;
const e = (x, y, a, b, f = W, s = S) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${f}" ${s}/>`;
const p = (d, f = 'none', s = S) => `<path d="${d}" fill="${f}" ${s}/>`;
const l = (d, col = K, w = 7) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const t = (x, y, s, size = 44, f = K) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="800" text-anchor="middle" fill="${f}" font-family="SM Inter, sans-serif">${s}</text>`;
const g = (x, y, s, k = 1, rot = 0) => `<g transform="translate(${x} ${y}) scale(${k}) rotate(${rot})">${s}</g>`;
const N = '';   // no outline

// ── parts used by several scenes ──
const temp = (x, y, s, ok) => r(x - 88, y - 38, 176, 76, '#1f2a30', 14) + t(x, y + 17, s, 48, ok ? '#7dffa8' : '#ff8d8d');
const drop = (x, y, k = 1, f = BL) => g(x, y, p('M0 -24C14 -4 18 4 18 12a18 18 0 0 1-36 0C-18 4-14-4 0-24Z', f), k);
const spark = (x, y, k = 1) => g(x, y, p('M0-26 7-7 26 0 7 7 0 26-7 7-26 0-7-7Z', '#ffe28a', `stroke="${GO}" stroke-width="4"`), k);
const stain = (x, y, k = 1, f = '#8a6a3c') => g(x, y, `<path d="M-40 4C-44-18-16-22-6-30 10-40 36-24 36-6 50 6 30 28 10 24-6 34-36 26-40 4Z" fill="${f}" opacity=".85"/><circle cx="50" cy="-22" r="7" fill="${f}"/><circle cx="-50" cy="26" r="6" fill="${f}"/>`, k);
const steam = (x, y) => [0, 40, 80].map((d) => l(`M${x + d} ${y}c-14-18 14-28 0-48`, '#9aa6ad', 7)).join('');
const flake = (x, y, k = 1) => g(x, y, [0, 60, 120].map((a) => `<g transform="rotate(${a})">${l('M0-30V30M-9-22 0-13 9-22M-9 22 0 13 9 22', '#3d8fc6', 6)}</g>`).join(''), k);
const chicken = (x, y, k = 1, f = '#d98c3f') => g(x, y, p('M-70 6C-70-40-20-62 26-48 66-36 78 4 56 34 30 66-24 64-50 44-64 34-70 22-70 6Z', f) + p('M58 20 98 44M94 34a12 12 0 1 1 6 20 12 12 0 1 1-16-8', W) + l('M-34-8c14-12 30-14 44-10', '#fff3', 7), k);
const steak = (x, y, k = 1) => g(x, y, p('M-66 0C-66-34-30-46 6-40 50-34 72-12 62 16 52 42 10 34-14 40-44 46-66 30-66 0Z', MT) + p('M-40-2C-30-18-6-20 4-10', 'none', 'stroke="#ffd9d6" stroke-width="7" stroke-linecap="round"') + c(28, 4, 10, '#ffe9e2'), k);
const carrot = (x, y, k = 1) => g(x, y, p('M-56 0C-40-22-10-22 10-18L62-4C66 0 66 4 62 6L10 20C-10 24-40 22-56 0Z', '#f08a34') + l('M-56 0-80-16M-56 0-86 2M-56 0-78 18', LF, 8), k);
const leaf = (x, y, k = 1) => g(x, y, p('M-50 10C-50-34 0-50 48-36 54 12 16 44-30 34-44 30-50 22-50 10Z', LF) + l('M-40 22 30-22', '#3f7f35', 5), k);
const knife = (x, y, col, rot = 0, k = 1) => g(x, y, p('M-84-12H20C24 6 0 16-30 16-60 16-80 6-84-12Z', '#e6ecef') + r(20, -14, 74, 24, col, 8), k, rot);
const bug = (x, y, k = 1, rot = 0) => g(x, y, l('M-34-14-56-28M-36 4-60 6M-30 20-50 36M34-14 56-28M36 4 60 6M30 20 50 36M-10-46-24-76M10-46 24-76', K, 6) + e(0, 4, 32, 46, '#8a4b22') + e(0, -40, 18, 14, '#6b3817') + l('M0-22V48', K, 5), k, rot);
const rat = (x, y, k = 1) => g(x, y, l('M60 24C100 30 104-6 130 4', '#b98', 8) + p('M-76 26C-70-10-30-40 16-38 56-36 74 0 66 30Z', '#8d8a86') + c(-24, -28, 15, '#b9a9a4') + c(-46, 4, 4, K, N) + c(-76, 24, 6, '#e88', N) + l('M-30 32v8M34 32v8', K, 7), k);
const box = (x, y, w, h, f = '#d9a566') => r(x, y, w, h, f, 6) + l(`M${x} ${y + h * 0.32}H${x + w}`) + r(x + w / 2 - 16, y, 32, h * 0.32, '#f0cf9b', 0);
const tub = (x, y, k = 1, food = '#f2c14e', lid = true) => g(x, y, p('M-62-22H62L50 46H-50Z', '#eef5f8') + p('M-54 0H54L47 40H-47Z', food, N) + (lid ? r(-70, -40, 140, 20, BL, 8) : p('M-54-22C-30-48-10-30 4-40 24-52 40-34 54-22Z', food)), k);
const doc = (x, y, k = 1, bad = false, icon = '') => g(x, y, p('M-70-96H40L74-62V96H-70Z', W) + p('M40-96V-62H74', '#e9e2d4') + icon + l('M-46 4H48M-46 28H48M-46 52H8', '#b9ad9c', 8) + (bad ? '' : c(44, 66, 24, GR) + l('M33 66 41 75 56 57', W, 8)), k);
const cal = (x, y, ok, k = 1) => g(x, y, r(-56, -50, 112, 104, W, 10) + p('M-56-22H56V-40a10 10 0 0 0-10-10H-46a10 10 0 0 0-10 10Z', ok ? GR : RED) + l('M-28-62v22M28-62v22') + (ok ? l('M-24 16-6 34 28-2', GR, 12) : l('M-22-2 22 38M22-2-22 38', RED, 12)), k);
const wall = (f = '#f4efe6', line = '#ddd3c2') => `<rect x="0" y="0" width="480" height="480" fill="${f}"/>` + [120, 240].map((y) => l(`M0 ${y}H480`, line, 4)).join('') + [80, 200, 320, 440].map((x) => l(`M${x} 0V360`, line, 4)).join('');
const floor = (y = 380, f = '#d9cfc0') => `<rect x="0" y="${y}" width="480" height="${480 - y}" fill="${f}"/>` + l(`M0 ${y}H480`);
const fridge = (inner, disp) => r(110, 50, 260, 370, ST, 18) + r(136, 130, 208, 262, '#eaf5fb', 8) + inner + l('M352 210v90', K, 10) + disp;
const tap = (x, y) => p(`M${x} ${y}v-60a44 44 0 0 1 88 0v14h-26v-14a18 18 0 0 0-36 0v60Z`, ST);
const sink = (x, y) => p(`M${x} ${y}H${x + 210}L${x + 184} ${y + 84}H${x + 26}Z`, W) + l(`M${x + 105} ${y + 84}V${y + 170}`, ST2, 16);
const hand = (x, y, k = 1, glove, rot = 0) => { const f = glove || SK; return g(x, y, p('M-52 120V26L-88-14C-100-30-78-48-64-34L-44-12V-86C-44-106-16-106-16-86V-20-104C-16-126 12-126 12-104V-20-94C12-114 40-114 40-94V-14-66C40-86 66-86 66-66V44C66 74 56 92 52 120Z', f) + l('M-16-20v-8M12-20v-8M40-14v-8', K, 6), k, rot); };
const person = (o) => {   // a worker from the waist up
  const head = c(240, 150, 66, SK) + (o.cap ? p('M170 138C166 70 206 52 240 52S314 70 310 138C270 118 210 118 170 138Z', W) + l('M170 138C210 118 270 118 310 138', K, 9) : p('M172 150C150 60 200 38 246 44 300 40 332 90 308 156 300 116 280 104 250 104 210 106 184 112 172 150Z', '#4a3527'));
  const face = c(216, 152, 6, K, N) + c(264, 152, 6, K, N) + (o.mask ? p('M196 168C220 160 260 160 284 168V192C270 214 210 214 196 192Z', '#a9d6ee') + l('M196 172 176 158M284 172 304 158', K, 5) : l('M222 188c12 8 24 8 36 0', K, 6));
  const body = p('M96 420C96 300 140 236 200 226H280C340 236 384 300 384 420Z', o.shirt || W) + l('M150 330V420M330 330V420') + p('M190 240H290L304 420H176Z', o.apron || '#c8102e');
  return body + head + face + (o.extra || '');
};
const gloves = (f) => e(128, 414, 34, 30, f) + e(352, 414, 34, 30, f);
const qr = (x, y, s) => { const u = s / 9; const eye = (a, b) => r(x + a * u, y + b * u, 3 * u, 3 * u, K, 2, N) + r(x + (a + 0.7) * u, y + (b + 0.7) * u, 1.6 * u, 1.6 * u, W, 0, N); let o = r(x - 14, y - 14, s + 28, s + 28, W, 12) + eye(0, 0) + eye(6, 0) + eye(0, 6);
  for (const [a, b] of [[4, 0], [4, 2], [3, 3], [5, 3], [7, 4], [0, 4], [2, 4], [4, 5], [6, 5], [8, 6], [4, 7], [6, 7], [7, 8], [5, 8], [8, 3]]) o += r(x + a * u, y + b * u, u, u, K, 0, N); return o; };
const hood = (f) => p('M150 40H330V130L420 230H60L150 130Z', f) + r(60, 230, 360, 34, ST2, 4);
const stove = () => r(90, 360, 300, 90, ST, 8) + c(150, 408, 14, K) + c(240, 408, 14, K) + c(330, 408, 14, K) + l('M110 360v-14h100v14M270 360v-14h100v14');
const bin = (x, y, open, k = 1) => g(x, y, p('M-54-60H54L44 74H-44Z', '#7b8a92') + (open ? '' : r(-64, -82, 128, 24, '#5e6c74', 8)) + r(-20, 74, 40, 14, K, 4), k);
const trash = (x, y, k = 1) => g(x, y, p('M-44 34C-56-6-30-30-10-36L-16-54H16L10-36C30-30 56-6 44 34Z', '#4b5358'), k);
const probe = (x, y, s, ok) => l(`M${x} ${y}V${y - 110}`, ST2, 12) + temp(x, y - 140, s, ok);

const good = {}, bad = {};
// ── before opening ──
const badge = (ok) => r(90, 110, 300, 230, W, 18) + p('M90 160V128a18 18 0 0 1 18-18H372a18 18 0 0 1 18 18V160Z', ok ? GR : ST2) + c(166, 222, 32, SK) + p('M116 306C116 270 140 262 166 262S216 270 216 306Z', '#c8102e') + l('M246 206H356M246 236H356M246 266H316', '#b9ad9c', 9);
good['health-card'] = badge(true) + g(346, 330, c(0, 0, 44, GR) + l('M-20 0-6 15 22-16', W, 12)); bad['health-card'] = badge(false) + cal(340, 326, false, 0.95);
good.uniform = person({ cap: true, mask: true }) + gloves('#8fd0f0'); bad.uniform = person({ shirt: '#e8dfc8', apron: '#cdbb97' }) + stain(230, 330, 1.1) + stain(280, 390, 0.6) + gloves(SK);
good.hands = hand(240, 250, 1.35) + spark(120, 110) + spark(380, 120, 0.8);
bad.hands = hand(240, 250, 1.35) + r(168, 370, 150, 36, '#6b4a2f', 6) + c(243, 388, 34, '#fff6d8') + l('M243 388v-18M243 388h12', K, 6) + r(182, 178, 42, 16, GO, 6) + [[202, 116], [240, 92], [278, 106], [313, 144]].map(([x, y]) => p(`M${x - 14} ${y + 10}C${x - 12} ${y - 34} ${x + 12} ${y - 34} ${x + 14} ${y + 10}Z`, '#f7dccb', `stroke="${K}" stroke-width="5"`)).join('') + p('M270 280 306 306', 'none', `stroke="${RED}" stroke-width="16" stroke-linecap="round"`);
const shelfFood = tub(190, 200, 0.62) + tub(290, 200, 0.62, '#9ccf7a') + l('M136 232H344') + tub(190, 288, 0.62, '#f08a34') + tub(290, 288, 0.62) + l('M136 320H344') + leaf(240, 356, 0.6);
good['fridge-temp'] = fridge(shelfFood, temp(240, 92, '3°C', true)); bad['fridge-temp'] = fridge(shelfFood, temp(240, 92, '9°C', false));
good['freezer-temp'] = fridge(flake(190, 190) + flake(290, 200, 0.8) + box(160, 270, 160, 100, '#bfe0f3') + flake(240, 338, 0.6), temp(240, 92, '−18°C', true));
bad['freezer-temp'] = fridge(box(160, 230, 160, 100, '#bfe0f3') + drop(190, 356) + drop(240, 366, 0.8) + drop(292, 354), temp(240, 92, '−6°C', false)) + `<ellipse cx="240" cy="440" rx="150" ry="16" fill="${BL}" opacity=".7"/>`;
const counter = r(60, 260, 360, 34, ST, 6) + r(80, 294, 320, 100, '#e8edf0', 4) + l('M240 294V394');
good.kitchen = wall() + floor(394) + counter + spark(120, 90, 1.2) + spark(350, 150) + spark(250, 220, 0.8); bad.kitchen = wall('#ece1cd') + floor(394) + counter + l('M200 0 226 60 196 96 240 150 216 200', K, 6) + l('M226 60 262 84M240 150 284 160', K, 5) + stain(360, 110, 1) + stain(140, 262, 0.8, '#7b5a2c') + stain(300, 440, 1);
good.pests = r(110, 90, 260, 130, '#3f4a50', 14) + r(134, 116, 212, 78, '#1d2467', 6) + [150, 176].map((y) => l(`M150 ${y - 14}H330`, '#9f8cff', 12)).join('') + l('M170 90V40M310 90V40') + g(240, 340, c(0, 0, 66, W) + bug(0, 6, 0.62) + l('M-46-46 46 46', RED, 14) + c(0, 0, 66, 'none', `stroke="${RED}" stroke-width="14"`));
bad.pests = floor(330) + bug(150, 150, 1.05, 30) + bug(330, 120, 0.7, -40) + rat(230, 360, 1.25) + [[90, 270], [110, 286], [370, 260]].map(([x, y]) => e(x, y, 7, 4, K, N)).join('');
const pipe = r(200, 40, 60, 130, ST2, 4) + r(186, 160, 88, 34, ST, 8) + p('M200 194V250a60 60 0 0 0 60 60H400V250H262V194Z', ST2);
good.leaks = floor() + pipe + g(120, 270, c(0, 0, 40, GO) + p('M0-22C12-6 16 0 16 8A16 16 0 0 1-16 8C-16 0-12-6 0-22Z', '#f26a2e') + l('M-52 62 52 62', K, 12)) + spark(350, 160); bad.leaks = floor() + pipe + drop(178, 226) + drop(292, 338, 1.2) + drop(330, 350, 0.8) + `<path d="M150 420C170 388 400 388 420 420 400 452 170 452 150 420Z" fill="${BL}"/>` + g(100, 200, l('M0 0c-20-24 20-36 0-60M34 0c-20-24 20-36 0-60M-34 0c-20-24 20-36 0-60', '#c9b22c', 9));
const rack = l('M80 60V430M400 60V430M80 200H400M80 380H400', ST2, 14);
good.storage = rack + tub(170, 154, 1) + tub(312, 154, 1, '#9ccf7a') + r(120, 330, 240, 40, '#f7f2ea', 6) + steak(190, 310, 0.8) + chicken(300, 306, 0.6, '#f3c6b0') + r(108, 280, 264, 90, '#cfe8f588', 10);
bad.storage = rack + steak(180, 160, 0.95) + chicken(312, 154, 0.7, '#f3c6b0') + drop(180, 232, 0.8, MT) + drop(300, 240, 0.8, MT) + tub(200, 330, 1, '#9ccf7a', false) + floor(420) + leaf(330, 440, 0.8);
const label = (ok) => r(150, 236, 180, 100, W, 6) + (ok ? l('M170 262H310M170 286H270', '#b9ad9c', 8) + t(240, 326, '30/12', 30, GR) : '');
good.dates = tub(240, 250, 2.3, '#f2c14e') + label(true) + cal(380, 130, true, 0.8); bad.dates = tub(240, 250, 2.3, '#b3a37a') + t(240, 330, '?', 100, RED) + cal(380, 130, false, 0.8);
const soap = r(300, 90, 60, 100, '#f7b7c3', 10) + r(318, 66, 24, 24, K, 4) + drop(330, 218, 0.7, '#f7b7c3'), towels = r(60, 80, 110, 90, ST, 8) + p('M80 170H150V214L132 204 114 214 96 204 80 214Z', W);
good.handwash = towels + soap + tap(180, 250) + l('M255 208V250', '#e86b5f', 14) + sink(110, 250) + bin(400, 370, false, 0.8) + p('M330 446h34', 'none', `stroke="${GR}" stroke-width="12" stroke-linecap="round"`); bad.handwash = r(60, 80, 110, 90, ST, 8) + r(300, 90, 60, 100, '#f4f1ec', 10) + l('M312 120 348 160M348 120 312 160', RED, 8) + l('M84 104 146 148M146 104 84 148', RED, 8) + tap(180, 250) + sink(110, 250) + stain(214, 290, 0.8) + trash(400, 410, 0.9);
const glass = (x) => r(60, 60, 360, 340, x, 8) + l('M240 60V400') + r(220, 210, 14, 60, GO, 6);
good.qr = glass('#dff0f7') + qr(280, 120, 110); bad.qr = glass('#dff0f7') + [[80, 80, '#ffd24d', -6], [150, 150, '#f28ca0', 8], [90, 240, '#9ad28c', 5], [270, 90, '#8fc3ee', 7], [330, 180, '#ffd24d', -9], [260, 260, '#d8a1e8', -5], [330, 310, '#f28ca0', 6], [140, 320, '#ffb36b', -8]].map(([x, y, f, a]) => g(x, y, r(0, 0, 74, 60, f, 4) + l('M14 20H60M14 38H46', K, 6), 1, a)).join('');
const board = r(60, 60, 360, 320, '#3b2a22', 14) + r(82, 82, 316, 276, '#fff8ea', 6);
good['menu-info'] = board + [130, 216, 302].map((y, i) => [chicken(136, y, 0.4), steak(136, y, 0.5), leaf(136, y, 0.6)][i] + l(`M190 ${y - 12}H262`, '#b9ad9c', 9) + t(330, y - 2, ['18', '24', '9'][i], 32, RED) + t(232, y + 28, ['520 kcal', '640 kcal', '90 kcal'][i], 22, GR)).join('') + l('M100 172H380M100 258H380', '#e2d6bd', 5);
bad['menu-info'] = board + [130, 216, 302].map((y, i) => [chicken(136, y, 0.4), steak(136, y, 0.5), leaf(136, y, 0.6)][i] + l(`M190 ${y}H262`, '#b9ad9c', 9) + t(330, y + 14, '?', 44, RED)).join('') + l('M100 172H380M100 258H380', '#e2d6bd', 5);
const terminal = (scr) => g(210, 250, r(-80, -150, 160, 300, '#46535b', 22) + r(-58, -124, 116, 90, scr, 8) + [0, 1, 2, 3].map((a) => [0, 1, 2].map((b) => r(-54 + b * 40, -14 + a * 36, 28, 24, '#e8edf0', 5, N)).join('')).join(''));
const card = (x, y, a) => g(x, y, r(-70, -44, 140, 88, '#2d6cdf', 12) + r(-52, -18, 32, 26, GO, 4) + l('M-52 26H20', W, 7), 1, a);
good.pay = terminal('#c9f5d6') + l('M186 170 204 188 238 150', GR, 12) + card(376, 190, -14) + l('M306 168c10 14 10 32 0 46M286 176c6 10 6 20 0 30', GR, 8); bad.pay = terminal('#d6d6d6') + l('M188 148 232 192M232 148 188 192', RED, 12) + g(376, 210, r(-76, -44, 152, 88, '#9ccf9a', 8) + c(0, 0, 24, '#d5efd2') + t(0, 14, '﷼', 34), 1, -10);
// ── during work ──
good.cooked = chicken(230, 330, 2) + probe(230, 310, '75°C', true) + steam(330, 200); bad.cooked = chicken(230, 330, 2, '#f2b9a4') + probe(230, 310, '58°C', false) + stain(210, 360, 0.7, '#c74a55');
const tray = (f) => p('M70 300H410L380 390H100Z', ST) + p('M90 300C120 250 180 262 210 256 260 240 330 250 390 300Z', f) + l('M130 420c-10-14 10-20 0-30', GO, 1);
good['hot-hold'] = tray('#e0a03e') + steam(150, 236) + steam(280, 236) + r(120, 400, 240, 26, '#f26a2e', 10) + temp(240, 110, '65°C', true); bad['hot-hold'] = tray('#c9b184') + r(120, 400, 240, 26, '#8b949a', 10) + temp(240, 110, '42°C', false);
const truck = (cold) => r(40, 150, 270, 190, cold ? '#e4f2fa' : '#efe6d6', 10) + p('M310 210H380L430 270V340H310Z', '#c8102e') + p('M330 230H372L402 270H330Z', '#dff0f7') + c(120, 350, 36, '#4b5358') + c(360, 350, 36, '#4b5358') + c(120, 350, 12, ST) + c(360, 350, 12, ST);
good['chilled-in'] = truck(true) + tub(176, 270, 1, '#9ccf7a') + temp(176, 90, '3°C', true); bad['chilled-in'] = truck(false) + tub(176, 270, 1, '#b3a37a', false) + temp(176, 90, '11°C', false);
good['frozen-in'] = truck(true) + flake(110, 246, 1.1) + flake(176, 246, 1.1) + flake(242, 246, 1.1) + temp(176, 90, '−18°C', true); bad['frozen-in'] = truck(false) + box(110, 200, 130, 90, '#bfe0f3') + drop(130, 318, 0.8) + drop(176, 322) + drop(222, 316, 0.8) + temp(176, 90, '−5°C', false);
good.thaw = fridge(r(156, 240, 168, 20, W, 4) + steak(240, 220, 0.9) + drop(240, 290, 0.6) + l('M136 330H344') + tub(240, 372, 0.5), temp(240, 92, '4°C', true)); bad.thaw = floor(300, '#e2d3bb') + steak(230, 270, 1.5) + drop(150, 356) + drop(230, 366) + c(380, 100, 46, '#ffd24d') + [0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<g transform="translate(380 100) rotate(${a})">${l('M62 0H82', GO, 9)}</g>`).join('') + g(130, 110, c(0, 0, 54, W) + l('M0 0V-32M0 0H24', K, 8));
good['wash-hands'] = tap(130, 190) + l('M205 150V250', BL, 20) + hand(190, 330, 0.85, null, 60) + hand(270, 330, 0.85, null, -60) + [[150, 270], [230, 262], [310, 272], [190, 240], [276, 240]].map(([x, y], i) => c(x, y, 14 + (i % 3) * 5, '#ffffffdd', `stroke="${BL}" stroke-width="5"`)).join('') + r(350, 90, 60, 100, '#f7b7c3', 10) + r(368, 66, 24, 24, K, 4);
bad['wash-hands'] = steak(130, 370, 1.1) + hand(240, 210, 1.15, '#8fd0f0', 0) + stain(236, 180, 0.9, '#c74a55') + stain(262, 262, 0.6, '#c74a55') + p('M330 400C330 340 440 340 440 400Z', '#d98c3f') + r(326, 400, 118, 24, '#e9b878', 8) + l('M196 380H300M282 364 302 380 282 396', RED, 10);
const cut = (x, y, f) => r(x, y, 320, 130, f, 16) + c(x + 292, y + 26, 9, W);
good.boards = cut(80, 70, '#f3a3a3') + steak(180, 136, 0.9) + knife(300, 150, RED, 0, 0.75) + cut(80, 260, '#b6dfa6') + carrot(180, 326, 0.8) + knife(300, 340, GR, 0, 0.75); bad.boards = cut(80, 150, '#e7cfa3') + steak(170, 206, 0.95) + carrot(310, 190, 0.8) + leaf(280, 246, 0.6) + knife(240, 340, K, 0, 1.2) + stain(210, 336, 0.5, '#c74a55');
const table = e(170, 230, 130, 30, '#d9a566') + l('M170 260V400M110 400H230', K, 14);
good.dining = floor(410) + table + spark(120, 180) + spark(220, 170, 0.8) + bin(370, 310, false, 1.15); bad.dining = floor(410) + table + stain(170, 226, 0.7) + r(110, 180, 34, 44, '#f28ca0', 4) + p('M196 214 236 190 246 220Z', '#ffd24d') + bin(360, 320, true, 1.05) + trash(350, 240, 0.8) + trash(400, 420, 0.8) + trash(290, 430, 0.6);
// ── weekly cleaning ──
const filt = (f, m) => [0, 1, 2].map((i) => r(90 + i * 104, 150, 92, 72, f, 6) + [0, 1, 2].map((k) => l(`M${104 + i * 104} ${168 + k * 18}h64`, m, 5)).join('')).join('');
good.hood = hood(ST) + filt('#eef3f5', ST2) + stove() + spark(110, 90) + spark(370, 90, 0.8); bad.hood = hood('#c9b48a') + filt('#a98a4a', '#6d5422') + stove() + [[130, 290], [220, 300], [310, 286], [370, 306]].map(([x, y]) => drop(x, y, 0.9, GO)).join('');
const acu = (f, d) => r(60, 90, 360, 130, W, 18) + r(84, 170, 312, 30, f, 6) + l('M104 185H376', d, 6) + l('M84 120H300', '#e4ddd2', 7);
const net = (f, d) => r(140, 300, 200, 130, f, 8) + [0, 1, 2, 3].map((i) => l(`M${180 + i * 40} 300V430`, d, 4)).join('') + l('M140 344H340M140 388H340', d, 4);
good.ac = acu('#dff0f7', BL) + l('M130 240c-10 16 10 26 0 42M240 240c-10 16 10 26 0 42M350 240c-10 16 10 26 0 42', BL, 8) + net('#f3fafd', '#b9d6e4') + spark(380, 330); bad.ac = acu('#8f8573', K) + net('#a79a82', '#6e624c') + stain(200, 340, 0.8, '#6e624c') + stain(290, 390, 0.8, '#6e624c') + [[120, 250], [200, 260], [300, 246], [360, 264]].map(([x, y]) => c(x, y, 6, '#8f8573', N)).join('');
const cube = (x, y, a, f = '#d3eefb') => g(x, y, r(-26, -26, 52, 52, f, 8) + l('M-12-8V-12H-4', W, 6), 1, a);
const ice = (f, cf) => r(90, 60, 300, 360, ST, 18) + r(116, 180, 248, 210, f, 8) + [[160, 350, 8], [220, 356, -10], [280, 350, 14], [330, 358, -6], [190, 300, 20], [250, 300, -14], [306, 302, 6]].map(([x, y, a]) => cube(x, y, a, cf)).join('') + r(140, 90, 200, 54, '#46535b', 10);
good.ice = ice('#f3fafd') + spark(170, 220) + spark(320, 230, 0.8); bad.ice = ice('#cdbf9a', '#d9d3b4') + stain(160, 220, 0.8, '#4f5d33') + stain(310, 226, 0.7, '#4f5d33') + stain(240, 260, 0.5, '#c27a7a');
const open = (seal, inner) => r(60, 60, 210, 360, ST, 14) + r(84, 86, 162, 308, inner, 6) + l('M84 190H246M84 290H246') + p('M270 60 420 100V440L270 420Z', '#e8edf0') + p('M288 92 402 122V408L288 392Z', 'none', `stroke="${seal}" stroke-width="16" stroke-linejoin="round"`);
good.seals = open('#46535b', '#f3fafd') + spark(130, 140) + spark(200, 240, 0.8) + spark(130, 340, 0.8); bad.seals = open('#46535b', '#d8cba8') + l('M396 190c30 20-16 40 14 66s-14 40 10 60', W, 22) + l('M396 190c36 16-8 40 22 62s-12 44 16 66', '#46535b', 12) + stain(150, 150, 0.7) + stain(180, 250, 0.6, '#4f5d33') + stain(150, 350, 0.7);
const oven = r(130, 90, 230, 250, ST, 12) + r(158, 180, 174, 110, '#46535b', 8) + c(180, 134, 12, K) + c(230, 134, 12, K) + l('M160 340v44M330 340v44', K, 14);
good.behind = wall() + floor(384) + oven + spark(80, 330) + spark(420, 330) + spark(246, 420, 0.8); bad.behind = wall('#ece1cd') + floor(384) + oven + stain(90, 400, 0.8) + stain(246, 420, 1) + stain(410, 400, 0.8) + bug(410, 330, 0.45, 20) + stain(420, 220, 0.8, '#a98a4a');
const shop = (sign, lit) => floor(410, '#cfc6b8') + r(60, 160, 360, 250, '#f4efe6', 6) + r(90, 210, 170, 160, '#dff0f7', 4) + r(290, 210, 100, 200, '#8c5a38', 4) + r(50, 70, 380, 84, sign, 10) + p('M160 112c20-30 40-20 50 0s30 28 50 0 30-24 50 4', 'none', `stroke="${W}" stroke-width="12" stroke-linecap="round"`) + [110, 240, 370].map((x, i) => l(`M${x} 70V44`) + c(x, 36, 13, lit[i] ? '#ffe28a' : '#7d7d7d')).join('');
good.front = shop('#c8102e', [1, 1, 1]) + spark(130, 260) + spark(220, 320, 0.8); bad.front = shop('#a5656f', [1, 0, 0]) + l('M300 70 280 100 312 120 292 154', K, 6) + stain(170, 290, 1) + l('M120 220 160 260 140 290', K, 5) + stain(340, 380, 0.6);
const walk = r(-10, 60, 500, 200, '#f4efe6', 0) + r(80, 100, 120, 160, '#8c5a38', 4) + r(250, 100, 170, 110, '#dff0f7', 4) + `<rect x="0" y="260" width="480" height="140" fill="#d9d2c6"/>` + l('M0 260H480M0 330H480M0 400H480') + l('M100 260 80 330M220 260 210 330M340 260 350 330M160 330 144 400M290 330 294 400M420 330 436 400', '#a59c8d', 5) + `<rect x="0" y="404" width="480" height="76" fill="#6c7277"/>`;
good.pavement = walk + spark(150, 300) + spark(330, 360); bad.pavement = walk + box(250, 236, 110, 100) + box(270, 150, 90, 84) + trash(410, 330, 1) + bin(60, 300, true, 0.7) + stain(180, 366, 0.9);
// ── the branch file ──
const pad = (s) => g(0, 0, s);
good.licences = doc(160, 230, 1.15, false, r(-46, -70, 64, 46, '#cfe6d6', 4)) + doc(334, 250, 1.15, false, p('M-14-24C-34-40-20-66-14-76-4-60 10-52 6-34 4-26-4-22-14-24Z', '#f26a2e')); bad.licences = doc(160, 230, 1.15, true, r(-46, -70, 64, 46, '#e2ddd3', 4)) + doc(334, 250, 1.15, true, p('M-14-24C-34-40-20-66-14-76-4-60 10-52 6-34 4-26-4-22-14-24Z', ST2)) + cal(240, 370, false, 1.05);
const mini = (inner) => g(-14, -48, inner, 0.42);
good['pest-file'] = doc(180, 240, 1.5, false, mini(bug(0, 0))) + cal(376, 170, true, 1); bad['pest-file'] = doc(180, 240, 1.5, true, mini(bug(0, 0))) + cal(376, 170, false, 1) + bug(380, 340, 0.8, 30);
const oil = (f = '#d9a22e') => r(-50, -60, 100, 130, f, 12) + r(-20, -86, 40, 26, K, 4) + drop(0, 6, 1.2, '#7a4e16');
good['oil-file'] = g(120, 280, oil(), 1.25) + doc(326, 240, 1.35, false); bad['oil-file'] = g(150, 230, oil(), 1.2, 60) + `<path d="M190 300C220 270 330 300 350 360 330 420 180 420 150 370 160 330 170 316 190 300Z" fill="#7a4e16"/>` + r(280, 360, 130, 50, ST2, 8) + l('M300 376v18M328 376v18M356 376v18M384 376v18');
const tank = (f) => r(70, 130, 220, 250, '#e9eef1', 30) + `<path d="M74 240H286V350a26 26 0 0 1-26 26H100a26 26 0 0 1-26-26Z" fill="${f}"/>` + r(140, 96, 80, 34, ST2, 8) + r(70, 130, 220, 250, 'none', 30);
good['tank-file'] = tank('#a8daf5') + spark(130, 200) + doc(366, 270, 1.05, false); bad['tank-file'] = tank('#8c9a5b') + stain(150, 300, 0.8, '#4f5d33') + stain(230, 340, 0.6, '#4f5d33') + g(366, 270, p('M-70-96H40L74-62V96H-70Z', 'none', `stroke="${ST2}" stroke-width="7" stroke-dasharray="16 14"`) + t(0, 40, '?', 100, RED), 1.05);
const ext = r(-42, -80, 84, 190, RED, 30) + r(-20, -112, 40, 34, K, 6) + l('M20-100H56C76-100 76-60 70-20', K, 10) + r(-30, -20, 60, 56, W, 4) + p('M0-12C12 4 16 10 16 18A16 16 0 0 1-16 18C-16 10-12 4 0-12Z', '#f26a2e');
const aid = r(-70, -50, 140, 110, W, 12) + l('M-24-50v-20h48v20') + p('M-14-28H14V-10H32V18H14V36H-14V18H-32V-10H-14Z', RED);
good.safety = g(140, 250, ext, 1.2) + g(330, 180, aid, 1.05) + cal(330, 350, true, 0.9); bad.safety = g(150, 220, ext, 1.1) + box(60, 270, 130, 120) + box(150, 300, 130, 100) + g(360, 180, r(-70, -50, 140, 110, '#efe9df', 12) + l('M-24-50v-20h48v20') + t(0, 32, '0', 70, RED), 1) + cal(364, 350, false, 0.8);
const cup = p('M150 210H330L310 420H170Z', '#e4f4fc') + `<path d="M158 260H322L308 412H172Z" fill="#a8daf5"/>` + cube(200, 300, 10) + cube(270, 290, -14) + cube(236, 356, 24) + p('M150 210H330L310 420H170Z', 'none');
good['probe-test'] = cup + probe(240, 330, '0°C', true); bad['probe-test'] = cup + probe(240, 330, '5°C', false);
const cam = (f) => l('M80 60V200M80 130H150', ST2, 20) + g(230, 140, r(-90, -50, 190, 100, f, 20) + c(80, 0, 34, '#1f2a30') + c(80, 0, 14, BL), 1, 14);
const screen = (s) => r(130, 270, 230, 140, '#46535b', 10) + r(146, 286, 198, 108, s, 4) + l('M200 440H290', K, 12);
good.cameras = cam(W) + c(170, 116, 8, RED, N) + screen('#dff0f7') + c(200, 330, 14, SK) + p('M176 380C176 350 224 350 224 380Z', '#c8102e') + c(320, 306, 9, RED, N); bad.cameras = cam('#d5cfc6') + l('M60 230c30 20-10 40 20 60', K, 8) + screen('#1f2a30') + l('M216 316 274 366M274 316 216 366', RED, 12);
void pad;

const mark = (ok) => g(58, 58, c(0, 0, 40, ok ? GR : RED, `stroke="${W}" stroke-width="7"`) + (ok ? l('M-17 2-5 15 19-13', W, 11) : l('M-14-14 14 14M14-14-14 14', W, 11)));
const panel = (x, art, ok, id) => `<g transform="translate(${x} 0)"><clipPath id="${id}"><rect width="470" height="470" rx="22"/></clipPath><g clip-path="url(#${id})"><rect width="480" height="480" fill="${ok ? '#eaf6ee' : '#fdeeee'}"/><g transform="translate(24 30) scale(.88)">${art}</g></g>
  <rect x="4" y="4" width="462" height="462" rx="20" fill="none" stroke="${ok ? GR : RED}" stroke-width="8"/>${mark(ok)}</g>`;
const svg = (key) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 470" width="960" height="470">${panel(0, bad[key], false, 'a')}${panel(490, good[key], true, 'b')}</svg>`;
module.exports = { KEYS: Object.keys(good), svg };
