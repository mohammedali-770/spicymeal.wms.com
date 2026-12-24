// Daily Brief (the website's #/brief, administrator and CFO): a short summary of the last business day, written each
// morning by Claude in English and Arabic. The day and the language live in the link, like the website's.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { briefText, dayLabel, type BriefPage } from '@/lib/ai-core';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function DailyBrief() {
  const { t, lang } = useSession();
  const p = useLocalSearchParams<{ day?: string; lang?: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['ai', 'brief', p.day ?? ''], queryFn: () => api<BriefPage>('GET', '/api/ai/brief' + (p.day ? '?day=' + encodeURIComponent(p.day) : '')) });
  const [busy, setBusy] = useState(false);
  const show: 'en' | 'ar' = p.lang === 'en' || p.lang === 'ar' ? p.lang : lang;
  const other = show === 'ar' ? 'en' : 'ar';
  const d = q.data, b = d?.brief ?? null, c = briefText(b, show);
  const write = async () => {
    setBusy(true);
    try {
      const r = await api<BriefPage>('POST', '/api/ai/brief/write', {});
      qc.setQueryData(['ai', 'brief', r.brief?.biz_date ?? ''], r);
      void qc.invalidateQueries({ queryKey: ['ai', 'brief'] });
      router.setParams({ day: r.brief?.biz_date ?? '' });
      Alert.alert(t('The brief is written'));
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const List = ({ title, items, tone }: { title: string; items: string[]; tone: string }) => (items.length ? (
    <Card title={title} bodyStyle={{ gap: space.sm }}>
      {items.map((x, i) => (
        <View key={i} style={[os.row, { alignItems: 'flex-start' }]}>
          <T weight="700" color={tone}>•</T>
          <T style={{ flex: 1, writingDirection: show === 'ar' ? 'rtl' : 'ltr' }}>{x}</T>
        </View>
      ))}
    </Card>
  ) : null);

  return (
    <Screen>
      <TopBar title={t('Daily Brief')} icon="star-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Daily Brief')} sub={t('A short summary of the last business day, written each morning by AI.')} icon="star-outline" />
        {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : d ? <>
          {d.can_write || b?.status === 'DONE' ? (
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              {d.can_write ? <Button small icon="star" label={t('Write it now')} onPress={() => { void write(); }} busy={busy} disabled={!d.ai_ready} /> : null}
              {b?.status === 'DONE' ? <Button small kind="plain" label={other === 'ar' ? 'عرض بالعربية' : 'Show in English'} onPress={() => router.setParams({ lang: other })} /> : null}
            </View>
          ) : null}
          {d.days.length ? <Choose label={t('Business day')} value={b?.biz_date ?? ''} options={d.days.map((x) => ({ value: x.biz_date, label: dayLabel(x) }))}
            onChange={(v) => router.setParams({ day: v })} /> : null}
          {!b ? (
            <Empty icon="star-outline" text={d.ai_ready ? t('The first brief is written after {h}:00 (Riyadh time), once yesterday\'s sales are in the system.', { h: d.brief_hour })
              : t('AI is not switched on yet. The administrator sets it up under AI Settings.')} />
          ) : b.status === 'FAILED' ? (
            <Note tone="bad">{`${t('The brief for this day could not be written:')} ${b.error ?? ''}`}</Note>
          ) : b.status !== 'DONE' || !c ? (
            <Note tone="info">{t('The brief is being written. Refresh in a minute.')}</Note>
          ) : <>
            <Card><T size="lg" weight="700" style={{ writingDirection: show === 'ar' ? 'rtl' : 'ltr' }}>{c.headline}</T></Card>
            <List title={t('What went well')} items={c.highlights} tone={color.ok} />
            <List title={t('Needs attention')} items={c.concerns} tone={color.warn} />
            <List title={t('Suggested next steps')} items={c.actions} tone={color.accent} />
            <T size="sm" muted>{t('Written by Claude from the figures in the system (Sales Intelligence, approvals, maintenance and stock). Check a figure on its own screen before acting on it.')}</T>
            <T size="xs" muted>{[b.model ?? '', fmtDateTime(b.updated_at), b.by_name ?? ''].filter(Boolean).join(' · ')}</T>
          </>}
        </> : null}
      </ScrollView>
    </Screen>
  );
}
