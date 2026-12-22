// General Journal, native (the website's #/gl-journal): every entry in the books for a period, by kind, by where it
// came from or by words, 300 at a time. An entry opens its lines.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { BooksNav, RefreshBooks } from '@/components/BooksUi';
import { Choose } from '@/components/Choose';
import { Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange, SearchBox } from '@/components/StockUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { amt, firstOfMonth, GL_KIND_LABEL, SOURCE_LABEL, sourceLabel, type Journal } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function JournalScreen() {
  const p = useLocalSearchParams<Record<string, string>>();
  const { t, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from || firstOfMonth(today));
  const [to, setTo] = useState(p.to || today);
  const [kind, setKind] = useState(p.kind ?? '');
  const [source, setSource] = useState(p.source ?? '');
  const [q, setQ] = useState(p.q ?? '');
  const [offset, setOffset] = useState(0);
  const qs = new URLSearchParams({ from, to, kind, source, q, offset: offset ? String(offset) : '' }).toString();
  const r = useQuery({ queryKey: ['books', 'journal', qs], placeholderData: keepPreviousData, queryFn: () => api<Journal>('GET', `/api/gl/journal?${qs}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const reset = <V,>(set: (v: V) => void) => (v: V) => { set(v); setOffset(0); };
  return (
    <Screen>
      <TopBar title={t('General Journal')} icon="reader" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('General Journal')} sub={`${t('Every entry in the books')} · ${fmtDate(from)} – ${fmtDate(to)}`} icon="reader" />
        <BooksNav except="/books/journal" />
        <RefreshBooks />
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); setOffset(0); }} />
        <Choose label={t('Kind')} value={kind} onChange={reset(setKind)} options={[{ value: '', label: t('All') }, ...Object.entries(GL_KIND_LABEL).map(([k, l]) => ({ value: k, label: t(l) }))]} />
        <Choose label={t('Came from')} value={source} onChange={reset(setSource)} options={[{ value: '', label: t('Anything') }, ...Object.entries(SOURCE_LABEL).map(([k, l]) => ({ value: k, label: t(l) }))]} />
        <SearchBox value={q} onChange={reset(setQ)} placeholder={t('Reference or words')} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (d.rows.length ? (
          <Card bodyStyle={{ paddingVertical: 0 }}>
            {d.rows.map((e) => (
              <Line key={e.id} onPress={() => router.push({ pathname: '/books/entry/[id]', params: { id: String(e.id) } })} title={e.memo || e.ref || `#${e.id}`}
                sub={`${fmtDate(e.entry_date)}${e.ref ? ` · ${e.ref}` : ''}\n${t(sourceLabel(e))}`}
                right={<><T weight="700">{amt(e.total_h)}</T>{e.seq ? <Badge label={t('Correction')} tone="warn" /> : null}</>} />
            ))}
          </Card>
        ) : <Empty icon="reader-outline" text={t('No entries in this period.')} />) : null}
        {d && (offset > 0 || d.more) ? (
          <View style={os.row}>
            {offset > 0 ? <Button small kind="plain" icon="chevron-back" label={t('Previous 300')} onPress={() => setOffset(Math.max(0, offset - 300))} /> : null}
            {d.more ? <Button small kind="plain" icon="chevron-forward" label={t('Next 300')} onPress={() => setOffset(d.offset + 300)} /> : null}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
