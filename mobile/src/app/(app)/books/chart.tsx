// Chart of Accounts, native (the website's #/chart): the accounts by type with their group and balance, switched-off
// ones on request. Accounts and the CFO add and change accounts; an account the automatic entries use keeps its type.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView } from 'react-native';
import { LedgerNav, ShareCsv } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { SearchBox, Toggle } from '@/components/StockUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accName, amt, canBook, csvOf, firstOfMonth, GRP_LABEL, sarNum, TYPE_LABEL, type Chart, type ChartAcc } from '@/lib/books-core';
import { riyadhToday } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function ChartScreen() {
  const { t, lang, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const can = canBook(user?.role);
  const [all, setAll] = useState(false);
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['books', 'chart'], queryFn: () => api<Chart>('GET', '/api/gl/accounts') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const form = (a: ChartAcc | null) => {
    if (!d) return;
    const tg = d.types.flatMap((ty) => (d.groups[ty] ?? []).map((g) => ({ value: `${ty}|${g}`, label: `${t(TYPE_LABEL[ty] ?? ty)} — ${t(GRP_LABEL[g] ?? g)}` })));
    setSheet({
      title: t(a ? 'Change account' : 'New account'), ok: t('Save'), done: 'Account saved',
      intro: a?.system ? t('Automatic entries use this account: its type stays as it is and it cannot be switched off.') : undefined,
      fields: [{ name: 'code', label: t('Code'), required: true, value: a?.code ?? '' }, { name: 'tg', label: t('Type'), kind: 'choose', required: true, value: a ? `${a.type}|${a.grp}` : 'EXPENSE|OPEX', options: tg },
        { name: 'name_en', label: t('Name (English)'), required: true, value: a?.name_en ?? '' }, { name: 'name_ar', label: t('Name (Arabic)'), value: a?.name_ar ?? '' },
        ...(a ? [{ name: 'active', label: t('In use'), kind: 'choose' as const, value: a.active ? '1' : '0', options: [{ value: '1', label: t('Yes') }, { value: '0', label: t('No — switched off') }] }] : []),
        { name: 'note', label: t('Note'), kind: 'long', value: a?.note ?? '' }],
      save: async (v) => { const [type, grp] = v.tg.split('|'); await api(a ? 'PUT' : 'POST', a ? `/api/gl/accounts/${a.id}` : '/api/gl/accounts', { ...v, type, grp, active: v.active === undefined ? undefined : v.active === '1' }); },
    });
  };
  const csv = () => (d ? csvOf([t('Code'), t('Name'), t('Arabic name'), t('Type'), t('Group'), 'SAR', t('In use')], d.accounts.map((a) => [a.code, a.name_en, a.name_ar ?? '', t(TYPE_LABEL[a.type] ?? a.type), t(GRP_LABEL[a.grp] ?? a.grp), sarNum(a.balance_h), t(a.active ? 'Yes' : 'No')])) : '');
  const ql = q.trim().toLowerCase();
  return (
    <Screen>
      <TopBar title={t('Chart of Accounts')} icon="list-circle" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Chart of Accounts')} sub={t('The accounts the books use. The system adds bank, petty cash, stock and expense accounts by itself.')} icon="list-circle" />
        <LedgerNav except="/books/chart" />
        {can && d ? <Button icon="add" label={t('New account')} onPress={() => form(null)} /> : null}
        {d ? <ShareCsv name="chart-of-accounts" make={csv} /> : null}
        <SearchBox value={q} onChange={setQ} placeholder={t('Code or account')} />
        <Toggle on={all} onChange={setAll} label={t('Show switched-off accounts')} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? d.types.map((ty) => {
          const list = d.accounts.filter((a) => a.type === ty && (all || a.active || a.lines) && (!ql || `${a.code} ${a.name_en} ${a.name_ar ?? ''}`.toLowerCase().includes(ql)));
          if (!list.length) return null;
          return (
            <Card key={ty} title={t(TYPE_LABEL[ty] ?? ty)} bodyStyle={{ paddingVertical: 0 }}>
              {list.map((a) => (
                <Line key={a.id} dim={!a.active} onPress={() => router.push({ pathname: '/books/account', params: { account_id: String(a.id), from: firstOfMonth(today), to: today } })}
                  title={`${a.code} · ${accName(a, lang)}`} sub={[t(GRP_LABEL[a.grp] ?? a.grp), a.note].filter(Boolean).join('\n')}
                  right={<>
                    <T weight="700" color={a.balance_h < 0 ? color.bad : undefined}>{amt(a.balance_h)}</T>
                    {a.system ? <Badge label={t('System')} tone="info" /> : null}
                    {a.active ? null : <Badge label={t('Switched off')} tone="plain" />}
                    {can ? <Button small kind="plain" icon="create-outline" label={t('Change')} onPress={() => form(a)} /> : null}
                  </>} />
              ))}
            </Card>
          );
        }) : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
