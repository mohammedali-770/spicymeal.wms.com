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
  // a menu screen needs "display over other apps" to open by itself after a power cut; it comes with modules/tv-boot
  assert.ok(!a.permissions.includes(p('SYSTEM_ALERT_WINDOW')));
  // the microphone, for a voice note on a maintenance request only (never in the background, never with the camera)
  assert.ok(a.permissions.includes(p('RECORD_AUDIO')));
  const plugins = read('app.json').expo.plugins as (string | [string, Record<string, unknown>])[];
  const audio = plugins.find((x) => Array.isArray(x) && x[0] === 'expo-audio') as [string, Record<string, unknown>];
  assert.equal(audio[1].enableBackgroundRecording, false);
  // false there would delete the iPhone's microphone text and block the Android permission for every package
  for (const name of ['expo-camera', 'expo-image-picker', 'expo-audio']) assert.match(String((plugins.find((x) => Array.isArray(x) && x[0] === name) as [string, Record<string, unknown>])[1].microphonePermission), /voice note/, name);
  assert.match(read('app.json').expo.ios.infoPlist.NSMicrophoneUsageDescription, /voice note/);
});

test('a Google Play upload waits as a draft for internal testers', () => {
  assert.deepEqual(read('eas.json').submit.production.android, { track: 'internal', releaseStatus: 'draft' });
});
