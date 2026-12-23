// Import history (the website's #/staff/imports): every staff file that was imported.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { RefreshControl, ScrollView } from 'react-native';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { StaffNav } from '@/components/StaffUi';
import { Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import type { StaffImportLog } from '@/lib/staff-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function StaffImports() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['staff', 'imports'], queryFn: () => api<{ imports: StaffImportLog[] }>('GET', '/api/staff/imports') });
  return (
    <Screen>
      <TopBar title={t('Import history')} icon="time-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/staff'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Import history')} sub={t('Every staff file that was imported')} icon="time-outline" />
        <StaffNav cur="/staff/imports" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.imports.length ? r.data.imports.map((i) => (
          <Card key={i.id} title={i.file_name} bodyStyle={{ gap: 3 }}>
            <T size="xs" muted>{`${fmtDateTime(i.imported_at)} · ${i.by_name}`}</T>
            <T size="sm">{`${t('Rows')} ${i.total_rows} · ${t('New')} ${i.created_count} · ${t('Changed')} ${i.updated_count} · ${t('No change')} ${i.unchanged_count} · ${t('Not imported')} ${i.rejected_count}`}</T>
          </Card>
        )) : <Empty icon="document-outline" text={t('No file has been imported yet.')} />}
      </ScrollView>
    </Screen>
  );
}
