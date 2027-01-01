# The app on branch TVs

The same First Taste Co app that staff use on their phones runs on a branch's Android TV as a menu screen
("TV mode", `src/app/tv.tsx`). This page says what the build does for a TV, how the app gets onto a TV,
and what a smart TV does and does not allow.

## What the build does for a TV

- **Shows in the TV's home row.** `plugins/with-tv.js` adds the Android TV launcher entry and the banner
  (`assets/tv-banner.png`, 320 x 180) to the Android manifest.
- **Can be installed on a TV from Google Play.** The same plugin marks the touch screen, camera, microphone, GPS,
  Bluetooth and Wi-Fi as optional. Without that, Google Play hides the app from every TV. Phones are not affected.
- **Opens straight into TV mode.** On a TV there is no sign-in: the app shows a code, and Marketing links it in
  Menu Screens on the website.
- **Works with the remote.** Every button can be reached with the arrows and OK. Back opens a small menu (which
  screen this is, what is playing, unlink); Back again closes the app. On the code screen Back closes the app at once.
- **Stays awake while it plays.** A linked screen keeps the TV from dimming or starting its screen saver. The code
  screen does not, because nothing moves on it.
- **Opens by itself after a restart, where Android allows it** (`modules/tv-boot`). See "What a smart TV does not allow".
- **Starts again after a drawing error.** The screen goes black for 5 seconds and TV mode starts again.
- **Has a sample.** "Show a sample" on the code screen plays three sample pictures, so a TV can be tried before it is
  linked. Google's reviewers use it too, because they cannot link a TV.

Nothing changes for the phone app, except two more lines in its Android permission list: "run at startup" and "display
over other apps". Both are only for a device that is a menu screen; the app never draws over another app, and a phone
is never asked.

## Getting the app onto a TV

### From the Play Store on the TV (the way chosen)

Google reviews the app once for Android TV. Until that passes, a TV does not find it in the Play Store.

1. **Make a build that has the TV support.** Publish a GitHub release with a tag that starts with `android-`, as for
   every Android build. Start the rollout of that build in Play Console as usual.
2. **Add the TV pictures to the store listing.** In the store listing (Play Console > Grow users > Store presence), in both
   Arabic and English: under Android TV add the banner (1280 x 720) and at least one TV screenshot.
3. **Mention Android TV in the description.** Google asks for it. One sentence is enough:
   - English: "On Android TV, the app turns a branch TV into a menu screen."
   - Arabic: «على Android TV يحوّل التطبيق تلفاز الفرع إلى شاشة قائمة.»
4. **Opt in.** Play Console > Test and release > Advanced settings > Form factors > Add form factor > Android TV.
   Agree to the review. Keep serving TVs from the same release as phones; a separate Android TV track is optional and
   cannot be undone once chosen.
5. **Tell the reviewers how to try it.** In Play Console under App content > App access (the sign-in details for reviewers), add to the
   instructions: "On Android TV the app needs no sign-in. It shows a code that our office types into our internal
   system to link the TV. To see playback without linking, press Show a sample on the code screen."
6. **Send for review.** Google emails the result. If they ask for a change, fix it and send again.

Then, on each TV: sign in to a Google account (the app is published in Saudi Arabia only, so a Saudi account), open
the Play Store, find First Taste Co, install and open it. The Play Store keeps it up to date from then on.

### With the install file, until Google has approved

1. **Make the file.** Publish a GitHub release with a tag that starts with `tvapk-` (for example `tvapk-1.0.0-1`).
   `.eas/workflows/android-tv-apk.yml` builds it with the `preview` profile and sends nothing to Google Play. The
   build's page on expo.dev has the download link.
2. **Put it behind the short address.** Edit that GitHub release and attach the `.apk` file. Then set `TV_APK` in
   `spicymeal-wms/src/server.js` to the file's address; it takes effect with the next deploy.
3. **Put it on the TV.** Open `portal.spicymeal.com.sa/tv` in the TV's browser and press the download button. A TV
   without a browser: install the app "Downloader" from the Play Store and type the same address in it. Allow "install
   unknown apps" for that browser when the TV asks. (Settings > Apps > Security & restrictions on most Android TVs.)
   Without internet on the TV's browser, copy the file to a USB stick and open it with the TV's file manager.
4. **When moving that TV to the Play Store version later:** uninstall the app first, then install it from the Play
   Store and link the TV again. Google signs the Play Store version with its own key, so the TV refuses to update one
   with the other.

### A new version on TVs that have the install file

The TVs get it from the ERP, with no visit and no app store:

1. Publish a new release with the next `tvapk-` tag, as above, and download the file from the build's page. Each build
   gets a higher build number by itself; a TV only takes a higher one.
2. Try the file on one TV first: a TV cannot go back to an older version.
3. On the website: Menu Screens > TV app > **Upload a new version** (administrators only).

Each linked TV downloads it between 4 and 6 in the morning, or in the closed hours of its screen, installs it, and opens
again. A TV that is off at night downloads it after a day and installs it the next time it is switched on. To do it at
once: press Back on the remote, **Search for updates**, **Update now**. The TV app tab shows which TV has what:

- **Updates by itself at night:** Android 12 or newer, with "Open by itself after a power cut" allowed.
- **Needs one OK on the TV:** an older Android, or that button was never pressed. Use **Update now** on the TV.
- **The update did not work:** it was tried three times. Try **Update now** on the TV, or install the file by hand.
- **Install the new file by hand once:** the app on the TV is from before it could update itself (up to `tvapk-1.0.0-2`).
- **Updated by Google Play:** that TV has the Play Store version.

Only the `preview` build asks for the permissions this needs (`TV_APK` in `eas.json`, `plugins/with-tv.js`), for Google Play
does not allow an app from its store to update itself. The `production` build must never hold them.

## Linking a TV

1. Open the app on the TV. It shows an 8-digit code.
2. On the website: Menu Screens > Screens > "Link a TV" beside the screen, type the code.
3. Within a minute the TV shows the screen's name and starts downloading its pictures and videos.
4. On Android 10 and newer, once per TV: press OK on **Open by itself after a power cut**. It is the first button of the
   code screen and the remote already stands on it (on a linked screen, press Back to see it). Switch on First Taste Co
   in the settings page that opens and press Back until the app is in front again. It answers "Done" and the button is
   gone. Android 9 and older do not show the button.
5. Only on a TCL TV: open the TV's own app **Safety Guard** (or T-Guard), then Permission Shield, then Auto Launch
   Permission. Set Auto Manager to Closed and First Taste Co to Opened; do the same under Relevance Start Permission where
   the TV has it. Without this the app stays closed after a power cut.
6. Try it: restart the TV from its own settings (the remote's power button only puts it to sleep) and wait a minute.

To take a TV out of use: "Unlink TV" on the website, or Back on the remote and "Unlink this TV".

## What a smart TV does not allow

A TV is not a locked kiosk. The app does what Android lets an ordinary app do.

- **Opening by itself when the TV starts.** The app asks Android to open it after a restart, once the TV is linked.
  Android 9 and older do it. Android 10 and newer only do it for an app that may "display over other apps", which a
  person allows once on the TV ("Linking a TV", step 4). If the button opens nothing, the setting is under Settings >
  Apps > Special app access > Display over other apps. Some small TV boxes do not have it at all; there, after a power
  cut, someone opens the app once with the remote.
- **TCL holds it back too** (seen on the first branch TV, 1 January 2027): its own guard app stops the start until First
  Taste Co is allowed there ("Linking a TV", step 5). No app can read or change that setting, so the app shows the step on
  every TCL TV. Another maker may have a guard app of its own: look for one if the app stays closed after a restart.
- **Coming back after the power returns.** The TV has to switch itself on. Where it stays dark, look for "power on
  behaviour" in its settings.
- **Staying in front.** Most TVs go to standby when switched off with the remote, and come back to the app that was in
  front. Switch branch TVs off and on with the remote, not at the wall socket.
- **Settings on the TV that help** (names differ by maker):
  - Sleep, "turn off when idle" and energy saving timers: off or "never".
  - Power on behaviour: "last used app" or "last input", where the TV has it.
  - Automatic system updates at night are fine; the TV restarts and the first point above applies.
- **Sound.** Videos play muted.

## Checking the build without a TV

- `npm test` runs `test/tv-build.test.ts`: the manifest changes, the banner size, the install-file workflow and the
  start-up receiver being off by default.
- `npx expo prebuild --platform android --no-install` in a throwaway copy of `mobile/` writes the real
  `android/app/src/main/AndroidManifest.xml`; look there for `LEANBACK_LAUNCHER`, `android:banner` and the
  `uses-feature` lines. Never commit the `android/` folder.
- The first real check is on a TV: the home row shows the banner, the remote reaches every button, a video plays.
