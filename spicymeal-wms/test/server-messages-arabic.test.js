'use strict';
// Every message the server answers a person with (bad(...), notFound(...), conflict(...), AppError) has Arabic in public/i18n*.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PUB = path.join(__dirname, '..', 'public'), SRC = path.join(__dirname, '..', 'src');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
const ctx = vm.createContext({ localStorage: { getItem: () => 'ar' }, document: { documentElement: {}, addEventListener() {} }, window: {}, navigator: {} });
vm.runInContext(`${read('i18n.js').split('function translateNode(')[0]}\n${read('i18n-people.js').replace("'use strict';", '')}\n${read('i18n-audit.js').replace("'use strict';", '')}\n;globalThis.__tr = tr;`, ctx);
const tr = ctx.__tr;

// pieces of a sentence built from parts, or text no person ever reads
const SKIP = new Set([', reason: ']);

/** The literal messages: bad('…'), notFound('…'), conflict('…'), forbidden('…'), throw new AppError(4xx, '…') and the same with a template with no ${}. */
function messages(src) {
  const out = [];
  for (const m of src.matchAll(/\b(?:bad|notFound|conflict|forbidden|throw new (?:S\.)?AppError\(\s*\d+\s*,)\s*\(?\s*(['"])((?:\\.|(?!\1).)*)\1/g)) out.push(m[2].replace(/\\'/g, "'"));
  for (const m of src.matchAll(/throw new (?:S\.)?AppError\(\s*\d+\s*,\s*`([^`$]*)`/g)) out.push(m[1]);
  return out.filter((t) => /[A-Za-z]{3}/.test(t) && !SKIP.has(t));
}

test('arabic: every message the server answers with has Arabic', () => {
  const missing = [];
  for (const f of fs.readdirSync(SRC).filter((x) => x.endsWith('.js'))) {
    for (const t of messages(fs.readFileSync(path.join(SRC, f), 'utf8'))) if (!/[\u0600-\u06FF]/.test(tr(t))) missing.push(`${f}: ${t}`);
  }
  assert.deepEqual([...new Set(missing)], []);
});
