// The staff handbook, native (the website's #/handbook): the published pages by topic with a search, and for the managers
// who write them the pages being written and the ones taken out.
import Ionicons from '@expo/vector-icons/Ionicons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { HB_STATE, HB_TOPIC, hbDay, hbTitle, type HbList } from '@/lib/handbook-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HandbookScreen() {
  const p = useLocalSearchParams<{ q?: string }>();
  const { t, lang } = useSession();
  const [typed, setTyped] = useState(p.q ?? '');
  const [q, setQ] = useState(p.q ?? '');
  const r = useQuery({ queryKey: ['handbook', 'list', q], placeholderData: keepPreviousData, queryFn: () => api<HbList>('GET', `/api/handbook?${new URLSearchParams({ q })}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const waiting = (d?.working ?? []).filter((w) => w.status === 'WAITING').length;
  const row = (key: string, open: () => void, body: ReactNode, end?: ReactNode) => (
    <Pressable key={key} style={os.line} accessibilityRole="button" onPress={open}>
      <View style={{ flex: 1, gap: 2 }}>{body}</View>
      {end}
      <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={18} color={color.ink4} />
    </Pressable>
  );
  const page = (id: number) => () => router.push({ pathname: '/handbook/[id]', params: { id: String(id) } });
  return (
    <Screen>
      <TopBar title={t('Staff Handbook')} icon="document-text-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Staff Handbook')} sub={t('The company’s own rules and ways of working')} icon="document-text-outline" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          {d.ask_ready || d.can_write ? (
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              {d.ask_ready ? <Button kind="plain" icon="star-outline" label={t('Ask the handbook')} onPress={() => router.push('/handbook/ask')} /> : null}
              {d.can_write ? <Button icon="add" label={t('New page')} onPress={() => router.push('/handbook/edit')} /> : null}
            </View>
          ) : null}
          {d.can_publish && waiting ? <Note tone="warn">{waiting === 1 ? t('1 page is waiting for you to publish') : t('{n} pages are waiting for you to publish', { n: waiting })}</Note> : null}
          {d.working?.length ? (
            <Card title={t('Being written')} bodyStyle={{ gap: 0 }}>
              {d.working.map((w) => row(`w${w.id}`, () => router.push({ pathname: '/handbook/edit', params: { id: String(w.id) } }), <>
                <T weight="600">{hbTitle(w, lang)}</T>
                <T size="sm" muted>{`${t(HB_TOPIC[w.topic] ?? w.topic)} · ${t(w.has_live ? 'A change to a published page' : 'A new page')}`}</T>
                <T size="sm" muted>{`${w.written_by ?? '—'} · ${fmtDateTime(w.updated_at)}`}</T>
                <View style={{ flexDirection: 'row' }}><Badge label={t(HB_STATE[w.status][0])} tone={HB_STATE[w.status][1]} /></View>
                {w.status === 'RETURNED' && w.return_reason ? <T size="sm" color={color.bad}>{w.return_reason}</T> : null}
              </>))}
            </Card>
          ) : null}
          {d.total ? (
            <Card bodyStyle={{ gap: space.sm }}>
              <Field label={t('Search the handbook')} value={typed} onChangeText={setTyped} maxLength={100} returnKeyType="search" onSubmitEditing={() => setQ(typed.trim())} />
              <Button kind="plain" icon="search" label={t('Search')} onPress={() => setQ(typed.trim())} busy={r.isPlaceholderData} />
            </Card>
          ) : null}
          <Card title={t('Pages')} right={<T size="sm" muted>{String(d.pages.length)}</T>} bodyStyle={{ gap: 0 }}>
            {d.pages.length ? d.pages.map((x) => row(`p${x.id}`, page(x.id), <>
              <T weight="600">{hbTitle(x, lang)}</T>
              <T size="sm" muted>{`${t(HB_TOPIC[x.topic] ?? x.topic)} · ${hbDay(x.published_at)}`}</T>
            </>, x.is_new ? <Badge label={x.version > 1 ? t('Updated##page') : t('New##page')} tone="gold" /> : null))
              : <T muted>{t(d.total ? 'No page has these words. Try another word.' : d.can_write ? 'No page is published yet. Write the first one with “New page”.' : 'No page is published yet.')}</T>}
          </Card>
          {d.taken_out?.length ? (
            <Card title={t('Taken out of the handbook')} bodyStyle={{ gap: 0 }}>
              {d.taken_out.map((x) => row(`o${x.id}`, page(x.id), <>
                <T weight="600">{hbTitle(x, lang)}</T>
                <T size="sm" muted>{`${t(HB_TOPIC[x.topic] ?? x.topic)}${x.archived_at ? ` · ${t('Taken out on')} ${hbDay(x.archived_at)}` : ''}`}</T>
              </>))}
            </Card>
          ) : null}
        </> : null}
      </ScrollView>
    </Screen>
  );
}
