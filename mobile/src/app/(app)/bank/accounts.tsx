// Bank accounts, native (the website's BankAccounts): the accounts whose statements are imported. Only a name and the
// last 4 digits are kept, never the full account number. The CFO adds and changes them.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { BankNav } from '@/components/BankUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import type { BankAccount } from '@/lib/bank-core';
import { fmtDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function BankAccounts() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['bank', 'accounts'], queryFn: () => api<{ accounts: BankAccount[]; can_edit: boolean }>('GET', '/api/bank/accounts') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const edit = (a: BankAccount | null) => setSheet({
    title: t(a ? 'Edit bank account' : 'Add a bank account'), ok: t('Save'), done: 'Saved',
    fields: [{ name: 'name', label: t('Name'), required: true, value: a?.name ?? '', placeholder: t('Main account') }, { name: 'bank_name', label: t('Bank'), value: a?.bank_name ?? '' },
      { name: 'last4', label: t('Last 4 digits of the account'), kind: 'number', value: a?.last4 ?? '' },
      ...(a ? [{ name: 'active', label: t('Status'), kind: 'choose' as const, value: String(a.active), options: [{ value: '1', label: t('Active') }, { value: '0', label: t('Switched off') }] }] : [])],
    save: async (v) => { await api(a ? 'PUT' : 'POST', `/api/bank/accounts${a ? `/${a.id}` : ''}`, { ...v, active: v.active === undefined ? undefined : v.active === '1' }); },
  });
  const can = !!r.data?.can_edit;
  return (
    <Screen>
      <TopBar title={t('Bank Accounts')} icon="business" onBack={() => (router.canGoBack() ? router.back() : router.replace('/bank'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Bank Accounts')} sub={t('The accounts whose statements are imported here')} icon="business" />
        {can ? <Button icon="add" label={t('Add a bank account')} onPress={() => edit(null)} /> : null}
        <BankNav except="/bank/accounts" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.accounts.length ? (
          <Card bodyStyle={{ paddingVertical: 0 }}>
            {r.data.accounts.map((a) => (
              <Line key={a.id} dim={!a.active} onPress={can ? () => edit(a) : undefined} title={a.name}
                sub={[[a.bank_name, a.last4 ? `…${a.last4}` : ''].filter(Boolean).join(' · '), `${t('Bank lines')} ${a.line_count ?? 0}${a.last_date ? ` · ${t('Latest line')} ${fmtDate(a.last_date)}` : ''}`].filter(Boolean).join('\n')}
                right={<Badge label={t(a.active ? 'Active' : 'Switched off')} tone={a.active ? 'ok' : 'plain'} />} />
            ))}
          </Card>
        ) : <Empty icon="business-outline" text={t('No bank account has been added yet.')} />}
        <T size="xs" muted>{t(can ? 'Only a name and the last 4 digits are kept — never the full account number or IBAN. An account with lines is switched off, not deleted.' : 'Bank accounts are managed by the CFO.')}</T>
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
