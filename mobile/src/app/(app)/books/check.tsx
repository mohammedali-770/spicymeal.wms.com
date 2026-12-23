// Books Check, native (the website's #/books-check): before a month is closed, what is missing in the records the books
// are built from: journals and petty cash waiting, bank lines not booked, deliveries without prices, branch counts,
// estimates, VAT and more. Each open point opens the screen where it is fixed.
import Ionicons from '@expo/vector-icons/Ionicons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { LedgerNav, RefreshBooks } from '@/components/BooksUi';
import { openScreen } from '@/components/Launcher';
import { Failed, os } from '@/components/OrdersUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { amt, checkPhrase, type Health } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { monthName, nextMonth, prevMonth } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function BooksCheck() {
  const p = useLocalSearchParams<{ month?: string }>();
  const { t, lang, user } = useSession();
  const [month, setMonth] = useState(p.month ?? '');
  const r = useQuery({ queryKey: ['books', 'check', month], placeholderData: keepPreviousData, queryFn: () => api<Health>('GET', `/api/gl/health?month=${month}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const m = d?.month ?? month;
  const words = (c: Health['checks'][number]) => {
    const [ph, v] = checkPhrase(c, d ? monthName(d.month, lang) : '');
    return t(ph, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? fmtDate(x) : x])));
  };
  return (
    <Screen>
      <TopBar title={t('Books Check')} icon="shield-checkmark" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Books Check')} sub={m ? `${t('Before closing')} ${monthName(m, lang)}` : undefined} icon="shield-checkmark" />
        <LedgerNav except="/books/check" />
        <View style={[os.row, { flexWrap: 'wrap' }]}><RefreshBooks /><Button small kind="plain" icon="lock-closed-outline" label={t('Month-End')} onPress={() => openScreen('#/periods', user?.role)} /></View>
        {m ? (
          <View style={os.row}>
            <Pressable onPress={() => setMonth(prevMonth(m))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Before')}><Ionicons name={lang === 'ar' ? 'chevron-forward' : 'chevron-back'} size={22} color={color.ink2} /></Pressable>
            <T weight="700" style={{ flex: 1, textAlign: 'center' }}>{monthName(m, lang)}</T>
            <Pressable onPress={() => setMonth(nextMonth(m))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('After')}><Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={22} color={color.ink2} /></Pressable>
          </View>
        ) : null}
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (
          <>
            {d.locked ? <Note tone="info">{t('This month is closed. Its entries are frozen; later changes are booked in the first open month.')}</Note>
              : d.open ? null : <Note tone="ok">{t('Everything checks out: the month can be closed.')}</Note>}
            <Card bodyStyle={{ paddingVertical: 0 }}>
              {d.checks.map((c) => (
                <Pressable key={c.key} disabled={!c.link} onPress={() => c.link && openScreen(c.link, user?.role)} style={({ pressed }) => [os.line, pressed && { opacity: 0.7 }]} accessibilityRole={c.link ? 'button' : undefined}>
                  <Ionicons name={c.ok ? 'checkmark-circle' : c.info ? 'time-outline' : 'close-circle'} size={22} color={c.ok ? color.ok : c.info ? color.ink3 : color.bad} />
                  <T style={{ flex: 1 }}>{words(c)}</T>
                  {c.amount_h ? <T weight="600">{amt(c.amount_h)}</T> : null}
                  {c.link ? <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={18} color={color.ink3} /> : null}
                </Pressable>
              ))}
            </Card>
            <T size="xs" muted>{t('The books themselves are always up to date. These checks find what is missing in the records they are built from.')}</T>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
