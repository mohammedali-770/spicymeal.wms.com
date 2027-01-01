import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { useEventListener } from 'expo';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { LinearGradient } from 'expo-linear-gradient';
import type { ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentRef } from 'react';
import { Animated, AppState, BackHandler, Image, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { Note, T, Wordmark } from '@/components/ui';
import { useSession } from '@/lib/session';
import { color as brand, company, font, radius, space, text, TAP } from '@/lib/theme';
import { TvEngine, noticeSize, screenLabel, showCode, wordsLang, type TvView } from '@/lib/tv-core';
import { tvAppFiles, tvFiles } from '@/lib/tv-files';
import { askToOpenItself, buildCode, installUpdate, mayOpenItself, startAtBoot, updateInfo } from '@/lib/tv-boot';
import { IS_TV, setTvMode } from '@/lib/tv-mode';
import { tvAppOffer, tvAppStore, tvLog, tvNet, tvStore } from '@/lib/tv-net';
import { TvUpdater, type TvUpdateView } from '@/lib/tv-update';

// TV mode: this app on a branch TV. Nobody signs in. The TV shows a code, marketing types it in Menu Screens on the
// website, and from then on the TV plays that screen's pictures and videos by itself, also with no internet.
// What happens when is in src/lib/tv-core.ts; this file only draws it.

// The linking screen wears the company's look, like sign-in and unlock.
const { color, grad } = company;
const CODE_SIZE = 56;      // the code is read from across the room
const FADE_MS = 400;       // one picture gives way to the next
const SAMPLE_MS = 6000;    // each sample picture stays this long
const SAMPLE_LOOKS = ['brand', 'light', 'black'] as const; // three slides that look different, so each change shows
const RETRY_MS = 5000;     // after a drawing error the screen starts again by itself
const MENU_HOLD_MS = 1500; // a long press on a tablet opens what the Back button opens on a TV
const SURE_WAIT_MS = 1500; // a second press right after the first (a held OK button) does not unlink
const SHOT_SIDE = 960;     // the longer side of the picture of the screen that marketing can ask for

// "1.0.0 (3)": the version and, where the device tells it, the build number, which is what the ERP compares
function appVersion(): string {
  const code = buildCode();
  return `${Constants.expoConfig?.version ?? ''}${code ? ` (${code})` : ''}`;
}

type Playing = Extract<TvView, { kind: 'playing' }>;
type Words = Extract<TvView, { kind: 'text' }>;

// If drawing the screen ever fails, stay black for a moment and start again: nobody is there to press anything.
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  useEffect(() => {
    void activateKeepAwakeAsync('tv').catch(() => {}); // a screen that is starting again must not fall asleep meanwhile
    const h = setTimeout(() => { void retry(); }, RETRY_MS);
    return () => clearTimeout(h);
  }, [retry]);
  return <View style={s.root}><StatusBar hidden /></View>;
}

export default function Tv() {
  const { t, lang, setLang } = useSession();
  const size = useWindowDimensions();
  const root = useRef<ComponentRef<typeof View>>(null);
  const shape = useRef(size);
  shape.current = size;
  // "Start the player again", asked from Menu Screens: this screen's engine is put away and a new one starts
  const [round, setRound] = useState(0);
  const [version] = useState(appVersion);
  // the app's own updates go on across "Start the player again"
  const updater = useMemo(() => new TvUpdater({ now: () => Date.now(), info: updateInfo, mayOpen: mayOpenItself, offer: tvAppOffer, files: tvAppFiles, install: installUpdate, store: tvAppStore }), []);
  const engine = useMemo(() => new TvEngine({
    net: tvNet, files: tvFiles, store: tvStore, log: tvLog,
    now: () => Date.now(),
    later: (fn, ms) => setTimeout(fn, ms),
    cancel: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    info: { model: Device.modelName, os: [Device.osName, Device.osVersion].filter(Boolean).join(' ') || null, app_version: version || null },
    // a picture of the screen, asked from Menu Screens: small, since it travels inside the TV's answer. A video is drawn on
    // its own surface, which is asked for too; some TVs still give a black picture while a video plays.
    shot: Platform.OS === 'web' ? undefined : () => {
      const { width, height } = shape.current;
      const k = SHOT_SIDE / Math.max(width, height, 1);
      // view-shot's types predate React Native's element type, hence the cast
      return captureRef(root as any, { format: 'jpg', quality: 0.6, result: 'base64', width: Math.round(width * k), height: Math.round(height * k), handleGLSurfaceViewOnAndroid: true });
    },
    restart: () => setRound((n) => n + 1),
    updater,
  // `round` is the reason for a new engine: "Start the player again" from Menu Screens
  }), [round, updater, version]);
  const view = useSyncExternalStore(engine.subscribe, engine.current, engine.current);
  useEffect(() => {
    let here = true;
    void updater.start().finally(() => { if (here) void engine.start(); }); // first, so that the first report says how this TV updates
    return () => { here = false; engine.stop(); };
  }, [engine, updater]);

  // The Back button of the remote (or a long press) shows which screen this is, and the way out. Pressed again it
  // closes the app, and on the code screen it closes it at once: Back always ends at the TV's home, as Android TV asks.
  const [menu, setMenu] = useState(false);
  const [sample, setSample] = useState(false);
  const linked = view.kind !== 'pairing';
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sample && !linked) { setSample(false); return true; }
      if (!linked) return false;
      if (menu) BackHandler.exitApp(); else setMenu(true);
      return true;
    });
    return () => sub.remove();
  }, [linked, menu, sample]);
  useEffect(() => { if (!linked) setMenu(false); else setSample(false); }, [linked]);
  // A linked screen never dims or sleeps, and neither does the sample. The code screen stands still, so there the TV
  // may start its screen saver. (Where the device refuses to stay awake, the screen still plays.)
  const awake = linked || sample;
  useEffect(() => {
    if (!awake) { void deactivateKeepAwake('tv').catch(() => {}); return; } // also ends what the error screen began
    void activateKeepAwakeAsync('tv').catch(() => {});
    return () => { void deactivateKeepAwake('tv').catch(() => {}); };
  }, [awake]);
  // A linked screen opens by itself when the device starts, where Android allows it. Not before the saved link is read.
  const settled = !(view.kind === 'idle' && view.why === 'starting');
  useEffect(() => { if (settled) void startAtBoot(linked); }, [settled, linked]);

  const unlink = async () => {
    setMenu(false);
    await engine.leave();
    void startAtBoot(false);
    if (IS_TV) await engine.start(); // a TV shows a new code
    else await setTvMode(false);     // a phone or tablet goes back to the sign-in
  };

  return (
    <View style={s.root} ref={root} collapsable={false}>
      <StatusBar hidden />
      {view.kind === 'pairing' ? (
        sample
          ? <Pressable style={s.fill} onPress={() => setSample(false)} hasTVPreferredFocus accessibilityRole="button" accessibilityLabel={t('Press Back to return to the code.')}><Sample t={t} lang={lang} /></Pressable>
          : <Pairing view={view} t={t} lang={lang} onLang={() => setLang(lang === 'ar' ? 'en' : 'ar')} onSample={() => setSample(true)} onLeave={() => { void setTvMode(false); }} />
      ) : (
        <Pressable style={s.fill} onLongPress={() => setMenu(true)} delayLongPress={MENU_HOLD_MS} accessible={false} focusable={false}>
          {view.kind === 'playing' ? <Stage key={round} view={view} engine={engine} /> : view.kind === 'text' ? <Notice view={view} /> : <Idle view={view} t={t} lang={lang} />}
        </Pressable>
      )}
      {menu && linked ? (
        <Menu t={t} lang={lang} label={screenLabel(view.screen)} playing={engine.playingLabel()}
          version={version} updater={updater} token={engine.token} onClose={() => setMenu(false)} onUnlink={() => { void unlink(); }} />
      ) : null}
    </View>
  );
}

type Tr = (p: string, v?: Record<string, string | number>) => string;

// ── opening by itself after a power cut: newer Android wants it allowed once on the device ──
// `missing` until it is allowed, looked at again each time the app comes back from the device's settings (null: not known
// yet, a moment in which the buttons wait, so the remote starts on the right one).
function usePowerOn() {
  const [missing, setMissing] = useState<boolean | null>(null);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    let here = true;
    const look = () => { void mayOpenItself().then((ok) => { if (here) setMissing(!ok); }); };
    look();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') look(); });
    return () => { here = false; sub.remove(); };
  }, []);
  return { missing, asked, ask: () => { setAsked(true); void askToOpenItself(); } };
}
type PowerOn = ReturnType<typeof usePowerOn>;
// TCL's own guard app holds an app back from starting by itself, whatever Android allowed, and no app can read or change
// that. So a TCL TV is told where to allow it, also when Android's own setting was done before.
const GUARDED = Platform.OS === 'android' && /^tcl$/i.test(Device.brand || Device.manufacturer || '');
function PowerOnNote({ power, t }: { power: PowerOn; t: Tr }) {
  if (GUARDED && power.missing === false) return <Note tone="warn">{t('On a TCL TV, one more step: open the app Safety Guard on the TV, then Permission Shield, then Auto Launch Permission. Set Auto Manager to Closed and First Taste Co to Opened.')}</Note>;
  if (!power.asked) return null;
  return power.missing
    ? <Note tone="warn">{t('Not allowed yet. On this device open Settings, Apps, Special app access, Display over other apps, and allow First Taste Co.')}</Note>
    : <Note tone="ok">{t('Done. The app opens by itself after a power cut.')}</Note>;
}

// ── a button a remote control can reach: it shows which one is chosen ──
// (`first`: the remote starts on it; `main`: the one to press, filled with the company's colour)
function Choice({ label, onPress, lang, danger, first, main }: { label: string; onPress: () => void; lang: 'en' | 'ar'; danger?: boolean; first?: boolean; main?: boolean }) {
  const [on, setOn] = useState(false);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress}
      onFocus={() => setOn(true)} onBlur={() => setOn(false)} hasTVPreferredFocus={first}
      style={({ pressed }) => [s.choice, danger && { borderColor: brand.bad }, on && s.choiceOn, main && s.choiceMain, { transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
      {main ? <LinearGradient colors={grad.lacquer.colors} locations={grad.lacquer.locations} style={s.choiceFill} /> : null}
      <Text style={{ color: main ? '#fff' : danger ? brand.bad : brand.ink, fontFamily: font(lang, '600'), fontSize: text.md }}>{label}</Text>
    </Pressable>
  );
}

// ── not linked yet: the code ──
function Pairing({ view, t, lang, onLang, onSample, onLeave }: { view: Extract<TvView, { kind: 'pairing' }>; t: Tr; lang: 'en' | 'ar'; onLang: () => void; onSample: () => void; onLeave: () => void }) {
  const { width, height } = useWindowDimensions();
  const wide = width > height && width >= 700; // a TV: the brand beside the card
  const power = usePowerOn();
  return (
    <LinearGradient colors={grad.stage.colors} locations={grad.stage.locations} start={{ x: 0.1, y: 0 }} end={{ x: 0.6, y: 1 }} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={[s.pair, wide && s.pairWide]}>
      <View style={s.brand}>
        <View style={s.logoDisc}><Image source={require('../../assets/mark.png')} style={s.logo} accessibilityIgnoresInvertColors /></View>
        <Wordmark width={190} />
        <Text style={[s.brandLine, { fontFamily: font(lang, '500') }]}>{t('Menu screen')}</Text>
      </View>
      <View style={[s.card, wide && { flex: 1, maxWidth: 520 }]}>
        <View style={{ gap: space.xs }}>
          <T size="xl" weight="600">{t('Link this TV')}</T>
          <T muted>{t('On the ERP website, open Menu Screens, press Link a TV beside the screen, and type this code.')}</T>
        </View>
        <View style={s.codeBox} accessible accessibilityLabel={view.code ?? t('Getting a code…')}>
          {view.code
            ? <Text style={s.code} numberOfLines={1} adjustsFontSizeToFit>{showCode(view.code)}</Text>
            : <T muted size="lg">{t('Getting a code…')}</T>}
        </View>
        {view.problem === 'offline' ? <Note tone="bad">{t('No internet. The TV keeps trying.')}</Note> : null}
        {view.problem === 'busy' ? <Note tone="warn">{t('Too many codes were asked for from this network. The TV tries again in a few minutes.')}</Note> : null}
        {!view.problem ? <T muted size="sm">{t('The code is replaced every 15 minutes.')}</T> : null}
        <PowerOnNote power={power} t={t} />
        {power.missing === null ? null : <View style={s.choices}>
          {power.missing ? <Choice first main lang={lang} label={t('Open by itself after a power cut')} onPress={power.ask} /> : null}
          <Choice first={!power.missing} lang={lang === 'ar' ? 'en' : 'ar'} label={lang === 'ar' ? 'English' : 'العربية'} onPress={onLang} />
          <Choice lang={lang} label={t('Show a sample')} onPress={onSample} />
          {/* a TV has no keyboard to sign in with; a tablet or phone can go back to being a person's device */}
          {IS_TV ? null : <Choice lang={lang} label={t('Sign in instead')} onPress={onLeave} />}
        </View>}
      </View>
      </ScrollView>
    </LinearGradient>
  );
}

// ── linked, but nothing on the screen (yet) ──
function Idle({ view, t, lang }: { view: Extract<TvView, { kind: 'idle' }>; t: Tr; lang: 'en' | 'ar' }) {
  if (view.why === 'closed') return <View style={s.closed} />;   // closed hours: nothing but black
  const say = view.why === 'off' ? 'This screen is switched off. Ask marketing.'
    : view.why === 'empty' ? 'Nothing to play yet. Marketing chooses what this screen shows.'
    : view.why === 'loading' ? 'Getting the pictures and videos…' : '';
  return (
    <View style={s.idle}>
      <Image source={require('../../assets/mark.png')} style={s.idleMark} accessibilityIgnoresInvertColors />
      {view.screen ? <Text style={[s.idleName, { fontFamily: font(lang, '600') }]}>{screenLabel(view.screen)}</Text> : null}
      {say ? <Text style={[s.idleSay, { fontFamily: font(lang, '400') }]}>{t(say)}</Text> : null}
      {view.why === 'loading' && view.total > 0 ? <Text style={[s.idleSay, { fontFamily: font('en', '500'), writingDirection: 'ltr' }]}>{`${view.done} / ${view.total}`}</Text> : null}
    </View>
  );
}

// ── not linked: a sample, so the TV can be tried (and reviewed) before marketing links it ──
function Sample({ t, lang }: { t: Tr; lang: 'en' | 'ar' }) {
  // the slide before stays underneath while the next one fades in over it, as pictures do on a linked screen
  const [at, setAt] = useState<{ n: number; under: number | null }>({ n: 0, under: null });
  useEffect(() => {
    const h = setInterval(() => setAt((x) => ({ n: (x.n + 1) % SAMPLE_LOOKS.length, under: x.n })), SAMPLE_MS);
    return () => clearInterval(h);
  }, []);
  return (
    <>
      {at.under === null ? null : <SampleSlide key={`under${at.under}`} n={at.under} still t={t} lang={lang} />}
      <SampleSlide key={at.n} n={at.n} t={t} lang={lang} />
    </>
  );
}
function SampleSlide({ n, still, t, lang }: { n: number; still?: boolean; t: Tr; lang: 'en' | 'ar' }) {
  const shown = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => { if (!still) Animated.timing(shown, { toValue: 1, duration: FADE_MS, useNativeDriver: true }).start(); }, [shown, still]);
  const look = SAMPLE_LOOKS[n];
  const dark = look !== 'light';
  return (
    <Animated.View style={[s.fill, { opacity: shown }]}>
      <LinearGradient colors={look === 'brand' ? grad.stage.colors : look === 'light' ? [color.goldTint, '#ffffff'] : ['#000', '#000']}
        locations={look === 'brand' ? grad.stage.locations : [0, 1]} start={{ x: 0.1, y: 0 }} end={{ x: 0.6, y: 1 }} style={s.sample}>
        <Wordmark tone={dark ? 'light' : 'dark'} width={260} />
        <Text style={[s.idleName, { fontFamily: font(lang, '600'), color: dark ? '#fff' : color.ink }]}>{t('Sample {n} of {total}', { n: n + 1, total: SAMPLE_LOOKS.length })}</Text>
        <Text style={[s.idleSay, { fontFamily: font(lang, '400'), color: dark ? color.gold200 : color.ink }]}>{t('Link this TV to show your own pictures and videos here.')}</Text>
        <Text style={[s.idleSay, { fontFamily: font(lang, '400'), fontSize: text.md }, !dark && { color: color.ink }]}>{t('Press Back to return to the code.')}</Text>
      </LinearGradient>
    </Animated.View>
  );
}

// ── playing: one picture or video gives way to the next with a short fade ──
function Stage({ view, engine }: { view: Playing; engine: TvEngine }) {
  const { width, height } = useWindowDimensions();
  const [layers, setLayers] = useState<Playing[]>([view]);
  useEffect(() => {
    setLayers((l) => (l[l.length - 1]?.turn === view.turn ? l : [...l.slice(-1), view]));
    const h = setTimeout(() => setLayers((l) => l.slice(-1)), FADE_MS + 200);
    return () => clearTimeout(h);
  }, [view]);
  return (
    <View style={[s.stage, turned(width, height, view.rotate)]}>
      {layers.map((l) => <Layer key={l.turn} item={l} engine={engine} />)}
    </View>
  );
}
// a screen mounted on its side: what it shows is turned to match (as the website's player does)
function turned(width: number, height: number, rotate: number) {
  const side = rotate === 90 || rotate === 270;
  const w = side ? height : width;
  const h = side ? width : height;
  return { left: (width - w) / 2, top: (height - h) / 2, width: w, height: h, transform: [{ rotate: `${rotate || 0}deg` }] };
}

// ── an urgent message in words: a title and a few lines, read from across the room ──
function Notice({ view }: { view: Words }) {
  const { width, height } = useWindowDimensions();
  const box = turned(width, height, view.rotate);
  const size = noticeSize(box.width, box.height, view.title, view.body);
  const lang = wordsLang(`${view.title} ${view.body}`);
  return (
    <View style={[s.stage, box]} accessible accessibilityRole="alert" accessibilityLabel={`${view.title} ${view.body}`.trim()}>
      <LinearGradient colors={grad.stage.colors} locations={grad.stage.locations} start={{ x: 0.1, y: 0 }} end={{ x: 0.6, y: 1 }} style={[s.notice, { padding: size.pad, gap: size.gap }]}>
        {view.title ? <Text style={[s.noticeTitle, { fontFamily: font(lang, '700'), fontSize: size.title, lineHeight: Math.round(size.title * 1.3) }]}>{view.title}</Text> : null}
        {view.title && view.body ? <View style={[s.noticeRule, { width: size.title * 2 }]} /> : null}
        {view.body ? <Text style={[s.noticeBody, { fontFamily: font(lang, '500'), fontSize: size.body, lineHeight: Math.round(size.body * 1.5) }]}>{view.body}</Text> : null}
      </LinearGradient>
    </View>
  );
}
function Layer({ item, engine }: { item: Playing; engine: TvEngine }) {
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(shown, { toValue: 1, duration: FADE_MS, useNativeDriver: true }).start(); }, [shown]);
  return (
    <Animated.View style={[s.fill, { opacity: shown }]}>
      {item.media.kind === 'VIDEO'
        ? <Video uri={item.uri} turn={item.turn} engine={engine} />
        : <Image source={{ uri: item.uri }} style={s.fill} resizeMode="contain" fadeDuration={0} onError={() => engine.mediaFailed(item.turn)} accessibilityIgnoresInvertColors />}
    </Animated.View>
  );
}
// Videos play without sound: a menu screen stands beside the till.
function Video({ uri, turn, engine }: { uri: string; turn: number; engine: TvEngine }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = false; p.muted = true; p.play(); });
  useEventListener(player, 'playToEnd', () => engine.videoEnded(turn));
  useEventListener(player, 'statusChange', ({ status }) => { if (status === 'error') engine.mediaFailed(turn); });
  useEventListener(player, 'sourceLoad', ({ duration }) => engine.videoLength(turn, duration));
  return <VideoView player={player} style={s.fill} contentFit="contain" nativeControls={false} />;
}

// ── the app's own updates, in the menu behind the Back button ──
// The words for where an update stands; the buttons are in the menu.
function UpdateNote({ view, t }: { view: TvUpdateView; t: Tr }) {
  if (view.kind === 'looking') return <Note>{t('Looking for updates…')}</Note>;
  if (view.kind === 'newest') return <Note tone="ok">{t('This is the newest version.')}</Note>;
  if (view.kind === 'found') return <Note tone="warn">{t(view.auto ? 'Version {v} is out. It installs by itself at night.' : 'Version {v} is out. Press Update now.', { v: view.version })}</Note>;
  if (view.kind === 'getting') return <Note>{t('Downloading version {v}: {n}%', { v: view.version, n: view.percent })}</Note>;
  if (view.kind === 'installing') return <Note>{t('Installing. If the TV asks, choose Update. The app closes and opens again; if it does not, open First Taste Co.')}</Note>;
  if (view.kind === 'failed') return <Note tone="bad">{t(view.why === 'offline' ? 'No internet. Try again in a moment.' : view.why === 'room' ? 'The TV has no room for the update. Remove an app you do not use, then try again.' : 'The update did not work. Try again, or install the file from the download page.')}</Note>;
  return null;
}

// ── the Back button: which screen this is, and unlinking ──
function Menu({ t, lang, label, playing, version, updater, token, onClose, onUnlink }: { t: Tr; lang: 'en' | 'ar'; label: string; playing: string; version: string; updater: TvUpdater; token: string | null; onClose: () => void; onUnlink: () => void }) {
  const [sure, setSure] = useState(false);
  const askedAt = useRef(0);
  const power = usePowerOn();
  const update = useSyncExternalStore(updater.subscribe, updater.current, updater.current);
  // the question Android asks lies over the app: back in front with the old version, it was refused or did not work
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void updater.back(); });
    return () => sub.remove();
  }, [updater]);
  const waits = update.kind === 'looking' || update.kind === 'getting' || update.kind === 'installing';
  const unlink = () => {
    if (!sure) { askedAt.current = Date.now(); setSure(true); return; }
    if (Date.now() - askedAt.current >= SURE_WAIT_MS) onUnlink();
  };
  return (
    <View style={s.veil}>
      <View style={[s.card, { maxWidth: 460, width: '90%' }]}>
        <View style={{ gap: space.xs }}>
          <T size="xl" weight="600">{t('Menu screen')}</T>
          {label ? <T weight="500">{label}</T> : null}
          {playing ? <T muted>{t('Playing now: {name}', { name: playing })}</T> : null}
          {version ? <T muted size="sm">{t('App version {v}', { v: version })}</T> : null}
        </View>
        {sure ? <Note tone="warn">{t('This TV will stop playing and show a new code. Marketing has to link it again.')}</Note> : null}
        <PowerOnNote power={power} t={t} />
        {sure ? null : <UpdateNote view={update} t={t} />}
        {power.missing === null ? null : <View style={s.choices}>
          {power.missing ? <Choice first main lang={lang} label={t('Open by itself after a power cut')} onPress={power.ask} /> : null}
          <Choice first={!power.missing} lang={lang} label={t('Keep playing')} onPress={onClose} />
          {/* it stays in its place while it works, so the remote does not lose it; a press meanwhile does nothing */}
          {update.kind === 'none' ? null : <Choice lang={lang} label={t(update.kind === 'found' ? 'Update now' : 'Search for updates')}
            onPress={() => { if (waits) return; void (update.kind === 'found' ? updater.update(token) : updater.search(token)); }} />}
          <Choice danger lang={lang} label={t(sure ? 'Yes, unlink this TV' : 'Unlink this TV')} onPress={unlink} />
        </View>}
        {Platform.OS === 'android' ? <T muted size="sm">{t('Press Back to close the app.')}</T> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  fill: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', backgroundColor: '#000' },
  stage: { position: 'absolute', backgroundColor: '#000', overflow: 'hidden' },
  pair: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.xl },
  pairWide: { flexDirection: 'row', gap: space.xxl * 2, paddingHorizontal: space.xxl * 2 },
  brand: { alignItems: 'center', gap: space.lg },
  logoDisc: { width: 104, height: 104, borderRadius: 52, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: color.gold400 },
  logo: { width: 66, height: 66 },
  brandLine: { color: color.gold200, fontSize: text.md, textAlign: 'center', letterSpacing: 0.4, marginTop: -space.sm },
  card: { alignSelf: 'center', width: '100%', maxWidth: 420, backgroundColor: '#fff', borderRadius: radius.xl, padding: space.xl, gap: space.lg, borderWidth: 1, borderColor: 'rgba(246,224,168,0.6)' },
  codeBox: { minHeight: CODE_SIZE + space.xl * 2, borderRadius: radius.lg, backgroundColor: color.goldTint, borderWidth: 1, borderColor: color.gold400, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg, direction: 'ltr' },
  code: { fontFamily: font('en', '700'), fontSize: CODE_SIZE, color: color.ink, letterSpacing: 4, writingDirection: 'ltr' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  // the shared Button's plain kind, plus a ring that shows which one the remote has chosen
  choice: { minHeight: TAP, paddingHorizontal: 24, borderRadius: radius.lg, borderWidth: 1, borderColor: brand.line2, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  choiceOn: { borderColor: color.gold400, backgroundColor: color.goldTint, boxShadow: `0 0 0 3px ${color.gold400}` },
  choiceMain: { borderColor: 'transparent' },
  choiceFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: radius.lg },
  idle: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xxl },
  closed: { flex: 1, backgroundColor: '#000' },
  idleMark: { width: 72, height: 72, opacity: 0.9 },
  idleName: { color: '#fff', fontSize: text.xxl, textAlign: 'center' },
  idleSay: { color: 'rgba(255,255,255,0.72)', fontSize: text.lg, textAlign: 'center' },
  sample: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xxl },
  notice: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  noticeTitle: { color: '#fff', textAlign: 'center' },
  noticeRule: { height: 4, borderRadius: radius.full, backgroundColor: color.gold400 },
  noticeBody: { color: color.gold200, textAlign: 'center' },
  veil: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
});
