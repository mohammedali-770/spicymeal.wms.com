// Permissions tree (the website's #/permissions, administrator only): tasks branch out from the company, people hang on
// them, and a task can open a feature for everyone under it. Tasks are added and edited here; the people of one task
// are chosen on their own page.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Avatar } from '@/components/PeoplePicker';
import { SearchBox } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, SectionTitle, T, TopBar } from '@/components/ui';
import { ROLE_WORD, matches } from '@/lib/admin-core';
import { api } from '@/lib/api';
import { featureName, featureWarnings, nodeBody, parentChoices, taskName, treeRows, whoGetsWhat, type PermNode, type PermTreePage } from '@/lib/perm-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function AdminPermissions() {
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['admin', 'permissions'], queryFn: () => api<PermTreePage>('GET', '/api/admin/permissions') });
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const d = r.data;
  const rows = useMemo(() => (d ? treeRows(d).filter((x) => !q.trim() || x.people.some((m) => matches(q, m.name, m.username))) : []), [d, q]);
  const gets = useMemo(() => (d ? whoGetsWhat(d).filter((x) => matches(q, x.name, x.username)) : []), [d, q]);

  const edit = (n: PermNode | null, parentId: number | null) => {
    if (!d) return;
    setSheet({
      title: n ? t('Edit task') : t('New task'), ok: t('Save'), done: t('Saved'),
      intro: `${t('Switching a task off takes its feature away from everyone under it. Nothing is deleted.')}\n\n${t('Features marked ⚠ need the authenticator code at sign-in, or open pay and money.')}`,
      fields: [
        { name: 'name', label: t('Task name (English)'), required: true, value: n?.name ?? '', max: 60, placeholder: t('For example: Purchasing') },
        { name: 'name_ar', label: t('Task name (Arabic)'), value: n?.name_ar ?? '', max: 60 },
        { name: 'feature', label: t('Feature it opens'), kind: 'choose', value: n?.feature ?? '', options: [{ value: '', label: t('No feature (only for organising)') },
          ...d.features.map((f) => ({ value: f.key, label: (lang === 'ar' ? f.ar : f.en) + (f.admin_level || f.warning ? ' ⚠' : ''), sub: featureWarnings(d, f.key).map((w) => t(w)).join(' ') || undefined }))] },
        { name: 'parent_id', label: t('Under'), kind: 'choose', value: String((n ? n.parent_id : parentId) ?? ''), options: [{ value: '', label: t('SpicyMeal (top level)') },
          ...parentChoices(d, n?.id ?? null).map((x) => ({ value: String(x.id), label: taskName(x, lang) }))] },
        ...(n ? [{ name: 'active', label: t('In use'), kind: 'choose' as const, required: true, value: String(n.active), options: [{ value: '1', label: t('Yes') }, { value: '0', label: t('No') }] }] : []),
      ],
      save: async (v) => { await api(n ? 'PUT' : 'POST', n ? `/api/admin/permissions/nodes/${n.id}` : '/api/admin/permissions/nodes', nodeBody(v, !n)); },
    });
  };

  return (
    <Screen>
      <TopBar title={t('Permissions Tree')} icon="git-network-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Permissions Tree')} icon="git-network-outline"
          sub={t('Tasks branch out from the company and people hang on them as leaves. A task can open a feature: everyone under it gets it when they sign in.')} />
        <Button icon="add" label={t('New task')} onPress={() => edit(null, null)} disabled={!d} />
        <SearchBox value={q} onChange={setQ} placeholder={t('Find a person')} />
        {r.isPending ? <Loading /> : r.isError || !d ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} /> : <>
          {!d.nodes.length ? <Empty icon="git-network-outline" text={t('Start with a task such as Purchasing or Contracts, then add the people who do it.')} />
            : !rows.length ? <Empty icon="people-outline" text={t('Nobody matches')} /> : rows.map(({ node: n, depth, off, people }) => (
              <View key={n.id} style={{ marginStart: Math.min(depth, 4) * 18, opacity: off ? 0.6 : 1 }}>
                <Card title={taskName(n, lang)} edge={depth ? color.gold400 : color.accent} bodyStyle={{ gap: space.sm }} right={n.active ? undefined : <Badge label={t('Switched off')} tone="plain" />}>
                  <T size="sm" weight={n.feature ? '600' : '400'} muted={!n.feature}>{n.feature ? featureName(d, n.feature, lang) : t('No feature linked')}</T>
                  {featureWarnings(d, n.feature).map((w) => <T key={w} size="xs" color={color.warn}>⚠ {t(w)}</T>)}
                  <View style={[os.row, { flexWrap: 'wrap', gap: space.sm }]}>
                    {people.length ? people.map((m) => (
                      <View key={m.user_id} style={[os.row, { gap: 6, opacity: m.active ? 1 : 0.5 }]}><Avatar name={m.name} size={24} /><T size="sm" weight="600">{m.name}</T></View>
                    )) : <T size="sm" muted>{t('Nobody yet')}</T>}
                  </View>
                  <View style={[os.row, { flexWrap: 'wrap', gap: space.xs }]}>
                    <Button small kind="plain" icon="people-outline" label={t('People')} onPress={() => router.push({ pathname: '/admin/permission-people', params: { id: String(n.id) } })} />
                    <Button small kind="plain" icon="add" label={t('Sub-task')} onPress={() => edit(null, n.id)} />
                    <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => edit(n, null)} />
                  </View>
                </Card>
              </View>
            ))}
          {d.nodes.length ? <>
            <SectionTitle>{t('Who gets what')}</SectionTitle>
            {!gets.length ? <T muted>{t('Nobody is on the tree yet.')}</T> : (
              <Card>
                {gets.map((g) => (
                  <View key={g.user_id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line, gap: 6, opacity: g.active ? 1 : 0.6 }}>
                    <T weight="700">{g.name}</T>
                    <T size="sm" muted>{[g.username, t(ROLE_WORD[g.role] ?? g.role), g.tasks.map((x) => taskName(x, lang)).join(', ')].filter(Boolean).join(' · ')}</T>
                    <View style={[os.row, { flexWrap: 'wrap', gap: space.xs }]}>
                      {g.features.length ? g.features.map((k) => <Badge key={k} dot={false} label={featureName(d, k, lang)} />) : <T size="sm" muted>{t('None')}</T>}
                    </View>
                  </View>
                ))}
              </Card>
            )}
            <Note tone="info">{t('A person under a sub-task also gets the features of every task above it. A switched-off task gives nothing to anyone under it. Administrators already see every screen.')}</Note>
            <Note tone="info">{t('The screens a task gives open on the website. This app shows the screens of the person\'s own role.')}</Note>
          </> : null}
        </>}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); if (msg) Alert.alert(msg); void qc.invalidateQueries({ queryKey: ['admin', 'permissions'] }); }} />
    </Screen>
  );
}
