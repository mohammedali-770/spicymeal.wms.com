import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { useEventListener } from 'expo';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, BackHandler, Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Note, T, Wordmark } from '@/components/ui';
import { useSession } from '@/lib/session';
import { color as brand, company, font, radius, space, text, TAP } from '@/lib/theme';
import { TvEngine, screenLabel, showCode, type TvView } from '@/lib/tv-core';
import { tvFiles } from '@/lib/tv-files';
import { IS_TV, setTvMode } from '@/lib/tv-mode';
import { tvNet, tvStore } from '@/lib/tv-net';

// TV mode: this app on a branch TV. Nobody signs in. The TV shows a code, marketing types it in Menu Screens on the
// website, and from then on the TV plays that screen's pictures and videos by itself, also with no internet.
// What happens when is in src/lib/tv-core.ts; this file only draws it.

// The linking screen wears the company's look, like sign-in and unlock.
const { color, grad } = company;
const CODE_SIZE = 56;      // the code is read from across the room
const FADE_MS = 400;       // one picture gives way to the next
const MENU_HOLD_MS = 1500; // a long press on a tablet opens what the Back button opens on a TV
const SURE_WAIT_MS = 1500; // a second press right after the first (a held OK button) does not unlink

type Playing = Extract<TvView, { kind: 'playing' }>;

export default function Tv() {
  const { t, lang, setLang } = useSession();
  // A menu screen never dims or sleeps. (Where the device refuses, the screen still plays.)
  useEffect(() => {
    void activateKeepAwakeAsync('tv').catch(() => {});
    return () => { void deactivateKeepAwake('tv').catch(() => {}); };
  }, []);
  const engine = useMemo(() => new TvEngine({
    net: tvNet, files: tvFiles, store: tvStore,
    now: () => Date.now(),
    later: (fn, ms) => setTimeout(fn, ms),
    cancel: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    info: { model: Device.modelName, os: [Device.osName, Device.osVersion].filter(Boolean).join(' ') || null, app_version: Constants.expoConfig?.version ?? null },
  }), []);
  const view = useSyncExternalStore(engine.subscribe, engine.current, engine.current);
  useEffect(() => { void engine.start(); return () => engine.stop(); }, [engine]);

  // The Back button of the remote (or a long press) shows which screen this is, and the way out.
  const [menu, setMenu] = useState(false);
  const linked = view.kind !== 'pairing';
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setMenu((m) => (linked ? !m : false)); return true; });
    return () => sub.remove();
  }, [linked]);
  useEffect(() => { if (!linked) setMenu(false); }, [linked]);

  const unlink = async () => {
    setMenu(false);
    await engine.leave();
    if (IS_TV) await engine.start(); // a TV shows a new code
    else await setTvMode(false);     // a phone or tablet goes back to the sign-in
  };

  return (
    <View style={s.root}>
      <StatusBar hidden />
      {view.kind === 'pairing' ? (
        <Pairing view={view} t={t} lang={lang} onLang={() => setLang(lang === 'ar' ? 'en' : 'ar')} onLeave={() => { void setTvMode(false); }} />
      ) : (
        <Pressable style={s.fill} onLongPress={() => setMenu(true)} delayLongPress={MENU_HOLD_MS} accessible={false} focusable={false}>
          {view.kind === 'playing' ? <Stage view={view} engine={engine} /> : <Idle view={view} t={t} lang={lang} />}
        </Pressable>
      )}
      {menu && linked ? (
        <Menu t={t} lang={lang} label={screenLabel(view.kind === 'playing' ? view.screen : view.kind === 'idle' ? view.screen : null)} playing={engine.playingLabel()}
          version={Constants.expoConfig?.version ?? ''} onClose={() => setMenu(false)} onUnlink={() => { void unlink(); }} />
      ) : null}
    </View>
  );
}

type Tr = (p: string, v?: Record<string, string | number>) => string;

// ── a button a remote control can reach: it shows which one is chosen ──
function Choice({ label, onPress, lang, danger, first }: { label: string; onPress: () => void; lang: 'en' | 'ar'; danger?: boolean; first?: boolean }) {
  const [on, setOn] = useState(false);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress}
      onFocus={() => setOn(true)} onBlur={() => setOn(false)} hasTVPreferredFocus={first}
      style={({ pressed }) => [s.choice, danger && { borderColor: brand.bad }, on && s.choiceOn, { transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
      <Text style={{ color: danger ? brand.bad : brand.ink, fontFamily: font(lang, '600'), fontSize: text.md }}>{label}</Text>
    </Pressable>
  );
}

// ── not linked yet: the code ──
function Pairing({ view, t, lang, onLang, onLeave }: { view: Extract<TvView, { kind: 'pairing' }>; t: Tr; lang: 'en' | 'ar'; onLang: () => void; onLeave: () => void }) {
  const { width, height } = useWindowDimensions();
  const wide = width > height && width >= 700; // a TV: the brand beside the card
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
        <View style={s.choices}>
          <Choice first lang={lang === 'ar' ? 'en' : 'ar'} label={lang === 'ar' ? 'English' : 'العربية'} onPress={onLang} />
          {/* a TV has no keyboard to sign in with; a tablet or phone can go back to being a person's device */}
          {IS_TV ? null : <Choice lang={lang} label={t('Sign in instead')} onPress={onLeave} />}
        </View>
      </View>
      </ScrollView>
    </LinearGradient>
  );
}

// ── linked, but nothing on the screen (yet) ──
function Idle({ view, t, lang }: { view: Extract<TvView, { kind: 'idle' }>; t: Tr; lang: 'en' | 'ar' }) {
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

// ── playing: one picture or video gives way to the next with a short fade ──
function Stage({ view, engine }: { view: Playing; engine: TvEngine }) {
  const { width, height } = useWindowDimensions();
  const [layers, setLayers] = useState<Playing[]>([view]);
  useEffect(() => {
    setLayers((l) => (l[l.length - 1]?.turn === view.turn ? l : [...l.slice(-1), view]));
    const h = setTimeout(() => setLayers((l) => l.slice(-1)), FADE_MS + 200);
    return () => clearTimeout(h);
  }, [view]);
  // a screen mounted on its side: the picture is turned to match (as the website's player does)
  const side = view.rotate === 90 || view.rotate === 270;
  const w = side ? height : width;
  const h = side ? width : height;
  return (
    <View style={[s.stage, { left: (width - w) / 2, top: (height - h) / 2, width: w, height: h, transform: [{ rotate: `${view.rotate || 0}deg` }] }]}>
      {layers.map((l) => <Layer key={l.turn} item={l} engine={engine} />)}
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

// ── the Back button: which screen this is, and unlinking ──
function Menu({ t, lang, label, playing, version, onClose, onUnlink }: { t: Tr; lang: 'en' | 'ar'; label: string; playing: string; version: string; onClose: () => void; onUnlink: () => void }) {
  const [sure, setSure] = useState(false);
  const askedAt = useRef(0);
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
        <View style={s.choices}>
          <Choice first lang={lang} label={t('Keep playing')} onPress={onClose} />
          <Choice danger lang={lang} label={t(sure ? 'Yes, unlink this TV' : 'Unlink this TV')} onPress={unlink} />
        </View>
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
  idle: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xxl },
  idleMark: { width: 72, height: 72, opacity: 0.9 },
  idleName: { color: '#fff', fontSize: text.xxl, textAlign: 'center' },
  idleSay: { color: 'rgba(255,255,255,0.72)', fontSize: text.lg, textAlign: 'center' },
  veil: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
});
