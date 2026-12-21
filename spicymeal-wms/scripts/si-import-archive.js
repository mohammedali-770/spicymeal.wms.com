'use strict';
// Bring the LazyWait order archive (Sep 2023 – Nov 2026) into the shared orders store, once, on the server.
//   npm run si-import -- /path/to/spicymeal-intelligence/history/orders [--branches /path/to/data/branches.json] [--golden /path/to/golden_checks.json]
// Each monthly file is checked against MANIFEST.json (checksum, rows, totals, row hash) before anything is saved; running it
// again changes nothing (orders are keyed by their LazyWait reference). With --golden, the store is then checked against the
// control figures at the ERP's 04:00 cut-off, and the result shows on Sales Intelligence › Data quality.
// The archive folder holds staff names: keep it on the server, never in this repository. Customer names and phones are not in it.
const fs = require('node:fs');
const path = require('node:path');
const { openDb } = require('../src/db');
const A = require('../src/siarchive');
const G = require('../src/sigolden');
const SA = require('../src/sialerts');
const SIM = require('../src/simetrics');

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const dir = args.find((a, i) => !a.startsWith('--') && !['--branches', '--golden'].includes(args[i - 1]));
if (!dir || !fs.existsSync(path.join(dir, 'MANIFEST.json'))) { console.error('Give the archive folder (the one with MANIFEST.json).'); process.exit(1); }
const { db } = openDb(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'wms.db'));
const t0 = Date.now();
const r = A.importArchive(db, dir, { branchesJson: opt('--branches'), onFile: (p) => console.log(`  ${p.file}: ${p.rows} orders checked and saved`) });
console.log(`Archive: ${r.rows} orders from ${r.files} files in ${Math.round((Date.now() - t0) / 1000)} s.`);
const goldFile = opt('--golden');
if (goldFile) {
  const gold = JSON.parse(fs.readFileSync(goldFile, 'utf8'));
  const diffs = [...(r.rows === gold.archive.rows ? [] : [`rows ${r.rows} ≠ ${gold.archive.rows}`]),
    ...G.diff({ business_month_all_branches: gold.alt_cutoff_0400.business_month_all_branches }, G.compute(db, { alt0400: true }).alt_cutoff_0400)];
  SA.ensure(db);
  db.prepare('INSERT INTO si_checks (kind, at, ok, diffs, note) VALUES (?,?,?,?,?)').run('GOLDEN_0400', new Date().toISOString(), diffs.length ? 0 : 1, diffs.length, diffs.slice(0, 20).join('\n') || null);
  console.log(diffs.length ? `Control figures: ${diffs.length} differences:\n${diffs.slice(0, 20).join('\n')}` : 'Control figures at the 04:00 cut-off: all match.');
}
// the alerts for the last complete day, so the Alerts tab is not empty before the first night
const D = SIM.dataRange(db).last_complete_biz_date;
if (D) { const a = SA.run(db, D); console.log(`Alerts for ${D}: ${a.alerts}.`); }
db.close();
