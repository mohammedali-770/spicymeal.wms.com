// Cost centers, native (the website's #/cost-centers): the branches, departments and operations that expenses are
// charged to. They come from the company's own file (Import from Excel, administrator); the administrator can change
// a name, department, branch, description or switch one off.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { SearchBox } from '@/components/StockUi';
import { Badge, Button, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import type { CostCenterRow, CostCenters } from '@/lib/setup-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function CostCentersScreen() {
  const p = useLocalSearchParams<{ status?: string }>();
  const { t, user } = useSession();
  const [status, setStatus] = useState(p.status ?? '');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  useEffect(() => { const h = setTimeout(() => setSearch(q.trim()), 350); return () => clearTimeout(h); }, [q]);
  const r = useQuery({ queryKey: ['cc', 'list', search, status], placeholderData: keepPreviousData, queryFn: () => api<CostCenters>('GET', `/api/cost-centers?search=${encodeURIComponent(search)}&status=${status}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const edit = (c: CostCenterRow) => setSheet({
    title: t('Cost center {code}', { code: c.code }), intro: t('The code comes from the imported file and cannot be changed.'), ok: t('Save'), done: 'Saved',
    fields: [{ name: 'name', label: t('Name'), required: true, value: c.name }, { name: 'department', label: t('Department'), value: c.department ?? '' }, { name: 'branch', label: t('Branch'), value: c.branch ?? '' },
      { name: 'active', label: t('Status'), kind: 'choose', value: String(c.active), options: [{ value: '1', label: t('Active') }, { value: '0', label: t('Switched off') }] }, { name: 'description', label: t('Description'), kind: 'long', value: c.description ?? '' }],
    save: async (v) => { await api('PUT', `/api/cost-centers/${c.id}`, { ...v, active: v.active === '1' }); },
  });
  const s = r.data?.summary, admin = user?.role === 'ADMIN';
  return (
    <Screen>
      <TopBar title={t('Cost Centers')} icon="git-network" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Cost Centers')} sub={t('The branches, departments and operations that expenses are charged to')} icon="git-network" />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          {r.data?.can_edit ? <Button small icon="cloud-upload-outline" label={t('Import from Excel')} onPress={() => router.push('/pay/cc-import')} /> : null}
          <Button small kind="plain" icon="time-outline" label={t('Import history')} onPress={() => router.push('/pay/cc-imports')} />
        </View>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : s?.setup_pending ? (
          <Note tone="warn">{`${t('Cost center setup is pending.')} ${t('No file has been imported yet. Cost centers are never typed in by hand or invented — they come from your own Excel or CSV file.')} ${admin ? '' : t('The administrator imports the file.')}`}</Note>
        ) : (
          <>
            <T size="sm" muted>{`${t('Active')}: ${s?.active} / ${s?.total}`}{s?.last_import ? ` · ${t('last import')} ${s.last_import.file_name} · ${fmtDateTime(s.last_import.imported_at)} · ${s.last_import.by_name}` : ''}</T>
            <SearchBox value={q} onChange={setQ} placeholder={t('Code, name, department or branch')} />
            <Chips items={[['', t('All')], ['active', t('Active')], ['inactive', t('Switched off')]]} value={status} onChange={setStatus} />
            {r.data.cost_centers.length ? r.data.cost_centers.map((c) => (
              <Line key={c.id} dim={!c.active} onPress={r.data.can_edit ? () => edit(c) : undefined}
                title={<>{c.code}  <T weight="600">{c.name}</T></>}
                sub={[[c.department, c.branch].filter(Boolean).join(' · '), c.description ?? '', c.used ? t('Used by {n}', { n: c.used }) : ''].filter(Boolean).join('\n')}
                right={<Badge label={t(c.active ? 'Active' : 'Switched off')} tone={c.active ? 'ok' : 'plain'} />} />
            )) : <Empty icon="git-network-outline" text={t('Nothing matches.')} />}
          </>
        )}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
