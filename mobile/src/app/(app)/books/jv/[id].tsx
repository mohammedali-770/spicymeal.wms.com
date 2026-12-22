// One manual journal, native (the website's #/journals/:id): who wrote it and who decided, its lines, and what can be
// done: the CFO posts or returns it (with a reason) or reverses a posted one; accounts withdraw their own.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { amt, JV_STATE, type Jv } from '@/lib/books-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function JournalDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, user } = useSession();
  const r = useQuery({ queryKey: ['books', 'jv', id], queryFn: () => api<Jv>('GET', `/api/gl/journals/${id}`) });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState('');
  const j = r.data;
  const run = async (k: string, fn: () => Promise<unknown>, msg: string) => {
    setBusy(k);
    try { await fn(); await r.refetch(); Alert.alert(t(msg)); } catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); } finally { setBusy(''); }
  };
  const dr = j ? j.lines.reduce((s, l) => s + Math.max(0, l.amount_h), 0) : 0;
  return (
    <Screen>
      <TopBar title={t('Journal')} icon="create" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books/journals'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : j ? (
          <>
            <PageHead title={j.number} sub={`${fmtDate(j.entry_date)}${j.kind === 'OPENING' ? ` · ${t('Opening balances')}` : ''}`} icon="create" />
            <Card bodyStyle={{ gap: 8 }}>
              <View style={[os.row, { flexWrap: 'wrap' }]}><Badge label={t(JV_STATE[j.status]?.[0] ?? j.status)} tone={JV_STATE[j.status]?.[1] ?? 'plain'} /></View>
              <T weight="700">{j.memo}</T>
              <T size="sm" muted>{`${t('Written by')} ${j.created_by_name ?? ''} · ${fmtDateTime(j.created_at)}`}</T>
              {j.decided_at ? <T size="sm" muted>{`${t(j.status === 'POSTED' ? 'Posted by' : j.status === 'RETURNED' ? 'Returned by' : 'Withdrawn')} ${j.decided_by_name ?? ''} · ${fmtDateTime(j.decided_at)}`}</T> : null}
              {j.decision_note ? <Note tone="warn">{j.decision_note}</Note> : null}
              {j.reversal_of ? <Button small kind="plain" icon="return-up-back-outline" label={`${t('Reverses')} ${j.reversal_of_number ?? ''}`} onPress={() => router.push({ pathname: '/books/jv/[id]', params: { id: String(j.reversal_of) } })} /> : null}
              {j.reversed_by ? <Button small kind="plain" icon="return-up-forward-outline" label={`${t('Reversed by')} ${j.reversed_by_number ?? ''}`} onPress={() => router.push({ pathname: '/books/jv/[id]', params: { id: String(j.reversed_by) } })} /> : null}
            </Card>
            <Card title={t('Lines')}>
              <AmtRow label="" values={[t('Debit'), t('Credit')]} bold />
              {j.lines.map((l, i) => <AmtRow key={i} acc={l} from={j.entry_date.slice(0, 8) + '01'} to={j.entry_date} values={[l.amount_h > 0 ? amt(l.amount_h) : '', l.amount_h < 0 ? amt(-l.amount_h) : '']}
                sub={[l.branch_name, l.party_name, l.memo].filter(Boolean).join(' · ') || undefined} />)}
              <AmtRow label={t('Total')} values={[amt(dr), amt(dr)]} bold />
            </Card>
            <View style={{ gap: space.sm }}>
              {j.can.decide ? <Button icon="checkmark" busy={busy === 'post'} label={t('Post')} onPress={() => run('post', () => api('POST', `/api/gl/journals/${id}/decide`, { approve: true }), 'Journal posted')} /> : null}
              {j.can.decide ? <Button kind="plain" icon="arrow-undo-outline" label={t('Return')} onPress={() => setSheet({ title: t('Return this journal?'), ok: t('Return'), done: 'Journal returned',
                fields: [{ name: 'note', label: t('Reason (required)'), kind: 'long', required: true }], save: async (v) => { await api('POST', `/api/gl/journals/${id}/decide`, { approve: false, note: v.note }); } })} /> : null}
              {j.can.withdraw ? <Button kind="plain" icon="close-outline" busy={busy === 'wd'} label={t('Withdraw')} onPress={() => Alert.alert(t('Withdraw this journal?'), t('It will not go to the CFO.'), [{ text: t('Cancel'), style: 'cancel' },
                { text: t('Withdraw'), style: 'destructive', onPress: () => { void run('wd', () => api('POST', `/api/gl/journals/${id}/withdraw`), 'Journal withdrawn'); } }])} /> : null}
              {j.can.reverse ? <Button kind="plain" icon="swap-horizontal-outline" label={t('Reverse')} onPress={() => setSheet({ title: t('Reverse this journal'), ok: t('Reverse'), danger: true, done: 'Journal reversed',
                intro: t('A new journal with every line the other way round is posted on the date you choose. This one stays on record.'),
                fields: [{ name: 'date', label: t('Date of the reversal'), kind: 'date', required: true, value: user?.today ?? riyadhToday() }, { name: 'reason', label: t('Reason'), kind: 'long', required: true }],
                save: async (v) => { const rj = await api<Jv>('POST', `/api/gl/journals/${id}/reverse`, v); setTimeout(() => router.push({ pathname: '/books/jv/[id]', params: { id: String(rj.id) } }), 300); } })} /> : null}
            </View>
          </>
        ) : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
