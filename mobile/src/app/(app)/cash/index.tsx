// Cash Collection, native (the website's cash.js): each branch's till cash still waiting, counted against what the
// cashiers reported at closing; the cash held and its bank deposit; and what was received and deposited in a period.
// The cash collector records; accounts see it; the CFO and the administrator can record too.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { Tiles } from '@/components/OfficeUi';
import { Failed, os } from '@/components/OrdersUi';
import { DateRange } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { bankLabel, cashTiles, chosenSum, countCheck, sarText, type CashView, type Handover, type Waiting } from '@/lib/office-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

const span = (h: Pick<Handover, 'day_from' | 'day_to'>) => (h.day_to !== h.day_from ? `${fmtDate(h.day_from)} – ${fmtDate(h.day_to)}` : fmtDate(h.day_from));

export default function CashCollection() {
  const { t } = useSession();
  const qc = useQueryClient();
  const [period, setPeriod] = useState<{ from: string; to: string } | null>(null);
  const q = useQuery({ queryKey: ['cash', period?.from, period?.to], queryFn: () => api<CashView>('GET', '/api/cash?' + new URLSearchParams({ from: period?.from ?? '', to: period?.to ?? '' })) });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const reload = () => { void qc.invalidateQueries({ queryKey: ['cash'] }); };
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const top = <TopBar title={t('Cash Collection')} icon="cash-outline" onBack={back} />;
  if (q.isPending) return <Screen>{top}<Loading /></Screen>;
  if (q.isError) return <Screen>{top}<Failed error={q.error} retry={() => void q.refetch()} /></Screen>;
  const o = q.data, rec = o.can.record;

  const undo = (kind: 'h' | 'd', id: number) => Alert.alert(
    t(kind === 'h' ? 'Take back this cash received?' : 'Take back this deposit?'),
    t(kind === 'h' ? 'Its closings go back to “Cash still at the branches”.' : 'Its cash goes back to “Cash you hold”.'),
    [{ text: t('Cancel'), style: 'cancel' }, { text: t('Take back'), style: 'destructive', onPress: async () => {
      try { await api('POST', kind === 'h' ? `/api/cash/handovers/${id}/undo` : `/api/cash/deposits/${id}/undo`); Alert.alert(t('Taken back')); reload(); }
      catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); }
    } }]);

  const accept = (id: string) => Alert.alert(t('Use the new figure?'), t('The cash received is then compared with what LazyWait says now.'),
    [{ text: t('Cancel'), style: 'cancel' }, { text: t('Use the new figure'), onPress: async () => {
      try { await api('POST', `/api/cash/closings/${encodeURIComponent(id)}/accept`); reload(); }
      catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); }
    } }]);

  return (
    <Screen>
      {top}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 40 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={color.accent} />}>
          <T muted>{t('Each branch’s till cash: counted against what the cashiers reported, then deposited in the bank')}</T>
          <Tiles tiles={cashTiles(o.totals)} />
          <T size="lg" weight="700">{t('Cash still at the branches')}</T>
          {o.changed?.length ? (
            <Card title={t('Changed in LazyWait after collection')}>
              <T size="sm" muted>{t('The cash of these closings was collected against the old figure. If the new figure is right, use it: the difference then shows as short or over.')}</T>
              {o.changed.map((c) => (
                <View key={c.closing_id} style={s.row}>
                  <T weight="700">{c.branch_name}</T>
                  <T size="sm">{[fmtDate(c.business_date), c.terminal, c.cashier].filter(Boolean).join(' · ')}</T>
                  <T size="sm">{`${t('Reported then')} ${sarText(c.was_h)} · ${t('Reported now')} ${sarText(c.now_h)}`}</T>
                  {o.can.accept ? <Button small kind="plain" label={t('Use the new figure')} onPress={() => accept(c.closing_id)} style={{ alignSelf: 'flex-start' }} /> : null}
                </View>
              ))}
            </Card>
          ) : null}
          {o.waiting.length ? o.waiting.map((w) => <Receive key={w.lw_branch} w={w} rec={rec} onDone={reload} />)
            : <Card><T muted>{t('Every till closing’s cash has been received.')}</T></Card>}
          {o.held.length ? <Held o={o} rec={rec} onDone={reload} /> : null}
          <Card title={t('Period')}>
            <DateRange from={o.from} to={o.to} onChange={(from, to) => setPeriod({ from, to })} />
          </Card>
          <Card title={t('Cash received')}>
            {o.handovers.length ? o.handovers.map((h) => (
              <View key={h.id} style={[s.row, h.diff_h < 0 && { backgroundColor: color.badSoft }]}>
                <View style={os.row}>
                  <T weight="700" style={{ flex: 1 }}>{h.branch_name}</T>
                  {h.deposit_id ? <T size="xs" muted>{`${fmtDate(h.deposit_date ?? '')} · ${h.slip_no ?? ''}`}</T> : <Badge tone="gold" label={t('Held')} />}
                </View>
                <T size="sm">{`${t('Received')} ${fmtDate(h.received_on)} · ${t('Business days')} ${span(h)} · ${h.closings}`}</T>
                <T size="sm">{`${t('Reported')} ${sarText(h.expected_h)} · ${t('Counted')} ${sarText(h.counted_h)}`}{h.diff_h ? <T size="sm" weight="700" color={h.diff_h < 0 ? color.bad : color.ok}>{` · ${t('Short / over')} ${sarText(h.diff_h)}`}</T> : null}</T>
                {h.note ? <T size="sm" color={color.ink2}>{h.note}</T> : null}
                <View style={os.row}>
                  <T size="xs" muted style={{ flex: 1 }}>{h.by_name ?? ''}</T>
                  {rec && !h.deposit_id ? <Button small kind="plain" label={t('Take back')} onPress={() => undo('h', h.id)} /> : null}
                </View>
              </View>
            )) : <T muted>{t('No cash received in this period.')}</T>}
          </Card>
          <Card title={t('Bank deposits')}>
            {o.deposits.length ? o.deposits.map((d) => (
              <View key={d.id} style={s.row}>
                <View style={os.row}><T weight="700" style={{ flex: 1 }}>{fmtDate(d.deposit_date)}</T><T weight="700">{sarText(d.amount_h)}</T></View>
                <T size="sm">{bankLabel({ name: d.bank_name, bank_name: d.bank, last4: d.last4 })}</T>
                <T size="sm" muted>{`${t('Slip')} ${d.slip_no ?? ''} · ${t('{n} handover(s)', { n: d.handovers })} · ${d.by_name ?? ''}`}</T>
                {rec ? <Button small kind="plain" label={t('Take back')} onPress={() => undo('d', d.id)} style={{ alignSelf: 'flex-start' }} /> : null}
              </View>
            )) : <T muted>{t('No deposits in this period.')}</T>}
          </Card>
          <T size="sm" muted>{t('The cash a closing hands over is what the cashier counted at closing. Till closings come in with the daily LazyWait sales.')}</T>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

// One branch's till closings still waiting: tick what this cash covers, type what was counted, record it.
function Receive({ w, rec, onDone }: { w: Waiting; rec: boolean; onDone: () => void }) {
  const { t } = useSession();
  const today = riyadhToday();
  const [chosen, setChosen] = useState(() => new Set(w.closings.map((c) => c.closing_id)));
  const [counted, setCounted] = useState('');
  const [on, setOn] = useState(today);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const sum = chosenSum(w.closings, chosen, (c) => c.closing_id, (c) => c.cash_h);
  const chk = countCheck(counted, sum);
  const save = async () => {
    setBusy(true);
    try {
      await api('POST', '/api/cash/handovers', { closing_ids: [...chosen], counted, received_on: on, note });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(t('Cash received recorded')); onDone();
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Card title={w.branch_name}>
      <T size="sm" muted>{`${t('Cash reported by the cashiers')}: ${sarText(w.cash_h)} · ${t('{n} closing(s)', { n: w.closings.length })}`}</T>
      {w.closings.map((c) => {
        const on2 = chosen.has(c.closing_id);
        const line = <>
          {rec ? <Ionicons name={on2 ? 'checkbox' : 'square-outline'} size={20} color={on2 ? color.accent : color.ink3} /> : null}
          <View style={{ flex: 1 }}>
            <T size="sm" weight="600">{fmtDate(c.business_date)}</T>
            <T size="xs" muted>{[c.terminal, c.cashier, c.closed_at ? fmtDateTime(c.closed_at) : null].filter(Boolean).join(' · ')}</T>
          </View>
          <T weight="600">{sarText(c.cash_h)}</T>
        </>;
        return rec ? (
          <Pressable key={c.closing_id} style={os.line} accessibilityRole="checkbox" accessibilityState={{ checked: on2 }}
            onPress={() => setChosen((x) => { const n = new Set(x); if (n.has(c.closing_id)) n.delete(c.closing_id); else n.add(c.closing_id); return n; })}>{line}</Pressable>
        ) : <View key={c.closing_id} style={os.line}>{line}</View>;
      })}
      {rec ? <>
        <Field label={t('Cash you counted (SAR)')} required value={counted} onChangeText={setCounted} keyboardType="decimal-pad" placeholder={sarText(sum)} />
        {chk.diff ? <T size="sm" weight="700" color={chk.diff < 0 ? color.bad : color.ok}>{`${t('Short / over')}: ${sarText(chk.diff)}`}</T> : null}
        <View style={[os.row, { alignItems: 'center' }]}><T size="sm" weight="500" color={color.ink2}>{t('Day received')}</T><DateTimeField mode="date" label={t('Day received')} value={on} onChange={(v) => v && setOn(v > today ? today : v)} /></View>
        <Field label={t('Note (needed when the count differs)')} required={chk.needsNote} value={note} onChangeText={setNote} maxLength={500} />
        <View style={os.row}>
          <T size="sm" muted style={{ flex: 1 }}>{`${t('Chosen')}: ${sarText(sum)}`}</T>
          <Button small label={t('Record cash received')} busy={busy} disabled={!chosen.size || chk.h == null || (chk.needsNote && !note.trim())} onPress={() => void save()} />
        </View>
      </> : null}
    </Card>
  );
}

// The cash the collector holds: tick what goes into one bank deposit, with the slip.
function Held({ o, rec, onDone }: { o: CashView; rec: boolean; onDone: () => void }) {
  const { t } = useSession();
  const today = riyadhToday();
  const [chosen, setChosen] = useState(() => new Set(o.held.map((h) => String(h.id))));
  const [bank, setBank] = useState(o.banks[0] ? String(o.banks[0].id) : '');
  const [day, setDay] = useState(today);
  const [slip, setSlip] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const sum = chosenSum(o.held, chosen, (h) => String(h.id), (h) => h.counted_h);
  const save = async () => {
    setBusy(true);
    try {
      await api('POST', '/api/cash/deposits', { handover_ids: [...chosen].map(Number), bank_account_id: bank, deposit_date: day, slip_no: slip, amount });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(t('Bank deposit recorded')); onDone();
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Card title={t('Cash you hold')}>
      <T size="sm" muted>{t('Received from the branches and not in the bank yet. Choose what goes into one deposit.')}</T>
      {o.held.map((h) => {
        const on = chosen.has(String(h.id));
        const line = <>
          {rec ? <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? color.accent : color.ink3} /> : null}
          <View style={{ flex: 1 }}>
            <T size="sm" weight="600">{h.branch_name}</T>
            <T size="xs" muted>{`${t('Received')} ${fmtDate(h.received_on)} · ${span(h)}`}</T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T weight="600">{sarText(h.counted_h)}</T>
            {h.diff_h ? <T size="xs" weight="700" color={h.diff_h < 0 ? color.bad : color.ok}>{sarText(h.diff_h)}</T> : null}
          </View>
        </>;
        return rec ? (
          <Pressable key={h.id} style={os.line} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
            onPress={() => setChosen((x) => { const n = new Set(x); const k = String(h.id); if (n.has(k)) n.delete(k); else n.add(k); return n; })}>{line}</Pressable>
        ) : <View key={h.id} style={os.line}>{line}</View>;
      })}
      {rec ? (o.banks.length ? <>
        <Choose label={t('Bank account')} required value={bank} onChange={setBank} options={o.banks.map((b) => ({ value: String(b.id), label: bankLabel(b) }))} />
        <View style={[os.row, { alignItems: 'center' }]}><T size="sm" weight="500" color={color.ink2}>{t('Deposit day')}</T><DateTimeField mode="date" label={t('Deposit day')} value={day} onChange={(v) => v && setDay(v > today ? today : v)} /></View>
        <Field label={t('Deposit slip number')} required value={slip} onChangeText={setSlip} maxLength={60} autoCorrect={false} />
        <Field label={t('Amount on the slip (SAR)')} required value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder={sarText(sum)} />
        <View style={os.row}>
          <T size="sm" muted style={{ flex: 1 }}>{`${t('Chosen')}: ${sarText(sum)}`}</T>
          <Button small label={t('Record bank deposit')} busy={busy} disabled={!chosen.size || !bank || !slip.trim() || !amount.trim()} onPress={() => void save()} />
        </View>
      </> : <Note tone="warn">{t('No bank account is set up yet. Ask accounts to add the bank account under Bank Statement.')}</Note>) : null}
    </Card>
  );
}

const s = StyleSheet.create({
  row: { gap: 3, paddingVertical: 9, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: color.line, borderRadius: 6, marginBottom: space.xs },
});
