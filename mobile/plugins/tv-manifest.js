// What the Android manifest needs so the same app can be installed and opened on an Android TV.
// Plain functions with no Expo imports, so test/tv-build.test.ts can run them. plugins/with-tv.js applies them at build time.

// A TV has no touch screen, camera, microphone, GPS or, on some boxes, Wi-Fi or Bluetooth. Asking for a permission makes
// Google Play assume the matching hardware is needed and hide the app from devices without it, unless the manifest says
// each one is optional. The phone app still uses them where they exist.
const OPTIONAL_FEATURES = [
  'android.software.leanback',
  'android.hardware.touchscreen',
  'android.hardware.faketouch',
  'android.hardware.camera',
  'android.hardware.camera.any',
  'android.hardware.camera.autofocus',
  'android.hardware.camera.front',
  'android.hardware.microphone',
  'android.hardware.location',
  'android.hardware.location.gps',
  'android.hardware.location.network',
  'android.hardware.bluetooth',
  'android.hardware.bluetooth_le',
  'android.hardware.wifi',
  'android.hardware.telephony',
  'android.hardware.fingerprint',
  'android.hardware.screen.portrait',
];

const TV_CATEGORY = 'android.intent.category.LEANBACK_LAUNCHER';
const BANNER = '@drawable/tv_banner';

// The install file for TVs brings itself up to date from the ERP (src/lib/tv-update.ts). Google Play does not allow an app
// from its store to do that, so only that build asks for these two permissions (TV_APK in eas.json, profile preview).
const UPDATE_PERMISSIONS = ['android.permission.REQUEST_INSTALL_PACKAGES', 'android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION'];

const named = (list, name) => (list || []).find((x) => x && x.$ && x.$['android:name'] === name);

// Returns the same manifest object, changed in place. Safe to run twice.
function tvManifest(manifest, { updates = false } = {}) {
  const root = manifest.manifest;
  if (updates) {
    root['uses-permission'] = root['uses-permission'] || [];
    for (const name of UPDATE_PERMISSIONS) if (!named(root['uses-permission'], name)) root['uses-permission'].push({ $: { 'android:name': name } });
  }
  root['uses-feature'] = root['uses-feature'] || [];
  for (const name of OPTIONAL_FEATURES) {
    const have = named(root['uses-feature'], name);
    if (have) have.$['android:required'] = 'false';
    else root['uses-feature'].push({ $: { 'android:name': name, 'android:required': 'false' } });
  }

  const app = (root.application || [])[0];
  if (!app) throw new Error('with-tv: the manifest has no <application>');
  app.$ = app.$ || {};
  app.$['android:banner'] = BANNER;

  // The activity a phone opens from its app list is the one a TV opens from its home row.
  const isMain = (f) => named(f.action, 'android.intent.action.MAIN') && named(f.category, 'android.intent.category.LAUNCHER');
  const filter = (app.activity || []).flatMap((a) => a['intent-filter'] || []).find(isMain);
  if (!filter) throw new Error('with-tv: no launcher activity found in the manifest');
  if (!named(filter.category, TV_CATEGORY)) filter.category.push({ $: { 'android:name': TV_CATEGORY } });
  return manifest;
}

module.exports = { tvManifest, UPDATE_PERMISSIONS, OPTIONAL_FEATURES, TV_CATEGORY, BANNER };
