// One purchase order (the website's #/po/:id): supplier, items ordered and delivered, deliveries, and what can be done
// next: edit a draft, mark as sent, receive, cancel or close (manager), approve or reject (the CFO or the administrator).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Share, View } from 'react-native';
import { PoBadge } from '@/components/BuyUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { ActionBar, Failed, ItemName, os } from '@/components/OrdersUi';
import { Button, Card, Loading, Note, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { poActions, poNote, type Po } from '@/lib/buy-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { sar } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function PODetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['po', 'one', id], queryFn: () => api<Po>('GET', '/api/po/' + id) });
  const [busy, setBusy] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const po = q.data;
  const fin = user?.role === 'ACCOUNTANT' || user?.role === 'CFO';

  const run = async (k: string, path: string, body: object, done: string) => {
    setBusy(k);
    try {
      await api('POST', `/api/po/${id}/${path}`, body);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await qc.invalidateQueries({ queryKey: ['po'] });
      Alert.alert(t(done));
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };
  const ask = (title: string, msg: string, ok: string, fn: () => void, danger = false) =>
    Alert.alert(title, msg, [{ text: t(danger ? 'Keep' : 'Cancel'), style: 'cancel' }, { text: ok, style: danger ? 'destructive' : 'default', onPress: fn }]);
  const share = (x: Po) => {
    const lines = x.lines.map((l) => `${l.item_code} ${l.item_name}: ${l.quantity}${l.unit ? ' ' + l.unit : ''} × ${sar(l.unit_price_h)}`);
    void Share.share({ message: [`${x.number} · ${x.supplier_name}`, `${fmtDate(x.order_date)}${x.expected_date ? ' → ' + fmtDate(x.expected_date) : ''}`, '', ...lines, '', `SAR ${sar(x.total_h)}`, x.notes ?? ''].join('\n').trim() });
  };

  return (
    <Screen>
      <TopBar title={po?.number ?? t('Purchase order')} icon="document-text" onBack={() => (router.canGoBack() ? router.back() : router.replace('/buy'))} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : po ? (() => {
        const a = poActions(po, user?.role);
        const note = poNote(po, user?.role);
        const hasBar = a.edit || a.receive || a.decide;
        return (<>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 40 }]} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
            <View style={os.row}>
              <View style={{ flex: 1, gap: 2 }}>
                <T size="lg" weight="700">{po.supplier_name}</T>
                {po.supplier_contact || po.supplier_phone ? <T size="sm" muted>{[po.supplier_contact, po.supplier_phone].filter(Boolean).join(' · ')}</T> : null}
              </View>
              <PoBadge status={po.status} />
            </View>
            {note ? <Note tone={note.tone === 'ok' ? 'ok' : note.tone === 'warn' ? 'warn' : 'gold'}>{t(note.phrase, { limit: sar(po.approval_limit_h), at: po.sent_at ? fmtDateTime(po.sent_at) : '', reason: po.close_reason ?? '' })}</Note> : null}
            {po.status === 'REJECTED' ? <Note tone="bad">{t('Rejected by {name} · {at} — {reason}', { name: po.rejected_by_name ?? '', at: po.rejected_at ? fmtDateTime(po.rejected_at) : '', reason: po.reject_reason ?? '' })}</Note> : null}
            <Card>
              <Row k={t('Date')} v={fmtDate(po.order_date)} />
              {po.expected_date ? <Row k={t('Deliver by')} v={fmtDate(po.expected_date)} /> : null}
              <View style={os.row}><T size="sm" muted style={{ flex: 1 }}>{t('Deliver to')}</T><SourceTag code={po.source_code} /></View>
              <Row k={t('Ordered by')} v={po.created_by_name} />
              {po.approved_at ? <Row k={t('Approved')} v={(po.approved_by_name ?? t('Within the limit')) + ' · ' + fmtDateTime(po.approved_at)} /> : null}
            </Card>
            <Card title={t('Items')}>
              {po.lines.map((l) => (
                <View key={l.item_id} style={{ gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line }}>
                  <View style={os.row}>
                    <ItemName name={l.item_name} ar={l.item_name_ar} code={l.item_code} />
                    <T weight="700">{sar(l.unit_price_h * l.quantity)}</T>
                  </View>
                  <T size="sm" muted>{[
                    t('Ordered {n}', { n: l.quantity }) + (l.unit ? ' ' + l.unit : '') + ' × ' + sar(l.unit_price_h),
                    po.status === 'DRAFT' ? null : t('Delivered {n}', { n: l.received }),
                    po.status === 'DRAFT' || l.received >= l.quantity ? null : t('Still to come {n}', { n: l.quantity - l.received }),
                  ].filter(Boolean).join(' · ')}</T>
                </View>
              ))}
              <View style={os.row}><T weight="700" style={{ flex: 1 }}>{t('Total SAR (before VAT)')}</T><T weight="700">{sar(po.total_h)}</T></View>
              {po.notes ? <T size="sm" muted>{t('Note') + ': ' + po.notes}</T> : null}
            </Card>
            {po.receipts.length ? (
              <Card title={t('Supplier deliveries')}>
                {po.receipts.map((r) => {
                  const body = (
                    <View style={{ gap: 2, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }}>
                      <View style={os.row}>
                        <T weight="600" color={fin ? color.accent : color.ink} style={{ flex: 1 }}>{t('Receipt #{n}', { n: r.id })}</T>
                        <T weight="700">{t('{n} units', { n: r.units })}</T>
                      </View>
                      <T size="xs" muted>{[fmtDate(r.received_date), r.invoice_no ? t('Invoice {n}', { n: r.invoice_no }) : null, r.received_by_name].filter(Boolean).join(' · ')}</T>
                    </View>
                  );
                  return fin ? <Pressable key={r.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/buy/invoice/[id]', params: { id: String(r.id) } })}>{body}</Pressable> : <View key={r.id}>{body}</View>;
                })}
              </Card>
            ) : null}
            <View style={{ gap: 8 }}>
              {po.status !== 'DRAFT' ? <Button kind="plain" icon="share-outline" label={t('Share with the supplier')} onPress={() => share(po)} /> : null}
              {a.sent ? <Button kind="plain" icon="paper-plane-outline" label={t('Mark as sent to supplier')} busy={busy === 'sent'} onPress={() => { void run('sent', 'sent', {}, 'Marked as sent'); }} /> : null}
              {a.cancel ? <Button kind="plain" icon="close-circle-outline" label={t('Cancel order')} busy={busy === 'cancel'}
                onPress={() => ask(t('Cancel {n}?', { n: po.number }), t('Nothing has been delivered on it yet.'), t('Cancel order'), () => { void run('cancel', 'close', {}, 'Cancelled'); }, true)} /> : null}
              {a.close ? <Button kind="plain" icon="lock-closed-outline" label={t('Close — rest not coming')} onPress={() => setSheet({
                title: t('Close {n}?', { n: po.number }), ok: t('Close order'), done: 'Closed',
                fields: [{ name: 'reason', label: t('Why will the rest not be delivered?'), kind: 'long', required: true }],
                save: async (v) => { await api('POST', `/api/po/${id}/close`, { reason: v.reason }); await qc.invalidateQueries({ queryKey: ['po'] }); },
              })} /> : null}
            </View>
          </ScrollView>
          {hasBar ? (
            <ActionBar>
              {a.edit ? <Button label={t('Edit and place')} icon="create-outline" onPress={() => router.push({ pathname: '/buy/edit', params: { id: String(po.id) } })} style={{ flex: 1 }} /> : null}
              {a.receive ? <Button label={t('Receive delivery')} icon="checkmark-done" onPress={() => router.push({ pathname: '/buy/receive/[id]', params: { id: String(po.id) } })} style={{ flex: 1 }} /> : null}
              {a.decide ? <>
                <Button kind="plain" label={t('Reject')} onPress={() => setSheet({
                  title: t('Reject {n}?', { n: po.number }), ok: t('Reject'), danger: true, done: 'Rejected',
                  fields: [{ name: 'reason', label: t('Reason (the manager will see it)'), kind: 'long', required: true }],
                  save: async (v) => { await api('POST', `/api/po/${id}/reject`, { reason: v.reason }); await qc.invalidateQueries({ queryKey: ['po'] }); },
                })} style={{ flex: 1 }} />
                <Button label={t('Approve')} busy={busy === 'approve'} style={{ flex: 1 }}
                  onPress={() => ask(t('Approve {n}?', { n: po.number }), t('SAR {v} to {s}.', { v: sar(po.total_h), s: po.supplier_name }), t('Approve'), () => { void run('approve', 'approve', {}, 'Approved'); })} />
              </> : null}
            </ActionBar>
          ) : null}
        </>);
      })() : null}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); Alert.alert(t(msg)); }} />
    </Screen>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <View style={os.row}><T size="sm" muted style={{ flex: 1 }}>{k}</T><T size="sm" weight="600" style={{ flexShrink: 1, textAlign: 'right' }}>{v}</T></View>;
}
