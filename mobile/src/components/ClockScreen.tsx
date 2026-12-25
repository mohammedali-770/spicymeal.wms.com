// Clock in and out, native: one big button, the phone's location and a live selfie from the front camera.
// Same rules as the website's "Clock In & Out" (MeClock in public/hr.js): one approved phone per person (a key kept
// on the phone), location checked against the workplace pin, and a punch with no signal kept on the phone and sent
// later. The time is always the server's, never the phone's clock: the phone only measures how long the punch waited.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AwardCards } from '@/components/AwardCards';
import { openScreen } from '@/components/Launcher';
import { ScanButton } from '@/components/MaintRegUi';
import { Badge, Button, Card, CardDivider, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { hmm, inNowWith, messagePhrase, newDeviceKey, punchBody, shiftLine, statusOf, validDeviceKey, type MyToday, type PunchResult } from '@/lib/clock-core';
import { fmtDate } from '@/lib/format';
import { PUNCH_PATH, realNow } from '@/lib/real-time';
import { useSession } from '@/lib/session';
import { steadyNow } from '@/lib/steady-clock';
import { prefs } from '@/lib/storage';
import { color, grad, space } from '@/lib/theme';
import { useCached } from '@/lib/useCached';

async function deviceKey(): Promise<string> {
  const k = await prefs.get('hr.device');
  if (validDeviceKey(k)) return k;
  const n = newDeviceKey(Crypto.getRandomBytes(18));
  await prefs.set('hr.device', n);
  return n;
}
const deviceLabel = () => (Platform.OS === 'ios' ? (Platform.isPad ? 'iPad' : 'iPhone') : Platform.OS === 'android' ? 'Android phone' : 'Device');

type Where = { lat: number; lng: number; accuracy: number | null; mocked?: boolean };
type Step = 'idle' | 'locating' | 'camera' | 'sending';

export function ClockScreen() {
  const { t, send, user, lang, pending } = useSession();
  const q = useCached<MyToday>('hr.today', '/api/hr/me/today');
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>('idle');
  const [where, setWhere] = useState<Where | null>(null);
  const [done, setDone] = useState<{ kind: 'IN' | 'OUT'; at: string | null; queued: boolean; note?: string } | null>(null);
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 15_000); return () => clearInterval(id); }, []);

  const tr = (m: string) => { const p = messagePhrase(m); return t(p.phrase, p.vars); };
  const fail = (m: string) => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); Alert.alert(t('Not clocked'), tr(m)); };

  if (q.isPending) return <Loading />;
  if (q.isError || !q.data) {
    return (
      <View style={s.wrap}>
        <Note tone="bad">{tr(q.error?.message || 'Something went wrong')}</Note>
        <Button label={t('Try again')} onPress={() => { void q.refetch(); }} />
      </View>
    );
  }
  const r = q.data.data;
  const d = r.today;
  const inNow = inNowWith(!!r.clocked_in, pending);
  const kind: 'IN' | 'OUT' = inNow ? 'OUT' : 'IN';
  const line = shiftLine(d);

  // 1. where the phone is
  const start = async () => {
    setDone(null);
    setStep('locating');
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setStep('idle');
        Alert.alert(t('Location is needed'), t('Allow location for this app to clock in'), [
          { text: t('Cancel'), style: 'cancel' }, { text: t('Open settings'), onPress: () => { void Linking.openSettings(); } },
        ]);
        return;
      }
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setWhere({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, mocked: p.mocked });
      setStep('camera');
    } catch {
      setStep('idle');
      fail('Your location could not be found. Go outside or near a window and try again.');
    }
  };

  // 2. the selfie is taken, 3. the punch is sent (or kept for later)
  const punch = async (photo: string) => {
    if (!where) return;
    const pressed = steadyNow();
    setStep('sending');
    const input = { kind, ...where, selfie: photo, deviceKey: await deviceKey(), deviceLabel: deviceLabel(), now: new Date(), pressed };
    try {
      const out = await api<PunchResult>('POST', PUNCH_PATH, punchBody(input));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setDone({ kind, at: out.at, queued: false, note: out.flags.includes('NO_PIN') ? 'Saved. Your workplace is not on the map yet; HR will check this punch.' : undefined });
    } catch (e) {
      if (e instanceof ApiError && (e.offline || e.status >= 500)) {
        // Without the count there is no way to know the real time later, so the punch is not kept.
        if (!pressed) { fail('No internet. Connect to the internet to clock in or out.'); return; }
        // send() tries once more when nothing else is waiting; a refusal then (phone not approved, too far away) is shown.
        try {
          const how = await send({ method: 'POST', path: PUNCH_PATH, body: punchBody(input, true), label: kind === 'IN' ? 'Clock in' : 'Clock out' });
          void Haptics.notificationAsync(how === 'sent' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
          const real = realNow(pressed);
          setDone({ kind, at: real === null ? null : new Date(real).toISOString(), queued: how === 'queued' });
        } catch (e2) { fail((e2 as Error).message); }
      } else fail((e as Error).message);
    } finally {
      setStep('idle');
      setWhere(null);
      await qc.invalidateQueries({ queryKey: ['hr.today'] });
    }
  };

  // The big clock shows the time a punch would get now: the server's, not the phone's. Unknown until the server answers once.
  const real = realNow(steadyNow());
  const clock = real === null ? '--:--' : hhmmLocal(new Date(real).toISOString());
  const busy = step === 'locating' || step === 'sending';

  return (
    <ScrollView contentContainerStyle={s.wrap} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
      <PageHead title={r.staff.name || user?.name || ''} sub={fmtDate(d.day)} icon="time" updatedAt={q.data.savedAt} />

      {r.device === 'PENDING' ? <Note tone="warn">{t('A new phone is waiting for HR to approve it.')}</Note> : null}
      {r.device === 'REFUSED' ? <Note tone="bad">{t('HR did not approve this phone for clocking in. Use your approved phone or ask HR.')}</Note> : null}
      {done ? (
        <Note tone={done.queued ? 'warn' : 'ok'}>
          {done.queued ? t('No internet: the punch is kept on this phone and sent when you are back online')
            : done.at ? t(done.kind === 'IN' ? 'Clocked in at {t}' : 'Clocked out at {t}', { t: hhmmLocal(done.at) }) : t(done.kind === 'IN' ? 'Clocked in' : 'Clocked out')}
          {done.note ? `\n${t(done.note)}` : ''}
        </Note>
      ) : null}

      <LinearGradient colors={grad.stage.colors} locations={grad.stage.locations} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
        <T size="sm" weight="500" color="rgba(246,239,226,0.85)" style={{ textAlign: 'center' }}>{t(line.phrase, line.vars)}</T>
        <T size="xxxl" weight="700" color="#fff" style={s.clock}>{clock}</T>
        <T size="md" weight="600" color={color.gold200} style={{ textAlign: 'center' }}>
          {inNow && r.clocked_in ? t('In since {t}', { t: r.clocked_in.since }) : inNow ? t('Clocked in, waiting for a signal') : d.out ? t('Out at {t}', { t: d.out }) : t('Not clocked in')}
        </T>
        {d.status.length ? (
          <View style={s.badges}>{d.status.map((k) => { const [l, tone] = statusOf(k); return <Badge key={k} label={t(l)} tone={tone} />; })}</View>
        ) : null}
        <Pressable
          onPress={start} disabled={busy || step === 'camera'} accessibilityRole="button" accessibilityLabel={t(inNow ? 'Clock out' : 'Clock in')}
          style={({ pressed }) => [s.big, inNow ? s.bigOut : s.bigIn, pressed && { transform: [{ scale: 0.97 }] }]}
        >
          {busy ? <ActivityIndicator color={inNow ? '#fff' : color.accent} size="large" /> : (
            <>
              <Ionicons name={inNow ? 'log-out-outline' : 'finger-print'} size={44} color={inNow ? '#fff' : color.accent} />
              <T size="xl" weight="700" color={inNow ? '#fff' : color.accent}>{t(inNow ? 'Clock out' : 'Clock in')}</T>
            </>
          )}
        </Pressable>
        <T size="xs" color="rgba(246,239,226,0.8)" style={{ textAlign: 'center' }}>
          {step === 'locating' ? t('Finding your location…') : step === 'sending' ? t('Sending…') : t('Your location and a selfie are taken when you press the button.')}
        </T>
      </LinearGradient>

      {d.worked_min || d.late_min || d.extra_min ? (
        <View style={s.tiles}>
          <Tile label={t('Worked')} value={hmm(d.worked_min)} />
          <Tile label={t('Late')} value={hmm(d.late_min)} tone={d.late_min ? color.warn : undefined} />
          <Tile label={t('Extra time')} value={hmm(d.extra_min)} />
        </View>
      ) : null}

      <AwardCards />
      <Card title={t('Next two weeks')}>
        {r.next.map((x, i) => (
          <View key={x.day}>
            {i ? <CardDivider /> : null}
            <View style={s.row}>
              <T weight="600" style={{ width: 92 }}>{fmtDate(x.day)}</T>
              <View style={{ flex: 1 }}>
                {x.shift ? (
                  <>
                    <T>{x.shift.label} <T muted size="sm">{`${x.shift.from ?? ''}–${x.shift.to ?? ''}`}</T></T>
                    {x.shift.place ? <T muted size="sm">{x.shift.place}</T> : null}
                  </>
                ) : <T muted>{x.holiday ? x.holiday : x.off ? t('Day off') : '—'}</T>}
              </View>
            </View>
          </View>
        ))}
      </Card>

      <View style={s.links}>
        {([['#/me/attendance', 'My attendance', 'calendar-outline'], ['#/me/leave', 'My leave', 'airplane-outline'], ['#/me/swaps', 'Shift swaps', 'swap-horizontal-outline'], ['#/me/payslips', 'My payslips', 'cash-outline'], ['#/me/requests', 'Advances, letters and documents', 'document-text-outline']] as const).map(([href, label, icon]) => (
          <Pressable key={href} onPress={() => openScreen(href, user?.role)} style={({ pressed }) => [s.link, pressed && { opacity: 0.7 }]} accessibilityRole="button">
            <Ionicons name={icon} size={20} color={color.accent} />
            <T weight="600" style={{ flex: 1 }}>{t(label)}</T>
            <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={18} color={color.ink4} />
          </Pressable>
        ))}
      </View>

      {/* something broken at work: scan the label on it and report it (by voice or in words) */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' }}>
        <ScanButton small />
        <T size="sm" muted style={{ flex: 1 }}>{t('Equipment not working? Scan the label on it to report it.')}</T>
      </View>

      <SelfieCamera open={step === 'camera'} kind={kind} onCancel={() => { setStep('idle'); setWhere(null); }} onPhoto={punch} />
    </ScrollView>
  );
}

const hhmmLocal = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Riyadh' });

function Tile({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={s.tile}>
      <T size="xl" weight="700" color={tone ?? color.ink}>{value}</T>
      <T size="xs" muted>{label}</T>
    </View>
  );
}

// The front camera in a round frame. The photo is taken live (never from the gallery) and made small before sending.
function SelfieCamera({ open, kind, onCancel, onPhoto }: { open: boolean; kind: 'IN' | 'OUT'; onCancel: () => void; onPhoto: (base64: string) => void }) {
  const { t } = useSession();
  const insets = useSafeAreaInsets();
  const [perm, ask] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [taking, setTaking] = useState(false);
  useEffect(() => { if (open && perm && !perm.granted && perm.canAskAgain) void ask(); }, [open, perm, ask]);
  useEffect(() => { if (!open) { setReady(false); setTaking(false); } }, [open]);

  const shoot = async () => {
    if (!cam.current || taking) return;
    setTaking(true);
    try {
      const p = await cam.current.takePictureAsync({ quality: 0.7, skipProcessing: false });
      const small = await manipulateAsync(p.uri, [{ resize: { width: 480 } }], { compress: 0.6, format: SaveFormat.JPEG, base64: true });
      if (!small.base64) throw new Error('No photo');
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      onPhoto(small.base64);
    } catch {
      setTaking(false);
      Alert.alert(t('Not clocked'), t('The selfie could not be taken. Try again.'));
    }
  };

  return (
    <Modal visible={open} animationType="slide" presentationStyle="fullScreen" onRequestClose={onCancel}>
      <View style={{ flex: 1 }}>
        <View style={[s.camWrap, { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xl }]}>
          <T size="xl" weight="700" color="#fff" style={{ textAlign: 'center' }}>{t(kind === 'IN' ? 'Selfie to clock in' : 'Selfie to clock out')}</T>
          <T color="rgba(246,239,226,0.8)" style={{ textAlign: 'center' }}>{t('Look at the camera, then press the button.')}</T>
          <View style={s.circle}>
            {perm?.granted ? (
              <CameraView ref={cam} style={StyleSheet.absoluteFill} facing="front" mirror onCameraReady={() => setReady(true)} animateShutter={false} />
            ) : (
              <View style={s.noCam}>
                <Ionicons name="camera-outline" size={44} color={color.onOnyx} />
                <T color={color.onOnyx} style={{ textAlign: 'center' }}>{t('Allow the camera for this app to clock in')}</T>
                {perm && !perm.canAskAgain ? <Button small kind="dark" label={t('Open settings')} onPress={() => { void Linking.openSettings(); }} /> : null}
              </View>
            )}
          </View>
          <Pressable onPress={shoot} disabled={!ready || taking} accessibilityRole="button" accessibilityLabel={t(kind === 'IN' ? 'Clock in' : 'Clock out')}
            style={({ pressed }) => [s.shutter, (!ready || taking) && { opacity: 0.5 }, pressed && { transform: [{ scale: 0.94 }] }]}>
            {taking ? <ActivityIndicator color={color.accent} /> : <View style={s.shutterIn} />}
          </Pressable>
          <Button kind="plain" label={t('Cancel')} onPress={onCancel} />
        </View>
      </View>
    </Modal>
  );
}

// The Clock tab: the top bar and the screen.
export function ClockTab() {
  const { t } = useSession();
  return (
    <Screen>
      <TopBar title={t('Clock In & Out')} icon="time" />
      <ClockScreen />
    </Screen>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  hero: { borderRadius: 22, padding: space.xl, gap: space.sm, alignItems: 'center', overflow: 'hidden' },
  clock: { fontSize: 54, lineHeight: 64, letterSpacing: 1, textAlign: 'center', fontVariant: ['tabular-nums'] },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  big: { width: 176, height: 176, borderRadius: 88, alignItems: 'center', justifyContent: 'center', gap: 6, marginVertical: space.md, borderWidth: 6 },
  bigIn: { backgroundColor: '#fff', borderColor: 'rgba(243,229,171,0.9)', boxShadow: '0 14px 30px -10px rgba(30,20,21,0.6)' },
  bigOut: { backgroundColor: color.ink2, borderColor: 'rgba(230,165,170,0.85)', boxShadow: '0 14px 30px -10px rgba(30,20,21,0.6)' },
  tiles: { flexDirection: 'row', gap: space.sm },
  tile: { flex: 1, backgroundColor: color.panel, borderRadius: 14, padding: space.md, alignItems: 'center', borderWidth: 1, borderColor: color.line },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: 6 },
  links: { backgroundColor: color.panel, borderRadius: 14, borderWidth: 1, borderColor: color.line, overflow: 'hidden' },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line },
  camWrap: { flex: 1, backgroundColor: color.onyx, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xl, gap: space.lg },
  circle: { width: 280, height: 280, borderRadius: 140, overflow: 'hidden', borderWidth: 4, borderColor: color.gold400, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  noCam: { alignItems: 'center', gap: space.md, padding: space.xl },
  shutter: { width: 84, height: 84, borderRadius: 42, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: color.gold400 },
  shutterIn: { width: 62, height: 62, borderRadius: 31, backgroundColor: color.accent },
});
