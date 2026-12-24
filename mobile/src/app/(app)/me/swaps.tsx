// Shift swaps, native (the website's MeSwaps): my coming shifts, my swaps, "Ask for a swap" in three short steps
// (my day, the colleague, a day in return), the colleague's answer, and the manager's approval.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FormSheet, STAY, type SheetSpec } from '@/components/FormSheet';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { hrStatus } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { askBody, freeDays, hasText, mySide, returnChoices, swapNotes, swapWith, type MySwaps, type Swap, type SwapOptions } from '@/lib/swap-core';
import { color, space } from '@/lib/theme';

export default function ShiftSwapsScreen() {
  const { t } = useSession();
  const insets = useSafeAreaInsets();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['me', 'swaps'], queryFn: () => api<MySwaps>('GET', '/api/hr/me/swaps') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const free = r.data ? freeDays(r.data) : [];
  const who = (p: { staff_no: string; name: string }) => `${p.staff_no} · ${p.name}`;

  // Ask for a swap: my day, then the colleague (the list depends on the day), then a day in return (it depends on both).
  const step3 = (day: string, colleague: string, o: SwapOptions) => setSheet({
    title: t('Ask for a swap'), ok: t('Send'), done: 'Sent',
    intro: t('Your colleague answers first, then a manager approves. The schedule changes only after the approval.'),
    fields: [
      ...(o.second_days.length ? [{ name: 'day2', label: t('A day you give in return (optional)'), kind: 'choose' as const, value: 'none', options: returnChoices(o, t) }] : []),
      { name: 'reason', label: t('Note (optional)'), kind: 'long' as const, max: 300 },
    ],
    save: async (v) => { await api('POST', '/api/hr/me/swaps', askBody(day, colleague, v.day2, v.reason)); },
  });
  const step2 = (day: string, o: SwapOptions) => setSheet({
    title: t('Ask for a swap'), ok: t('Next'), done: 'Sent', intro: fmtDate(day),
    fields: [{ name: 'with', label: t('Colleague'), kind: 'choose', required: true, options: o.colleagues.map((p) => ({ value: String(p.staff_id), label: who(p), sub: hasText(p, t) })) }],
    save: async (v) => {
      const o2 = await api<SwapOptions>('GET', `/api/hr/me/swaps/options?day=${day}&with=${v.with}`);
      step3(day, v.with, o2);
      throw new Error(STAY);
    },
  });
  const ask = () => setSheet({
    title: t('Ask for a swap'), ok: t('Next'), done: 'Sent',
    intro: t('Swap a coming shift with a colleague who has the same job. It counts once a manager approves it.'),
    fields: [{ name: 'day', label: t('Your day'), kind: 'choose', required: true, options: free.map((d) => ({ value: d.day, label: fmtDate(d.day), sub: hasText(d, t) })) }],
    save: async (v) => {
      const o = await api<SwapOptions>('GET', `/api/hr/me/swaps/options?day=${v.day}`);
      if (!o.colleagues.length) throw new Error('Nobody to swap with on this day');
      step2(v.day, o);
      throw new Error(STAY);
    },
  });

  // The colleague's answer, the manager's decision, and taking a request back: one note each.
  const act = (w: Swap, a: 'yes' | 'no' | 'approve' | 'reject' | 'cancel') => {
    const m = {
      yes: { title: 'Agree to the swap', ok: 'Agree', label: 'Note (optional)', need: false, path: 'answer', body: { accept: true }, done: 'Sent', intro: undefined },
      no: { title: 'Refuse', ok: 'Refuse', label: 'Reason', need: true, path: 'answer', body: { accept: false }, done: 'Refused', intro: undefined },
      approve: { title: 'Approve', ok: 'Approve', label: 'Note (optional)', need: false, path: 'decide', body: { approve: true }, done: 'Approved', intro: 'The schedule changes at once and both people are told.' },
      reject: { title: 'Refuse', ok: 'Refuse', label: 'Reason', need: true, path: 'decide', body: { approve: false }, done: 'Refused', intro: undefined },
      cancel: { title: 'Cancel request', ok: 'Cancel request', label: '', need: false, path: 'cancel', body: {}, done: 'Cancelled', intro: 'The request is taken back and your colleague is told.' },
    }[a];
    setSheet({
      title: t(m.title), ok: t(m.ok), done: m.done, danger: a === 'no' || a === 'reject' || a === 'cancel', intro: m.intro ? t(m.intro) : undefined,
      fields: m.label ? [{ name: 'note', label: t(m.label), kind: 'long', required: m.need, max: 300 }] : [],
      save: async (v) => { await api('POST', `/api/hr/swaps/${w.id}/${m.path}`, { ...m.body, note: v.note }); },
    });
  };

  const notes = (w: Swap) => swapNotes(w).map((n, i) => <T key={i} size="sm" muted>{n}</T>);
  const status = (w: Swap) => { const [word, tone] = hrStatus(w.can.answer ? 'YOUR_ANSWER' : w.status === 'REFUSED' && w.side !== 'OTHER' ? 'COLLEAGUE_NO' : w.status); return <Badge label={t(word)} tone={tone} />; };

  return (
    <Screen>
      <TopBar title={t('Shift swaps')} icon="swap-horizontal" onBack={back} />
      <ScrollView contentContainerStyle={[s.wrap, { paddingBottom: 110 + insets.bottom }]} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? (
          <View style={{ gap: space.md }}><Note tone="bad">{t(r.error.message)}</Note><Button label={t('Try again')} onPress={() => { void r.refetch(); }} /></View>
        ) : (
          <>
            {r.data.to_answer ? <Note tone="warn">{t('Swap requests waiting for your answer: {n}', { n: r.data.to_answer })}</Note> : null}
            {r.data.approver ? (
              <Card title={t('Waiting for your approval')} bodyStyle={{ gap: 0 }}>
                {r.data.to_approve.length ? r.data.to_approve.map((w) => (
                  <View key={w.id} style={s.block}>
                    {w.days.map((d) => (
                      <View key={d.day} style={{ gap: 3 }}>
                        <T weight="600">{fmtDate(d.day)}</T>
                        <T size="sm">{who(w.asker)}: {hasText(d.mine, t)} → {hasText(d.theirs, t)}</T>
                        <T size="sm">{who(w.other)}: {hasText(d.theirs, t)} → {hasText(d.mine, t)}</T>
                      </View>
                    ))}
                    {notes(w)}
                    <View style={s.btns}>
                      <Button style={{ flex: 1 }} small kind="plain" label={t('Refuse')} onPress={() => act(w, 'reject')} />
                      <Button style={{ flex: 1 }} small icon="checkmark" label={t('Approve')} onPress={() => act(w, 'approve')} />
                    </View>
                  </View>
                )) : <T muted>{t('Nothing is waiting for you.')}</T>}
              </Card>
            ) : null}
            {r.data.linked ? (
              <Card title={t('My swaps')} bodyStyle={{ gap: 0 }}>
                {r.data.swaps.length ? r.data.swaps.map((w) => (
                  <View key={w.id} style={s.block}>
                    <View style={s.top}>
                      <T weight="600" style={{ flex: 1 }}>{who(swapWith(w))}{w.side === 'OTHER' ? ` · ${t('asked you')}` : ''}</T>
                      {status(w)}
                    </View>
                    {mySide(w).map((d) => (
                      <View key={d.day} style={{ gap: 3 }}>
                        <T size="sm" weight="600">{fmtDate(d.day)}</T>
                        <T size="sm">{t('You have')}: {hasText(d.have, t)}</T>
                        <T size="sm">{t('You get')}: {hasText(d.get, t)}</T>
                      </View>
                    ))}
                    {notes(w)}
                    {w.can.answer ? (
                      <View style={s.btns}>
                        <Button style={{ flex: 1 }} small kind="plain" label={t('Refuse')} onPress={() => act(w, 'no')} />
                        <Button style={{ flex: 1 }} small icon="checkmark" label={t('Agree')} onPress={() => act(w, 'yes')} />
                      </View>
                    ) : null}
                    {w.can.cancel ? <View style={s.btns}><Button style={{ flex: 1 }} small kind="plain" label={t('Cancel request')} onPress={() => act(w, 'cancel')} /></View> : null}
                  </View>
                )) : <T muted>{t('No swaps asked for yet.')}</T>}
              </Card>
            ) : null}
            {r.data.linked ? (
              <Card title={t('My coming shifts')} bodyStyle={{ gap: 0 }}>
                {r.data.my_days.length ? r.data.my_days.map((d) => (
                  <View key={d.day} style={s.line}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <T weight="600">{fmtDate(d.day)}</T>
                      <T size="sm" muted>{hasText(d, t)}</T>
                    </View>
                    {d.busy ? <Badge label={t('Swap waiting')} tone="info" /> : null}
                  </View>
                )) : <T muted>{t('You are not on a schedule for the coming days, so there is nothing to swap.')}</T>}
              </Card>
            ) : null}
            {r.data.decided.length ? (
              <Card title={t('Decided by you')} bodyStyle={{ gap: 0 }}>
                {r.data.decided.map((w) => (
                  <View key={w.id} style={s.block}>
                    <View style={s.top}>
                      <T weight="600" style={{ flex: 1 }}>{w.days.map((d) => fmtDate(d.day)).join(' · ')}</T>
                      {status(w)}
                    </View>
                    <T size="sm">{who(w.asker)}</T>
                    <T size="sm">{who(w.other)}</T>
                    {notes(w)}
                    {w.decided_at ? <T size="xs" muted>{fmtDateTime(w.decided_at)}</T> : null}
                  </View>
                ))}
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>
      {free.length ? <View style={[s.fabs, { bottom: insets.bottom + space.lg }]}>
        <Pressable onPress={ask} style={s.fab} accessibilityRole="button">
          <Ionicons name="swap-horizontal" size={19} color="#fff" /><T weight="700" color="#fff">{t('Ask for a swap')}</T>
        </Pressable>
      </View> : null}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.md },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
  block: { gap: space.sm, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  btns: { flexDirection: 'row', gap: space.md },
  fabs: { position: 'absolute', start: space.lg, end: space.lg, flexDirection: 'row' },
  fab: { flex: 1, height: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: color.accent, boxShadow: '0 10px 22px -10px rgba(52,38,22,0.6)' },
});
