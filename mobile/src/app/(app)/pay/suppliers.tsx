// Supplier accounts, native (the website's #/supplier-accounts): what we owe each supplier, invoices to check,
// checked and waiting amounts, what was paid this year.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Line } from '@/components/MaintRegUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { SearchBox, Stat, Stats } from '@/components/StockUi';
import { Badge, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import type { SupplierAccounts } from '@/lib/pay-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function Suppliers() {
  const { t } = useSession();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [show, setShow] = useState<'' | 'ALL'>('');
  useEffect(() => { const h = setTimeout(() => setSearch(q.trim()), 350); return () => clearTimeout(h); }, [q]);
  const r = useQuery({ queryKey: ['pay', 'suppliers', search, show], placeholderData: keepPreviousData, queryFn: () => api<SupplierAccounts>('GET', `/api/supplier-accounts?search=${encodeURIComponent(search)}&show=${show}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const tt = r.data?.totals;
  return (
    <Screen>
      <TopBar title={t('Supplier Accounts')} icon="business" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Supplier Accounts')} sub={t('Each supplier’s account: what we owe, invoices not paid yet, payments and a statement')} icon="business" />
        {tt ? (
          <Stats>
            <Stat value={sar(tt.owed_h)} label={t('We owe suppliers (SAR)')} hot={tt.owed_h > 0} />
            <Stat value={sar(tt.to_check_h)} label={t('Invoices to check (SAR)')} />
            <Stat value={sar(tt.ready_h)} label={t('Checked, not in a request (SAR)')} />
            <Stat value={sar(tt.waiting_h)} label={t('In requests not paid yet (SAR)')} />
            <Stat value={sar(tt.paid_year_h)} label={t('Paid this year (SAR)')} />
          </Stats>
        ) : null}
        <SearchBox value={q} onChange={setQ} placeholder={t('Supplier name')} />
        <Chips items={[['', t('Suppliers with activity')], ['ALL', t('All suppliers')]]} value={show} onChange={setShow} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.rows.length ? r.data.rows.map((s) => (
          <Line key={s.id} dim={!s.active} onPress={() => router.push({ pathname: '/pay/supplier/[id]', params: { id: String(s.id) } })}
            title={<>{s.supplier_name}{s.active ? '' : ' '}{s.active ? null : <Badge label={t('Inactive')} tone="plain" />}</>}
            sub={[
              s.to_check_count ? `${t('To check')} ${sar(s.to_check_h)} · ${t('{n} invoice(s)', { n: s.to_check_count })}` : '',
              s.ready_count ? `${t('Checked, not in a request')} ${sar(s.ready_h)} · ${t('{n} invoice(s)', { n: s.ready_count })}` : '',
              s.waiting_count ? `${t('In requests')} ${sar(s.waiting_h)}` : '',
              [s.last_paid ? `${t('Last paid')} ${fmtDate(s.last_paid)}` : '', s.last_delivery ? `${t('Last delivery')} ${fmtDate(s.last_delivery)}` : ''].filter(Boolean).join(' · '),
              s.has_iban ? '' : t('No IBAN saved'),
            ].filter(Boolean).join('\n')}
            right={<><T weight="700">{sar(s.owed_h)}</T>{s.paid_year_h ? <T size="xs" muted>{t('Paid this year')} {sar(s.paid_year_h)}</T> : null}</>} />
        )) : <Empty icon="business-outline" text={t('Nothing to show.')} />}
        <T size="xs" muted>{t('“We owe” is the supplier’s balance in the books, VAT included. Invoice amounts before a payment request are without VAT.')}</T>
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
