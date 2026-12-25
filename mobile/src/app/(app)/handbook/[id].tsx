// One handbook page, native (the website's #/handbook/:id): its text in English or Arabic. The managers who write it also see
// its versions and can start a change; the administrator can take it out of the handbook and put it back.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { HandbookText, ownSide } from '@/components/HandbookText';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { HB_STATE, HB_TOPIC, hbDay, hbText, hbTitle, type HbPage, type HbVersion, type Lang } from '@/lib/handbook-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HandbookPageScreen() {
  const { id, lang: asked } = useLocalSearchParams<{ id: string; lang?: string }>();
  const { t, lang: appLang } = useSession();
  const qc = useQueryClient();
  const [lang, setLang] = useState<Lang>(asked === 'en' || asked === 'ar' ? asked : appLang);
  const [busy, setBusy] = useState<string | null>(null);
  const [old, setOld] = useState<HbVersion | null>(null);
  const r = useQuery({ queryKey: ['handbook', 'page', id], queryFn: () => api<HbPage>('GET', `/api/handbook/${encodeURIComponent(id)}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const p = r.data, other: Lang = lang === 'ar' ? 'en' : 'ar';
  if (p && !p.live) return <Redirect href={{ pathname: '/handbook/edit', params: { id: String(p.id) } }} />;
  const edit = (from?: number) => router.push({ pathname: '/handbook/edit', params: { id, ...(from ? { from: String(from) } : {}) } });
  const move = async () => {
    setBusy('out');
    try {
      await api('POST', `/api/handbook/${p!.id}/archive`, { archived: !p!.archived });
      Alert.alert(t(p!.archived ? 'The page is back in the handbook' : 'The page is taken out'));
      await qc.invalidateQueries({ queryKey: ['handbook'] });
    } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(null); }
  };
  const out = () => (p!.archived ? void move() : Alert.alert(t('Take this page out of the handbook?'), `${hbTitle(p!.live!, appLang)}\n\n${t('Staff no longer see it. Its text and versions are kept, and you can put it back.')}`,
    [{ text: t('Cancel'), style: 'cancel' }, { text: t('Take it out'), style: 'destructive', onPress: () => { void move(); } }]));
  const read = async (vid: number) => {
    if (old?.id === vid) { setOld(null); return; }
    setBusy(`v${vid}`);
    try { setOld(await api<HbVersion>('GET', `/api/handbook/${p!.id}/versions/${vid}`)); } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(null); }
  };
  return (
    <Screen>
      <TopBar title={t('Staff Handbook')} icon="document-text-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/handbook'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : p?.live ? <>
          <PageHead title={hbTitle(p.live, lang)} sub={`${t(HB_TOPIC[p.topic] ?? p.topic)} · ${t('Published')} ${hbDay(p.live.published_at)}${p.can_write ? ` · ${t('Version')} ${p.live.version}` : ''}`} icon="document-text-outline" />
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            <Button small kind="plain" label={other === 'ar' ? 'عرض بالعربية' : 'Show in English'} onPress={() => setLang(other)} />
            {p.can_write && !p.archived ? <Button small kind="plain" label={t(p.working ? 'Open the draft' : 'Change this page')} onPress={() => edit()} /> : null}
            {p.can_publish ? <Button small kind="plain" label={t(p.archived ? 'Put back in the handbook' : 'Take out of the handbook')} onPress={out} busy={busy === 'out'} /> : null}
          </View>
          {p.archived ? <Note tone="warn">{t('This page is taken out: staff do not see it and the handbook does not answer from it.')}</Note> : null}
          {p.working && !p.archived ? <Note action={<Badge label={t(HB_STATE[p.working.status][0])} tone={HB_STATE[p.working.status][1]} />}>{t('A new text of this page is being written. Staff see this one until the new one is published.')}</Note> : null}
          <Card><HandbookText text={hbText(p.live, lang)} lang={lang} /></Card>
          {p.versions ? (
            <Card title={t('Versions')} bodyStyle={{ gap: 0 }}>
              {p.versions.map((v) => {
                const state = HB_STATE[v.status === 'PUBLISHED' && p.archived ? 'OUT' : v.status];
                return (
                  <View key={v.id} style={[os.line, { flexDirection: 'column', alignItems: 'stretch', gap: space.sm }]}>
                    <View style={os.row}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <T weight="600">{`${t('Version')} ${v.n}`}</T>
                        <T size="sm" muted>{`${t('Written by')}: ${v.written_by ?? '—'}`}</T>
                        <T size="sm" muted>{`${t('Published by')}: ${v.published_by ?? '—'} · ${fmtDateTime(v.published_at)}`}</T>
                        {v.note ? <T size="sm">{v.note}</T> : null}
                      </View>
                      <Badge label={t(state[0])} tone={state[1]} />
                    </View>
                    {v.status === 'REPLACED' ? (
                      <View style={[os.row, { flexWrap: 'wrap' }]}>
                        <Button small kind="plain" label={t(old?.id === v.id ? 'Close' : 'Read the text')} onPress={() => { void read(v.id); }} busy={busy === `v${v.id}`} />
                        {old?.id === v.id && p.can_write && !p.archived && !p.working ? <Button small kind="plain" label={t('Start a change from this text')} onPress={() => edit(v.id)} /> : null}
                      </View>
                    ) : null}
                    {old?.id === v.id ? <View style={{ gap: space.sm }}><T style={ownSide(lang, '700')}>{hbTitle(old, lang)}</T><HandbookText text={hbText(old, lang)} lang={lang} /></View> : null}
                  </View>
                );
              })}
            </Card>
          ) : null}
        </> : null}
      </ScrollView>
    </Screen>
  );
}
