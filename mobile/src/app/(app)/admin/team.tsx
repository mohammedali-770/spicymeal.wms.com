// One team (the website's team dialog on #/teams): its name, what it does, the people in it and whether it is in use.
// Without an id this makes a new team.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { Avatar } from '@/components/PeoplePicker';
import { SearchBox, Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { personFind, teamBody, teamForm, type TeamForm, type TeamsPage } from '@/lib/admin2-core';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function AdminTeam() {
  const { t } = useSession();
  const qc = useQueryClient();
  const p = useLocalSearchParams<{ id?: string }>();
  const id = p.id ? Number(p.id) : null;
  const r = useQuery({ queryKey: ['admin', 'teams'], queryFn: () => api<TeamsPage>('GET', '/api/teams') });
  const team = id ? r.data?.teams.find((x) => x.id === id) ?? null : null;
  const [start, setStart] = useState<TeamForm | null>(null);
  const [f, setF] = useState<TeamForm | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (r.data && !start) { const x = teamForm(team); setStart(x); setF(x); } }, [r.data, start, team]);
  const dirty = !!f && !!start && JSON.stringify(f) !== JSON.stringify(start);
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const people = useMemo(() => (r.data?.people ?? []).filter((x) => personFind(x, q)), [r.data, q]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/admin/teams'));
  const save = async () => {
    if (!f) return;
    setBusy(true);
    try {
      await api(id ? 'PUT' : 'POST', id ? `/api/teams/${id}` : '/api/teams', teamBody(f));
      await qc.invalidateQueries({ queryKey: ['admin', 'teams'] });
      void qc.invalidateQueries({ queryKey: ['people'] });
      release(); Alert.alert(t('Team saved')); back();
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const title = id ? t('Change team') : t('New team');
  return (
    <Screen>
      <TopBar title={title} icon="people-circle-outline" onBack={back} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
          <PageHead title={title} icon="people-circle-outline" />
          {r.isPending || (r.data && !f) ? <Loading /> : r.isError || !f || (id && !team) ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} /> : <>
            <Card bodyStyle={{ gap: space.md }}>
              <Field label={t('Team name')} required value={f.name} onChangeText={(v) => setF({ ...f, name: v })} maxLength={80} placeholder={t('For example: Procurement')} />
              <Field label={t('What they do (optional)')} value={f.note} onChangeText={(v) => setF({ ...f, note: v })} maxLength={300} />
              {id ? <Toggle label={t('In use')} on={f.active} onChange={(on) => setF({ ...f, active: on })} /> : null}
            </Card>
            <Card title={`${t('People in the team')} · ${f.members.length}`} bodyStyle={{ gap: space.sm }}>
              <SearchBox value={q} onChange={setQ} placeholder={t('Find a person')} />
              {people.map((x) => {
                const on = f.members.includes(x.id);
                return (
                  <Pressable key={x.id} onPress={() => setF({ ...f, members: on ? f.members.filter((m) => m !== x.id) : [...f.members, x.id] })}
                    accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={[os.row, { paddingVertical: 6, gap: space.sm }]}>
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? color.accent : color.ink3} />
                    <Avatar name={x.name} size={28} />
                    <View style={{ flex: 1 }}>
                      <T weight="600">{x.name}</T>
                      <T size="xs" muted>{[t(x.job), x.branch_name].filter(Boolean).join(' · ')}</T>
                    </View>
                  </Pressable>
                );
              })}
            </Card>
            <Button icon="checkmark" label={t('Save')} onPress={() => { void save(); }} busy={busy} disabled={!f.name.trim() || !dirty} />
          </>}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
