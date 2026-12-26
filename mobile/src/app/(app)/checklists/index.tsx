// Branch checklists, native (the website's #/checklists).
// The branch sees today's lists and fills them; the office sees what the branches finished, missed and reported.
// The lists themselves are written on the website.
import Ionicons from '@expo/vector-icons/Ionicons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { ShareCsv } from '@/components/BooksUi';
import { Choose } from '@/components/Choose';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange, Photos, Stat, Stats } from '@/components/StockUi';
import { Badge, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf } from '@/lib/books-core';
import { CHK_KIND, CHK_STATE, chkLine, chkName, chkRange, runsToShow, type Results, type Today } from '@/lib/checklists-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { daysBefore } from '@/lib/report-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function ChecklistsScreen() {
  const { user } = useSession();
  return user?.role === 'BRANCH' ? <BranchToday /> : <OfficeResults />;
}
const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

function BranchToday() {
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['checklists', 'today'], queryFn: () => api<Today>('GET', '/api/checklists/today') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  return (
    <Screen>
      <TopBar title={t('Checklists')} icon="checkbox" onBack={back} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Checklists')} sub={d ? `${fmtDate(d.day)} · ${t('fill each checklist once a day')}` : undefined} icon="checkbox" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          <Note>{t('A checklist counts for the day once you press “Finish checklist”. The day ends at 4:00 in the morning.')}</Note>
          <Card title={t('Today')} bodyStyle={{ gap: 0 }}>
            {d.lists.length ? d.lists.map((l) => (
              <Pressable key={l.template_id} style={os.line} accessibilityRole="button" onPress={() => router.push({ pathname: '/checklists/[id]', params: { id: String(l.template_id) } })}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="600">{chkName(l, lang)}</T>
                  <T size="sm" muted>{`${t(CHK_KIND[l.kind] ?? l.kind)} · ${t('{a} of {b} lines answered', { a: l.answered, b: l.lines })}`}</T>
                  {l.problems ? <T size="sm" color={color.bad}>{l.problems === 1 ? t('1 problem reported') : t('{n} problems reported', { n: l.problems })}</T> : null}
                </View>
                <Badge label={t(CHK_STATE[l.status][0])} tone={CHK_STATE[l.status][1]} />
                <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={18} color={color.ink4} />
              </Pressable>
            )) : <T muted>{t('No checklist is due today.')}</T>}
          </Card>
          <Card title={t('Last 14 days')} bodyStyle={{ gap: 0 }}>
            {d.earlier.length ? d.earlier.map((e) => (
              <View key={e.date} style={os.line}>
                <T style={{ flex: 1 }}>{fmtDate(e.date)}</T>
                <T size="sm" color={e.done < e.due ? color.bad : color.ink2}>{t('{a} of {b} finished', { a: e.done, b: e.due })}</T>
              </View>
            )) : <T muted>{t('No checklist was due.')}</T>}
          </Card>
        </> : null}
      </ScrollView>
    </Screen>
  );
}

function OfficeResults() {
  const p = useLocalSearchParams<{ from?: string; to?: string }>();
  const { t, user, lang } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from || daysBefore(today, 6));
  const [to, setTo] = useState(p.to || today);
  const [branch, setBranch] = useState('');
  const qs = new URLSearchParams({ from, to: to > today ? today : to, branch_id: branch }).toString();
  const r = useQuery({ queryKey: ['checklists', 'results', qs], placeholderData: keepPreviousData, queryFn: () => api<Results>('GET', `/api/checklists/results?${qs}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const pct = (v: number | null) => (v == null ? '—' : `${v}%`);
  const csv = () => d ? csvOf([t('Branch'), t('Checklists due'), t('Finished##checklist'), t('Missed'), t('Finished %'), t('Problems reported')],
    d.branches.map((b) => [b.branch_name, b.expected, b.done, b.missed, b.done_pct ?? '', b.problems])) : '';
  const runs = d ? runsToShow(d.runs) : [];
  return (
    <Screen>
      <TopBar title={t('Checklists')} icon="checkbox" onBack={back} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Checklists')} sub={d ? `${fmtDate(d.from)} – ${fmtDate(d.to)} · ${t('what the branches finished and missed')}` : undefined} icon="checkbox" />
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        {d ? <Choose label={t('Branch')} value={branch} onChange={setBranch} none={t('All branches')} options={d.all_branches.map((b) => ({ value: String(b.id), label: b.branch_name }))} /> : null}
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          {d.has_templates ? null : <Note>{t('No checklist has been written yet.')}</Note>}
          <Stats>
            <Stat value={pct(d.totals.done_pct)} label={t('Checklists finished')} hot />
            <Stat value={String(d.totals.done)} label={t('Finished##checklist')} />
            <Stat value={String(d.totals.missed)} label={t('Missed')} />
            <Stat value={String(d.totals.problems)} label={t('Problems reported')} />
          </Stats>
          {d.branches.length ? <View style={os.row}><ShareCsv name={`checklists-${d.to}`} make={csv} /></View> : null}
          <Card title={t('By branch')} bodyStyle={{ gap: 0 }}>
            {d.branches.length ? d.branches.map((b) => (
              <View key={b.branch_id} style={[os.line, { opacity: b.expected ? 1 : 0.6 }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="600">{b.branch_name}</T>
                  <T size="sm" color={b.missed ? color.bad : color.ink3}>{`${t('{a} of {b} finished', { a: b.done, b: b.expected })}${b.missed ? ` · ${t('{n} missed', { n: b.missed })}` : ''}${b.problems ? ` · ${b.problems === 1 ? t('1 problem reported') : t('{n} problems reported', { n: b.problems })}` : ''}`}</T>
                </View>
                <T weight="700">{pct(b.done_pct)}</T>
              </View>
            )) : <T muted>{t('No branches.')}</T>}
          </Card>
          <Card title={t('Problems reported')} bodyStyle={{ gap: 0 }}>
            {d.problems.length ? d.problems.map((x) => {
              const [rk, rv] = chkRange(x);
              return (
                <Pressable key={x.answer_id} style={[os.line, { alignItems: 'flex-start' }]} accessibilityRole="button" onPress={() => router.push({ pathname: '/checklists/run/[id]', params: { id: String(x.run_id) } })}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <T size="sm" muted>{`${fmtDate(x.run_date)} · ${x.branch_name} · ${chkName(x, lang)}`}</T>
                    <T weight="600">{chkLine(x, lang)}</T>
                    {x.answer === 'NUMBER' ? <T size="sm" color={color.bad}>{`${x.value ?? ''} · ${t(rk, rv)}`}</T> : null}
                    {x.note ? <T size="sm">{x.note}</T> : null}
                    {x.maint_number ? <T size="sm" muted>{`${t('Maintenance request')} ${x.maint_number}`}</T> : null}
                    <Photos ids={x.photo_ids} base="/api/checklists/photos" />
                    {x.answered_by_name ? <T size="sm" muted>{x.answered_by_name}</T> : null}
                  </View>
                </Pressable>
              );
            }) : <T muted>{t('No problems reported.')}</T>}
          </Card>
          <Card title={t('Day by day')} bodyStyle={{ gap: 0 }}>
            {runs.length ? runs.map((x) => {
              const row = (
                <>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T weight="600">{chkName(x, lang)}</T>
                    <T size="sm" muted>{`${fmtDate(x.date)} · ${x.branch_name}`}</T>
                    {x.done_at ? <T size="sm" muted>{`${x.done_by_name ?? ''} · ${fmtDateTime(x.done_at)}`}</T> : null}
                    {x.problems ? <T size="sm" color={color.bad}>{x.problems === 1 ? t('1 problem reported') : t('{n} problems reported', { n: x.problems })}</T> : null}
                  </View>
                  <Badge label={t(CHK_STATE[x.status][0])} tone={CHK_STATE[x.status][1]} />
                </>
              );
              const k = `${x.date}|${x.branch_id}|${x.template_id}`;
              return x.run_id ? <Pressable key={k} style={os.line} accessibilityRole="button" onPress={() => router.push({ pathname: '/checklists/run/[id]', params: { id: String(x.run_id) } })}>{row}</Pressable>
                : <View key={k} style={os.line}>{row}</View>;
            }) : <Empty icon="checkbox-outline" text={t('No checklist was due.')} />}
          </Card>
          <T size="sm" muted>{t('A checklist is finished when the branch presses “Finish checklist” before the day ends at 4:00 in the morning. A checklist that is still due today is not counted until it is finished. Missed checklists lower the branch’s score on the Branch Scorecard.')}</T>
          <T size="sm" muted>{t('The checklists themselves are written on the website, under Checklists.')}</T>
        </> : null}
      </ScrollView>
    </Screen>
  );
}
