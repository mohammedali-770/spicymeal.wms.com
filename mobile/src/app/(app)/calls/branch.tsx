// The branch's phone orders (the website's #/phone-orders): type each one into the till, then mark it here, or say why it cannot be made.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { OrderCard, OrderFacts, useWaited } from '@/components/CallsUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { minutesSince, type PhoneOrder } from '@/lib/calls-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function BranchPhoneOrders() {
  const { t } = useSession(), waited = useWaited();
  const r = useQuery({ queryKey: ['calls', 'branch'], refetchInterval: 20000, queryFn: () => api<{ orders: PhoneOrder[]; late_min: number }>('GET', '/api/phone-orders/branch') }), d = r.data;
  const [sheet, setSheet] = useState<SheetSpec | null>(null), [open, setOpen] = useState<number | null>(null), [pull, setPull] = useState(false);
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const waiting = d?.orders.filter((o) => o.status === 'NEW') ?? [], past = d?.orders.filter((o) => o.status !== 'NEW') ?? [];
  const till = (o: PhoneOrder) => setSheet({ title: `${t('Phone order')} ${o.id}`, ok: t('It is in the till'), done: 'Saved', fields: [{ name: 'till_no', label: t('The order’s number on the till (optional)') }],
    save: async (v) => { await api('POST', `/api/phone-orders/${o.id}/till`, { till_no: v.till_no ?? '' }); } });
  const refuse = (o: PhoneOrder) => setSheet({ title: `${t('Phone order')} ${o.id}`, danger: true, ok: t('We cannot make it'), done: 'Saved', intro: t('The call centre is told at once and sends it to another branch or rings the customer.'), fields: [{ name: 'reason', label: t('Why?'), kind: 'long', required: true, max: 300 }],
    save: async (v) => { await api('POST', `/api/phone-orders/${o.id}/refuse`, { reason: v.reason }); } });
  return (
    <Screen>
      <TopBar title={t('Phone Orders')} icon="call" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={pull} onRefresh={() => { setPull(true); void r.refetch().finally(() => setPull(false)); }} tintColor={color.accent} />}>
        <PageHead title={t('Phone Orders')} sub={t('Orders the call centre took for your branch. Type each one into the till, then mark it here.')} icon="call" />
        {r.isPending ? <Loading /> : r.isError && !d ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          {waiting.length ? waiting.map((o) => {
            const late = minutesSince(o.sent_at) >= d.late_min;
            return (
              <Card key={o.id} title={`${t('Phone order')} ${o.id}`} right={<Badge label={waited(o.sent_at)} tone={late ? 'bad' : 'info'} />} edge={late ? color.bad : undefined}>
                <OrderFacts o={o} />
                <Button label={t('It is in the till')} onPress={() => till(o)} />
                <Button kind="plain" label={t('We cannot make it')} onPress={() => refuse(o)} />
              </Card>
            );
          }) : <Empty icon="call-outline" text={t('No phone order is waiting for you.')} />}
          {past.length ? <>
            <T weight="700">{t('The last 7 days')}</T>
            {past.map((o) => <OrderCard key={o.id} o={o} open={open === o.id} onToggle={() => setOpen(open === o.id ? null : o.id)} />)}
            <T size="xs" muted>{t('A customer’s number and address are hidden after the day of the order, or after the day it is wanted.')}</T>
          </> : null}
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
