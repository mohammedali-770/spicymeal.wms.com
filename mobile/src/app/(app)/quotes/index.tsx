// "Quotation Requests" (the website's #/quotes): asking suppliers for a price on WhatsApp, by state. The warehouse or
// factory manager asks for a new quotation; the administrator sees every warehouse's requests.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { QtBadge } from '@/components/QuotesUi';
import { Button, Card, Loading, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { QUOTE_TABS, qtSendText, sendBad, type QuoteRow, type QuoteTab } from '@/lib/quotes-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function Quotes() {
  const p = useLocalSearchParams<{ tab?: string }>();
  const { t, user } = useSession();
  const mgr = user?.role === 'WAREHOUSE_MANAGER';
  const [tab, setTab] = useState<QuoteTab>(QUOTE_TABS.some(([k]) => k === p.tab) ? p.tab as QuoteTab : 'open');
  const statuses = QUOTE_TABS.find(([k]) => k === tab)![2];
  const q = useQuery({ queryKey: ['quotes', tab], queryFn: () => api<QuoteRow[]>('GET', '/api/quotes?status=' + statuses) });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Screen>
      <TopBar title={t('Quotation Requests')} icon="paper-plane" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <T muted>{t('Ask suppliers for a price on WhatsApp, then turn the answer into a purchase order')}</T>
        <View style={os.row}>
          {mgr ? <Button small label={t('Ask for a quotation')} icon="paper-plane" onPress={() => router.push('/quotes/new')} style={{ flex: 1 }} /> : null}
          <Button small kind="plain" label={t('Item suppliers')} icon="people" onPress={() => router.push('/quotes/suppliers')} style={{ flex: 1 }} />
        </View>
        <Chips items={QUOTE_TABS.map(([k, l]) => [k, t(l)] as [QuoteTab, string])} value={tab} onChange={setTab} />
        {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : (q.data ?? []).map((x) => (
          <Pressable key={x.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/quotes/[id]', params: { id: String(x.id) } })} style={({ pressed }) => pressed && { opacity: 0.6 }}>
            <Card>
              <View style={os.row}>
                <T weight="700" style={{ flex: 1 }}>{x.number}</T>
                {!mgr ? <SourceTag code={x.source_code} /> : null}
                <QtBadge status={x.status} />
              </View>
              <T weight="600">{x.supplier_name}</T>
              <T size="sm" muted numberOfLines={2}>{x.items.slice(0, 3).join(', ') + (x.items.length > 3 ? ` +${x.items.length - 3}` : '')}</T>
              <View style={os.row}>
                <T size="sm" muted style={{ flex: 1 }}>{fmtDateTime(x.created_at)}</T>
                {qtSendText(x.send_status, x.delivery) ? <T size="sm" weight={sendBad(x.send_status) ? '600' : '400'} color={sendBad(x.send_status) ? color.bad : color.ink3}>{t(qtSendText(x.send_status, x.delivery))}</T> : null}
                <T size="sm" muted>{t('{n} answer(s)', { n: x.replies })}</T>
              </View>
            </Card>
          </Pressable>
        ))}
        {q.data && !q.data.length ? <Empty icon="paper-plane-outline" text={t('No quotation requests here.')} /> : null}
      </ScrollView>
    </Screen>
  );
}
