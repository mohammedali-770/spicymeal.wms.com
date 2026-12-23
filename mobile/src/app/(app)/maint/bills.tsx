// Maintenance Bills, native (the website's MaintBills): contractor bills from maintenance jobs for accounts to check,
// then add to a payment request. Tapping a bill opens its job, where the invoice is checked.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { openScreen } from '@/components/Launcher';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { M_STATE, whereLine } from '@/lib/maint-core';
import { BILL_STATE, BILL_TABS, type Bill } from '@/lib/maint-reg-core';
import { useSession } from '@/lib/session';
import { sar } from '@/lib/stock-core';
import { color, radius, space } from '@/lib/theme';

export default function Bills() {
  const p = useLocalSearchParams<{ status?: string }>();
  const { t, lang, user } = useSession();
  const [st, setSt] = useState(p.status ?? 'INCOMPLETE,TO_CHECK');
  const list = useQuery({ queryKey: ['maint', 'bills', st], queryFn: () => api<Bill[]>('GET', `/api/maint/bills?status=${encodeURIComponent(st)}`) });
  useFocusEffect(useCallback(() => { void list.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Screen>
      <TopBar title={t('Maintenance Bills')} icon="receipt" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { void list.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Maintenance Bills')} sub={t('Contractor bills from maintenance jobs — check them, then add them to a payment request')} icon="receipt" />
        <Chips items={BILL_TABS.map(([v, l]) => [v, t(l)] as [string, string])} value={st} onChange={setSt} />
        {list.isPending ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => { void list.refetch(); }} /> : list.data.length ? list.data.map((j) => {
          const b = j.bill_state ? BILL_STATE[j.bill_state] : null;
          return (
            <Pressable key={j.id} onPress={() => router.push({ pathname: '/maint/[id]', params: { id: String(j.id) } })} style={({ pressed }) => [s.card, pressed && { opacity: 0.75 }]} accessibilityRole="button">
              <View style={{ flex: 1, gap: 3 }}>
                <View style={os.row}>
                  <T weight="700" style={{ flex: 1 }} numberOfLines={1}>{j.contractor_name}</T>
                  <T weight="700">{sar(j.cost_h)}</T>
                </View>
                <T size="sm" numberOfLines={2}>{j.title} · <T size="sm" muted>{t(j.category_label)}</T></T>
                <T size="xs" muted numberOfLines={1}>{j.number} · {j.done_at ? `${t('done')} ${fmtDate(j.done_at.slice(0, 10))}` : t(M_STATE[j.status]?.[0] ?? j.status)} · {whereLine(j)}</T>
                <View style={[os.row, { flexWrap: 'wrap' }]}>
                  {b ? <Badge label={t(b[0])} tone={b[1]} /> : null}
                  {j.invoice_no ? <T size="xs" muted>{t('Invoice')} {j.invoice_no}</T> : <T size="xs" color={color.bad}>{t('Invoice no. missing')}</T>}
                  {j.request_number ? (
                    <Pressable onPress={() => openScreen(`#/requests/${j.request_id}`, user?.role)} hitSlop={6}><T size="xs" weight="600" color={color.accent}>{j.request_number}</T></Pressable>
                  ) : null}
                </View>
              </View>
              <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={18} color={color.ink4} style={{ alignSelf: 'center' }} />
            </Pressable>
          );
        }) : <Empty icon="receipt-outline" text={t('No bills here.')} />}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
});
