// One filled checklist, read only (the website's "Open" on the results page): every line with its answer, note,
// maintenance request and photos.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Failed, os } from '@/components/OrdersUi';
import { Photos } from '@/components/StockUi';
import { Badge, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { CHK_KIND, CHK_RESULT, CHK_STATE, chkLine, chkName, type Run } from '@/lib/checklists-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function ChecklistRunScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['checklists', 'run', id], queryFn: () => api<Run>('GET', `/api/checklists/runs/${encodeURIComponent(id)}`) });
  const d = r.data;
  return (
    <Screen>
      <TopBar title={t('Checklists')} icon="checkbox" onBack={() => (router.canGoBack() ? router.back() : router.replace('/checklists'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          <PageHead title={chkName(d, lang)} sub={`${t(CHK_KIND[d.kind] ?? d.kind)} · ${d.branch_name ?? ''} · ${d.run_date ? fmtDate(d.run_date) : ''}`} icon="checkbox" />
          <View style={os.row}>
            <Badge label={t(CHK_STATE[d.status][0])} tone={CHK_STATE[d.status][1]} />
            {d.done_at ? <T size="sm" muted>{`${d.done_by_name ?? ''} · ${fmtDateTime(d.done_at)}`}</T> : null}
          </View>
          <Card bodyStyle={{ gap: 0 }}>
            {d.items.length ? d.items.map((i) => (
              <View key={i.id} style={[os.line, { alignItems: 'flex-start' }]}>
                <View style={{ flex: 1, gap: 3 }}>
                  <T weight="600">{chkLine(i, lang)}</T>
                  {i.note ? <T size="sm">{i.note}</T> : null}
                  {i.maint_number ? <T size="sm" muted>{`${t('Maintenance request')} ${i.maint_number}`}</T> : null}
                  <Photos ids={i.photo_ids} base="/api/checklists/photos" />
                </View>
                {i.value != null ? <T weight="700">{String(i.value)}</T> : null}
                {i.result ? <Badge label={t(CHK_RESULT[i.result][0])} tone={CHK_RESULT[i.result][1]} /> : null}
              </View>
            )) : <T muted>{t('No line was answered.')}</T>}
          </Card>
        </> : null}
      </ScrollView>
    </Screen>
  );
}
