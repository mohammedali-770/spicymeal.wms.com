// Config plugin: makes the Android build installable on Android TVs (see TV.md).
//  - the manifest changes in ./tv-manifest.js (TV home row entry, TV banner, hardware marked optional)
//  - in the install file for TVs (TV_APK=1, profile preview in eas.json): the permissions to update itself from the ERP,
//    and only the processors that TVs and phones have, which makes the file about half as large
//  - copies assets/tv-banner.png (320 x 180) in as the drawable the banner points to
// Nothing here changes how the app looks or behaves on a phone.
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod, withGradleProperties } = require('expo/config-plugins');
const { tvManifest } = require('./tv-manifest');

const BANNER_FILE = 'assets/tv-banner.png';

module.exports = function withTv(config) {
  const updates = process.env.TV_APK === '1';
  config = withAndroidManifest(config, (c) => {
    c.modResults = tvManifest(c.modResults, { updates });
    return c;
  });
  if (updates) {
    config = withGradleProperties(config, (c) => {
      const key = 'reactNativeArchitectures';
      c.modResults = c.modResults.filter((x) => !(x.type === 'property' && x.key === key));
      c.modResults.push({ type: 'property', key, value: 'armeabi-v7a,arm64-v8a' });
      return c;
    });
  }
  return withDangerousMod(config, ['android', async (c) => {
    const from = path.join(c.modRequest.projectRoot, BANNER_FILE);
    if (!fs.existsSync(from)) throw new Error(`with-tv: ${BANNER_FILE} is missing`);
    // 320 x 180 px is the size Android TV asks for at xhdpi.
    const dir = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res/drawable-xhdpi');
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(from, path.join(dir, 'tv_banner.png'));
    return c;
  }]);
};
