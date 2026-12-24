// Branch POS, Tills (the website's #/pos?tab=tills): one till per iPad, each with a letter that starts its receipt
// numbers. The administrator and the CFO add tills, make linking codes and switch tills off; accounts only see them.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, STAY, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { BigCode } from '@/components/PosOffice2Ui';
import { PosTabs } from '@/components/PosOfficeUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { letterProblem, tillBody, tillLink, type PairCode, type PosTill, type PosTillsPage } from '@/lib/posoffice2-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function PosTillsScreen() {
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['posoffice', 'tills'], queryFn: () => api<PosTillsPage>('GET', '/api/pos/tills') });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [shown, setShown] = useState<{ title: string; code: string; note: string; until?: string } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const made = useRef<PairCode | null>(null);
  const d = r.data;
  const reload = () => qc.invalidateQueries({ queryKey: ['posoffice', 'tills'] });
  const showCode = (c: PairCode) => setShown({ title: t('Linking code'), code: c.code, note: t('Type this code on the iPad, signed in with the branch login. It works once, until'), until: fmtDateTime(c.expires_at) });
  const fail = (e: unknown) => Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e));

  const add = () => {
    made.current = null;
    setSheet({
      title: t('Add a till'), ok: t('Add till'), done: '', intro: t('Each till is one iPad. Its letter starts every receipt number from it.'),
      fields: [
        { name: 'branch_id', label: t('Branch'), kind: 'choose', required: true, options: (d?.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name })) },
        { name: 'letter', label: t('Till letter'), required: true, max: 1, placeholder: 'A' },
        { name: 'name', label: t('Name'), max: 60, placeholder: 'iPad 1' },
        { name: 'training', label: t('Training till'), kind: 'choose', value: '', options: [{ value: '', label: t('No, a real till') }, { value: '1', label: t('Yes: its sales are kept apart and never counted') }] },
      ],
      save: async (v) => {
        const bad = letterProblem(v.letter ?? '');
        if (bad) { Alert.alert(t(bad)); throw new Error(STAY); }
        made.current = await api<PairCode>('POST', '/api/pos/tills', tillBody(v));
      },
    });
  };
  const newCode = (x: PosTill) => Alert.alert(t('Make a new linking code?'), t('The iPad linked to this till now stops working once the new code is used.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Make code'), onPress: async () => { setBusy(x.id); try { showCode(await api<PairCode>('POST', `/api/pos/tills/${x.id}/code`)); void reload(); } catch (e) { fail(e); } finally { setBusy(null); } } },
  ]);
  const setActive = async (x: PosTill, on: boolean) => {
    setBusy(x.id);
    try { await api('PUT', `/api/pos/tills/${x.id}/active`, { active: on }); await reload(); Alert.alert(t(on ? 'Till switched on' : 'Till switched off')); } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const off = (x: PosTill) => Alert.alert(t('Switch this till off?'), t('Its iPad is unlinked at once and can send nothing more. You can switch it on and link an iPad again later.'), [
    { text: t('Cancel'), style: 'cancel' }, { text: t('Switch off'), style: 'destructive', onPress: () => { void setActive(x, false); } },
  ]);

  return (
    <Screen>
      <TopBar title={t('Branch POS')} icon="cash-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Tills')} sub={t('To link an iPad: open the SpicyMeal app on it, sign in with the branch login, open Branch POS and type the linking code. A code works once, for 24 hours.')} icon="tablet-landscape-outline" />
        <PosTabs on="tills" f={{}} />
        {d?.can.manage ? <Button icon="add" label={t('Add a till')} onPress={add} /> : null}
        {r.isPending ? <Loading /> : r.isError || !d ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} />
          : !d.terminals.length ? <Empty icon="tablet-landscape-outline" text={t('No POS tills yet.')} /> : d.terminals.map((x) => {
            const [link, tone] = tillLink(x);
            return (
              <Card key={x.id} title={`${x.letter} · ${x.name}`} right={<Badge label={t(x.active ? 'Active' : 'Switched off')} tone={x.active ? 'ok' : 'bad'} />}>
                <View style={{ gap: 6 }}>
                  <T size="sm" muted>{x.branch_name}</T>
                  <View style={[os.row, { flexWrap: 'wrap' }]}>
                    <Badge label={t(link)} tone={tone} />
                    {x.paired && x.paired_at ? <T size="xs" muted>{fmtDateTime(x.paired_at)}</T> : null}
                    {x.training ? <Badge label={t('Training')} tone="warn" dot={false} /> : null}
                  </View>
                  <T size="xs" muted>{`${t('Last seen')}: ${x.last_seen_at ? fmtDateTime(x.last_seen_at) : '—'}`}</T>
                  {d.can.manage ? <View style={[os.row, { flexWrap: 'wrap' }]}>
                    {x.active ? <>
                      <Button small icon="key-outline" label={t('New linking code')} busy={busy === x.id} onPress={() => newCode(x)} />
                      <Button small kind="plain" icon="power-outline" label={t('Switch off')} disabled={busy === x.id} onPress={() => off(x)} />
                    </> : <Button small icon="power-outline" label={t('Switch on')} busy={busy === x.id} onPress={() => { void setActive(x, true); }} />}
                  </View> : null}
                </View>
              </Card>
            );
          })}
        {d && !d.can.manage ? <Note tone="info">{t('The administrator and the CFO add tills and make linking codes.')}</Note> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={() => { setSheet(null); void reload(); if (made.current) showCode(made.current); }} />
      <BigCode shown={shown} onClose={() => setShown(null)} />
    </Screen>
  );
}
