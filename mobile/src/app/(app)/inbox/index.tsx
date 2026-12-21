// Messages & requests, native (the website's Inbox in public/comms.js): the boxes, search, and the list.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/PeoplePicker';
import { Badge, Button, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { ago, BOXES, EMPTY, due, lastLine, rowWho, type Box, type InboxList, type ThreadRow } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

export default function Inbox() {
  const { t, lang, user } = useSession();
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState<Box | null>(null);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const list = useQuery({
    queryKey: ['inbox', box, search],
    queryFn: async () => {
      let b = box;
      if (!b) { const c = await api<{ open_requests_for_me?: number }>('GET', '/api/counts'); b = c.open_requests_for_me ? 'todo' : 'all'; setBox(b); }
      return api<InboxList>('GET', `/api/inbox?box=${b}${search ? `&search=${encodeURIComponent(search)}` : ''}`);
    },
  });
  useFocusEffect(useCallback(() => { void list.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const cur = box ?? list.data?.box ?? 'all';

  return (
    <Screen>
      <TopBar title={t('Messages & requests')} icon="chatbubbles" onBack={back} />
      <View style={s.bar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.seg}>
          {BOXES.map(([k, l]) => (
            <Pressable key={k} onPress={() => setBox(k)} style={[s.segBtn, k === cur && s.segOn]} accessibilityRole="tab" accessibilityState={{ selected: k === cur }}>
              <T size="sm" weight="600" color={k === cur ? '#fff' : color.ink2}>{t(l)}</T>
              {k === 'todo' && list.data?.open_requests_for_me ? <View style={s.count}><T size="xxs" weight="700" color={k === cur ? color.accent : '#fff'}>{list.data.open_requests_for_me}</T></View> : null}
            </Pressable>
          ))}
        </ScrollView>
        <View style={s.search}>
          <Ionicons name="search" size={17} color={color.ink3} />
          <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => setSearch(q.trim())} returnKeyType="search" placeholder={t('Search')} placeholderTextColor={color.ink4}
            style={[s.searchIn, { fontFamily: font(lang, '400'), textAlign: lang === 'ar' ? 'right' : 'left' }]} />
          {q ? <Pressable onPress={() => { setQ(''); setSearch(''); }} hitSlop={10}><Ionicons name="close-circle" size={17} color={color.ink3} /></Pressable> : null}
        </View>
      </View>
      {list.isPending ? <Loading /> : list.isError ? (
        <View style={{ padding: space.lg, gap: space.md }}><Note tone="bad">{t(list.error.message)}</Note><Button label={t('Try again')} onPress={() => { void list.refetch(); }} /></View>
      ) : (
        <FlatList
          data={list.data.threads}
          keyExtractor={(x) => String(x.id)}
          contentContainerStyle={{ padding: space.lg, paddingBottom: 110 + insets.bottom, gap: space.sm }}
          refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { void list.refetch(); }} tintColor={color.accent} />}
          ListEmptyComponent={(
            <View style={s.empty}>
              <Ionicons name={cur === 'todo' ? 'checkmark-done-circle-outline' : 'chatbubbles-outline'} size={48} color={color.line3} />
              <T weight="700" size="lg">{t(EMPTY[cur][0])}</T>
              <T muted style={{ textAlign: 'center' }}>{t(EMPTY[cur][1])}</T>
            </View>
          )}
          renderItem={({ item }) => <Row x={item} me={user?.id ?? 0} />}
        />
      )}
      <View style={[s.fabs, { bottom: insets.bottom + space.lg }]}>
        <Pressable onPress={() => router.push({ pathname: '/inbox/new', params: { kind: 'MESSAGE' } })} style={[s.fab, s.fabPlain]} accessibilityRole="button">
          <Ionicons name="chatbubble-outline" size={18} color={color.accent} /><T weight="700" color={color.accent}>{t('New message')}</T>
        </Pressable>
        <Pressable onPress={() => router.push({ pathname: '/inbox/new', params: { kind: 'REQUEST' } })} style={s.fab} accessibilityRole="button">
          <Ionicons name="add" size={20} color="#fff" /><T weight="700" color="#fff">{t('New request')}</T>
        </Pressable>
      </View>
    </Screen>
  );
}

function Row({ x, me }: { x: ThreadRow; me: number }) {
  const { t } = useSession();
  const w = rowWho(x, me);
  const last = lastLine(x);
  const d = x.kind === 'REQUEST' && x.status === 'OPEN' && x.due_date ? due(x.due_date, x.late) : null;
  return (
    <Pressable onPress={() => router.push({ pathname: '/inbox/[id]', params: { id: String(x.id) } })} style={({ pressed }) => [s.row, x.unread ? s.rowUnread : null, x.late && s.rowLate, pressed && { opacity: 0.75 }]} accessibilityRole="button">
      <Avatar name={w.name} size={42} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={s.top}>
          <T weight={x.unread ? '700' : '600'} numberOfLines={1} style={{ flex: 1 }}>{x.subject}</T>
          <T size="xs" muted>{ago(x.updated_at, t)}</T>
        </View>
        <T size="sm" muted numberOfLines={1}>
          {t(w.dir)} {w.name}{w.with ? ` · ${t(w.with.phrase, { name: w.with.name ?? '' })}` : ''}
        </T>
        {last ? <T size="sm" color={color.ink2} numberOfLines={1}>{last}</T> : null}
        <View style={s.badges}>
          {x.kind === 'REQUEST' ? <Badge label={t('Request')} tone="violet" dot={false} /> : null}
          {x.priority === 'URGENT' && x.status === 'OPEN' ? <Badge label={t('Urgent')} tone="bad" /> : null}
          {x.kind === 'REQUEST' && x.status === 'DONE' ? <Badge label={t('Done')} tone="ok" /> : null}
          {x.kind === 'REQUEST' && x.status === 'CANCELLED' ? <Badge label={t('Cancelled')} tone="plain" /> : null}
          {d ? <Badge label={`${t(d.word)}${d.showDate ? ` ${fmtDate(x.due_date!)}` : ''}`} tone={d.tone} /> : null}
          <View style={{ flex: 1 }} />
          {x.unread ? <View style={s.unread}><T size="xxs" weight="700" color="#fff">{x.unread}</T></View> : null}
        </View>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  bar: { gap: space.sm, paddingTop: space.md, paddingHorizontal: space.lg },
  seg: { gap: 6, paddingEnd: space.lg },
  segBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  segOn: { backgroundColor: color.accent, borderColor: color.accent },
  count: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: color.gold400, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 40, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  searchIn: { flex: 1, fontSize: text.base, color: color.ink },
  row: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: 14, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  rowUnread: { borderColor: color.rose, backgroundColor: color.roseSoft },
  rowLate: { borderStartWidth: 3, borderStartColor: color.bad },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badges: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  unread: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: 60, paddingHorizontal: space.xl },
  fabs: { position: 'absolute', start: space.lg, end: space.lg, flexDirection: 'row', gap: space.sm },
  fab: { flex: 1, height: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: color.accent, boxShadow: '0 10px 22px -10px rgba(52,38,22,0.6)' },
  fabPlain: { backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
});
