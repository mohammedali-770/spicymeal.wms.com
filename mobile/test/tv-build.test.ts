// What makes the Android build installable on a TV: the manifest changes of plugins/with-tv.js, the banner, the
// install-file build, and the "open when the device starts" receiver staying off until a screen is linked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { BANNER, OPTIONAL_FEATURES, TV_CATEGORY, UPDATE_PERMISSIONS, tvManifest } from '../plugins/tv-manifest.js';

const path = (f: string) => new URL(`../${f}`, import.meta.url);
const text = (f: string) => readFileSync(path(f), 'utf8');
const json = (f: string) => JSON.parse(text(f));
const item = (name: string, more: Record<string, string> = {}) => ({ $: { 'android:name': name, ...more } });

// The shape Expo hands to a manifest plugin (xml2js): a phone app with one launcher activity.
const phoneManifest = () => ({
  manifest: {
    'uses-permission': [item('android.permission.CAMERA')],
    'uses-feature': [item('android.hardware.camera', { 'android:required': 'true' })],
    application: [{
      $: { 'android:name': '.MainApplication' },
      activity: [{
        $: { 'android:name': '.MainActivity' },
        'intent-filter': [
          { action: [item('android.intent.action.MAIN')], category: [item('android.intent.category.LAUNCHER')] },
          { action: [item('android.intent.action.VIEW')], category: [item('android.intent.category.BROWSABLE')], data: [{ $: { 'android:scheme': 'spicymeal' } }] },
        ],
      }],
    }],
  },
});
type Named = { $: Record<string, string> };
const names = (list: Named[]) => list.map((x) => x.$['android:name']);

test('the manifest gets the TV home entry, the banner, and no hardware a TV lacks', () => {
  const m = tvManifest(phoneManifest()).manifest;
  const features = m['uses-feature'] as Named[];
  // a TV has none of these; one left as required hides the app from every TV in Google Play
  for (const f of ['android.software.leanback', 'android.hardware.touchscreen', 'android.hardware.camera', 'android.hardware.microphone',
    'android.hardware.location.gps', 'android.hardware.bluetooth', 'android.hardware.wifi']) assert.ok(OPTIONAL_FEATURES.includes(f), f);
  for (const f of OPTIONAL_FEATURES) {
    const found = features.filter((x) => x.$['android:name'] === f);
    assert.equal(found.length, 1, f);
    assert.equal(found[0].$['android:required'], 'false', f);
  }
  const app = m.application[0];
  assert.equal((app.$ as Record<string, string>)['android:banner'], BANNER);
  const filters = app.activity[0]['intent-filter'];
  // the phone's launcher entry stays, and the same activity opens from the TV's home row
  assert.deepEqual(names(filters[0].category as Named[]), ['android.intent.category.LAUNCHER', TV_CATEGORY]);
  assert.deepEqual(names(filters[1].category as Named[]), ['android.intent.category.BROWSABLE']);
  assert.deepEqual(names(m['uses-permission'] as Named[]), ['android.permission.CAMERA']);
});

test('running the manifest change twice adds nothing twice', () => {
  const once = JSON.stringify(tvManifest(phoneManifest()));
  assert.equal(JSON.stringify(tvManifest(tvManifest(phoneManifest()))), once);
});

test('a manifest with no launcher activity stops the build instead of making an app a TV cannot open', () => {
  const m = phoneManifest();
  m.manifest.application[0].activity[0]['intent-filter'].shift();
  assert.throws(() => tvManifest(m), /launcher activity/);
});

test('the build uses the TV plugin and a 320 x 180 banner', () => {
  const plugins = json('app.json').expo.plugins as unknown[];
  assert.ok(plugins.includes('./plugins/with-tv'));
  const png = readFileSync(path('assets/tv-banner.png'));
  assert.equal(png.subarray(1, 4).toString('latin1'), 'PNG');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [320, 180]); // the size Android TV asks for
  assert.equal(BANNER, '@drawable/tv_banner');
  assert.match(text('plugins/with-tv.js'), /tv_banner\.png/);
});

test('the install file for a TV is an APK, built by its own tag and never sent to Google Play', () => {
  assert.equal(json('eas.json').build.preview.android.buildType, 'apk');
  const flow = text('.eas/workflows/android-tv-apk.yml');
  assert.match(flow, /profile: preview/);
  assert.doesNotMatch(flow, /type: submit/);
  const tag = /tags:\s*\n\s*- (\S+)/.exec(flow)?.[1] ?? '';
  assert.equal(tag, 'tvapk-*');
  // a tag for the install file must not also start the Play or TestFlight builds
  for (const other of ['android-play.yml', 'ios-testflight.yml']) {
    const theirs = /tags:\s*\n\s*- (\S+)/.exec(text(`.eas/workflows/${other}`))?.[1] ?? '';
    assert.ok(theirs.endsWith('*') && !tag.startsWith(theirs.slice(0, -1)), other);
  }
});

test('opening at device start is off until a screen is linked, and only Android can trigger it', () => {
  const m = text('modules/tv-boot/android/src/main/AndroidManifest.xml');
  const receiver = /<receiver[^>]*>/.exec(m)?.[0] ?? '';
  assert.match(receiver, /android:name="\.BootReceiver"/);
  assert.match(receiver, /android:enabled="false"/);
  assert.match(receiver, /android:exported="false"/);
  assert.ok(existsSync(path('modules/tv-boot/android/src/main/java/expo/modules/tvboot/BootReceiver.kt')));
  assert.deepEqual(json('modules/tv-boot/expo-module.config.json').android.modules, ['expo.modules.tvboot.TvBootModule']);
});

test('Android 10 and later can be allowed to open the app after a restart, and only the menu screen asks for it', () => {
  const m = text('modules/tv-boot/android/src/main/AndroidManifest.xml');
  assert.match(m, /<uses-permission android:name="android\.permission\.SYSTEM_ALERT_WINDOW" \/>/);
  // blocked in app.json, the build would take the permission out again and the setting would not list the app
  assert.ok(!(json('app.json').expo.android.blockedPermissions ?? []).includes('android.permission.SYSTEM_ALERT_WINDOW'));
  // what the app calls exists in the module
  const kt = text('modules/tv-boot/android/src/main/java/expo/modules/tvboot/TvBootModule.kt');
  for (const f of ['setStart', 'canOpen', 'askToOpen']) {
    assert.ok(kt.includes(`AsyncFunction("${f}")`), f);
    assert.match(text('src/lib/tv-boot.ts'), new RegExp(`native\\?\\.${f}\\b`), f);
  }
  const users = readdirSync(path('src'), { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && text(`src/${f}`).includes('askToOpenItself'));
  assert.deepEqual(users.map((f) => f.replaceAll('\\', '/')).sort(), ['app/tv.tsx', 'lib/tv-boot.ts']);
  // it is the main choice: first on the code screen and in the menu, and the remote starts on it
  const tv = text('src/app/tv.tsx');
  assert.equal(tv.match(/<View style=\{s\.choices\}>\s*\{power\.missing \? <Choice first main /g)?.length, 2);
  // nothing in the app draws over another app
  assert.ok(!/TYPE_APPLICATION_OVERLAY/.test(kt));
});

test('only the install file for TVs may install updates; the build for Google Play never asks for it', () => {
  const asked = (updates: boolean) => names(tvManifest(tvManifest(phoneManifest(), { updates }), { updates }).manifest['uses-permission'] as Named[]);
  assert.deepEqual(asked(false), ['android.permission.CAMERA']);
  assert.deepEqual(asked(true), ['android.permission.CAMERA', ...UPDATE_PERMISSIONS]);
  const eas = json('eas.json').build;
  assert.equal(eas.preview.env.TV_APK, '1');
  assert.equal(eas.preview.autoIncrement, true, 'a TV only takes a file with a higher build number');
  assert.equal(eas.production.env?.TV_APK, undefined);
  // written anywhere else, the permission would reach Google Play too
  const own = text('modules/tv-boot/android/src/main/AndroidManifest.xml') + text('app.json');
  for (const p of UPDATE_PERMISSIONS) assert.ok(!own.includes(p), p);
});

test('after an update the app opens again, and only the app itself hears how the update ended', () => {
  const m = text('modules/tv-boot/android/src/main/AndroidManifest.xml');
  assert.match(m, /BootReceiver[\s\S]*MY_PACKAGE_REPLACED[\s\S]*<\/receiver>/);
  assert.match(m, /InstallReceiver"\s+android:exported="false"/);
});
