// Filling one of today's checklists (the website's #/checklists/fill/:id): each line gets OK, Problem or Not applicable,
// or a measured value the server judges against its range; a problem takes a note and can open a maintenance request;
// photos are added per line; "Finish checklist" closes the list for the day.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Platform, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { ChkHowButton, ChkHowSheet } from '@/components/ChkHow';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { ActionBar, Chips, Failed, os } from '@/components/OrdersUi';
import { Photos } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { CHK_KIND, CHK_RESULT, chkLine, chkName, chkRange, finishBlock, inRange, readValue, type Run, type RunItem } from '@/lib/checklists-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import type { Meta } from '@/lib/maint-core';
import { pickSmallPhoto } from '@/lib/pick-file';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

export default function ChecklistFillScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const key = ['checklists', 'fill', id];
  const r = useQuery({ queryKey: key, queryFn: () => api<Run>('GET', `/api/checklists/today/${encodeURIComponent(id)}`) });
  const meta = useQuery({ queryKey: ['maint', 'meta'], queryFn: () => api<Meta>('GET', '/api/maint/meta') });
  const [vals, setVals] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | 'finish' | null>(null);
  const [how, setHow] = useState<RunItem | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const d = r.data;
  const done = d?.status === 'DONE';
  const back = () => (router.canGoBack() ? router.back() : router.replace('/checklists'));

  const send = (body: Record<string, unknown>) => api<Run>('POST', `/api/checklists/today/${d!.template_id}/answer`, body);
  const act = async (i: RunItem, fn: () => Promise<Run | void>) => {
    setBusy(i.id);
    try { const out = await fn(); if (out) qc.setQueryData(key, { ...d, ...out }); else await r.refetch(); }
    catch (e) { Alert.alert(t((e as Error).message)); }
    finally { setBusy(null); }
  };
  const problem = (i: RunItem, value: number | null) => setSheet({
    title: t('Report a problem'), ok: t('Save'), done: 'Saved',
    fields: [{ name: 'note', label: t('What is the problem?'), kind: 'long', value: i.note ?? '', required: i.answer !== 'NUMBER', max: 500 },
      ...(i.maint_job_id ? [] : [
        { name: 'raise', label: t('Maintenance request'), kind: 'choose' as const, value: '0', options: [{ value: '0', label: t('No request') }, { value: '1', label: t('Open a maintenance request') }] },
        { name: 'category', label: t('Kind of repair'), kind: 'choose' as const, value: 'OTHER', options: (meta.data?.categories ?? [{ code: 'OTHER', label: 'Other' }]).map((c) => ({ value: c.code, label: t(c.label) })) }])],
    save: async (v) => { qc.setQueryData(key, { ...d, ...(await send({ item_id: i.id, result: 'FAIL', value, note: v.note, raise_request: v.raise === '1', category: v.category })) }); },
  });
  const saveValue = (i: RunItem) => {
    const v = readValue(vals[i.id] ?? (i.value == null ? '' : String(i.value)));
    if (v == null) { Alert.alert(t('Type the value you measured')); return; }
    void act(i, async () => {
      const out = await send({ item_id: i.id, value: v, note: i.note });
      if (!inRange(i, v)) Alert.alert(t('Outside the allowed range: saved as a problem'));
      return out;
    });
  };
  const addPhoto = (i: RunItem) => {
    const run = (camera: boolean) => act(i, async () => {
      const p = await pickSmallPhoto(camera);
      if (p) await api('POST', `/api/checklists/answers/${i.answer_id}/photos`, { data: p });
    });
    if (Platform.OS === 'ios') ActionSheetIOS.showActionSheetWithOptions({ options: [t('Take a photo'), t('Choose a photo'), t('Cancel')], cancelButtonIndex: 2 }, (n) => { if (n < 2) void run(n === 0); });
    else if (Platform.OS === 'web') void run(false);
    else Alert.alert(t('Add photo'), '', [{ text: t('Take a photo'), onPress: () => { void run(true); } }, { text: t('Choose a photo'), onPress: () => { void run(false); } }, { text: t('Cancel'), style: 'cancel' }]);
  };
  const takeOff = (i: RunItem, photo: number) => Alert.alert(t('Remove this photo?'), '', [{ text: t('Keep'), style: 'cancel' },
    { text: t('Remove photo'), style: 'destructive', onPress: () => { void act(i, async () => { await api('DELETE', `/api/checklists/photos/${photo}`); }); } }]);
  const finish = () => {
    const why = d ? finishBlock(d) : null;
    if (why) { Alert.alert(t(why[0], why[1])); return; }
    Alert.alert(t('Finish this checklist?'), t('A finished checklist cannot be changed.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Finish checklist'), onPress: () => { void reallyFinish(); } }]);
  };
  const reallyFinish = async () => {
    setBusy('finish');
    try {
      await api('POST', `/api/checklists/today/${d!.template_id}/finish`);
      void qc.invalidateQueries({ queryKey: ['checklists'] });
      Alert.alert(t('Checklist finished'));
      back();
    } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(null); }
  };

  return (
    <Screen>
      <TopBar title={t('Checklists')} icon="checkbox" onBack={back} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          <PageHead title={chkName(d, lang)} sub={`${t(CHK_KIND[d.kind] ?? d.kind)}${d.day ? ` · ${fmtDate(d.day)}` : ''}`} icon="checkbox" />
          {done ? <Note tone="ok">{`${t('A finished checklist cannot be changed.')}${d.done_at ? ` ${fmtDateTime(d.done_at)}` : ''}`}</Note> : null}
          {d.items.map((i) => {
            const [rk, rv] = chkRange(i);
            return (
              <Card key={i.id} bodyStyle={{ gap: space.sm, opacity: busy === i.id ? 0.6 : 1 }}>
                <View style={[os.row, { alignItems: 'flex-start' }]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T weight="600">{chkLine(i, lang)}</T>
                    {lang !== 'ar' && i.text_ar ? <T size="sm" muted>{i.text_ar}</T> : null}
                    {i.answer === 'NUMBER' ? <T size="sm" muted>{t(rk, rv)}</T> : null}
                  </View>
                  {i.needs_photo ? <Badge label={t('Photo needed')} tone="gold" dot={false} /> : null}
                </View>
                <ChkHowButton item={i} onPress={() => setHow(i)} />
                {done ? (
                  <View style={os.row}>
                    {i.result ? <Badge label={t(CHK_RESULT[i.result][0])} tone={CHK_RESULT[i.result][1]} /> : null}
                    {i.value != null ? <T weight="700">{String(i.value)}</T> : null}
                  </View>
                ) : i.answer === 'NUMBER' ? (
                  <View style={[os.row, { flexWrap: 'wrap' }]}>
                    <TextInput accessibilityLabel={t('Measured value')} keyboardType="numbers-and-punctuation" value={vals[i.id] ?? (i.value == null ? '' : String(i.value))}
                      onChangeText={(v) => setVals((x) => ({ ...x, [i.id]: v }))} placeholderTextColor={color.ink4}
                      style={{ width: 96, height: 40, borderRadius: radius.md, borderWidth: 1, borderColor: color.line2, backgroundColor: color.panel, paddingHorizontal: space.md, fontSize: text.md, color: color.ink, fontFamily: font(lang), textAlign: 'center' }} />
                    <Button small kind="plain" label={t('Save')} onPress={() => saveValue(i)} disabled={busy != null} />
                    <Chips items={[['NA', t('Not applicable')]]} value={i.result === 'NA' ? 'NA' : ''} onChange={() => { void act(i, () => send({ item_id: i.id, result: 'NA' })); }} />
                    {i.result && i.result !== 'NA' ? <Badge label={t(CHK_RESULT[i.result][0])} tone={CHK_RESULT[i.result][1]} /> : null}
                  </View>
                ) : (
                  <Chips items={[['OK', t('OK')], ['FAIL', t('Problem')], ['NA', t('Not applicable')]]} value={i.result ?? ''}
                    onChange={(v) => { if (v === 'FAIL') problem(i, null); else void act(i, () => send({ item_id: i.id, result: v })); }} />
                )}
                {i.note ? <T size="sm">{i.note}</T> : null}
                {i.maint_number ? <T size="sm" muted>{`${t('Maintenance request')} ${i.maint_number}`}</T> : null}
                <Photos ids={i.photo_ids} base="/api/checklists/photos" onRemove={done ? undefined : (ph) => takeOff(i, ph)} />
                {!done && i.result ? (
                  <View style={[os.row, { flexWrap: 'wrap' }]}>
                    {i.photo_ids.length < 3 ? <Button small kind="plain" icon="camera" label={t('Add photo')} onPress={() => addPhoto(i)} disabled={busy != null} /> : null}
                    {i.result === 'FAIL' ? <Button small kind="plain" label={t('Problem details')} onPress={() => problem(i, i.value)} disabled={busy != null} /> : null}
                  </View>
                ) : !done && i.needs_photo ? <T size="sm" muted>{t('Answer the line, then add its photo.')}</T> : null}
              </Card>
            );
          })}
        </> : null}
      </ScrollView>
      {d && !done ? (
        <ActionBar summary={<T size="sm" color={d.problems ? color.bad : color.ink2}>{`${t('{a} of {b} lines answered', { a: d.answered, b: d.items.length })}${d.problems ? ` · ${d.problems === 1 ? t('1 problem reported') : t('{n} problems reported', { n: d.problems })}` : ''}`}</T>}>
          <Button label={t('Finish checklist')} onPress={finish} busy={busy === 'finish'} disabled={busy != null} />
        </ActionBar>
      ) : null}
      <ChkHowSheet item={how} onClose={() => setHow(null)} />
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
