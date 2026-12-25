// Joins the help text parts and writes one file per role into public/help/<ROLE>.js,
// so each person only downloads the guides for their own screens. Reports shape problems.
const fs = require('fs'); const path = require('path');
const SP = __dirname; // the guide sources: one file per group of screens
const OUT = path.join(__dirname, '..', 'public', 'help');
const files = fs.readdirSync(SP).filter((f) => /^[a-z]-.*\.js$/.test(f)).sort();
const entries = [];
global.H = (p, r, e) => entries.push([p, r, e]);
for (const f of files) { const full = path.join(SP, f); delete require.cache[full]; require(full); }
let bad = 0;
for (const [p, r, e] of entries) {
  const why = [];
  if (!Array.isArray(e.title) || e.title.length !== 2) why.push('title');
  if (!Array.isArray(e.what) || e.what.length !== 2) why.push('what');
  (e.steps || []).forEach((s, i) => { if (!Array.isArray(s) || s.length < 2 || !s[0] || !s[1]) why.push('step' + i); });
  (e.tips || []).forEach((s, i) => { if (!Array.isArray(s) || s.length !== 2) why.push('tip' + i); });
  const all = [e.title, e.what, ...(e.steps || []), ...(e.tips || [])];
  if (all.some((x) => x[1] && !/[؀-ۿ]/.test(x[1]))) why.push('arabic-missing');
  if (why.length) { bad++; console.log('BAD', p, r, why.join(',')); }
}
// A "Show me" pointer to an #id that the screen's own code never draws is dropped (it could never show).
const PUB = path.join(__dirname, '..', 'public');
const srcOf = {}; for (const f of fs.readdirSync(PUB).filter((f) => f.endsWith('.js'))) { const t = fs.readFileSync(path.join(PUB, f), 'utf8'); for (const m of t.matchAll(/(?:async\s+)?function\s+(\w+)\s*\(/g)) srcOf[m[1]] ??= f; }
const app = fs.readFileSync(path.join(PUB, 'app.js'), 'utf8');
const grab = (re) => { const m = re.exec(app); return m ? m[1] : ''; };
const parse = (txt) => Object.fromEntries([...txt.matchAll(/'?([\w/:-]+)'?\s*:\s*([A-Z]\w+)/g)].map((m) => [m[1], m[2]]));
const RT = {}; for (const line of grab(/const ROUTES = \{([\s\S]*?)\n\};/).split('\n')) { const m = /^\s*(\w+): \{(.*)\},?\s*$/.exec(line); if (m) RT[m[1]] = parse(m[2]); }
const BOOKS = parse(grab(/const BOOK_ROUTES = \{([\s\S]*?)\};/)); // the books: accounts, the CFO and (read only) the administrator
RT.ACCOUNTANT = RT.CFO = { ...parse(grab(/const FIN_ROUTES = \{([\s\S]*?)\};/)), ...BOOKS };
RT.ADMIN = { ...RT.ADMIN, ...BOOKS };
const COMMS = { ...parse(grab(/const COMMS_ROUTES = \{(.*?)\};/)), teams: 'AdminTeams', whatsapp: 'AdminWhatsApp' };
RT.FACTORY = RT.WAREHOUSE_MANAGER;
const filesFor = (p, r) => { const fns = new Set(); for (const role of r === '*' ? Object.keys(RT) : r.split(/\s+/)) { const fn = (RT[role] || {})[p] || COMMS[p]; if (fn) fns.add(fn); } return [...fns].map((fn) => srcOf[fn]).filter(Boolean); };
let dropped = 0;
for (const [p, r, e] of entries) {
  const texts = [...new Set(filesFor(p, r))].map((f) => fs.readFileSync(path.join(PUB, f), 'utf8') + ['help.js', 'scan.js', 'ui.js', 'app.js'].map((h) => fs.readFileSync(path.join(PUB, h), 'utf8')).join('\n')); // screens use shared helpers from these
  for (const s of e.steps || []) {
    const m = /^#([\w-]+)$/.exec(s[2] || '');
    if (m && texts.length && !texts.some((t) => t.includes(`id="${m[1]}"`) || new RegExp(`\\(\\s*'${m[1]}'`).test(t) || t.includes(`'${m[1]}'`))) { console.log('dropped pointer', p, r, s[2]); s.length = 2; dropped++; }
  }
}
if (dropped) console.log(dropped, 'pointers dropped');
fs.mkdirSync(OUT, { recursive: true });
const ROLES = { BRANCH: ['BRANCH'], WAREHOUSE_MANAGER: ['WAREHOUSE_MANAGER', 'FACTORY'], ACCOUNTANT: ['ACCOUNTANT'], CFO: ['CFO'], DRIVER: ['DRIVER'], MAINT_SUPERVISOR: ['MAINT_SUPERVISOR'], TECHNICIAN: ['TECHNICIAN'], ADMIN: ['ADMIN'], CASH_COLLECTOR: ['CASH_COLLECTOR'], MARKETING: ['MARKETING'], GR_OFFICER: ['GR_OFFICER'], CALL_CENTER: ['CALL_CENTER'], HR_MANAGER: ['HR_MANAGER'], EMPLOYEE: ['EMPLOYEE'], GENERAL_MANAGER: ['ADMIN', 'CFO', 'GENERAL_MANAGER'] }; // the General Manager reads the administrator's and the CFO's screens
const J = (v) => JSON.stringify(v);
for (const [role, codes] of Object.entries(ROLES)) {
  const mine = entries.filter(([, r]) => r === '*' || r.split(/\s+/).some((c) => codes.includes(c)));
  const body = mine.map(([p, r, e]) => {
    const steps = (e.steps || []).map((s) => '    ' + J(s)).join(',\n');
    const tips = (e.tips || []).map((s) => '    ' + J(s)).join(',\n');
    return `H(${J(p)}, ${J(r)}, {\n  title: ${J(e.title)},\n  what: ${J(e.what)},\n  steps: [\n${steps}\n  ],\n  tips: [${tips ? '\n' + tips + '\n  ' : ''}],\n});`;
  }).join('\n');
  const head = `/* SpicyMeal ERP — how-to guides for the screens of this role (generated: do not edit by hand; English and Arabic).\n   H(screen, roles, { title, what, steps: [[English, Arabic, element to point at]], tips: [[English, Arabic]] }) */\n`;
  fs.writeFileSync(path.join(OUT, role + '.js'), head + body + '\n');
  console.log(role.padEnd(18), String(mine.length).padStart(3), 'guides', Math.round((head + body).length / 1024) + ' KB');
}

console.log(files.join(' '), '→', entries.length, 'entries', bad ? bad + ' with problems' : 'all well-formed');
