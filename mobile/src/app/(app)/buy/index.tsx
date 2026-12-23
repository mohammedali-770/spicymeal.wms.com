// "Purchase Orders" (the website's #/po): orders to suppliers by state. The warehouse or factory manager also sees
// suggested orders worked out from usage, and starts a new order; the administrator sees what waits for approval.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { PoBadge } from '@/components/BuyUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Loading, Note, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { PO_TABS, type PoRow, type PoTab, type Suggestions } from '@/lib/buy-core';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function PurchaseOrders() {
  const p = useLocalSearchParams<{ tab?: string }>();
  const { t, user } = useSession();
  const mgr = user?.role === 'WAREHOUSE_MANAGER', admin = user?.role === 'ADMIN';
  const [tab, setTab] = useState<PoTab>(PO_TABS.some(([k]) => k === p.tab) ? p.tab as PoTab : 'open');
  const statuses = PO_TABS.find(([k]) => k === tab)![2];
  const q = useQuery({ queryKey: ['po', tab], queryFn: () => api<PoRow[]>('GET', '/api/po?status=' + statuses) });
  const sug = useQuery({ queryKey: ['po', 'suggestions'], queryFn: () => api<Suggestions>('GET', '/api/po/suggestions'), enabled: mgr && tab === 'open' });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const waiting = (q.data ?? []).filter((x) => x.status === 'PENDING_APPROVAL').length;

  return (
    <Screen>
      <TopBar title={t('Purchase Orders')} icon="document-text" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); void sug.refetch(); }} tintColor={color.accent} />}>
        <T muted>{t(admin ? 'Orders to suppliers — the large ones wait for your approval' : 'Orders to suppliers, from request to delivery')}</T>
        {mgr ? (
          <View style={os.row}>
            <Button small label={t('New purchase order')} icon="add" onPress={() => router.push('/buy/edit')} style={{ flex: 1 }} />
            <Button small kind="plain" label={t('Supplier Receiving')} icon="file-tray-full" onPress={() => router.push('/buy/receiving')} style={{ flex: 1 }} />
          </View>
        ) : null}
        {mgr || admin ? (
          <View style={os.row}>
            <Button small kind="plain" label={t('Quotation Requests')} icon="paper-plane" onPress={() => router.push('/quotes')} style={{ flex: 1 }} />
            <Button small kind="plain" label={t('Item suppliers')} icon="people" onPress={() => router.push('/quotes/suppliers')} style={{ flex: 1 }} />
          </View>
        ) : null}
        {admin && waiting ? <Note tone="warn">{t('{n} purchase order(s) waiting for your approval', { n: waiting })}</Note> : null}
        {sug.data?.groups.length ? (
          <Card title={t('Suggested orders')}>
            <T size="sm" muted>{t('From the last 28 days of usage · delivery {lead} days · keep {cover} days of stock', { lead: sug.data.lead_days, cover: sug.data.cover_days })}</T>
            {sug.data.groups.map((g) => (
              <View key={g.supplier_id ?? 0} style={{ gap: 6, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: color.line }}>
                <View style={os.row}>
                  <View style={{ flex: 1 }}>
                    <T weight="700">{g.supplier_name ?? t('No supplier yet')}</T>
                    <T size="xs" muted>{t('{n} item(s) · about SAR {v}', { n: g.lines.length, v: sar(g.total_h) })}</T>
                  </View>
                  <Button small kind="plain" label={t('Ask for a quotation')} onPress={() => router.push({ pathname: '/quotes/new', params: { suggest: String(g.supplier_id ?? 0) } })} />
                  <Button small label={t('Create order')} onPress={() => router.push({ pathname: '/buy/edit', params: { suggest: String(g.supplier_id ?? 0) } })} />
                </View>
                {g.lines.map((l) => (
                  <View key={l.item_id} style={os.row}>
                    <View style={{ flex: 1 }}>
                      <T size="sm" weight="600" numberOfLines={1}>{l.item_code + ' ' + l.item_name}</T>
                      <T size="xs" muted>{[
                        t('In stock {n}', { n: l.stock }), l.on_order ? t('On order {n}', { n: l.on_order }) : null,
                        l.daily ? t('{n} a day', { n: l.daily }) : null, l.days_left == null ? null : t('lasts {n} days', { n: l.days_left }),
                      ].filter(Boolean).join(' · ')}</T>
                    </View>
                    <T weight="700">{String(l.suggested)}</T>
                  </View>
                ))}
              </View>
            ))}
          </Card>
        ) : null}
        <Chips items={PO_TABS.map(([k, l]) => [k, t(l)] as [PoTab, string])} value={tab} onChange={setTab} />
        {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : (q.data ?? []).map((x) => (
          <Pressable key={x.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/buy/po/[id]', params: { id: String(x.id) } })} style={({ pressed }) => pressed && { opacity: 0.6 }}>
            <Card>
              <View style={os.row}>
                <T weight="700" style={{ flex: 1 }}>{x.number}</T>
                {!mgr ? <SourceTag code={x.source_code} /> : null}
                <PoBadge status={x.status} />
              </View>
              <T weight="600">{x.supplier_name}</T>
              <View style={os.row}>
                <T size="sm" muted style={{ flex: 1 }}>{[fmtDate(x.order_date), x.expected_date ? t('Expected {date}', { date: fmtDate(x.expected_date) }) : null].filter(Boolean).join(' · ')}</T>
                <T size="sm" muted>{t('Delivered {a} / {b}', { a: x.received_qty, b: x.ordered_qty })}</T>
                <T weight="700">{'SAR ' + sar(x.total_h)}</T>
              </View>
            </Card>
          </Pressable>
        ))}
        {q.data && !q.data.length ? <Empty icon="document-text-outline" text={t('No purchase orders here.')} /> : null}
      </ScrollView>
    </Screen>
  );
}
