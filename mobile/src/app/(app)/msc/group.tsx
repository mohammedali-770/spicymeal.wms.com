// One group of screens, new or being changed: its name and its screens.
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { useMsc, useMscPlan } from '@/components/MscTabs';
import { ScreenPicker } from '@/components/MscUi';
import { Failed, os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

export default function Group() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const { o } = useMsc();
  const plan = useMscPlan();
  const g = id ? plan.data?.groups.find((x) => String(x.id) === id) : undefined;
  const [name, setName] = useState('');
  const [ids, setIds] = useState<number[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const release = useLeaveGuard(dirty, 'Leave without saving?', 'The group is not saved.');
  useEffect(() => { if (g) { setName(g.name); setIds(g.screen_ids); } }, [g?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true); setErr('');
    try {
      await api(g ? 'PUT' : 'POST', g ? `/api/menu-screens/groups/${g.id}` : '/api/menu-screens/groups', { name, screen_ids: ids });
      await qc.invalidateQueries({ queryKey: ['msc'] });
      release();
      router.back();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const title = t(id ? 'Edit group' : 'New group');
  return (
    <Screen>
      <TopBar title={title} icon="grid-outline" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        <PageHead title={title} icon="grid-outline" />
        {o.isPending || plan.isPending ? <Loading /> : o.isError ? <Failed error={o.error} retry={() => { void o.refetch(); }} /> : plan.isError ? <Failed error={plan.error} retry={() => { void plan.refetch(); }} />
          : id && !g ? <Note tone="bad">{t('Group not found')}</Note> : <>
            <Card><Field label={t('Name')} required value={name} onChangeText={(v) => { setName(v); setDirty(true); }} maxLength={60} /></Card>
            <Card title={t('Screens')}><ScreenPicker screens={o.data.screens} value={ids} onChange={(v) => { setIds(v); setDirty(true); }} /></Card>
            {err ? <Note tone="bad">{t(err)}</Note> : null}
            <Button label={ids.length ? `${t('Save')} (${ids.length})` : t('Save')} icon="checkmark" busy={busy} disabled={!name.trim() || !ids.length} onPress={() => { void save(); }} />
          </>}
      </ScrollView>
    </Screen>
  );
}
