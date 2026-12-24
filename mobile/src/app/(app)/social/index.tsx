// Customer Inbox, native (the website's #/social, administrator and marketing): the conversations with customers from
// Instagram, Google Maps and WhatsApp, the ones waiting first.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Avatar } from '@/components/PeoplePicker';
import { SearchBox } from '@/components/StockUi';
import { Badge, Button, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { SO_KIND, SO_PLATFORM, SO_VIEWS, soPreview, soQs, soStars, soViews, type SoList, type SoRow, type SoView } from '@/lib/social-core';
import { color, radius, space } from '@/lib/theme';

export default function CustomerInbox() {
  const { t, user } = useSession();
  const p = useLocalSearchParams<{ view?: string }>();
  const view: SoView = SO_VIEWS.some(([k]) => k === p.view) ? (p.view as SoView) : 'open';
  const [platform, setPlatform] = useState('');
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => { const h = setTimeout(() => { setSearch(typed.trim()); setPage(1); }, 400); return () => clearTimeout(h); }, [typed]);
  const focused = useIsFocused();
  // a search looks in every conversation, as on the website
  const q = useQuery({ queryKey: ['social', 'list', view, platform, search, page], queryFn: () => api<SoList>('GET', `/api/social?${soQs({ view: search ? 'all' : view, platform, search, page })}`),
    placeholderData: keepPreviousData, enabled: focused, refetchInterval: focused ? 30_000 : false });
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => { setRefreshing(true); try { await q.refetch(); } finally { setRefreshing(false); } };
  const d = q.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.page_size)) : 1;
  const settings = <Button small kind="plain" icon="settings-outline" label={t(user?.role === 'ADMIN' ? 'Connections' : 'Facts for the AI')} onPress={() => router.push('/social/settings')} style={{ alignSelf: 'flex-start' }} />;
  return (
    <Screen>
      <TopBar title={t('Customer Inbox')} icon="chatbubble-ellipses-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(); }} tintColor={color.accent} />}>
        <PageHead title={t('Customer Inbox')} sub={t('Chats, comments and reviews from Instagram, Google Maps and WhatsApp, answered from here.')} icon="chatbubble-ellipses-outline" />
        {settings}
        {q.isPending ? <Loading /> : q.isError && !d ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : !d ? null : !d.connected ? (
          <Empty icon="chatbubble-ellipses-outline" text={t('The administrator connects Instagram, Google Maps and WhatsApp. After that, everything customers write appears here.')} />
        ) : <>
          <Chips items={soViews(d, view).map(([k, l, n]) => [k, n ? `${t(l)} (${n})` : t(l)] as [SoView, string])} value={search ? 'all' : view} onChange={(v) => { setTyped(''); setSearch(''); setPage(1); router.setParams({ view: v }); }} />
          <SearchBox value={typed} onChange={setTyped} placeholder={t('Search customers and messages')} />
          <Choose label={t('Platform')} value={platform} none={t('All platforms')} onChange={(v) => { setPlatform(v); setPage(1); }} options={Object.entries(SO_PLATFORM).map(([value, l]) => ({ value, label: t(l) }))} />
          {d.threads.length ? d.threads.map((r) => <Row key={r.id} r={r} />)
            : <Empty icon="checkmark-done-outline" text={t(search ? 'Nothing matches this search' : view === 'open' ? 'Every customer has an answer' : 'Nothing here')} />}
          {pages > 1 ? (
            <View style={[os.row, { justifyContent: 'center' }]}>
              <Button small kind="plain" label={t('Newer')} disabled={page <= 1} onPress={() => setPage(page - 1)} />
              <T size="sm" muted>{t('Page {n} of {m}', { n: page, m: pages })}</T>
              <Button small kind="plain" label={t('Older')} disabled={page >= pages} onPress={() => setPage(page + 1)} />
            </View>
          ) : null}
        </>}
      </ScrollView>
    </Screen>
  );
}

function Row({ r }: { r: SoRow }) {
  const { t } = useSession();
  const name = r.customer_name ?? t('Customer');
  const line = soPreview(r.preview);
  return (
    <Pressable onPress={() => router.push({ pathname: '/social/[id]', params: { id: String(r.id) } })} accessibilityRole="button" style={({ pressed }) => [s.row, !!r.unread && s.unread, pressed && { opacity: 0.8 }]}>
      <Avatar name={name} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={os.row}><T weight={r.unread ? '700' : '600'} numberOfLines={1} style={{ flex: 1 }}>{name}</T><T size="xs" muted>{fmtDateTime(r.last_at)}</T></View>
        <T size="sm" muted={!r.unread} weight={r.unread ? '600' : '400'} numberOfLines={2}>{line.own ? t(line.text) : line.text}</T>
        <View style={s.tags}>
          <Badge dot={false} label={t(SO_PLATFORM[r.platform] ?? r.platform)} />
          <Badge dot={false} label={t(SO_KIND[r.kind] ?? r.kind)} />
          {r.rating ? <T size="sm" color={color.goldInk}>{soStars(r.rating)}</T> : null}
          {r.ai_state === 'PERSON' && r.status === 'OPEN' ? <Badge tone="bad" label={t('Needs a person')} /> : r.ai_state === 'DRAFT' ? <Badge tone="info" label={t('AI answer ready')} /> : null}
          {r.branch_name ? <T size="xs" muted>{r.branch_name}</T> : null}
        </View>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, backgroundColor: color.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, padding: space.md },
  unread: { borderStartWidth: 3, borderStartColor: color.accent },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
});
