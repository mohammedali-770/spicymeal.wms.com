// One quotation request (the website's #/quotes/:id): the items with the supplier's price beside the last price paid
// and what other suppliers quoted, the WhatsApp messages both ways, and what the manager does next: send it from
// their own phone, enter or change the price, answer the supplier, close it, or turn it into a purchase order.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Failed, os } from '@/components/OrdersUi';
import { QtBadge } from '@/components/QuotesUi';
import { Button, Card, Field, Loading, Note, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { sarIn } from '@/lib/buy-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { openAttachment } from '@/lib/mail-file';
import { priceBody, priceProblem, qtSendText, quoteActions, quoteNote, waText, type Quote, type QuoteMsg } from '@/lib/quotes-core';
import { sar } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function QuoteDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['quotes', 'one', id], queryFn: () => api<Quote>('GET', '/api/quotes/' + id) });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState('');
  const done = async () => { await qc.invalidateQueries({ queryKey: ['quotes'] }); };
  const run = async (what: string, fn: () => Promise<unknown>, say: string) => {
    setBusy(what);
    try { await fn(); await done(); Alert.alert(t(say)); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };
  const x = q.data;
  const a = x ? quoteActions(x, user?.role) : null;
  const note = x ? quoteNote(x) : null;

  const priceSheet = (v: Quote) => setSheet({
    title: t('The supplier’s price'), ok: t('Save price'), done: 'Price saved', intro: t('Enter prices before VAT.'),
    fields: [
      ...v.lines.map((l) => ({ name: 'p' + l.item_id, label: `${l.item_name}${l.quantity ? ' × ' + l.quantity : ''} · ${t('Unit price SAR')}`, kind: 'decimal' as const, placeholder: '0.00', value: sarIn(l.unit_price_h) })),
      { name: 'lead', label: t('Delivery days'), kind: 'number', value: v.lead_days == null ? '' : String(v.lead_days) },
      { name: 'until', label: t('Price valid until'), kind: 'date', value: v.valid_until ?? '' },
      { name: 'qn', label: t('Note'), max: 300, value: v.quote_note ?? '' },
    ],
    save: async (f) => {
      const prices = Object.fromEntries(Object.entries(f).filter(([k]) => k.startsWith('p')));
      const bad = priceProblem(prices, f.lead ?? '');
      if (bad) throw new Error(t(bad));
      await api('PUT', `/api/quotes/${v.id}/prices`, priceBody(v.lines, f));
    },
  });
  const closeSheet = (v: Quote) => setSheet({
    title: t('Close this request?'), ok: t('Close request'), done: 'Closed', danger: true, intro: t('Close it when you no longer need a price from this supplier.'), fields: [],
    save: async () => { await api('POST', `/api/quotes/${v.id}/close`, {}); },
  });
  const send = () => x && run('reply', async () => { await api('POST', `/api/quotes/${x.id}/reply`, { text: reply }); setReply(''); }, 'Sent');

  const msg = (m: QuoteMsg) => {
    const out = m.direction === 'OUT';
    return (
      <View key={m.id} style={[s.bubble, out ? s.me : s.them]}>
        {!out ? <T size="xs" weight="700" color={color.ink3}>{x!.supplier_name}</T> : null}
        {m.body ? <T size="sm">{m.body}</T> : null}
        {m.media_mime ? (m.has_file
          ? <Button small kind="plain" icon="document-attach" label={m.media_name ?? t('Open the file')} onPress={() => { openAttachment('/api/quotes/files/' + m.id, m.media_name ?? 'file', m.media_mime ?? '').catch((e: Error) => Alert.alert(t(e.message))); }} style={{ alignSelf: 'flex-start' }} />
          : <T size="xs" muted>{m.media_error ? m.media_error : t('A file is on its way. It shows here within a minute.')}</T>) : null}
        <T size="xs" muted>{[qtSendText(m.status, m.delivery) ? t(qtSendText(m.status, m.delivery)) : '', out && m.status === 'FAILED' && m.last_error ? m.last_error : '', fmtDateTime(m.sent_at || m.created_at)].filter(Boolean).join(' · ')}</T>
      </View>
    );
  };

  return (
    <Screen>
      <TopBar title={x?.number ?? t('Quotation Requests')} icon="paper-plane" onBack={() => (router.canGoBack() ? router.back() : router.replace('/quotes'))} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : x && a ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
            <View style={os.row}>
              <View style={{ flex: 1, gap: 2 }}>
                <T size="lg" weight="700">{x.supplier_name}</T>
                <T size="sm" muted>{[x.contact_name, waText(x.whatsapp) || t('No WhatsApp number')].filter(Boolean).join(' · ')}</T>
              </View>
              <SourceTag code={x.source_code} />
              <QtBadge status={x.status} />
            </View>
            {note ? <Note tone={note.tone === 'plain' ? 'gold' : note.tone === 'bad' ? 'bad' : 'warn'}>
              {t(note.phrase) + (note.tone === 'bad' && x.messages.find((m) => m.direction === 'OUT')?.last_error ? ' ' + x.messages.find((m) => m.direction === 'OUT')!.last_error : '') + (x.status === 'CLOSED' && x.close_reason ? ': ' + x.close_reason : '')}
            </Note> : null}
            {a.byHand ? (
              <View style={os.row}>
                <Button label={t('Open WhatsApp')} icon="logo-whatsapp" onPress={() => { void Linking.openURL(a.byHand!); }} style={{ flex: 1 }} />
                <Button kind="plain" label={t('I sent it')} busy={busy === 'sent'} onPress={() => { void run('sent', () => api('POST', `/api/quotes/${x.id}/sent`, {}), 'Marked as sent'); }} style={{ flex: 1 }} />
              </View>
            ) : null}
            {a.price || a.order || x.po_id ? (
              <View style={os.row}>
                {a.price ? <Button kind={x.status === 'OPEN' ? 'primary' : 'plain'} small label={t(x.status === 'OPEN' ? 'Enter the price' : 'Change the price')} icon="pricetag" onPress={() => priceSheet(x)} style={{ flex: 1 }} /> : null}
                {a.order ? <Button small label={t('Create purchase order')} icon="document-text" onPress={() => router.push({ pathname: '/buy/edit', params: { quote: String(x.id) } })} style={{ flex: 1 }} /> : null}
                {x.po_id ? <Button small kind="plain" label={x.po_number ?? ''} icon="document-text" onPress={() => router.push({ pathname: '/buy/po/[id]', params: { id: String(x.po_id) } })} style={{ flex: 1 }} /> : null}
              </View>
            ) : null}
            <Card title={t('Items')}>
              {x.lines.map((l) => {
                const up = l.unit_price_h != null && l.last_price_h != null && l.unit_price_h > l.last_price_h;
                return (
                  <View key={l.item_id} style={s.line}>
                    <View style={os.row}>
                      <View style={{ flex: 1 }}>
                        <T weight="600">{l.item_code + ' ' + l.item_name}</T>
                        {l.item_name_ar ? <T size="xs" muted>{l.item_name_ar}</T> : null}
                      </View>
                      <T size="sm" muted>{l.quantity ? `× ${l.quantity}` : '—'}</T>
                    </View>
                    <View style={os.row}>
                      <View style={{ flex: 1 }}><T size="xs" muted>{t('Quoted price SAR')}</T><T weight="700" color={up ? color.bad : color.ink}>{l.unit_price_h == null ? '—' : sar(l.unit_price_h)}</T></View>
                      <View style={{ flex: 1 }}><T size="xs" muted>{t('Last paid SAR')}</T><T>{l.last_price_h == null ? '—' : sar(l.last_price_h)}</T></View>
                    </View>
                    {l.others.length ? (
                      <View style={{ gap: 2 }}>
                        <T size="xs" muted>{t('Other suppliers (90 days)')}</T>
                        {l.others.map((o) => (
                          <Pressable key={o.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/quotes/[id]', params: { id: String(o.id) } })}>
                            <T size="sm" color={color.accent}>{`${o.supplier_name} · ${sar(o.unit_price_h)}`}</T>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              })}
              {x.lead_days != null || x.valid_until || x.quote_note ? (
                <View style={{ gap: 4 }}>
                  {x.lead_days != null ? <T size="sm">{t('Delivery days') + ': ' + x.lead_days}</T> : null}
                  {x.valid_until ? <T size="sm">{t('Price valid until') + ': ' + fmtDate(x.valid_until)}</T> : null}
                  {x.quote_note ? <T size="sm">{t('Note') + ': ' + x.quote_note}</T> : null}
                </View>
              ) : null}
            </Card>
            <Card title={t('Messages')} right={<T size="xs" muted>{t('Asked by') + ' ' + x.created_by_name}</T>}>
              <View style={{ gap: space.sm }}>{x.messages.map(msg)}</View>
              {a.reply ? (
                <View style={[os.row, { alignItems: 'flex-end' }]}>
                  <View style={{ flex: 1 }}><Field label={t('Answer the supplier on WhatsApp')} value={reply} maxLength={1000} multiline onChangeText={setReply} /></View>
                  <Pressable onPress={send} disabled={!reply.trim() || busy === 'reply'} accessibilityRole="button" accessibilityLabel={t('Send')} style={[s.send, (!reply.trim() || busy === 'reply') && { opacity: 0.4 }]}>
                    <Ionicons name="send" size={18} color={color.onAccent} />
                  </Pressable>
                </View>
              ) : null}
            </Card>
            {a.close ? <Button kind="plain" label={t('Close request')} icon="close-circle" onPress={() => closeSheet(x)} /> : null}
          </ScrollView>
        </KeyboardAvoidingView>
      ) : null}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(m) => { setSheet(null); void done(); Alert.alert(t(m)); }} />
    </Screen>
  );
}

const s = StyleSheet.create({
  line: { gap: space.xs, paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
  bubble: { maxWidth: '88%', gap: 4, padding: space.md, borderRadius: radius.lg },
  me: { alignSelf: 'flex-end', backgroundColor: color.accentSoft },
  them: { alignSelf: 'flex-start', backgroundColor: color.sunk },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
});
