// Manual Journals, native (the website's #/journals): entries accounts write by hand (opening balances, accruals,
// corrections, transfers), by status. Accounts send them to the CFO; the CFO's own are posted at once.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { LedgerNav } from '@/components/BooksUi';
import { Line } from '@/components/MaintRegUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { amt, canBook, JV_STATE, type JvRow } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

type St = '' | 'PENDING' | 'POSTED' | 'RETURNED';
export default function JournalsScreen() {
  const p = useLocalSearchParams<{ status?: string }>();
  const { t, user } = useSession();
  const [st, setSt] = useState<St>((['PENDING', 'POSTED', 'RETURNED'].includes(p.status ?? '') ? p.status : '') as St);
  const r = useQuery({ queryKey: ['books', 'jvs', st], placeholderData: keepPreviousData, queryFn: () => api<JvRow[]>('GET', `/api/gl/journals?status=${st}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Screen>
      <TopBar title={t('Manual Journals')} icon="create" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Manual Journals')} sub={t('Entries accounts write by hand: opening balances, accruals, corrections, transfers between accounts')} icon="create" />
        <LedgerNav except="/books/journals" />
        {canBook(user?.role) ? <Button icon="add" label={t('New journal')} onPress={() => router.push('/books/jv-new')} /> : null}
        <Chips<St> items={[['', t('All')], ['PENDING', t('Waiting for the CFO')], ['POSTED', t('Posted')], ['RETURNED', t('Returned')]]} value={st} onChange={setSt} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data?.length ? (
          <Card bodyStyle={{ paddingVertical: 0 }}>
            {r.data.map((j) => (
              <Line key={j.id} onPress={() => router.push({ pathname: '/books/jv/[id]', params: { id: String(j.id) } })} title={j.memo}
                sub={[`${j.number} · ${fmtDate(j.entry_date)}`, j.created_by_name, j.reversal_of ? t('(reversal)') : j.reversed_by ? t('(reversed)') : ''].filter(Boolean).join('\n')}
                right={<><T weight="700">{amt(j.total_h)}</T><Badge label={t(JV_STATE[j.status]?.[0] ?? j.status)} tone={JV_STATE[j.status]?.[1] ?? 'plain'} /></>} />
            ))}
          </Card>
        ) : <Empty icon="create-outline" text={t('No journals yet.')} />}
        <T size="xs" muted>{t("Accounts write a journal and send it to the CFO, who posts it or returns it with a reason. The CFO's own journals are posted at once. A posted journal is never changed or deleted: it is reversed by a new one.")}</T>
      </ScrollView>
    </Screen>
  );
}
