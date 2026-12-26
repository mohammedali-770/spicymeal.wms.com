// Staff awards, native (the website's HrAwards): the best branch and the best employee of a month. The server puts the
// candidates in order; HR chooses or withdraws, the administrator reads. Everyone sees the result (components/AwardCards).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { AWARD_KIND, costDays, needsWhy, type Award, type AwardKind, type AwardsPage, type BranchLine, type PersonLine } from '@/lib/awards-core';
import { fmtDateTime } from '@/lib/format';
import { monthName } from '@/lib/me-core';
import { lostPoints, scoreTone } from '@/lib/report-core';
import { score } from '@/lib/review-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HrAwards() {
  const p = useLocalSearchParams<{ month?: string }>();
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const [m, setM] = useState(p.month ?? '');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['hr', 'awards', m], queryFn: () => api<AwardsPage>('GET', `/api/hr/awards?month=${m}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const title = t('Staff Awards'), d = r.data;

  const choose = (kind: AwardKind, x: BranchLine | PersonLine | null) => {
    if (!d) return;
    const branch = kind === 'BRANCH', rows = branch ? d.branch.rows : d.employee.rows;
    setSheet({
      title: [t(AWARD_KIND[kind]), monthName(d.month, lang), x?.name].filter(Boolean).join(' · '), ok: t('Give the award'), done: 'Award given',
      intro: t((branch ? d.branch : d.employee).later
        ? 'A later month already has this award, so this one shows only in the list of awards. The winner gets a notification if they have a login.'
        : 'Everyone sees the name and your words on their first screen. The winner gets a notification if they have a login.'),
      fields: [
        ...(x ? [] : [{ name: 'who', label: t(branch ? 'Branch' : 'Employee'), kind: 'choose' as const, required: true,
          options: branch ? (d.others?.branches ?? []).map((b) => ({ value: String(b.id), label: b.name })) : (d.others?.people ?? []).map((s) => ({ value: String(s.id), label: `${s.staff_no} · ${s.name}` })) }]),
        { name: 'message', label: t('Words for everyone (optional)'), kind: 'long' as const, max: 300 },
        ...(needsWhy(x, rows) ? [{ name: 'why', label: t(x ? 'Why not the first in the list (only HR and the administrator read this)' : 'Reason for this choice (only HR and the administrator read this)'), kind: 'long' as const, required: true, max: 300 }] : []),
      ],
      save: async (v) => {
        const who = x ? ('branch_id' in x ? x.branch_id : x.staff_id) : Number(v.who);
        await api('POST', '/api/hr/awards', { month: d.month, kind, [branch ? 'branch_id' : 'staff_id']: who, message: v.message, why: v.why });
      },
    });
  };
  const withdraw = (g: Award) => setSheet({
    title: [t('Withdraw'), t(AWARD_KIND[g.kind]), g.name].join(' · '), ok: t('Withdraw'), done: 'Award withdrawn', danger: true,
    intro: t((g.kind === 'BRANCH' ? d?.branch : d?.employee)?.later
      ? 'It is not on the first screen now, because a later month has this award. It stays in the list of awards with your reason, and you can choose again. The winner is not told.'
      : 'It leaves everyone’s first screen within about ten minutes, or when they next open it. If an earlier month has this award, that one shows again. This one stays in the list of awards with your reason, and you can choose again. The winner is not told.'),
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true, max: 300 }],
    save: async (v) => { await api('POST', `/api/hr/awards/${g.id}/withdraw`, v); },
  });
  const given = (g: Award | null) => (g ? (
    <Note tone="gold" action={d?.can.give ? <Button small kind="plain" label={t('Withdraw')} onPress={() => withdraw(g)} /> : undefined}>
      {[g.name, [g.job_title ? t(g.job_title) : null, g.place_name].filter(Boolean).join(' · '), `${t('Chosen by')} ${g.given_by_name}`, g.message].filter(Boolean).join('\n')}
    </Note>
  ) : null);
  const won = (list: string[]) => (list.length ? `${t('Won before')}: ${list.map((x) => monthName(x, lang)).join(', ')}` : '');
  const side = (kind: AwardKind, x: BranchLine | PersonLine, free: boolean) => (
    <View style={{ alignItems: 'flex-end', gap: space.xs }}>
      <Badge label={String(x.score)} tone={scoreTone(x.score)} dot={false} />
      {free && d?.can.give ? ('me' in x && x.me ? <Badge label={t('You')} tone="plain" /> : <Button small kind="plain" label={t('Choose')} onPress={() => choose(kind, x)} />) : null}
    </View>
  );
  return (
    <Screen>
      <TopBar title={title} icon="star" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={title} icon="star" sub={t('The best branch and the best employee of a month. HR chooses, and everyone sees the newest winners on their first screen.')} />
        {r.isPending ? <Loading /> : r.isError || !d ? <Failed error={r.error as Error} retry={() => { void r.refetch(); }} /> : (
          <>
            <Chips items={d.months.map((x) => [x, monthName(x, lang)])} value={d.month} onChange={setM} />
            {d.closed ? null : <Note tone="warn" action={d.can.give ? <Button small kind="plain" label={t('Attendance Months')} onPress={() => router.push('/hr/months')} /> : undefined}>{t('The attendance of this month is not closed yet.')} {t('The list of employees can still change.')}</Note>}
            <Card title={`${t('Best branch')} · ${monthName(d.month, lang)}`}>
              {given(d.branch.given)}
              {d.branch.rows.length ? d.branch.rows.map((b) => (
                <Line key={b.branch_id} title={`${b.place}. ${b.name}`} right={side('BRANCH', b, !d.branch.given)}
                  sub={[lostPoints(b).map(([l, n]) => `${t(l)} −${n}`).join(' · '), won(b.won)].filter(Boolean).join('\n')} />
              )) : <Empty icon="storefront-outline" text={t('No branch has a score for this month.')} />}
              {d.can.give && !d.branch.given ? <Button kind="plain" label={t('Choose another branch')} onPress={() => choose('BRANCH', null)} /> : null}
            </Card>
            <Card title={`${t('Best employee')} · ${monthName(d.month, lang)}`}>
              {given(d.employee.given)}
              {d.employee.rows.length ? d.employee.rows.map((x) => (
                <Line key={x.staff_id} title={<>{x.place}. {x.name}  <T size="xs" muted>{x.staff_no}</T></>} right={side('EMPLOYEE', x, !d.employee.given)}
                  sub={[
                    [x.job_title ? t(x.job_title) : null, x.place_name].filter(Boolean).join(' · '),
                    [`${t('Own attendance')} ${x.own}`, x.team == null ? null : `${t('Branch score')} ${x.team}`, `${t('Days worked')} ${x.days}`].filter(Boolean).join(' · '),
                    costDays(x, t), x.review == null ? '' : `${t('Last review')} ${score(x.review)}`, won(x.won),
                  ].filter(Boolean).join('\n')} />
              )) : <Empty icon="person-outline" text={t('Nobody has enough days at work in this month.')} />}
              {d.employee.left_out.few_days ? <T size="xs" muted>{t('Not in the list, too few days at work')}: {d.employee.left_out.few_days}</T> : null}
              {d.employee.left_out.warned ? <T size="xs" muted>{t('Not in the list, a written warning about this month')}: {d.employee.left_out.warned}</T> : null}
              {d.can.give && !d.employee.given ? <Button kind="plain" label={t('Choose another employee')} onPress={() => choose('EMPLOYEE', null)} /> : null}
            </Card>
            <Card title={t('All awards')}>
              {d.history.length ? d.history.map((h) => (
                <Line key={h.id} title={h.name} right={<Badge label={t(h.status === 'GIVEN' ? 'Awarded' : 'Award withdrawn')} tone={h.status === 'GIVEN' ? 'ok' : 'plain'} />}
                  sub={[`${t(AWARD_KIND[h.kind])} · ${monthName(h.month, lang)}`, h.message, `${t('Chosen by')} ${h.given_by_name} · ${fmtDateTime(h.given_at)}`,
                    h.why ? `${t('Reason')}: ${h.why}` : '', h.withdrawn_reason ? `${t('Award withdrawn')}: ${h.withdrawn_reason}` : ''].filter(Boolean).join('\n')} />
              )) : <Empty icon="star-outline" text={t('No awards yet.')} />}
            </Card>
            <Card>
              <T size="sm" muted>{t('How the score works: a branch has its Branch Scorecard score of the month, where one stock count is enough. An employee has 70% their own attendance and 30% the score of their branch, or the average of all branches when their workplace has no score.')}</T>
              <T size="sm" muted>{t('Own attendance starts at 100. It loses {late} for each late day, {early} for leaving early, {absent} for an absent day and {missing} for a missing punch.', d.loses)}</T>
              <T size="sm" muted>{t('An employee needs at least {n} days at work and no written warning about that month. With the same score, the better last review comes first, then more days at work. Branches with the same score are in the order of the goods they received.', { n: d.min_days })}</T>
            </Card>
          </>
        )}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); void qc.invalidateQueries({ queryKey: ['awards'] }); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
