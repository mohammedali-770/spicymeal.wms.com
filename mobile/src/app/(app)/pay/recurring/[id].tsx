// One recurring payment, native (the website's RecurringDetail): its details, due periods, cost-center split,
// documents and change requests, with switch off / on, send to the CFO and approve.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Info, Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { CrCard, FilesCard } from '@/components/PayUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { sarIn } from '@/lib/buy-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { monthName, sar } from '@/lib/me-core';
import { catText, CR_TYPE, crDetail, CR_STATUS, freqText, occState, pct, periodText, RC_METHOD, rcState, rcType, type Rc } from '@/lib/rc-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function RecurringDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, user } = useSession();
  const r = useQuery({ queryKey: ['rc', 'one', id], queryFn: () => api<Rc>('GET', `/api/recurring/${id}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/pay/recurring'));
  const top = <TopBar title={r.data?.name ?? t('Recurring payment')} icon="repeat" onBack={back} />;
  if (r.isPending) return <Screen>{top}<Loading /></Screen>;
  if (r.isError) return <Screen>{top}<Failed error={r.error} retry={() => { void r.refetch(); }} /></Screen>;
  const d = r.data, acc = user?.role === 'ACCOUNTANT';
  const tpl = d.allocation_template ?? [];
  const open = d.occurrences.filter((o) => !o.cancelled && o.status !== 'PAID');
  const pend = d.requests.filter((q) => q.status === 'PENDING'), done = d.requests.filter((q) => q.status !== 'PENDING');
  const waiting = d.approval === 'PENDING', lockedForMe = waiting && acc, asks = d.needs_approval;
  const [w, tone] = rcState(d);
  const refresh = () => { void r.refetch(); };
  const sent = (res: { request_id?: number }, msg: string) => { Alert.alert(t(res.request_id ? 'Sent to the CFO for approval' : msg)); refresh(); };
  const active = (body: object, msg: string) => api<{ request_id?: number }>('POST', `/api/recurring/${d.id}/active`, body);
  // accounts send changes to the whole payment to the CFO with a reason; the CFO's own are made straight away
  const switchOff = () => setSheet({
    title: asks ? t('Ask the CFO to switch this payment off?') : t('Switch off {name}?', { name: d.name }), danger: true, done: '',
    intro: `${asks ? `${t('The CFO decides. Nothing changes until then.')} ` : ''}${t('Its history stays. Future due periods that nobody has touched are removed.')}`,
    ok: t(asks ? 'Send to the CFO' : 'Switch off'), fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }],
    save: async (v) => { sent(await active({ active: false, reason: v.reason }, ''), 'Switched off'); },
  });
  const switchOn = () => {
    if (d.approval) {
      Alert.alert(t('Approve this payment?'), t('It is switched on and its due periods are created.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Approve'), onPress: () => {
        setBusy(true); active({ active: true }, '').then((x) => sent(x, 'Approved and switched on')).catch((e: Error) => Alert.alert(t('Not sent'), t(e.message))).finally(() => setBusy(false));
      } }]);
    } else if (asks) {
      setSheet({ title: t('Ask the CFO to switch this payment on again?'), intro: t('The CFO decides. Nothing changes until then.'), ok: t('Send to the CFO'), done: '',
        fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }], save: async (v) => { sent(await active({ active: true, reason: v.reason }, ''), 'Switched on'); } });
    } else {
      setBusy(true); active({ active: true }, '').then((x) => sent(x, 'Switched on')).catch((e: Error) => Alert.alert(t('Not sent'), t(e.message))).finally(() => setBusy(false));
    }
  };
  const submit = () => setSheet({
    title: t('Send this payment to the CFO again?'), intro: t('The CFO approves or rejects it. No due payment is created until it is approved.'), ok: t('Send to the CFO'), done: 'Sent',
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }], save: async (v) => { await api('POST', `/api/recurring/${d.id}/submit`, v); },
  });
  const addOcc = () => setSheet({
    title: t('Add a due payment by hand'), ok: t('Add'), done: 'Added',
    fields: [{ name: 'due_date', label: t('Due date'), kind: 'date', required: true }, { name: 'expected_amount', label: t('Amount (SAR)'), kind: 'decimal', value: sarIn(d.expected_amount_h) }, { name: 'notes', label: t('Notes'), kind: 'long' }],
    save: async (v) => { await api('POST', `/api/recurring/${d.id}/due-payments`, v); },
  });
  const removeSplit = () => {
    const what = t('Due periods without their own split go back to the one cost center of this payment. Periods that were given their own split keep it.');
    setSheet({
      title: t(asks ? 'Ask the CFO to remove the split?' : 'Remove the split?'), intro: what, ok: t(asks ? 'Send to the CFO' : 'Remove the split'), danger: !asks, done: '',
      fields: asks ? [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }] : [],
      save: async (v) => { sent(await api<{ request_id?: number }>('PUT', `/api/recurring/${d.id}/allocation`, { rows: [], reason: asks ? v.reason : undefined }), 'Split removed'); },
    });
  };
  const canSplit = d.can_edit && !lockedForMe;
  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={refresh} tintColor={color.accent} />}>
        <PageHead title={d.name} sub={`${d.code} · ${d.payee}`} icon="repeat" />
        <View style={[os.row, { flexWrap: 'wrap' }]}><Badge label={t(w)} tone={tone} /></View>
        {pend.map((q) => <CrCard key={q.id} q={q} canDecide={d.can_decide} me={d.me} ask={setSheet} changed={refresh} />)}
        {waiting ? <Note tone="warn">{t('A new recurring payment, waiting for the CFO\'s approval. No due payment is created until then.')}</Note>
          : d.approval ? <Note tone="warn">{`${t('Not approved by the CFO, so no due payment is created.')} ${d.can_submit ? t('Change it if needed, then send it to the CFO again.') : d.can_decide ? t('Switching it on approves it.') : ''}`}</Note>
            : d.active ? null : <Note tone="warn">{`${t('Switched off')}${d.deactivate_reason ? `: ${d.deactivate_reason}` : ''}. ${t('Its history is kept; no new due periods are created.')}`}</Note>}
        {d.cost_center_id && !d.cc_active ? <Note tone="warn">{t('The cost center of this payment is switched off.')}</Note> : null}
        {d.can_edit && !waiting ? (
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            {!lockedForMe ? <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => router.push({ pathname: '/pay/recurring-form', params: { id: String(d.id) } })} /> : null}
            {d.can_submit ? <Button small icon="send" label={t('Send to the CFO for approval')} onPress={submit} />
              : d.approval ? (d.can_decide ? <Button small icon="checkmark" label={t('Approve and switch on')} busy={busy} onPress={switchOn} /> : null)
                : d.active ? <Button small kind="plain" label={t('Switch off')} onPress={switchOff} /> : <Button small icon="power" label={t('Switch on again')} busy={busy} onPress={switchOn} />}
          </View>
        ) : null}

        <Card bodyStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          <Info k={t('Category')}>{[catText(d.category_en, d.category_ar, lang), catText(d.subcategory_en, d.subcategory_ar, lang)].filter(Boolean).join(' · ')}</Info>
          <Info k={t('Type')}>{t(rcType(d.payment_type))}</Info>
          <Info k={t(d.payment_type === 'FIXED' ? 'Amount (SAR)' : 'Estimated amount (SAR)')}>{sar(d.expected_amount_h)}</Info>
          <Info k={t('How often')}>{freqText(d, t)}</Info>
          <Info k={t('First due date')}>{fmtDate(d.start_date)}</Info>
          <Info k={t('Last date')}>{d.end_date ? fmtDate(d.end_date) : t('No end')}</Info>
          <Info k={t('Cost center')}>{d.cc_code ? `${d.cc_code} · ${d.cc_name ?? ''}` : null}</Info>
          <Info k={t('Payment method')}>{t(RC_METHOD[d.payment_method] ?? d.payment_method)}</Info>
          <Info k={t('Account / contract number')}>{d.supplier_reference}</Info>
          <Info k={t('Expected each month (SAR)')}>{sar(d.monthly_h)}</Info>
          {d.description ? <Info k={t('Description')}>{d.description}</Info> : null}
          {d.notes ? <Info k={t('Notes')}>{d.notes}</Info> : null}
        </Card>
        {d.upcoming_dates.length ? <T size="xs" muted>{t('Next dates')}: {d.upcoming_dates.map((x) => fmtDate(x)).join(' · ')}</T> : null}

        <Card title={t('Due periods')} right={<T size="sm" muted>{t('Still to pay')}: SAR {sar(open.reduce((a, o) => a + o.outstanding_h, 0))}</T>}>
          {d.can_edit && !d.approval ? <Button small kind="plain" icon="add" label={t('Add a due payment by hand')} onPress={addOcc} /> : null}
          {d.occurrences.length ? d.occurrences.map((o) => {
            const [ow, otone] = occState(o);
            return (
              <Line key={o.id} onPress={() => router.push({ pathname: '/pay/due/[id]', params: { id: String(o.id) } })}
                title={periodText(o.period_key, (k) => monthName(k, lang), fmtDate)}
                sub={`${o.code} · ${t('Due')} ${fmtDate(o.due_date)}${o.days_overdue ? ` · ${t('{n} day(s) late', { n: o.days_overdue })}` : ''}${o.paid_h ? `\n${t('Paid')} ${sar(o.paid_h)}` : ''}`}
                right={<>
                  <T weight="700" color={o.overdue ? color.bad : undefined}>{o.cancelled || o.status === 'PAID' ? sar(o.payable_h) : sar(o.outstanding_h)}</T>
                  {o.estimated ? <T size="xs" muted>{t('estimate')}</T> : null}
                  <Badge label={t(ow)} tone={otone} />
                </>} />
            );
          }) : <Empty icon="calendar-outline" text={t(d.approval ? 'Due periods are created once the CFO approves this payment.' : 'No due periods yet.')} />}
        </Card>

        <Card title={t('Split across cost centers')}>
          {tpl.map((x) => (
            <View key={x.cost_center_id} style={[os.line, { opacity: x.cc_active === 0 ? 0.55 : 1 }]}>
              <T size="sm" style={{ flex: 1 }}>{x.code} · {x.name}</T><T size="sm" muted>{pct(x.percent_bp ?? 0)}</T>
              <T size="sm" weight="600" style={{ minWidth: 80, textAlign: 'right' }}>{sar(Math.round((d.expected_amount_h * (x.percent_bp ?? 0)) / 10000))}</T>
            </View>
          ))}
          <T size="xs" muted>{t(tpl.length ? 'Every due period follows this split unless it is given its own.' : d.cc_code ? 'The whole amount goes to the one cost center above.' : 'No cost center yet.')}</T>
          {canSplit ? (
            <View style={[os.row, { flexWrap: 'wrap', marginTop: space.sm }]}>
              <Button small kind="plain" icon="git-branch-outline" label={t(tpl.length ? 'Change the split' : 'Split across cost centers')} onPress={() => router.push({ pathname: '/pay/split', params: { rp: String(d.id) } })} />
              {tpl.length ? <Button small kind="plain" label={t('Remove the split')} onPress={removeSplit} /> : null}
            </View>
          ) : null}
        </Card>

        <FilesCard files={d.files} canEdit={d.can_edit} kinds={['CONTRACT', 'OTHER']} owner={{ recurring_id: d.id }} ask={setSheet} />

        {done.length ? (
          <Card title={t('Earlier requests')}>
            {done.map((q) => {
              const [cw, ctone] = CR_STATUS[q.status] ?? [q.status, 'plain'];
              return <Line key={q.id} title={t(CR_TYPE[q.type] ?? q.type)} sub={[crDetail(q, t, sar, fmtDate), q.reason, `${q.requested_by_name} · ${fmtDateTime(q.requested_at)}`, q.decided_by_name ? `${q.decided_by_name}${q.decision_note ? `: ${q.decision_note}` : ''}` : ''].filter(Boolean).join('\n')} right={<Badge label={t(cw)} tone={ctone} />} />;
            })}
          </Card>
        ) : null}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); refresh(); if (msg) Alert.alert(t(msg)); }} />
    </Screen>
  );
}
