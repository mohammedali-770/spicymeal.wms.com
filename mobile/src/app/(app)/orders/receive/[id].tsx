// Confirm a delivery (the website's BranchReceive): received quantities start at what was sent; change only what
// is different. A note and up to three photos go to the warehouse with the differences.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActionSheetIOS, Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { ActionBar, Failed, ItemName, Stepper, os } from '@/components/OrdersUi';
import { Card, Loading, Note, Button, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { readReceive, srcWord, type Order } from '@/lib/orders-core';
import { pickSmallPhoto } from '@/lib/pick-file';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

const MAX_PHOTOS = 3;

export default function Receive() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['orders', 'one', id], queryFn: () => api<Order>('GET', `/api/orders/${id}`) });
  const o = q.data;
  const lines = (o?.lines ?? []).filter((l) => (l.accepted_quantity ?? 0) > 0);
  const [got, setGot] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!o) return;
    if (o.status !== 'DISPATCHED') { router.replace({ pathname: '/orders/[id]', params: { id: String(o.id) } }); return; }
    setGot(Object.fromEntries(lines.map((l) => [l.item_id, String(l.accepted_quantity ?? 0)])));
  }, [o?.id, o?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = readReceive(lines, got);

  const leave = () => {
    const go = () => (router.canGoBack() ? router.back() : router.replace('/orders/receiving'));
    if (!dirty) return go();
    Alert.alert(t('Leave without saving?'), t('The quantities you entered are not saved.'), [{ text: t('Stay'), style: 'cancel' }, { text: t('Leave'), style: 'destructive', onPress: go }]);
  };
  const addPhoto = () => {
    const run = async (camera: boolean) => {
      try { const p = await pickSmallPhoto(camera); if (p) setPhotos((x) => [...x, p].slice(0, MAX_PHOTOS)); } catch (e) { Alert.alert(t((e as Error).message)); }
    };
    if (Platform.OS === 'ios') ActionSheetIOS.showActionSheetWithOptions({ options: [t('Take a photo'), t('Choose a photo'), t('Cancel')], cancelButtonIndex: 2 }, (i) => { if (i < 2) void run(i === 0); });
    else if (Platform.OS === 'web') void run(false);
    else Alert.alert(t('Add photo'), '', [{ text: t('Take a photo'), onPress: () => { void run(true); } }, { text: t('Choose a photo'), onPress: () => { void run(false); } }, { text: t('Cancel'), style: 'cancel' }]);
  };

  const confirm = () => {
    if (!o) return;
    const body = r.diffs.length
      ? t('These differences will be reported to the warehouse:') + '\n\n' + r.diffs.map((d) => t('{item}: sent {sent}, received {got}', { item: lang === 'ar' && d.item_name_ar ? d.item_name_ar : d.item_name, sent: d.sent, got: d.got })).join('\n')
      : t('All items received as sent.');
    Alert.alert(t('Confirm receiving?'), body, [{ text: t('Cancel'), style: 'cancel' }, {
      text: t('Confirm'), onPress: async () => {
        setBusy(true);
        try {
          await api('POST', `/api/branch/orders/${o.id}/receive`, { lines: r.out, notes });
          let failed = 0;
          for (const data of photos) { try { await api('POST', '/api/photos', { kind: 'RECEIVING', ref_id: o.id, data }); } catch { failed++; } }
          setDirty(false);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          await qc.invalidateQueries({ queryKey: ['orders'] });
          await qc.invalidateQueries({ queryKey: ['today'] });
          Alert.alert(r.diffs.length ? t(r.diffs.length > 1 ? 'Receiving confirmed — {n} differences reported to the warehouse' : 'Receiving confirmed — {n} difference reported to the warehouse', { n: r.diffs.length }) : t('Receiving confirmed'),
            failed ? t('{n} photo(s) could not be saved', { n: failed }) : undefined);
          router.replace({ pathname: '/orders/[id]', params: { id: String(o.id) } });
        } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
      },
    }]);
  };

  return (
    <Screen>
      <TopBar title={t('Receive delivery')} icon="checkmark-done" onBack={leave} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : o && o.status === 'DISPATCHED' ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <View style={{ gap: 6 }}>
              <View style={os.row}><SourceTag code={o.source_code} /></View>
              <T size="lg" weight="700">{t('Receive {src} delivery — {date}', { src: t(srcWord(o.source_code)).toLowerCase(), date: fmtDate(o.order_date) })}</T>
              <T size="sm" muted>{(o.driver_name ? t('Driver') + ': ' + o.driver_name + ' · ' : '') + t('Enter what you physically received')}</T>
            </View>
            <Note>{t("Received quantities are pre-filled with what the warehouse sent. Change only what's different.")}</Note>
            <Card>
              {lines.map((l) => {
                const v = got[l.item_id] ?? '';
                const d = /^\d+$/.test(v.trim()) ? Number(v) - (l.accepted_quantity ?? 0) : 0;
                return (
                  <View key={l.item_id} style={[s.row, d ? s.flag : null]}>
                    <View style={os.row}>
                      <ItemName name={l.item_name} ar={l.item_name_ar} code={l.item_code} />
                      <Stepper value={v} onChange={(x) => { setGot((g) => ({ ...g, [l.item_id]: x })); setDirty(true); }} label={t('Received {item}', { item: l.item_name })} placeholder="?" />
                    </View>
                    <View style={os.row}>
                      <T size="sm" muted>{t('Sent') + ' ' + (l.accepted_quantity ?? 0)}</T>
                      {d ? <T size="sm" weight="700" color={d < 0 ? color.bad : color.ok}>{(d > 0 ? '+' : '') + d}</T> : null}
                    </View>
                  </View>
                );
              })}
            </Card>
            <Card>
              <T size="sm" weight="500" color={color.ink2}>{t('Note (optional)')}</T>
              <TextInput value={notes} onChangeText={(x) => { setNotes(x); setDirty(true); }} multiline placeholder={t('e.g. 1 oil carton damaged')} placeholderTextColor={color.ink4}
                style={[s.note, { fontFamily: font(lang), textAlign: lang === 'ar' ? 'right' : 'left' }]} accessibilityLabel={t('Note (optional)')} />
              <View style={[os.row, { flexWrap: 'wrap' }]}>
                {photos.map((p, k) => (
                  <View key={k}>
                    <Image source={{ uri: p }} style={s.thumb} />
                    <Pressable onPress={() => setPhotos((x) => x.filter((_, i) => i !== k))} style={s.x} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('Remove photo')}>
                      <Ionicons name="close" size={14} color="#fff" />
                    </Pressable>
                  </View>
                ))}
                {photos.length < MAX_PHOTOS ? (
                  <Pressable onPress={addPhoto} style={s.add} accessibilityRole="button"><Ionicons name="camera" size={22} color={color.ink2} /><T size="xs" weight="600" color={color.ink2}>{t('Add photo')}</T></Pressable>
                ) : null}
              </View>
              <T size="sm" muted>{t('Something damaged or missing? Add a photo so the warehouse can see it.')}</T>
            </Card>
          </ScrollView>
          <ActionBar summary={
            r.bad ? <T size="sm" weight="600" color={color.bad}>{t('Enter a whole number for every item')}</T>
              : r.diffs.length ? <T size="sm" weight="600" color={color.warn}>{t(r.diffs.length > 1 ? '{n} differences' : '{n} difference', { n: r.diffs.length })}</T>
                : <T size="sm" weight="600" color={color.ok}>{t('Everything matches')}</T>
          }>
            <Button label={t('Confirm receiving')} onPress={confirm} busy={busy} disabled={!!r.bad} style={{ flex: 1 }} />
          </ActionBar>
        </KeyboardAvoidingView>
      ) : <Loading />}
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { gap: 4, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: color.line },
  flag: { backgroundColor: color.warnSoft, borderRadius: radius.sm, paddingHorizontal: 6 },
  note: { minHeight: 64, borderRadius: radius.md, borderWidth: 1, borderColor: color.line2, backgroundColor: color.panel, padding: 10, fontSize: text.base, color: color.ink, textAlignVertical: 'top' },
  thumb: { width: 76, height: 76, borderRadius: radius.md, backgroundColor: color.chip },
  x: { position: 'absolute', top: -6, end: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: color.ink, alignItems: 'center', justifyContent: 'center' },
  add: { width: 76, height: 76, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: color.line3, alignItems: 'center', justifyContent: 'center', gap: 2 },
});
