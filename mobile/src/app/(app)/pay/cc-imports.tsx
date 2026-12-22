// Cost center import history, native (the website's CostCenterImports): every file that was imported, and with
// ?id= one import with what happened to each row.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { CC_DONE, CC_OUTCOME, type ImportRec } from '@/lib/setup-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type One = ImportRec & { rows: { row_number: number; code: string | null; name: string | null; outcome: string; message: string | null }[] };

export default function CcImports() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useSession();
  const r = useQuery({ queryKey: ['cc', 'imports', id ?? ''], queryFn: () => api<ImportRec[] | One>('GET', `/api/cost-centers/imports${id ? `/${id}` : ''}`) });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/pay/cost-centers'));
  const one = id && r.data && !Array.isArray(r.data) ? r.data : null;
  const title = t(id ? 'Cost center import' : 'Import history');
  return (
    <Screen>
      <TopBar title={title} icon="time" onBack={back} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={title} sub={one ? `${one.file_name} · ${fmtDateTime(one.imported_at)} · ${one.by_name}` : t('Every cost center file that was imported')} icon="time" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : one ? (
          <>
            <Stats>
              {([['created_count', 'New'], ['updated_count', 'Updated'], ['unchanged_count', 'No change'], ['skipped_count', 'Skipped'], ['rejected_count', 'Rejected']] as const).map(([k, l]) => <Stat key={k} value={String(one[k])} label={t(l)} />)}
            </Stats>
            {one.rows.map((x) => (
              <Line key={x.row_number} title={`${x.code ?? ''} · ${x.name ?? ''}`} sub={[`${t('Row')} ${x.row_number}`, ...(x.message ?? '').split('; ').filter(Boolean)].join('\n')}
                right={<Badge label={t(CC_DONE[x.outcome] ?? x.outcome)} tone={(CC_OUTCOME[x.outcome] ?? ['', 'plain'])[1]} />} />
            ))}
          </>
        ) : Array.isArray(r.data) && r.data.length ? r.data.map((i) => (
          <Line key={i.id} onPress={() => router.push({ pathname: '/pay/cc-imports', params: { id: String(i.id) } })} title={`${i.file_name}${i.sheet_name ? ` · ${i.sheet_name}` : ''}`}
            sub={`${fmtDateTime(i.imported_at)} · ${i.by_name}\n${t('New')} ${i.created_count} · ${t('Updated')} ${i.updated_count} · ${t('No change')} ${i.unchanged_count} · ${t('Skipped')} ${i.skipped_count} · ${t('Rejected')} ${i.rejected_count}`}
            right={<T weight="700">{i.total_rows}</T>} />
        )) : <Empty icon="time-outline" text={t('No file has been imported yet.')} />}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
