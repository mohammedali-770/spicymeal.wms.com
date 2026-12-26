// One order (the website's OrderDetail): its steps, the cars, receiving differences and photos, and the items.
// For the warehouse or factory manager, an order still open to change is reviewed here (the website's
// ManagerReview): accepted quantities against stock, Accept & finalize, Reject, or Save changes.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { ActionBar, Failed, ItemName, OrderBadge, Stepper, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api, authSource } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import {
  lifecycle, readReview, reviewEditable, reviewFirst, reviewStart, sectionWhere, SHORT_REASON, showCars, type Order,
} from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function OrderScreen() {
  const { id, edit } = useLocalSearchParams<{ id: string; edit?: string }>();
  const { t, user } = useSession();
  const role = user?.role ?? '';
  const q = useQuery({ queryKey: ['orders', 'one', id], queryFn: () => api<Order>('GET', `/api/orders/${id}`) });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const o = q.data;
  const open = !!o && role === 'BRANCH' && ['DRAFT', 'SUBMITTED'].includes(o.status) && !o.too_late;
  // #/order/:id on the website opens the day's order while it can still change.
  useEffect(() => { if (edit === '1' && open && o) router.replace({ pathname: '/orders/day', params: { date: o.order_date } }); }, [edit, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => (router.canGoBack() ? router.back() : router.replace(role === 'BRANCH' ? '/orders/list' : '/orders/list'));

  return (
    <Screen>
      <TopBar title={o ? t('Order #{n}', { n: o.id }) : t('Order')} icon="receipt" onBack={back} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} />
        : o && reviewEditable(o, role, user?.today ?? riyadhToday()) ? <Review o={o} onDone={() => { void q.refetch(); }} refreshing={q.isRefetching} />
          : o ? (
            <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
              <Head o={o} />
              {role === 'BRANCH' && o.status === 'DISPATCHED' ? <Button label={t('Confirm receiving')} icon="checkmark-done" onPress={() => router.push({ pathname: '/orders/receive/[id]', params: { id: String(o.id) } })} /> : null}
              {open ? <Button label={t(o.status === 'DRAFT' ? 'Continue editing' : 'Edit order')} onPress={() => router.push({ pathname: '/orders/day', params: { date: o.order_date } })} /> : null}
              {o.discrepancies ? (
                <Note tone="bad">{t(o.discrepancies > 1 ? '{n} receiving differences' : '{n} receiving difference', { n: o.discrepancies }) + ' — '
                  + t(role === 'BRANCH' ? 'reported to the warehouse.' : 'the branch received a different quantity than was sent. Accepted quantities and stock are unchanged.')
                  + (o.receiving_notes ? ' ' + t('Branch note: “{note}”', { note: o.receiving_notes }) : '')}</Note>
              ) : null}
              {role === 'WAREHOUSE_MANAGER' && o.lines.some((l) => l.short_asked) ? <Note tone="warn" action={<Button small label={t('Short Deliveries')} onPress={() => router.push('/orders/short')} />}>{t('This branch received less than you sent. Choose the reason on the Short Deliveries page.')}</Note> : null}
              <Steps o={o} />
              <Cars o={o} />
              {o.status === 'RECEIVED' ? <Photos id={o.id} /> : null}
              <Lines o={o} />
            </ScrollView>
          ) : null}
    </Screen>
  );
}

function Head({ o }: { o: Order }) {
  const { t } = useSession();
  return (
    <View style={{ gap: 6 }}>
      <View style={os.row}><SourceTag code={o.source_code} /><OrderBadge status={o.status} diffs={o.discrepancies} />{o.urgent ? <Badge tone="bad" label={t('Urgent')} /> : null}</View>
      <T size="lg" weight="700">{o.branch_name + ' — ' + fmtDate(o.order_date)}</T>
      <T size="sm" muted>{t('Order #{n}', { n: o.id }) + ' · ' + o.branch_code}</T>
      {o.urgent ? <Note tone="warn">{t('Urgent order.') + ' ' + t('Why it could not wait:') + ' ' + (o.urgent_reason ?? '')}</Note> : null}
    </View>
  );
}

function Steps({ o }: { o: Order }) {
  const { t } = useSession();
  if (o.status === 'REJECTED') return <Note tone="bad">{t('Rejected') + (o.accepted_at ? ' ' + fmtDateTime(o.accepted_at) : '') + ' — ' + (o.reject_reason ?? '')
    + (o.accepted_by_name ? '\n' + t('Rejected by {name}. The department that rejected the order is responsible for it.', { name: o.accepted_by_name }) : '')}</Note>;
  const steps = lifecycle(o);
  return (
    <Card>
      {steps.map((x, k) => (
        <View key={k} style={s.step}>
          <View style={[s.dot, { backgroundColor: x.at ? color.ok : color.line2 }]} />
          <T weight="600" style={{ flex: 1 }}>{t(x.phrase, x.vars)}</T>
          <T size="sm" color={x.at ? color.ink : color.ink3}>{x.at ? fmtDateTime(x.at) : t('Pending')}</T>
        </View>
      ))}
      {o.driver_name ? <T size="sm" muted>{t('Driver') + ': ' + o.driver_name + (o.sequence ? ' · ' + t('stop {n}', { n: o.sequence }) : '')}</T> : null}
    </Card>
  );
}

function Cars({ o }: { o: Order }) {
  const { t, user } = useSession();
  if (!showCars(o, user?.role ?? '')) return null;
  return (
    <Card title={t('Cars')}>
      <T size="sm" muted>{t('Each section travels in its own car')}</T>
      {o.sections.map((x) => {
        const w = sectionWhere(x);
        return (
          <View key={x.section} style={[os.line, { flexDirection: 'column', alignItems: 'stretch', gap: 4 }]}>
            <View style={os.row}><Badge dot={false} tone="plain" label={x.section} /><T weight="600" style={{ flex: 1 }}>{x.driver_name ?? '—'}</T></View>
            <T size="sm" muted>{t(w.phrase, w.at ? { at: fmtDateTime(w.at) } : undefined)}</T>
          </View>
        );
      })}
    </Card>
  );
}

function Photos({ id }: { id: number }) {
  const { t } = useSession();
  const q = useQuery({ queryKey: ['photos', 'RECEIVING', id], queryFn: () => api<{ id: number }[]>('GET', `/api/photos?kind=RECEIVING&ref_id=${id}`).catch(() => []) });
  const [big, setBig] = useState<number | null>(null);
  if (!q.data?.length) return null;
  return (
    <Card title={t('Photos from the branch')}>
      <View style={os.row}>
        {q.data.map((p) => (
          <Pressable key={p.id} onPress={() => setBig(big === p.id ? null : p.id)} accessibilityRole="imagebutton" accessibilityLabel={t('Photo')}>
            <Image source={authSource(`/api/photos/${p.id}`)} style={big === p.id ? s.photoBig : s.photo} resizeMode="cover" />
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

function Lines({ o }: { o: Order }) {
  const { t } = useSession();
  const showAcc = !['DRAFT', 'SUBMITTED', 'REJECTED'].includes(o.status);
  const showRec = o.status === 'RECEIVED';
  return (
    <Card title={t('Items')} right={<T size="sm" muted>{t('{n} item(s)', { n: o.lines.length })}</T>}>
      <View style={[os.row, s.th]}>
        <T size="xs" weight="700" color={color.ink3} style={{ flex: 1 }}>{t('Item')}</T>
        <T size="xs" weight="700" color={color.ink3} style={s.n}>{t('Requested')}</T>
        {showAcc ? <T size="xs" weight="700" color={color.ink3} style={s.n}>{t('Accepted')}</T> : null}
        {showRec ? <T size="xs" weight="700" color={color.ink3} style={s.n}>{t('Received')}</T> : null}
      </View>
      {o.lines.map((l) => {
        const diff = showRec ? (l.received_quantity ?? 0) - (l.accepted_quantity ?? 0) : 0;
        return (
          <View key={l.item_id} style={[os.line, { flexWrap: 'wrap' }, diff ? s.flag : null, showAcc && !l.accepted_quantity ? { opacity: 0.5 } : null]}>
            <ItemName name={l.item_name} ar={l.item_name_ar} code={l.item_code} />
            <T style={s.n}>{String(l.requested_quantity ?? 0)}</T>
            {showAcc ? <T weight="700" style={s.n}>{String(l.accepted_quantity ?? 0)}</T> : null}
            {showRec ? <T weight="600" style={s.n} color={diff < 0 ? color.bad : diff > 0 ? color.ok : color.ink}>{String(l.received_quantity ?? 0) + (diff ? ` (${diff > 0 ? '+' : ''}${diff})` : '')}</T> : null}
            {l.short_reason ? <T size="xs" muted style={{ width: '100%' }}>{t('Arrived short:') + ' ' + t(SHORT_REASON[l.short_reason] ?? l.short_reason) + (l.short_note ? ' · ' + l.short_note : '')}</T> : null}
          </View>
        );
      })}
      <View style={[os.row, { paddingTop: space.sm }]}>
        <T weight="700" style={{ flex: 1 }}>{t('Total')}</T>
        <T weight="700" style={s.n}>{String(o.totals.requested)}</T>
        {showAcc ? <T weight="700" style={s.n}>{String(o.totals.accepted)}</T> : null}
        {showRec ? <T weight="700" style={s.n}>{String(o.totals.received)}</T> : null}
      </View>
      {o.receiving_notes ? <T><T weight="700">{t('Receiving note:') + ' '}</T>{o.receiving_notes}</T> : null}
      {showRec && o.received_at ? <T size="sm" muted>{t('Received by {name} on {at}', { name: o.received_by_name ?? '', at: fmtDateTime(o.received_at) })}</T> : null}
    </Card>
  );
}

function Review({ o, onDone, refreshing }: { o: Order; onDone: () => void; refreshing: boolean }) {
  const { t } = useSession();
  const qc = useQueryClient();
  const first = reviewFirst(o);
  const [val, setVal] = useState<Record<number, string>>(() => reviewStart(o));
  const [busy, setBusy] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  useEffect(() => { setVal(reviewStart(o)); }, [o.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = readReview(o, val);
  const set = (id: number, v: string) => setVal((x) => ({ ...x, [id]: v }));

  const accept = () => {
    const warn = r.short ? t(r.short > 1 ? '{n} items will go below zero.' : '{n} item will go below zero.', { n: r.short }) + ' ' + t('Record the supplier receipt or a stock count later to correct it.') + '\n\n' : '';
    const body = first ? t('{n} units will be deducted from warehouse stock and the order will be ready for picking.', { n: r.total }) : t('Stock will be corrected by the difference for each changed line.');
    Alert.alert(first ? t('Accept {branch}\'s order?', { branch: o.branch_name }) : t('Save changes?'), warn + body, [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t(first ? 'Accept & finalize' : 'Save'), onPress: async () => {
          setBusy('accept');
          try {
            const res = await api<{ expired_stock?: { item_code: string; item_name: string; expired: number }[] }>('POST', `/api/orders/${o.id}/accept`, { lines: r.lines, version: o.version });
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            await qc.invalidateQueries({ queryKey: ['orders'] });
            const exp = res?.expired_stock ?? [];
            Alert.alert(t(first ? 'Order accepted — stock updated' : 'Changes saved — stock corrected'),
              exp.length ? t('Expired stock on the shelf') + ': ' + t('Do not send expired stock. Pick from the lots that are still good, and write the expired ones off.') + '\n\n' + exp.map((x) => `${x.item_code} ${x.item_name}: ${x.expired}`).join('\n') : undefined);
            onDone();
          } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
        },
      },
    ]);
  };
  const reject = () => setSheet({
    title: t('Reject {branch}\'s order?', { branch: o.branch_name }), intro: t('If you can send only part of it, go back and lower the quantities instead. If you reject the order, your department is responsible for it: the branch cannot order again for this day.') + '\n\n' + t('No stock will move. The branch will see the reason.'), ok: t('Reject order'), danger: true,
    fields: [{ name: 'reason', label: t('Reason (required)'), kind: 'long', required: true }],
    save: async (v) => { await api('POST', `/api/orders/${o.id}/reject`, { reason: v.reason.trim() }); await qc.invalidateQueries({ queryKey: ['orders'] }); },
    done: 'Order rejected',
  });

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onDone} tintColor={color.accent} />}>
        <Head o={o} />
        <Steps o={o} />
        <Cars o={o} />
        <Card title={t(first ? 'Review & accept' : 'Adjust accepted quantities')}>
          <T size="sm" muted>{t(first ? 'Accepted quantities are deducted from stock when you accept.' : 'Changes post only the difference to stock. Locked after dispatch.')}</T>
          {first ? <Button small kind="plain" label={t('Set all to requested')} onPress={() => setVal(Object.fromEntries(o.lines.map((l) => [l.item_id, String(l.requested_quantity)])))} style={{ alignSelf: 'flex-start' }} /> : null}
          {o.lines.map((l, k) => {
            const x = r.rows[k];
            return (
              <View key={l.item_id} style={[s.rev, x.ok && x.after < 0 ? s.flag : null, x.ok && x.v === 0 ? { opacity: 0.6 } : null]}>
                <View style={os.row}>
                  <ItemName name={l.item_name} ar={l.item_name_ar} code={l.item_code} />
                  <Stepper value={val[l.item_id] ?? ''} onChange={(v) => set(l.item_id, v)} label={t('Accepted quantity: {item}', { item: l.item_name })} />
                </View>
                <View style={[os.row, { flexWrap: 'wrap' }]}>
                  <T size="sm" muted>{t('Requested') + ' ' + l.requested_quantity}</T>
                  <T size="sm" muted>{'·  ' + t('Available') + ' ' + x.avail}</T>
                  <T size="sm" weight="600" color={x.after < 0 ? color.bad : color.ink2}>{'·  ' + t('Stock after') + ' ' + x.after}</T>
                  {x.reorder ? <Badge tone="warn" label={t('Reorder')} /> : null}
                  <View style={{ flex: 1 }} />
                  {x.v !== 0 ? <Pressable onPress={() => set(l.item_id, '0')} hitSlop={8} accessibilityRole="button"><T size="sm" weight="600" color={color.accent}>{t('Remove')}</T></Pressable> : null}
                </View>
              </View>
            );
          })}
        </Card>
      </ScrollView>
      <ActionBar summary={
        r.invalid ? <T size="sm" weight="600" color={color.bad}>{t('{n} invalid quantities — whole numbers only', { n: r.invalid })}</T>
          : <T size="sm" weight="600">{(r.short ? t('{n} line(s) will take stock below zero', { n: r.short }) + '  ·  ' : '') + t('Accepting {n} units across {m} lines', { n: r.total, m: o.lines.length }) + (!first ? '  ·  ' + t('{n} change(s)', { n: r.changed }) : '')}</T>
      }>
        {first ? (<>
          {o.status !== 'REJECTED' ? <Button kind="plain" label={t('Reject order')} onPress={reject} disabled={!!busy} style={{ flex: 1 }} /> : null}
          <Button label={t('Accept & finalize')} onPress={accept} busy={busy === 'accept'} disabled={!r.canSave || !!busy} style={{ flex: 1.4 }} />
        </>) : <Button label={t('Save changes')} onPress={accept} busy={busy === 'accept'} disabled={!r.canSave || !!busy} style={{ flex: 1 }} />}
      </ActionBar>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); Alert.alert(t(msg)); onDone(); }} />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  step: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  th: { paddingBottom: 4, borderBottomWidth: 1, borderBottomColor: color.line2 },
  n: { minWidth: 62, textAlign: 'right', fontVariant: ['tabular-nums'] },
  flag: { backgroundColor: color.badSoft, borderRadius: radius.sm, paddingHorizontal: 6 },
  rev: { gap: 6, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: color.line },
  photo: { width: 84, height: 84, borderRadius: radius.md, backgroundColor: color.chip },
  photoBig: { width: 260, height: 260, borderRadius: radius.md, backgroundColor: color.chip },
});
