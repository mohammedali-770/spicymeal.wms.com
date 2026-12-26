// The staff list (the website's #/staff, administrator only): everyone who works for the company, with search and
// filters, the totals by workplace and job, and a share of the list as a spreadsheet-ready text.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Share, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { StaffNav } from '@/components/StaffUi';
import { SearchBox, Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { STAFF_STATUS, staffKeeper, type Named, type StaffList } from '@/lib/staff-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function Staff() {
  const { t, user } = useSession();
  const keeper = staffKeeper(user?.role);
  const p = useLocalSearchParams<{ search?: string; status?: string; job?: string; department?: string; place?: string }>();
  const q = { search: p.search ?? '', status: p.status ?? '', job: p.job ?? '', department: p.department ?? '', place: p.place ?? '' };
  const qs = new URLSearchParams(q).toString();
  const r = useQuery({ queryKey: ['staff', 'list', qs], queryFn: () => api<StaffList>('GET', `/api/staff?${qs}`) });
  const [words, setWords] = useState(q.search);
  const go = (x: Record<string, string>) => router.setParams(x);
  const d = r.data;
  const share = () => {
    if (!d) return;
    const rows = [[t('Number'), t('Name'), t('Job'), t('Department'), t('Workplace'), t('Status')].join('\t'),
      ...d.staff.map((x) => [x.staff_no, x.name, x.job_title ?? '', x.department ?? '', x.place ?? '', t(x.status === 'LEFT' ? 'Has left' : 'Active')].join('\t'))];
    void Share.share({ message: rows.join('\n') });
  };
  const Count = ({ title, list }: { title: string; list: Named[] }) => (
    <Card title={title}>
      {list.map((x, i) => <View key={i} style={os.line}><T size="sm" muted={!x.name} style={{ flex: 1 }}>{x.name || t('Not recorded')}</T><T weight="700">{String(x.n)}</T></View>)}
    </Card>
  );
  return (
    <Screen>
      <TopBar title={t('Staff')} icon="people-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Staff')} sub={t(keeper ? 'Everyone who works for the company. HR reads this list for the schedules.' : 'Everyone who works for the company. The administrator adds and changes people; HR keeps the scheduling facts.')} icon="people-outline" />
        <StaffNav cur="/staff" />
        <View style={[os.row, { gap: space.sm }]}>
          {keeper ? <Button small icon="person-add-outline" label={t('Add a person')} onPress={() => router.push('/staff/edit')} /> : null}
          {d?.staff.length ? <Button small kind="plain" icon="share-outline" label={t('Share the list')} onPress={share} /> : null}
        </View>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : !d!.summary.total ? (
          <Note tone="warn" action={keeper ? <Button small label={t('Import from a file')} onPress={() => router.push('/staff/import')} /> : undefined}>
            {`${t('The staff list is empty.')} ${t('People are never invented: import your own staff file, or add each person by hand.')}`}
          </Note>
        ) : <>
          <Stats>
            <Stat value={String(d!.summary.active)} label={t('Working now')} />
            <Stat value={String(d!.summary.left)} label={t('Left (records kept)')} />
            <Stat value={String(d!.summary.by_place.length)} label={t('Workplaces')} />
            <Stat value={String(d!.summary.by_job.length)} label={t('Jobs')} />
          </Stats>
          {d!.summary.last_import ? <T size="xs" muted>{`${t('Last import')}: ${d!.summary.last_import.file_name} · ${fmtDateTime(d!.summary.last_import.imported_at)} · ${d!.summary.last_import.by_name}`}</T> : null}
          <SearchBox value={words} onChange={setWords} placeholder={t('Number or name')} />
          {words !== q.search ? <Button small label={t('Find')} onPress={() => go({ search: words.trim() })} style={{ alignSelf: 'flex-start' }} /> : null}
          <Chips items={STAFF_STATUS.map(([v, l]) => [v, t(l)] as [string, string])} value={q.status} onChange={(v) => go({ status: v })} />
          <Choose label={t('Job')} value={q.job} none={t('All')} options={d!.options.jobs.map((j) => ({ value: j, label: j }))} onChange={(v) => go({ job: v })} />
          <Choose label={t('Department')} value={q.department} none={t('All')} options={d!.options.departments.map((j) => ({ value: j, label: j }))} onChange={(v) => go({ department: v })} />
          <Choose label={t('Workplace')} value={q.place} none={t('All')} options={d!.options.places} onChange={(v) => go({ place: v })} />
          <T weight="600">{`${t('People')} · ${d!.staff.length}`}</T>
          {d!.staff.length ? d!.staff.map((x) => (
            <Pressable key={x.id} onPress={() => router.push({ pathname: '/staff/[id]', params: { id: String(x.id) } })} accessibilityRole="button">
              <Card bodyStyle={{ gap: 3 }}>
                <View style={os.line}>
                  <T weight="700" style={{ flex: 1 }} numberOfLines={1}>{x.name}</T>
                  {x.status === 'LEFT' ? <Badge label={t('Has left')} tone="plain" /> : <Badge label={t('Active')} tone="ok" />}
                </View>
                <T size="xs" muted>{[x.staff_no, x.name_en, x.job_title, x.department, x.place].filter(Boolean).join(' · ')}{x.left_on ? ` · ${t('Left on')} ${fmtDate(x.left_on)}` : ''}</T>
              </Card>
            </Pressable>
          )) : <Empty icon="search-outline" text={t('Nothing matches.')} />}
          <Count title={t('Working now, by workplace')} list={d!.summary.by_place} />
          <Count title={t('Working now, by job')} list={d!.summary.by_job} />
        </>}
      </ScrollView>
    </Screen>
  );
}
