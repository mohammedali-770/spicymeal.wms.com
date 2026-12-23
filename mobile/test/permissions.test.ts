// What the iPhone shows when it asks for a permission: Apple rejects vague texts, and an Arabic phone must see Arabic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f: string) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const expo = read('../app.json').expo;
const en = read('../locales/en.json').ios as Record<string, string>;
const ar = read('../locales/ar.json').ios as Record<string, string>;
const plist = expo.ios.infoPlist as Record<string, unknown>;
const opts = (name: string) => (expo.plugins as unknown[]).find((p): p is [string, Record<string, string>] => Array.isArray(p) && p[0] === name)![1];

test('every permission has an English and an Arabic text', () => {
  assert.deepEqual(Object.keys(ar), Object.keys(en));
  for (const [k, v] of Object.entries(en)) {
    assert.ok(v.length > 30 && !/^Allow |PRODUCT_NAME/.test(v), k);
    assert.match(ar[k], /[\u0600-\u06ff]/, k);
  }
});

test('the English texts are the same in app.json, its plugins and locales/en.json', () => {
  const { ExpoLocationFullAccuracy, ...rest } = en;
  for (const [k, v] of Object.entries(rest)) assert.equal(plist[k], v, k);
  assert.deepEqual(plist.NSLocationTemporaryUsageDescriptionDictionary, { ExpoLocationFullAccuracy });
  assert.deepEqual(opts('expo-location'), {
    locationWhenInUsePermission: en.NSLocationWhenInUseUsageDescription,
    locationAlwaysAndWhenInUsePermission: en.NSLocationAlwaysAndWhenInUseUsageDescription,
    locationAlwaysPermission: en.NSLocationAlwaysUsageDescription,
    locationFullAccuracyPermission: ExpoLocationFullAccuracy,
    motionUsagePermission: en.NSMotionUsageDescription,
  });
  assert.equal(opts('expo-image-picker').photosPermission, en.NSPhotoLibraryUsageDescription);
  assert.equal(opts('expo-image-picker').cameraPermission, en.NSCameraUsageDescription);
  assert.equal(opts('expo-camera').cameraPermission, en.NSCameraUsageDescription);
  assert.equal(opts('expo-local-authentication').faceIDPermission, en.NSFaceIDUsageDescription);
});

// With Arabic texts iOS runs the app as Arabic on an Arabic phone. The screens choose their own direction
// (app/_layout.tsx), so React Native must not turn the native side around as well.
test('Arabic permission texts do not change the layout direction', () => {
  assert.deepEqual(Object.keys(expo.locales), ['en', 'ar']);
  assert.equal(plist.ExpoLocalization_supportsRTL, false);
});
