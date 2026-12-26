// Complaints, native (the website's #/complaints): the branch sees the complaints about it, what is being done,
// and writes its own answer. Marketing and the administrator follow complaints up inside Marketing.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { followLines, followState, type Mine, type MineRow } from '@/lib/complaints-core';
import { fmtDate } from '@/lib/format';
import { IG_CHANNEL, IG_TOPIC } from '@/lib/mkt-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
const day = (d: string | null) => (d ? fmtDate(d) : '—');

export default function ComplaintsScreen() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['complaints', 'mine'], queryFn: () => api<Mine>('GET', '/api/complaints') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const d = r.data;
  const answer = (c: MineRow) => setSheet({
    title: t('Our answer'), ok: t('Save'), done: 'Saved',
    fields: [{ name: 'note', label: t('What happened from the branch’s side'), kind: 'long', max: 600, required: true, value: c.follow.branch_note ?? undefined }],
    save: async (v) => { await api('POST', `/api/complaints/${c.id}/answer`, { note: v.note ?? '' }); },
  });
  return (
    <Screen>
      <TopBar title={t('Complaints')} icon="chatbubbles" onBack={back} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Complaints')} sub={t('What customers complained about in your branch, and what is being done')} icon="chatbubbles" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          <Note>{t('Read each complaint and write what happened from the branch’s side. The person responsible named on the complaint settles it with the customer. A settled complaint stays here for {n} days.', { n: d.keep_days })}</Note>
          <Stats>
            <Stat label={t('Complaints to settle')} value={String(d.open)} />
            <Stat label={t('Past the deadline')} value={String(d.late)} hot={d.late > 0} />
          </Stats>
          {d.complaints.length ? d.complaints.map((c) => {
            const [label, tone] = followState(c.follow);
            return (
              <Card key={c.id} title={t(IG_TOPIC[c.topic] ?? c.topic)} right={<Badge label={t(label)} tone={tone} />} bodyStyle={{ gap: 4 }}>
                <T size="xs" muted>{`${day(c.day)} · ${t(IG_CHANNEL[c.channel] ?? c.channel)}`}</T>
                <T size="sm">{c.author ? `${c.author}: ${c.comment_text}` : c.comment_text}</T>
                {followLines(c.follow, t, day).map((l, i) => <T key={i} size="sm" muted>{l}</T>)}
                {c.follow.outcome ? <T size="sm" color={color.ink2}>{`${t('What was done')}: ${c.follow.outcome}`}</T> : null}
                {c.follow.branch_note ? <T size="sm" color={color.ink2}>{`${t('Our answer')}: ${c.follow.branch_note}`}</T> : null}
                {c.follow.state === 'OPEN' ? (
                  <View style={[os.row, { marginTop: 4 }]}>
                    <Button small icon="create-outline" label={t(c.follow.branch_note ? 'Change our answer' : 'Write our answer')} onPress={() => answer(c)} />
                  </View>
                ) : null}
              </Card>
            );
          }) : <Empty icon="chatbubbles-outline" text={t('No complaints about your branch')} />}
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
