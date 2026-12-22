// Bank statement import history, native (the website's BankImports): every statement file imported, and with ?id=
// one import with what happened to each row (tap a row to open its bank line).
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { BankNav } from '@/components/BankUi';
import { Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { BK_DONE, BK_OUTCOME, type BankImportRec } from '@/lib/bank-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type One = BankImportRec & { rows: { row_number: number; txn_date: string | null; description: string | null; amount_h: number; direction: string; outcome: string; line_id: number | null; line_code: string | null; message: string | null }[] };

export default function BankImports() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useSession();
  const r = useQuery({ queryKey: ['bank', 'imports', id ?? ''], queryFn: () => api<BankImportRec[] | One>('GET', `/api/bank/imports${id ? `/${id}` : ''}`) });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/bank'));
  const one = id && r.data && !Array.isArray(r.data) ? r.data : null;
  const title = t(id ? 'Bank statement import' : 'Import history');
  return (
    <Screen>
      <TopBar title={title} icon="time" onBack={back} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={title} sub={one ? `${one.file_name} · ${one.account_name} · ${fmtDateTime(one.imported_at)} · ${one.by_name}` : t('Every bank statement file that was imported')} icon="time" />
        {id ? null : <BankNav except="/bank/imports" />}
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : one ? (
          <>
            <Button icon="link" label={t('Go and match')} onPress={() => router.push({ pathname: '/bank', params: { account_id: String(one.account_id) } })} />
            <Stats>
              {([['imported_count', 'Imported'], ['duplicate_count', 'Duplicates left out'], ['skipped_count', 'Skipped'], ['rejected_count', 'Rejected']] as const).map(([k, l]) => <Stat key={k} value={String(one[k])} label={t(l)} />)}
              <Stat value={sar(one.debit_h)} label={t('Money out (SAR)')} />
              <Stat value={sar(one.credit_h)} label={t('Money in (SAR)')} />
            </Stats>
            <Card bodyStyle={{ paddingVertical: 0 }}>
              {one.rows.map((x) => (
                <Line key={x.row_number} onPress={x.line_id ? () => router.push({ pathname: '/bank/line/[id]', params: { id: String(x.line_id) } }) : undefined}
                  title={(x.description ?? '').slice(0, 80) || '—'}
                  sub={[`${t('Row')} ${x.row_number}${x.txn_date ? ` · ${fmtDate(x.txn_date)}` : ''}${x.line_code ? ` · ${x.line_code}` : ''}`, x.message].filter(Boolean).join('\n')}
                  right={<>
                    <T weight="700" color={x.direction === 'CREDIT' ? color.ok : undefined}>{x.amount_h ? `${x.direction === 'DEBIT' ? '−' : '+'}${sar(x.amount_h)}` : ''}</T>
                    <Badge label={t(BK_DONE[x.outcome] ?? x.outcome)} tone={(BK_OUTCOME[x.outcome] ?? ['', 'plain'])[1]} />
                  </>} />
              ))}
            </Card>
          </>
        ) : Array.isArray(r.data) && r.data.length ? (
          <Card bodyStyle={{ paddingVertical: 0 }}>
            {r.data.map((i) => (
              <Line key={i.id} onPress={() => router.push({ pathname: '/bank/imports', params: { id: String(i.id) } })} title={i.file_name}
                sub={`${i.account_name} · ${fmtDateTime(i.imported_at)} · ${i.by_name}${i.date_from ? `\n${fmtDate(i.date_from)} – ${fmtDate(i.date_to ?? '')}` : ''}\n${t('Imported')} ${i.imported_count} · ${t('Duplicates left out')} ${i.duplicate_count} · ${t('Rejected')} ${i.rejected_count}`}
                right={<T weight="700">{i.imported_count}</T>} />
            ))}
          </Card>
        ) : <Empty icon="time-outline" text={t('No statement has been imported yet.')} />}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
