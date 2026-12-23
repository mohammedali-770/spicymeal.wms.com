// Bank statement lines, native (the website's #/bank): what the bank paid and received, to be matched to the payments
// recorded here. Import a statement or type in one line; tap a line to match it.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { BankNav } from '@/components/BankUi';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { sendDupAware } from '@/components/PayUi';
import { DateRange, SearchBox, Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accountName, BK_STATUS, BK_VIEWS, type BankLines } from '@/lib/bank-core';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function Bank() {
  const p = useLocalSearchParams<{ account_id?: string; view?: string; from?: string; to?: string; search?: string }>();
  const { t } = useSession();
  const [acc, setAcc] = useState(p.account_id ?? '');
  const [view, setView] = useState(p.view ?? 'TO_MATCH');
  const [from, setFrom] = useState(p.from ?? '');
  const [to, setTo] = useState(p.to ?? '');
  const [search, setSearch] = useState(p.search ?? '');
  const qs = new URLSearchParams({ account_id: acc, view, from, to, search: search.trim() }).toString();
  const r = useQuery({ queryKey: ['bank', 'lines', qs], placeholderData: keepPreviousData, queryFn: () => api<BankLines>('GET', `/api/bank/lines?${qs}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const d = r.data;
  const top = <TopBar title={t('Bank Statement')} icon="business" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />;
  const typeIn = (id: number, today: string) => setSheet({
    title: t('Type in one bank line'), ok: t('Add'), done: 'Bank line added',
    intro: t('For a payment that is on the bank’s screen but not yet in a statement file. Copy it exactly as the bank shows it.'),
    fields: [{ name: 'txn_date', label: t('Date'), kind: 'date', required: true, value: today }, { name: 'direction', label: t('Money'), kind: 'choose', value: 'DEBIT', options: [{ value: 'DEBIT', label: t('Out of the account') }, { value: 'CREDIT', label: t('Into the account') }] },
      { name: 'amount', label: t('Amount (SAR)'), kind: 'decimal', required: true }, { name: 'reference', label: t('Bank reference') },
      { name: 'description', label: t('Description'), kind: 'long', required: true }, { name: 'beneficiary', label: t('Beneficiary') }],
    save: async (v) => { await sendDupAware('POST', '/api/bank/lines', { ...v, account_id: id }, setSheet, 'Bank line added', t); },
  });
  if (d && !d.account) return (
    <Screen>{top}
      <ScrollView contentContainerStyle={os.wrap}>
        <PageHead title={t('Bank Statement')} sub={t('Match what the bank paid to the payments recorded here')} icon="business" />
        <BankNav except="/bank" />
        <Note tone="warn">{`${t('Setup pending.')} ${t('No bank account has been added yet.')}`}</Note>
        <T size="sm" muted>{t(d.can_manage ? 'Add the bank account first. Only its name and the last 4 digits are kept here — never the full account number.' : 'The CFO adds the bank account first. After that, statements can be imported.')}</T>
        {d.can_manage ? <Button icon="add" label={t('Add the bank account')} onPress={() => router.push('/bank/accounts')} /> : null}
      </ScrollView>
    </Screen>
  );
  const tt = d?.totals;
  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Bank Statement')} sub={d?.account ? accountName(d.account) : t('Match what the bank paid to the payments recorded here')} icon="business" />
        {d?.can_edit && d.account ? (
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            <Button small icon="cloud-upload" label={t('Import a statement')} onPress={() => router.push({ pathname: '/bank/import', params: { account_id: String(d.account!.id) } })} />
            <Button small kind="plain" icon="create-outline" label={t('Type in one line')} onPress={() => typeIn(d.account!.id, d.today)} />
          </View>
        ) : null}
        <BankNav except="/bank" />
        {tt ? (
          <Stats>
            <Stat value={sar(tt.to_match_h)} label={`${t('Still to match')} · ${tt.to_match}`} hot={tt.to_match > 0} />
            <Stat value={sar(tt.matched_h)} label={t('Matched to payments (SAR)')} />
            <Stat value={sar(tt.aside_h)} label={t('Set aside (SAR)')} />
            <Stat value={sar(tt.credit_h)} label={t('Money in (SAR)')} />
          </Stats>
        ) : null}
        {d && d.accounts.length > 1 ? <Choose label={t('Bank account')} value={String(d.account?.id ?? '')} onChange={setAcc} options={d.accounts.map((a) => ({ value: String(a.id), label: accountName(a) }))} /> : null}
        <Chips items={BK_VIEWS.map(([v, l]) => [v, t(l)] as [string, string])} value={view} onChange={setView} />
        <DateRange from={from} to={to} onChange={(f, x) => { setFrom(f); setTo(x); }} />
        <SearchBox value={search} onChange={setSearch} placeholder={t('Search')} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d!.rows.length ? (
          <Card bodyStyle={{ paddingVertical: 0 }}>
            {d!.rows.map((l) => {
              const [w, tone] = BK_STATUS[l.status] ?? [l.status, 'plain'];
              return (
                <Line key={l.id} dim={l.status === 'VOID'} onPress={() => router.push({ pathname: '/bank/line/[id]', params: { id: String(l.id) } })}
                  title={<>{l.description.slice(0, 90)}</>}
                  sub={[`${l.code} · ${fmtDate(l.txn_date)}${l.reference ? ` · ${l.reference}` : ''}`, l.beneficiary, l.available_h && l.available_h !== l.amount_h ? `${t('Still to match')} ${sar(l.available_h)}` : ''].filter(Boolean).join('\n')}
                  right={<>
                    <T weight="700" color={l.direction === 'CREDIT' ? color.ok : undefined}>{`${l.direction === 'DEBIT' ? '−' : '+'}${sar(l.amount_h)}`}</T>
                    <Badge label={t(w)} tone={tone} />
                  </>} />
              );
            })}
          </Card>
        ) : <Empty icon="checkmark-done-outline" text={t(view === 'TO_MATCH' ? 'Nothing is waiting to be matched.' : 'Nothing to show.')} />}
        {d?.more ? <T size="xs" muted>{t('{n} more line(s) are not shown. Narrow the dates.', { n: d.more })}</T> : null}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
