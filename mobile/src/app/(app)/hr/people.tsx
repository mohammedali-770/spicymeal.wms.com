// Employees / My team, native (the website's HrPeople): HR, accounts, the CFO and the administrator see every file with
// what is missing; a manager sees their team and opens each person's attendance.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Line } from '@/components/MaintRegUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { SearchBox, Stat, Stats } from '@/components/StockUi';
import { Badge, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { personMatch, type People } from '@/lib/hr-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type St = '' | 'left' | 'all';

export default function HrPeople() {
  const p = useLocalSearchParams<{ status?: string; search?: string }>();
  const { t } = useSession();
  const [status, setStatus] = useState<St>((['', 'left', 'all'].includes(p.status ?? '') ? p.status : '') as St);
  const [q, setQ] = useState(p.search ?? '');
  const r = useQuery({ queryKey: ['hr', 'people', status], queryFn: () => api<People>('GET', `/api/hr/people?status=${status}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const team = r.data?.team_only;
  const title = t(team ? 'My team' : 'Employees');
  const list = (r.data?.employees ?? []).filter((x) => personMatch(x, q));
  return (
    <Screen>
      <TopBar title={title} icon="person" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={title} sub={team ? undefined : t('Files come from the staff list; HR adds the rest here.')} icon="person" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : (
          <>
            {!team ? (
              <>
                <Stats>
                  <Stat value={String(r.data.summary.active)} label={t('Working now')} />
                  <Stat value={String(r.data.summary.saudi)} label={t('Saudi')} />
                  <Stat value={String(r.data.summary.without_login)} label={t('Without a login')} hot={r.data.summary.without_login > 0} />
                  <Stat value={String(r.data.summary.incomplete)} label={t('Files not complete')} hot={r.data.summary.incomplete > 0} />
                </Stats>
                <Chips<St> items={[['', t('Working now')], ['left', t('Has left')], ['all', t('Everyone')]]} value={status} onChange={setStatus} />
              </>
            ) : null}
            <SearchBox value={q} onChange={setQ} placeholder={t('Number or name')} />
            <T size="sm" muted>{t('People')} · {list.length}</T>
            {list.length ? list.map((x) => (
              <Line key={x.id}
                onPress={() => (team ? router.push({ pathname: '/me/attendance', params: { staff: String(x.id) } }) : router.push({ pathname: '/hr/person/[id]', params: { id: String(x.id) } }))}
                title={<>{x.name}  <T size="xs" muted>{x.staff_no}</T></>}
                sub={[x.job_title, x.place, x.manager_name].filter(Boolean).join(' · ') + (!team && x.missing.length ? `\n${t('Missing')}: ${x.missing.map((m) => t(m)).join(', ')}` : '')}
                right={team ? null : (
                  <>
                    {x.has_login ? null : <Badge label={t('No login')} tone="plain" />}
                    {x.doc_alert === 'EXPIRED' ? <Badge label={t('Expired')} tone="bad" /> : x.doc_alert === 'SOON' && x.next_expiry ? <Badge label={fmtDate(x.next_expiry)} tone="warn" /> : null}
                  </>
                )} />
            )) : <Empty icon="person-outline" text={t('Nobody found.')} />}
          </>
        )}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
