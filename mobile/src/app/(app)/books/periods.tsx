// Month-End, native (the website's #/periods): each month, open or closed, with what is still open in it. Accounts close
// a month (nothing dated in it can then be added or changed) and ask the CFO to reopen one, with a reason; the CFO approves or refuses here.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { periodWarnings, type Period } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { monthName } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function MonthEndScreen() {
  const { t, lang, user } = useSession();
  const acc = user?.role === 'ACCOUNTANT', cfo = user?.role === 'CFO';
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['books', 'periods'], queryFn: () => api<Period[]>('GET', '/api/finance/periods') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const when = (at: string | null) => (at ? `${fmtDate(at.slice(0, 10))} ${at.slice(11, 16)}` : '');
  const close = (p: Period, open: number) => setSheet({
    title: t('Close {m}?', { m: monthName(p.month, lang) }), ok: t('Close month'), done: 'Month closed',
    intro: `${open ? `${t('This month still has open items (see the list).')} ` : ''}${t('Nobody will be able to add or change anything dated in {m} until it is reopened.', { m: monthName(p.month, lang) })}`,
    fields: [],
    save: async () => { await api('POST', '/api/finance/periods/lock', { month: p.month }); },
  });
  const reopen = (p: Period) => setSheet({
    title: t('Ask the CFO to reopen {m}?', { m: monthName(p.month, lang) }), ok: t('Send to the CFO'), done: 'Sent to the CFO', intro: t('The month stays closed until the CFO approves.'),
    fields: [{ name: 'reason', label: t('Reason (required, kept in the change log)'), kind: 'long', required: true }],
    save: async (v) => { await api('POST', '/api/finance/periods/reopen', { month: p.month, reason: v.reason }); },
  });
  const decide = (p: Period, approve: boolean) => setSheet({
    title: t(approve ? 'Reopen {m}?' : 'Refuse to reopen {m}?', { m: monthName(p.month, lang) }), ok: t(approve ? 'Reopen the month' : 'Refuse'), danger: true, done: approve ? 'Month reopened' : 'Refused. The accountant is told why.',
    intro: approve ? t('Accounts can change what is dated in it until they close it again.') : undefined,
    fields: approve ? [] : [{ name: 'note', label: t('Reason (required, kept in the change log)'), kind: 'long', required: true }],
    save: async (v) => { await api('POST', `/api/finance/periods/reopen/${p.reopen!.id}/decide`, { approve, note: v.note }); },
  });
  const withdraw = async (p: Period) => {
    try { await api('POST', `/api/finance/periods/reopen/${p.reopen!.id}/withdraw`); void r.refetch(); Alert.alert(t('Request withdrawn')); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); }
  };
  const list = (r.data ?? []).filter((p) => !p.future);
  return (
    <Screen>
      <TopBar title={t('Month-End')} icon="lock-closed" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Month-End')} sub={t('A closed month cannot be changed: no orders, receipts, counts, production, prices or costs dated in it')} icon="lock-closed" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : list.length ? list.map((p) => {
          const warn = periodWarnings(p);
          return (
            <Card key={p.month} title={`${monthName(p.month, lang)}${p.current ? ` (${t('current')})` : ''}`} right={<Badge label={t(p.locked ? 'Closed' : 'Still open')} tone={p.locked ? 'ok' : 'plain'} />} bodyStyle={{ gap: 4, alignItems: 'flex-start' }}>
              {warn.length ? warn.map(([w, n]) => <T key={w} size="sm" weight="600" color={color.bad}>{t(w, { n })}</T>) : <T size="sm" muted>{t('All clear')}</T>}
              {p.locked_at ? <T size="sm" muted>{`${t('Closed by')} ${p.locked_by_name ?? ''} · ${when(p.locked_at)}`}</T> : null}
              {p.unlocked_at ? <T size="sm" muted>{`${t('Reopened by')} ${p.unlocked_by_name ?? ''} · ${when(p.unlocked_at)}: ${p.unlock_reason ?? ''}`}</T> : null}
              {p.reopen ? <T size="sm" weight="600" color={p.reopen.status === 'PENDING' ? color.ink2 : color.bad}>{p.reopen.status === 'PENDING'
                ? `${t('Waiting for the CFO to reopen it')} · ${p.reopen.asked_by_name}: ${p.reopen.reason}`
                : `${t('The CFO refused to reopen it')} · ${p.reopen.decided_by_name ?? ''}: ${p.reopen.decision_note ?? ''}`}</T> : null}
              {cfo && p.reopen?.status === 'PENDING' ? <View style={os.row}>
                <Button small icon="lock-open-outline" label={t('Reopen the month')} onPress={() => decide(p, true)} />
                <Button small kind="plain" label={t('Refuse')} onPress={() => decide(p, false)} /></View> : null}
              {acc ? <View style={os.row}>{p.locked
                ? p.reopen?.status === 'PENDING' ? <Button small kind="plain" label={t('Withdraw the request')} onPress={() => { void withdraw(p); }} />
                  : <Button small kind="plain" icon="lock-open-outline" label={t('Ask to reopen')} onPress={() => reopen(p)} />
                : <Button small icon="lock-closed-outline" label={t('Close month')} onPress={() => close(p, warn.length)} />}</View> : null}
            </Card>
          );
        }) : <Empty icon="calendar-outline" text={t('No months yet.')} />}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
