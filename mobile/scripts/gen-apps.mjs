// Copies the website's list of screens per role (NAV in public/app.js) and its applications (APPS in
// public/launcher.js) into src/lib/apps.json, so the app's Applications screen always matches the website.
// Run after either list changes:  npm run gen:apps   (test/apps.test.ts fails while the copy is out of date)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const web = root + '../spicymeal-wms/public/';

// launcher wording the app shows as well
const EXTRA = ['Purchases', 'Production Plan', 'Production', 'Recipes', 'Yield Check', 'Drivers', 'Applications', 'Search applications and screens', '{n} screens', 'Screens', 'Nothing matches — try another word.', 'More', 'Other screens you can open.', 'Good morning', 'Good afternoon', 'Good evening'];

// The website's hrNav() (hr.js): the HR screens depend on the person, not only the role. The test runs it
// beside the app's copy in apps-core.ts to check they agree.
export function websiteHrNav() {
  const hr = readFileSync(web + 'hr.js', 'utf8');
  const fn = /\n(function hrNav\(me\) \{[\s\S]*?\n\})\n/.exec(hr)?.[1];
  if (!fn) throw new Error('hrNav was not found in hr.js; update scripts/gen-apps.mjs');
  return new Function(`${fn}\nreturn hrNav;`)();
}

// The website's grNav() (gov.js): the Government Relations screens, by role.
export function websiteGrNav() {
  const gov = readFileSync(web + 'gov.js', 'utf8');
  const fn = /\n(function grNav\(me\) \{[\s\S]*?\n\})\n/.exec(gov)?.[1];
  if (!fn) throw new Error('grNav was not found in gov.js; update scripts/gen-apps.mjs');
  return new Function(`${fn}\nreturn grNav;`)();
}

export function readWebsite() {
  const app = readFileSync(web + 'app.js', 'utf8');
  const launcher = readFileSync(web + 'launcher.js', 'utf8');
  const nav = /\nconst NAV = (\{[\s\S]*?\n\});\n/.exec(app)?.[1];
  // entries added to the lists further down: one line each, or a line inside a loop over some roles
  const splices = [...app.matchAll(/^(for \(const r of [^\n]*?\) )(?:\{\n(?: {2}[^\n]*\n)*? {2}(NAV\[r\]\.splice\([^\n]*)\n\}|(NAV\[r\]\.splice\([^\n]*))|^NAV\.ADMIN\.splice\([^\n]*/gm)]
    .map((m) => (m[1] ? m[1] + (m[2] ?? m[3]) : m[0]));
  const apps = /\nconst APPS = (\[[\s\S]*?\n\]);\n/.exec(launcher)?.[1];
  if (!nav || !apps || splices.length !== (app.match(/NAV(\[r\]|\.ADMIN)\.splice\(/g) ?? []).length) throw new Error('The website lists of screens were not found; update scripts/gen-apps.mjs');
  const NAV = new Function(`const NAV = ${nav};\n${splices.join('\n')}\nreturn NAV;`)();
  const hr = readFileSync(web + 'hr.js', 'utf8');
  const hrScreens = /\nconst HR_SCREENS = (\[[^\n]*\]);\n/.exec(hr)?.[1];
  if (!hrScreens) throw new Error('HR_SCREENS was not found in hr.js; update scripts/gen-apps.mjs');
  const gov = readFileSync(web + 'gov.js', 'utf8');
  const grScreens = /\nconst GR_SCREENS = (\[[^\n]*\]);\n/.exec(gov)?.[1];
  if (!grScreens) throw new Error('GR_SCREENS was not found in gov.js; update scripts/gen-apps.mjs');
  const APPS = new Function(`const HR_SCREENS = ${hrScreens};\nconst GR_SCREENS = ${grScreens};\nreturn ${apps};`)();
  // the Arabic of every name shown on the Applications screen, from the website's dictionary
  const dict = /\nconst AR = (\{[\s\S]*?\n\});\n/.exec(readFileSync(web + 'i18n.js', 'utf8'))?.[1];
  if (!dict) throw new Error('The website dictionary was not found; update scripts/gen-apps.mjs');
  const AR = new Function(`return ${dict};`)();
  const words = new Set([...EXTRA, ...Object.values(NAV).flat().map((n) => n[1]), ...[...hr.matchAll(/\['#\/(?:me|hr)[^']*', '([^']+)'/g)].map((m) => m[1]),
    ...[...gov.matchAll(/\['#\/gr[^']*', '([^']+)'/g)].map((m) => m[1]),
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
