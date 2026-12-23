// Branches (the website's #/branches, administrator only): each branch has its own login for ordering and receiving.
// Adding a branch makes its login with a temporary password, shown once. Closing a branch switches off its logins.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { TempPassword } from '@/components/AdminUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import type { AdminBranch, TempLogin } from '@/lib/admin-core';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function AdminBranches() {
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['admin', 'branches'], queryFn: () => api<AdminBranch[]>('GET', '/api/admin/branches') });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const afterSave = useRef<() => void>(() => undefined);
  const [shown, setShown] = useState<{ title: string; login: TempLogin } | null>(null);
  const list = r.data ?? [];

  const add = () => {
    let made: TempLogin | null = null;
    afterSave.current = () => { if (made) setShown({ title: t('Branch created ({code})', { code: made.branch_code ?? '' }), login: made }); };
    setSheet({
      title: t('Add branch'), ok: t('Create branch'), done: '', intro: t('A login for the branch is created with a temporary password.'),
      fields: [{ name: 'branch_name', label: t('Branch name'), required: true, max: 60 }],
      save: async (v) => { made = await api<TempLogin>('POST', '/api/admin/branches', { branch_name: v.branch_name.trim() }); },
    });
  };
  const edit = (b: AdminBranch) => {
    afterSave.current = () => { Alert.alert(t('Saved')); };
    setSheet({
      title: `${t('Edit')} ${b.branch_name}`, ok: t('Save'), done: '', intro: b.active ? t('Closing a branch switches off its logins. Its history is kept.') : undefined,
      fields: [
        { name: 'branch_name', label: t('Branch name'), required: true, value: b.branch_name, max: 60 },
        { name: 'active', label: t('The branch is open'), kind: 'choose', required: true, value: b.active ? '1' : '0', options: [{ value: '1', label: t('Yes') }, { value: '0', label: t('No') }] },
      ],
      save: async (v) => { await api('PUT', `/api/admin/branches/${b.id}`, { branch_name: v.branch_name.trim(), active: v.active }); },
    });
  };

  return (
    <Screen>
      <TopBar title={t('Branches')} icon="storefront-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Branches')} sub={t('Each branch has its own login for ordering and receiving')} icon="storefront-outline" />
        <Button icon="add" label={t('Add branch')} onPress={add} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : !list.length ? <Empty icon="storefront-outline" text={t('No branches yet.')} /> : (
          <Card>
            {list.map((b) => (
              <View key={b.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4, opacity: b.active ? 1 : 0.6 }}>
                <View style={os.row}>
                  <T weight="700" style={{ flex: 1 }}>{b.branch_name} <T size="sm" muted>{b.branch_code}</T></T>
                  <Badge label={t(b.active ? 'Branch open' : 'Branch closed')} tone={b.active ? 'ok' : 'plain'} />
                </View>
                <T size="sm" muted>{`${t('Login')}: ${b.usernames || '—'}`}</T>
                <T size="sm" muted>{[`${t('Default driver')}: ${b.default_driver_name || '—'}`, `${t('Orders')}: ${b.orders.toLocaleString('en-US')}`].join(' · ')}</T>
                <View style={os.row}><Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => edit(b)} /></View>
              </View>
            ))}
          </Card>
        )}
        <Note tone="info">{t('The default driver and delivery order are set by the warehouse manager under Drivers & Picking.')}</Note>
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={() => { setSheet(null); void qc.invalidateQueries({ queryKey: ['admin'] }); afterSave.current(); }} />
      <TempPassword title={shown?.title ?? ''} login={shown?.login ?? null} onClose={() => setShown(null)} />
    </Screen>
  );
}
