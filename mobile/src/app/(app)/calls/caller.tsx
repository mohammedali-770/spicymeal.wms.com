// The open caller: their name and note, what they ordered before, and the buttons to take an order or write the call down.
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Alert, ScrollView, View } from 'react-native';
import { CallLine, Fact, RingButton } from '@/components/CallsUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { ActionBar, Empty, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { desk, lineText, nameOf, ORDER_STATE, type Caller, type OrderLine } from '@/lib/calls-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';
import { writeCallSheet } from './index';

const back = () => (router.canGoBack() ? router.back() : router.replace('/calls'));
export default function CallerScreen() {
  const { t, lang } = useSession();
  const [w, setW] = useState<Caller | null>(desk.who);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const again = async () => { if (!desk.who) return; try { desk.who = await api<Caller>('POST', '/api/callers/find', desk.who.call_id ? { call_id: desk.who.call_id } : { phone: desk.who.phone }); setW(desk.who); } catch { /* what is on the screen stays */ } };
  useFocusEffect(useCallback(() => { setW(desk.who); }, []));
  const order = (lines: OrderLine[] | null, fromTill = false) => { desk.who = w; desk.again = lines; desk.fromTill = fromTill; router.push('/calls/order'); };
  if (!w) return <Screen><TopBar title={t('Caller')} icon="call" onBack={back} /><Empty icon="call-outline" text={t('No caller is open.')} action={<Button label={t('Call Centre')} onPress={() => router.replace('/calls')} />} /></Screen>;
  const p = w.profile, last = p?.last_day || w.till[0]?.at;
  const edit = () => setSheet({ title: t('Name and note'), ok: t('Save'), done: 'Saved', fields: [{ name: 'name', label: t('Name'), value: w.name ?? '' }, { name: 'note', label: t('Note for the next call'), kind: 'long', value: w.note ?? '', max: 500 }],
    save: async (v) => { await api('PUT', '/api/callers', { phone: w.phone, name: v.name, note: v.note }); } });
  // a call the phone system sent is there already: only what it was about is missing
  const write = () => setSheet(!w.note_on_call ? writeCallSheet(t, w.phone, w.call_id ? 'OUT' : 'IN') : { title: t('Write down this call'), ok: t('Save'), done: 'Saved', fields: [{ name: 'note', label: t('What it was about'), kind: 'long', required: true, value: w.call_note ?? '', max: 500 }],
    save: async (v) => { await api('POST', `/api/calls/${w.call_id}/note`, { note: v.note }); } });
  return (
    <Screen>
      <TopBar title={t('Caller')} icon="call" onBack={back} />
      <ScrollView contentContainerStyle={os.wrap}>
        <PageHead title={w.name || w.phone} sub={w.name ? w.phone : undefined} icon="call" />
        {w.note ? <Note tone="warn">{w.note}</Note> : null}
        {w.call_note ? <T><T muted>{t('This call:')}</T>{` ${w.call_note}`}</T> : null}
        {w.shared ? <Note>{t('Many people order from this number (staff, a branch or a delivery company), so its old orders are not shown.')}</Note> : null}
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          <RingButton phone={w.phone} />
          <Button small kind="plain" icon="create-outline" label={t('Name and note')} onPress={edit} />
          <Button small kind="plain" icon="document-text-outline" label={t('Write down this call')} onPress={write} />
        </View>
        <Card bodyStyle={{ gap: 6 }}>
          <Fact label={t('Orders so far')} value={p ? String(p.orders) : '—'} />
          <Fact label={t('Last order day')} value={last ? fmtDate(last.slice(0, 10)) : '—'} />
          <Fact label={t('Favourite meal')} value={p?.favourite ? nameOf(p.favourite, lang) : '—'} />
          <Fact label={t('Last address')} value={w.addresses[0] ?? '—'} />
        </Card>
        {w.orders.length ? <Card title={t('Phone orders')} bodyStyle={{ gap: 0 }}>
          {w.orders.map((o) => (
            <View key={o.id} style={[os.line, { alignItems: 'flex-start' }]}>
              <View style={{ flex: 1, gap: 4 }}>
                <T size="sm" muted>{`${fmtDateTime(o.created_at)} · ${o.branch_name}`}</T>
                <T>{o.lines.map((l) => lineText(l, lang)).join('\n')}</T>
                <T weight="700">{`${sar(o.total_h)} ${t('SAR')}`}</T>
                <Button small kind="plain" icon="repeat" label={t('Same again')} onPress={() => order(o.lines)} style={{ alignSelf: 'flex-start' }} />
              </View>
              <Badge label={t(ORDER_STATE[o.status][0])} tone={ORDER_STATE[o.status][1]} />
            </View>
          ))}
        </Card> : null}
        {w.till.length ? <Card title={t('Last orders in the branches and the apps')} bodyStyle={{ gap: 0 }}>
          {w.till.map((o, k) => (
            <View key={k} style={[os.line, { alignItems: 'flex-start' }]}>
              <View style={{ flex: 1, gap: 4 }}>
                <T size="sm" muted>{[fmtDateTime(o.at), (lang === 'ar' && o.branch_ar) || o.branch_en].filter(Boolean).join(' · ')}</T>
                <T>{o.items.map((i) => `${i.qty} × ${i.name ?? ''}`).join('\n')}</T>
                <T weight="700">{`${sar(o.total_h)} ${t('SAR')}`}</T>
                <Button small kind="plain" icon="repeat" label={t('Same again')} style={{ alignSelf: 'flex-start' }}
                  onPress={() => order(o.items.map((i) => ({ menu_item_id: i.menu_item_id ?? '', price_id: null, name_en: i.name, name_ar: null, size: null, qty: i.qty, unit_h: 0, addons: [], note: null })), true)} />
              </View>
              {o.refunded ? <Badge label={t('Refunded')} tone="bad" /> : null}
            </View>
          ))}
        </Card> : null}
        {w.calls.length ? <Card title={t('Earlier calls')} bodyStyle={{ gap: 0 }}>{w.calls.map((c) => <CallLine key={c.id} c={c} />)}</Card> : null}
        {!w.orders.length && !w.till.length && !w.shared ? <T muted color={color.ink3}>{t('No earlier orders were found for this number.')}</T> : null}
      </ScrollView>
      <ActionBar><Button icon="add" label={t('Take an order')} onPress={() => order(null)} style={{ flex: 1 }} /></ActionBar>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void again(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
