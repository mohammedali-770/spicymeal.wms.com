// Copies the website's list of screens per role (NAV in public/app.js) and its applications (APPS in
// public/launcher.js) into src/lib/apps.json, so the app's Applications screen always matches the website.
// Run after either list changes:  npm run gen:apps   (test/apps.test.ts fails while the copy is out of date)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const web = root + '../spicymeal-wms/public/';

// launcher wording the app shows as well
const EXTRA = ['Purchases', 'Production Plan', 'Production', 'Recipes', 'Yield Check', 'Drivers', 'Applications', 'Search applications and screens', '{n} screens', 'Screens', 'Nothing matches — try another word.', 'More', 'Other screens you can open.', 'Good morning', 'Good afternoon', 'Good evening'];

export function readWebsite() {
  const app = readFileSync(web + 'app.js', 'utf8');
  const launcher = readFileSync(web + 'launcher.js', 'utf8');
  const nav = /\nconst NAV = (\{[\s\S]*?\n\});\n/.exec(app)?.[1];
  const splices = app.split('\n').filter((l) => /^(for \(const r of Object\.keys\(NAV\)\) )?NAV(\[r\]|\.ADMIN)\.splice\(/.test(l));
  const apps = /\nconst APPS = (\[[\s\S]*?\n\]);\n/.exec(launcher)?.[1];
  if (!nav || !apps || splices.length !== 2) throw new Error('The website lists of screens were not found; update scripts/gen-apps.mjs');
  const NAV = new Function(`const NAV = ${nav};\n${splices.join('\n')}\nreturn NAV;`)();
  const APPS = new Function(`return ${apps};`)();
  // the Arabic of every name shown on the Applications screen, from the website's dictionary
  const dict = /\nconst AR = (\{[\s\S]*?\n\});\n/.exec(readFileSync(web + 'i18n.js', 'utf8'))?.[1];
  if (!dict) throw new Error('The website dictionary was not found; update scripts/gen-apps.mjs');
  const AR = new Function(`return ${dict};`)();
  const words = new Set([...EXTRA, ...Object.values(NAV).flat().map((n) => n[1]),
    ...APPS.flatMap((a) => [a.name, a.desc, ...(a.sections ?? []).map(([g]) => g)])]);
  const ar = Object.fromEntries([...words].filter((w) => AR[w]).sort().map((w) => [w, AR[w]]));
  return { nav: NAV, apps: APPS, ar };
}

// one screen per line, so a change on the website shows as a one-line change here
export const format = (x) => JSON.stringify(x, null, 1).replace(/\[\s+("[^"]*"),\s+("[^"]*"),\s+("[^"]*")\s+\]/g, '[$1, $2, $3]') + '\n';

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(root + 'src/lib/apps.json', format(readWebsite()));
  console.log('src/lib/apps.json written');
}
