// "Supplier Invoices" (the website's #/invoices): goods received from suppliers. Accounts add the invoice number and
// prices, then check them against the supplier's invoice. Totals by supplier and month underneath.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { InvBadge } from '@/components/BuyUi';
import { Choose } from '@/components/Choose';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange } from '@/components/StockUi';
import { Card, Loading, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { INV_FILTERS, type InvList } from '@/lib/buy-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { monthName } from '@/lib/me-core';
import { srcWord, type Source } from '@/lib/orders-core';
import { addDays, sar } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function Invoices() {
  const p = useLocalSearchParams<{ from?: string; to?: string; supplier_id?: string; source?: string; status?: string }>();
  const { t, user, lang } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from ?? addDays(today, -60));
  const [to, setTo] = useState(p.to ?? today);
  const [sup, setSup] = useState(p.supplier_id ?? '');
  const [src, setSrc] = useState(p.source ?? '');
  const [status, setStatus] = useState(p.status ?? '');
  const sups = useQuery({ queryKey: ['finance-suppliers'], queryFn: () => api<{ id: number; supplier_name: string }[]>('GET', '/api/finance/suppliers'), staleTime: 10 * 60e3 });
  const srcs = useQuery({ queryKey: ['sources'], queryFn: () => api<Source[]>('GET', '/api/sources'), staleTime: 10 * 60e3 });
  const qs = new URLSearchParams({ from, to, supplier_id: sup, source: src, status }).toString();
  const q = useQuery({ queryKey: ['invoices', qs], queryFn: () => api<InvList>('GET', '/api/finance/invoices?' + qs) });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const r = q.data;
  return (
    <Screen>
      <TopBar title={t('Supplier Invoices')} icon="document-text" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <T muted>{t('Goods received from suppliers — add the invoice number and prices, then check them against the invoice')}</T>
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        <View style={os.row}>
          <View style={{ flex: 1 }}><Choose label={t('Status')} value={status} onChange={setStatus} options={INV_FILTERS.map(([v, l]) => ({ value: v, label: t(l) }))} /></View>
          <View style={{ flex: 1 }}><Choose label={t('For')} value={src} onChange={setSrc} none={t('All')} options={(srcs.data ?? []).map((x) => ({ value: String(x.id), label: t(srcWord(x.code)) }))} /></View>
        </View>
        <Choose label={t('Supplier')} value={sup} onChange={setSup} none={t('All')} options={(sups.data ?? []).map((x) => ({ value: String(x.id), label: x.supplier_name }))} />
        {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : r ? (<>
          {r.receipts.map((x) => (
            <Pressable key={x.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/buy/invoice/[id]', params: { id: String(x.id) } })} style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <Card>
                <View style={os.row}>
                  <T weight="700" style={{ flex: 1 }} numberOfLines={1}>{x.supplier_name}</T>
                  <InvBadge state={x.state} />
                </View>
                <View style={os.row}>
                  <SourceTag code={x.source_code} />
                  <T size="sm" color={x.invoice_no ? color.ink2 : color.bad} style={{ flex: 1 }}>{x.invoice_no ? t('Invoice {n}', { n: x.invoice_no }) : t('Invoice no. missing')}</T>
                  {x.unpriced ? <T size="sm" weight="600" color={color.bad}>{t('{n} line(s) unpriced', { n: x.unpriced })}</T> : <T weight="700">{'SAR ' + sar(x.total_h)}</T>}
                </View>
                <T size="xs" muted>{[fmtDate(x.received_date), '#' + x.id, t('by {name}', { name: x.received_by_name }), x.request_number].filter(Boolean).join(' · ')}</T>
              </Card>
            </Pressable>
          ))}
          {!r.receipts.length ? <Empty icon="document-text-outline" text={t('No receipts in this period.')} /> : null}
          {r.by_supplier_month.length ? (
            <Card title={t('Totals by supplier and month')}>
              {r.by_supplier_month.map((g, k) => (
                <View key={k} style={[os.row, { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }]}>
                  <View style={{ flex: 1 }}>
                    <T weight="600">{g.supplier_name}</T>
                    <T size="xs" muted>{[monthName(g.month, lang), t('{n} receipt(s)', { n: g.receipts }), g.unpriced ? t('{n} not fully priced', { n: g.unpriced }) : null].filter(Boolean).join(' · ')}</T>
                  </View>
                  <T weight="700">{sar(g.total_h)}</T>
                </View>
              ))}
            </Card>
          ) : null}
        </>) : null}
      </ScrollView>
    </Screen>
  );
}
