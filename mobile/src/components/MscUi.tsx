// Menu Screens building blocks: a picture's thumbnail (fetched with the person's sign-in), the screens picker with its
// quick buttons, an optional date or time, and the sheet that shows new screen logins once.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Alert, Image, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateTimeField } from '@/components/DateTimeField';
import { Toggle } from '@/components/StockUi';
import { Button, Note, T } from '@/components/ui';
import { API_URL, authHeaders } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { loginsText, pickScreens, type MsGroup, type MsLogin, type MsMedia, type MsScreen } from '@/lib/msc-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

const cache = new Map<string, string>();
/** A picture of the ERP, fetched with the person's sign-in; null when it cannot be had. */
export async function erpPicture(path: string): Promise<string | null> {
  const r = await fetch(`${API_URL}${path}`, { headers: authHeaders() });
  if (!r.ok) return null;
  const blob = await r.blob();
  return Platform.OS === 'web' ? URL.createObjectURL(blob)
    : new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => no(f.error); f.readAsDataURL(blob); });
}
async function pictureUri(m: MsMedia): Promise<string | null> {
  if (m.kind !== 'IMAGE' || m.parts !== 1) return null; // a picture over 3 MB is kept in parts: no thumbnail
  const hit = cache.get(m.file_key);
  if (hit) return hit;
  const uri = await erpPicture(`/api/screen/media/${m.file_key}/0`);
  if (uri) cache.set(m.file_key, uri);
  return uri;
}

export function MsThumb({ m, w = 96 }: { m: MsMedia | undefined; w?: number }) {
  const [uri, setUri] = useState<string | null>(m ? cache.get(m.file_key) ?? null : null);
  useEffect(() => { if (m) pictureUri(m).then(setUri, () => setUri(null)); }, [m?.file_key]); // eslint-disable-line react-hooks/exhaustive-deps
  const h = Math.round((w * 9) / 16);
  return (
    <View style={[s.thumb, { width: w, height: h }]}>
      {uri ? <Image source={{ uri }} style={{ width: w, height: h }} resizeMode="cover" accessibilityIgnoresInvertColors />
        : <Ionicons name={m?.kind === 'VIDEO' ? 'play' : 'image-outline'} size={Math.round(h / 2.4)} color="#fff" />}
    </View>
  );
}

/** One screen as people say it: the branch and the screen's number. */
export function useScreenName() {
  const { t } = useSession();
  return (x: { branch_name?: string; slot?: number }) => `${x.branch_name ?? ''} · ${t('Screen')} ${x.slot ?? ''}`;
}

/** The screens with these ids by name, six at most. */
export function WhichScreens({ ids, screens }: { ids: number[]; screens: MsScreen[] }) {
  const { t } = useSession();
  const name = useScreenName();
  const list = ids.map((id) => screens.find((x) => x.id === id)).filter((x): x is MsScreen => !!x);
  return <View>{list.slice(0, 6).map((x) => <T key={x.id} size="sm">{name(x)}</T>)}{ids.length > 6 ? <T size="xs" muted>{`+ ${ids.length - 6} ${t('more')}`}</T> : null}</View>;
}

/** A date or a time that may stay empty: its label with the value, the phone's picker, and a button that empties it. */
export function MsWhen({ mode, label, value, onChange, min }: { mode: 'date' | 'time'; label: string; value: string; onChange: (v: string) => void; min?: string }) {
  const { t } = useSession();
  return (
    <View style={{ gap: 6 }}>
      <T size="sm" weight="500" color={color.ink2}>{`${label}${value ? ` · ${mode === 'date' ? fmtDate(value) : value}` : ''}`}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <DateTimeField mode={mode} value={value} min={min} onChange={onChange} label={label} />
        {value ? <Button small kind="plain" label={t('Clear')} onPress={() => onChange('')} /> : null}
      </View>
    </View>
  );
}

export function ScreenPicker({ screens, value, onChange, groups = [] }: { screens: MsScreen[]; value: number[]; onChange: (ids: number[]) => void; groups?: MsGroup[] }) {
  const { t } = useSession();
  const on = screens.filter((x) => x.active);
  const slots = [...new Set(on.map((x) => x.slot))].sort();
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Button small kind="plain" label={t('All screens')} onPress={() => onChange(pickScreens(screens, value, 'all'))} />
        {slots.map((n) => <Button key={n} small kind="plain" label={`${t('Every screen')} ${n}`} onPress={() => onChange(pickScreens(screens, value, n))} />)}
        {groups.map((g) => <Button key={`g${g.id}`} small kind="plain" label={g.name} onPress={() => onChange(pickScreens(screens, value, g.screen_ids))} />)}
        <Button small kind="plain" label={t('None')} onPress={() => onChange(pickScreens(screens, value, 'none'))} />
      </View>
      {on.length ? on.map((x) => (
        <Toggle key={x.id} on={value.includes(x.id)} label={`${x.branch_name} · ${t('Screen')} ${x.slot}${x.name ? ` · ${x.name}` : ''}`}
          onChange={() => onChange(value.includes(x.id) ? value.filter((i) => i !== x.id) : [...value, x.id])} />
      )) : <T size="sm" muted>{t('No screens yet')}</T>}
    </View>
  );
}

/** New screen logins, shown once: the passwords cannot be seen again. */
export function LoginsSheet({ made, onClose }: { made: MsLogin[] | null; onClose: () => void }) {
  const { t } = useSession();
  const insets = useSafeAreaInsets();
  const shareText = (message: string) => { Share.share({ message }).catch(() => Alert.alert(t('Sharing is not available on this device'))); };
  if (!made) return null;
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[s.sheet, { paddingBottom: insets.bottom + space.md }]}>
        <View style={s.head}>
          <T size="lg" weight="700" style={{ flex: 1 }}>{t('Screen logins')}</T>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('Done')} hitSlop={12}><Ionicons name="close" size={24} color={color.ink} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ gap: space.md, padding: space.lg }}>
          <Note tone="warn">{t('Write these down now: the passwords are not shown again. If one is lost, give that screen a new password.')}</Note>
          {made.map((m) => (
            <View key={`${m.username}`} style={s.login}>
              <T weight="700">{`${m.branch_name} · ${t('Screen')} ${m.slot}`}</T>
              <View style={s.row}><T size="sm" muted style={{ flex: 1 }}>{t('Username')}</T><T size="sm" weight="600" style={s.code}>{m.username}</T></View>
              <View style={s.row}><T size="sm" muted style={{ flex: 1 }}>{t('Password')}</T><T size="sm" weight="600" style={s.code}>{m.password}</T></View>
            </View>
          ))}
          <T size="sm" muted>{t('On the TV: open the ERP website, sign in with the username and password, and it starts playing. Press any button on the remote once to fill the whole screen.')}</T>
          <Button label={t('Share or print the logins')} icon="share-outline" kind="plain"
            onPress={() => shareText(loginsText(made, { screen: t('Screen'), user: t('Username'), pass: t('Password') }))} />
          <Button label={t('Done')} icon="checkmark" onPress={onClose} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  thumb: { backgroundColor: '#111', borderRadius: 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  sheet: { flex: 1, backgroundColor: color.bg },
  head: { flexDirection: 'row', alignItems: 'center', padding: space.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  login: { gap: 4, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.line, backgroundColor: color.panel },
  row: { flexDirection: 'row', alignItems: 'center' },
  code: { fontVariant: ['tabular-nums'] },
});
