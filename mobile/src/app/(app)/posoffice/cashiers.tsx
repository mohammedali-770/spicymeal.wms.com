// Branch POS, Cashiers (the website's #/pos?tab=cashiers): each cashier signs in on the branch iPads with a 4-digit
// PIN, shown once. The administrator and the CFO add cashiers, make new PINs and switch cashiers off.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { BigCode } from '@/components/PosOffice2Ui';
import { PosTabs } from '@/components/PosOfficeUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import type { CashierPin, PosCashierRow, PosCashiersPage } from '@/lib/posoffice2-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function PosCashiersScreen() {
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['posoffice', 'cashiers'], queryFn: () => api<PosCashiersPage>('GET', '/api/pos/cashiers') });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [shown, setShown] = useState<{ title: string; who: string; code: string; note: string } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const made = useRef<CashierPin | null>(null);
  const d = r.data;
  const reload = () => qc.invalidateQueries({ queryKey: ['posoffice', 'cashiers'] });
  const showPin = (c: CashierPin) => setShown({ title: t('Cashier PIN'), who: c.name, code: c.pin, note: t('Give this PIN to the cashier only. It is shown once; if it is lost, make a new one.') });
  const fail = (e: unknown) => Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e));

  const add = () => {
    made.current = null;
    setSheet({
      title: t('Add a cashier'), ok: t('Add cashier'), done: '', intro: t('The cashier gets a 4-digit PIN, shown once. On the iPad they tap their name and type it.'),
      fields: [
        { name: 'branch_id', label: t('Branch'), kind: 'choose', required: true, options: (d?.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name })) },
        { name: 'name', label: t('Name'), required: true, max: 60 },
      ],
      save: async (v) => { made.current = await api<CashierPin>('POST', '/api/pos/cashiers', { branch_id: v.branch_id, name: (v.name ?? '').trim() }); },
    });
  };
  const newPin = (x: PosCashierRow) => Alert.alert(t('Make a new PIN?'), t('The old PIN stops working on each iPad once it is next online.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Make PIN'), onPress: async () => { setBusy(x.id); try { showPin(await api<CashierPin>('POST', `/api/pos/cashiers/${x.id}/pin`)); void reload(); } catch (e) { fail(e); } finally { setBusy(null); } } },
  ]);
  const setActive = async (x: PosCashierRow, on: boolean) => {
    setBusy(x.id);
    try {
      const res = await api<Partial<CashierPin>>('PUT', `/api/pos/cashiers/${x.id}/active`, { active: on });
      await reload();
      // switching on again makes a new PIN
      if (res?.pin) showPin({ name: res.name ?? x.name, pin: res.pin }); else Alert.alert(t(on ? 'Cashier switched on' : 'Cashier switched off'));
    } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const off = (x: PosCashierRow) => Alert.alert(t('Switch this cashier off?'), t('They can no longer sign in on the iPads once each iPad is next online. Their past sales stay.'), [
    { text: t('Cancel'), style: 'cancel' }, { text: t('Switch off'), style: 'destructive', onPress: () => { void setActive(x, false); } },
  ]);

  return (
    <Screen>
      <TopBar title={t('Branch POS')} icon="cash-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Till cashiers')} sub={t('The iPads pick up new cashiers and PINs the next time they are online.')} icon="people-outline" />
        <PosTabs on="cashiers" f={{}} />
        {d?.can.manage ? <Button icon="person-add-outline" label={t('Add a cashier')} onPress={add} /> : null}
        {r.isPending ? <Loading /> : r.isError || !d ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} />
          : !d.cashiers.length ? <Empty icon="people-outline" text={t('No POS cashiers yet.')} /> : d.cashiers.map((x) => (
            <Card key={x.id} title={x.name} right={<Badge label={t(x.active ? 'Active' : 'Switched off')} tone={x.active ? 'ok' : 'bad'} />}>
              <View style={{ gap: 6 }}>
                <T size="sm" muted>{x.branch_name}</T>
                <T size="xs" muted>{`${t('PIN made')}: ${x.pin_set_at ? fmtDateTime(x.pin_set_at) : '—'}`}</T>
                {d.can.manage ? <View style={[os.row, { flexWrap: 'wrap' }]}>
                  {x.active ? <>
                    <Button small icon="keypad-outline" label={t('New PIN')} busy={busy === x.id} onPress={() => newPin(x)} />
                    <Button small kind="plain" icon="power-outline" label={t('Switch off')} disabled={busy === x.id} onPress={() => off(x)} />
                  </> : <Button small icon="power-outline" label={t('Switch on')} busy={busy === x.id} onPress={() => { void setActive(x, true); }} />}
                </View> : null}
              </View>
            </Card>
          ))}
        {d && !d.can.manage ? <Note tone="info">{t('The administrator and the CFO add cashiers and make PINs.')}</Note> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={() => { setSheet(null); void reload(); if (made.current) showPin(made.current); }} />
      <BigCode shown={shown} onClose={() => setShown(null)} />
    </Screen>
  );
}
