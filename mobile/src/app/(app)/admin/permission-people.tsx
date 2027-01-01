// The people on one task of the permissions tree (the website's "People on this task" dialog).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { Avatar } from '@/components/PeoplePicker';
import { SearchBox } from '@/components/StockUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { ROLE_WORD, matches } from '@/lib/admin-core';
import { api } from '@/lib/api';
import { featureName, featureWarnings, taskName, type PermTreePage } from '@/lib/perm-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function PermissionPeople() {
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const id = Number(useLocalSearchParams<{ id?: string }>().id);
  const r = useQuery({ queryKey: ['admin', 'permissions'], queryFn: () => api<PermTreePage>('GET', '/api/admin/permissions') });
  const d = r.data, node = d?.nodes.find((n) => n.id === id);
  const [start, setStart] = useState<number[] | null>(null);
  const [ids, setIds] = useState<number[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (d && !start) { const now = d.members.filter((m) => m.node_id === id).map((m) => m.user_id); setStart(now); setIds(now); } }, [d, id, start]);
  const dirty = !!start && (ids.length !== start.length || ids.some((x) => !start.includes(x)));
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const people = useMemo(() => (d?.people ?? []).filter((p) => matches(q, p.name, p.username, p.branch_name)), [d, q]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/admin/permissions'));
  const save = async () => {
    setBusy(true);
    try {
      await api('PUT', `/api/admin/permissions/nodes/${id}/members`, { user_ids: ids });
      await qc.invalidateQueries({ queryKey: ['admin', 'permissions'] });
      release(); Alert.alert(t('Saved')); back();
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Screen>
      <TopBar title={t('People on this task')} icon="git-network-outline" onBack={back} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        {r.isPending || (d && !start) ? <Loading /> : r.isError || !d || !node ? <Failed error={r.error ?? new Error(t('Task not found'))} retry={() => { void r.refetch(); }} /> : <>
          <PageHead title={taskName(node, lang)} sub={node.feature ? featureName(d, node.feature, lang) : t('No feature linked')} icon="git-network-outline" />
          {featureWarnings(d, node.feature).map((w) => <Note key={w} tone="warn">{t(w)}</Note>)}
          <Card title={`${t('People')} · ${ids.length}`} bodyStyle={{ gap: space.sm }}>
            <SearchBox value={q} onChange={setQ} placeholder={t('Find a person')} />
            {people.map((p) => {
              const on = ids.includes(p.id);
              return (
                <Pressable key={p.id} onPress={() => setIds(on ? ids.filter((x) => x !== p.id) : [...ids, p.id])} accessibilityRole="checkbox" accessibilityLabel={p.name} accessibilityState={{ checked: on }}
                  style={[os.row, { paddingVertical: 6, gap: space.sm }]}>
                  <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? color.accent : color.ink3} />
                  <Avatar name={p.name} size={28} />
                  <View style={{ flex: 1 }}>
                    <T weight="600">{p.name}</T>
                    <T size="xs" muted>{[p.username, t(ROLE_WORD[p.role] ?? p.role), p.branch_name].filter(Boolean).join(' · ')}</T>
                  </View>
                </Pressable>
              );
            })}
          </Card>
          <Button icon="checkmark" label={t('Save')} onPress={() => { void save(); }} busy={busy} disabled={!dirty} />
        </>}
      </ScrollView>
    </Screen>
  );
}
