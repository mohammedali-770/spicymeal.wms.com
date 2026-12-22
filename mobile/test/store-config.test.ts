// What the store builds ask for: the Android permissions, and where the Google Play upload lands.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));

test('Android asks only for what the app uses', () => {
  const a = read('app.json').expo.android;
  const p = (n: string) => `android.permission.${n}`;
  // the Epson library asks for both Bluetooth permissions before any printer search on Android 12 and newer
  for (const n of ['CAMERA', 'ACCESS_FINE_LOCATION', 'BLUETOOTH_SCAN', 'BLUETOOTH_CONNECT']) assert.ok(a.permissions.includes(p(n)), n);
  assert.ok(!a.permissions.includes(p('ACCESS_BACKGROUND_LOCATION')));
  for (const n of ['RECORD_AUDIO', 'SYSTEM_ALERT_WINDOW']) assert.ok(a.blockedPermissions.includes(p(n)), n);
});

test('a Google Play upload waits as a draft for internal testers', () => {
  assert.deepEqual(read('eas.json').submit.production.android, { track: 'internal', releaseStatus: 'draft' });
});
