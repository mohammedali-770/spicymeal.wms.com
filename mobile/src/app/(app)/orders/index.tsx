// Branch "Daily Order" (the website's #/order): the orders the branch can still change, one card per day,
// and "Start new order". Factory and warehouse items go in one order per day.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Loading, Note, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { Empty, Failed, OrderBadge, os } from '@/components/OrdersUi';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { dayAction, dayWord, openByDay, partState, type OrderRow } from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function DailyOrder() {
  const { t, lang, user } = useSession();
  const q = useQuery({ queryKey: ['orders', 'open'], queryFn: () => api<OrderRow[]>('GET', '/api/orders?status=DRAFT,SUBMITTED') });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const today = user?.today ?? riyadhToday();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const start = () => router.push({ pathname: '/orders/day', params: { isNew: '1' } });
  const days = openByDay(q.data ?? []);

  return (
    <Screen>
      <TopBar title={t('Daily Order')} icon="cart" onBack={back} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : (
        <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
          <T muted>{t('{branch} · orders you can still change', { branch: user?.branch_name ?? '' })}</T>
          {days.length ? <Button label={t('+ Start new order')} onPress={start} /> : null}
          <Button kind="plain" icon="flash" label={t('Urgent order')} onPress={() => router.push('/orders/urgent')} />
          {days.map(([d, list]) => {
            const act = dayAction(list);
            const w = dayWord(d, today, lang);
            return (
              <Card key={d}>
                <T size="md" weight="700">{(w.phrase ? t(w.phrase) : w.word) + ' · ' + fmtDate(d)}</T>
                {list.map((o) => (
                  <View key={o.id} style={s.part}>
                    <View style={os.row}><SourceTag code={o.source_code} /><OrderBadge status={o.status} /></View>
                    <T size="sm" muted>{t('{n} item(s)', { n: o.line_count }) + ' · ' + t('{n} units', { n: o.requested_total })}</T>
                    <T size="sm" weight="600" color={o.too_late ? color.ink3 : o.status === 'DRAFT' ? color.warn : color.ink2}>{t(partState(o))}</T>
                  </View>
                ))}
                {act === 'view'
                  ? <Button kind="plain" label={t('View')} onPress={() => router.push({ pathname: '/orders/[id]', params: { id: String(list[0].id) } })} />
                  : <Button label={t(act === 'continue' ? 'Continue' : 'Edit order')} onPress={() => router.push({ pathname: '/orders/day', params: { date: d } })} />}
              </Card>
            );
          })}
          {!days.length ? <Empty icon="cart-outline" text={t('No open orders.')} action={<Button label={t('+ Start new order')} onPress={start} />} /> : null}
          <Note>{t('Order factory and warehouse items together in one list. When you send it, the factory part goes to the factory manager and the warehouse part to the warehouse manager. Each part can be changed until its manager accepts it, then it moves to My Orders.')}</Note>
          <Pressable onPress={() => router.push('/orders/list')} style={({ pressed }) => [s.link, pressed && { opacity: 0.7 }]} accessibilityRole="button">
            <Ionicons name="list" size={18} color={color.accent} /><T weight="600" color={color.accent}>{t('My Orders')}</T>
          </Pressable>
        </ScrollView>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  part: { gap: 4, paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: color.line },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: space.md },
});
