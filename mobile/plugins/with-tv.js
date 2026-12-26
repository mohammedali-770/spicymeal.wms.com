// Config plugin: makes the Android build installable on Android TVs (see TV.md).
//  - the manifest changes in ./tv-manifest.js (TV home row entry, TV banner, hardware marked optional)
//  - copies assets/tv-banner.png (320 x 180) in as the drawable the banner points to
// Nothing here changes how the app looks or behaves on a phone.
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const { tvManifest } = require('./tv-manifest');

const BANNER_FILE = 'assets/tv-banner.png';

module.exports = function withTv(config) {
  config = withAndroidManifest(config, (c) => {
    c.modResults = tvManifest(c.modResults);
    return c;
  });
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
