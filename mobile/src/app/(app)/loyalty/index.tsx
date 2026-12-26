// Loyalty Cards for marketing and the administrator (the website's #/loyalty-cards): what the cards bring and cost, stamps whose
// receipt the till does not know, finding a card, and the rules of the card.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { printPoster } from '@/components/LoyaltyUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats, Toggle } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { LC_CHECK, LC_TABS, lcTab, lookFor, programName, rewardOf, rulesBody, rulesForm, type Figures, type LcTab, type Overview } from '@/lib/stamps-core';
import { color, space } from '@/lib/theme';

const num = (n: number) => Number(n || 0).toLocaleString('en-US');
function Row({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{label}</T><T size="sm" weight="600" color={bad ? color.bad : undefined}>{value}</T></View>;
}

export default function LoyaltyCards() {
  const p = useLocalSearchParams<{ tab?: string }>();
  const { t, lang } = useSession();
  const [picked, setPicked] = useState<LcTab | null>(p.tab ? lcTab(p.tab) : null);
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const r = useQuery({ queryKey: ['loyalty', 'office', days], placeholderData: keepPreviousData, queryFn: () => api<Overview>('GET', `/api/stamps?days=${days}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const o = r.data, g = o?.program, tab = picked ?? lcTab(undefined, !!g || !o);

  const turn = (on: boolean) => setSheet({
    title: t(on ? 'Switch on the loyalty card?' : 'Switch off the loyalty card?'), ok: t(on ? 'Switch on' : 'Switch off'), danger: !on, done: on ? 'Switched on' : 'Switched off', fields: [],
    intro: on && g ? `${t('Customers can open a card from now on, and every branch can give stamps.')}\n\n${t('Reward')}: ${rewardOf(g, lang)}\n${t('Stamps for one reward')}: ${g.need}\n${t('Smallest order')}: ${sar(g.min_h)} ${t('SAR')}\n${t('Most stamps a day')}: ${g.day_max}\n${t('Days to use a reward')}: ${g.valid_days}`
      : t('No new cards and no new stamps. Customers keep their stamps, and rewards that are ready stay valid until their day.'),
    save: async () => { await api('POST', '/api/stamps/switch', { on }); },
  });
  const print = () => setSheet({
    title: t('Counter sheet'), ok: t('Print'), done: '', intro: t('With a branch, the results also show which branch the new cards came from.'),
    fields: [{ name: 'branch', label: t('For which branch?'), kind: 'choose', value: '', options: [{ value: '', label: t('Every branch') }, ...(o?.codes ?? []).map((b) => ({ value: b.code, label: b.name }))] }],
    save: async (v) => { setTimeout(() => { setBusy(true); void printPoster(`/api/stamps/poster?branch=${encodeURIComponent(v.branch ?? '')}`, t).finally(() => setBusy(false)); }, 500); },
  });

  return (
    <Screen>
      <TopBar title={t('Loyalty Cards')} icon="star" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Loyalty Cards')} sub={t('The stamp card of customers who do not use the Spicy Meal app.')} icon="star" />
        {r.isPending ? <Loading /> : r.isError && !o ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : o ? <>
          {g ? <View style={[os.row, { flexWrap: 'wrap' }]}>
            {g.active ? <Button small kind="plain" icon="print-outline" label={t('Counter sheet')} busy={busy} onPress={print} /> : null}
            <Button small kind={g.active ? 'plain' : 'primary'} label={t(g.active ? 'Switch off' : 'Switch on')} onPress={() => turn(!g.active)} />
          </View> : null}
          <Chips items={LC_TABS.map(([k, l]): [LcTab, string] => [k, t(l)])} value={tab} onChange={setPicked} />
          {!o.keys ? <Note tone="warn">{t('The keys that protect customer numbers are not on the server yet. The administrator adds them.')}</Note> : null}
          {!g ? <Note>{t('Set the rules of the card first. Nothing reaches a customer until you switch it on.')}</Note>
            : !g.active ? <Note>{t('The loyalty card is switched off: no new cards and no new stamps. Rewards that are ready can still be used.')}</Note> : <T size="sm" muted>{programName(g, lang)}</T>}
          {tab === 'results' ? <Results o={o} days={days} setDays={setDays} /> : tab === 'cards' ? <Find /> : null}
          {/* stays while another tab is open, so nothing typed is lost */}
          <View style={tab === 'rules' ? { gap: space.md } : { display: 'none' }}><Rules key={g ? 'set' : 'new'} o={o} ask={setSheet} saved={() => { void r.refetch(); }} /></View>
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); if (msg) Alert.alert(t(msg)); }} />
    </Screen>
  );
}

function Results({ o, days, setDays }: { o: Overview; days: '7' | '30' | '90'; setDays: (d: '7' | '30' | '90') => void }) {
  const { t } = useSession();
  const f = o.totals;
  const list = (title: string, rows: Figures[], branch: boolean) => (
    <Card title={title}>
      {rows.length ? rows.map((x, i) => (
        <View key={x.id ?? `n${i}`} style={{ paddingVertical: 8 }}>
          <T weight="700">{x.name || t('No branch')}</T>
          {branch ? <Row label={t('New cards')} value={num(x.cards)} /> : null}
          <Row label={t('Stamps given by hand')} value={num(x.branch)} />
          {branch ? <Row label={t('Stamps from the till')} value={num(x.till)} /> : null}
          {x.missing ? <Row label={t('Not in the till')} value={num(x.missing)} bad /> : null}
          {x.small ? <Row label={t('Order too small')} value={num(x.small)} bad /> : null}
          {x.undone ? <Row label={t('Taken back by the branch')} value={num(x.undone)} /> : null}
          <Row label={t('Rewards given')} value={num(x.rewards)} />
          <Row label={t('Cost SAR')} value={sar(x.cost_h)} />
        </View>
      )) : <Empty icon="star-outline" text={t('Nothing in this period.')} />}
    </Card>
  );
  return (
    <>
      <Chips items={[['7', t('7 days')], ['30', t('30 days')], ['90', t('90 days')]]} value={days} onChange={setDays} />
      <Stats>
        <Stat value={num(f.cards)} label={t('Cards now')} />
        <Stat value={num(f.new_cards)} label={t('New cards')} />
        <Stat value={num(f.stamps)} label={t('Stamps given')} />
        <Stat value={num(f.rewards)} label={t('Rewards given')} />
        <Stat value={sar(f.cost_h)} label={t('Cost of the rewards, SAR')} />
        <Stat value={num(f.waiting)} label={t('Rewards waiting now')} />
      </Stats>
      <Card title={t('Stamps to look at')}>
        {o.doubt.length ? o.doubt.map((m) => {
          const c = LC_CHECK[m.check_state] ?? LC_CHECK.WAITING;
          return (
            <Pressable key={m.id} style={os.line} accessibilityRole="button" onPress={() => router.push({ pathname: '/loyalty/[id]', params: { id: String(m.card_id) } })}>
              <View style={{ flex: 1, gap: 2 }}>
                <T weight="600">{[m.name, m.phone].filter(Boolean).join(' · ') || '—'}</T>
                <T size="xs" muted>{`${fmtDate(m.biz_date)} · ${t('Receipt number')}: ${m.receipt ?? ''}${m.total_h != null ? ` · ${sar(m.total_h)} ${t('SAR')}` : ''}`}</T>
                <T size="xs" muted>{[m.branch_name, m.by_name].filter(Boolean).join(' · ')}</T>
              </View>
              <Badge label={t(c[0])} tone={c[1]} />
            </Pressable>
          );
        }) : <Empty icon="checkmark-circle-outline" text={t('Every receipt checked so far is right.')} />}
        {f.to_check > o.shown ? <T size="xs" muted>{`${t('Only the newest are listed')}: ${o.shown} / ${f.to_check}`}</T> : null}
        <T size="xs" muted>{t('A receipt number typed at a branch is compared with the till’s orders of that branch and day. One wrong number is a typing mistake; many from the same person are worth a question.')}</T>
      </Card>
      {list(t('By branch'), o.branches, true)}
      {list(t('By person'), o.people, false)}
    </>
  );
}

function Find() {
  const { t } = useSession();
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [none, setNone] = useState(false);
  const go = async () => {
    if (busy || !v.trim()) return;
    setBusy(true); setNone(false);
    try {
      const x = await api<{ card: { id: number } | null }>('POST', '/api/stamps/search', lookFor(v));
      if (x.card) { setV(''); router.push({ pathname: '/loyalty/[id]', params: { id: String(x.card.id) } }); } else setNone(true);
    } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Card>
      <Field label={t('Mobile number or card code')} value={v} onChangeText={setV} placeholder="05XXXXXXXX" autoCapitalize="characters" autoCorrect={false} maxLength={30} returnKeyType="search" onSubmitEditing={() => { void go(); }} />
      <Button label={t('Find')} busy={busy} disabled={!v.trim()} onPress={() => { void go(); }} />
      {none ? <Note>{t('This number has no loyalty card.')}</Note> : null}
    </Card>
  );
}

function Rules({ o, ask, saved }: { o: Overview; ask: (s: SheetSpec) => void; saved: () => void }) {
  const { t } = useSession();
  const start = o.program ?? o.defaults;
  const [v, setV] = useState(rulesForm(start));
  const [auto, setAuto] = useState(!!start.auto_on);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (!touched) { setV(rulesForm(o.program ?? o.defaults)); setAuto(!!(o.program ?? o.defaults).auto_on); } }, [o]); // eslint-disable-line react-hooks/exhaustive-deps
  useLeaveGuard(touched, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const set = (k: string) => (x: string) => { setTouched(true); setV((s) => ({ ...s, [k]: x })); };
  const put = async () => { await api('PUT', '/api/stamps/program', rulesBody(v, auto)); setTouched(false); saved(); };
  const save = async () => {
    if (o.program && o.totals.cards && Number(v.need) > o.program.need) {
      return ask({ title: t('More stamps for the same reward?'), ok: t('Save the rules'), done: 'Saved', fields: [], intro: `${t('Stamps for one reward')}: ${o.program.need} → ${v.need}\n${t('Customers who already collect will need more stamps than they were told. Tell the branches before you save.')}`, save: put });
    }
    setBusy(true);
    try { await put(); Alert.alert(t('Saved')); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const wallet = (on: boolean, name: string) => <View style={os.line}><T style={{ flex: 1 }}>{t(name)}</T><Badge label={t(on ? 'Ready' : 'Not set up')} tone={on ? 'ok' : 'plain'} /></View>;
  return (
    <>
      <Card title={t('Rules of the card')}>
        <Field label={t('Name in Arabic')} required value={v.name_ar} onChangeText={set('name_ar')} maxLength={40} />
        <Field label={t('Name in English')} required value={v.name_en} onChangeText={set('name_en')} maxLength={40} />
        <Field label={t('Reward in Arabic')} required value={v.reward_ar} onChangeText={set('reward_ar')} maxLength={80} />
        <Field label={t('Reward in English')} required value={v.reward_en} onChangeText={set('reward_en')} maxLength={80} />
        <Field label={t('Stamps for one reward')} required value={v.need} onChangeText={set('need')} inputMode="numeric" maxLength={2} />
        <Field label={t('Smallest order, SAR')} required value={v.min} onChangeText={set('min')} inputMode="decimal" />
        <T size="xs" muted>{t('VAT included. 0 means every order.')}</T>
        <Field label={t('Most stamps a day on one card')} required value={v.day_max} onChangeText={set('day_max')} inputMode="numeric" maxLength={2} />
        <Field label={t('Days to use a reward')} required value={v.valid_days} onChangeText={set('valid_days')} inputMode="numeric" maxLength={3} />
        <Field label={t('Cost of one reward, SAR')} required value={v.cost} onChangeText={set('cost')} inputMode="decimal" />
        <T size="xs" muted>{t('What it costs the company. Used in the results only.')}</T>
        <Toggle on={auto} onChange={(x) => { setTouched(true); setAuto(x); }} label={t('Give stamps from till orders by themselves')} />
        <T size="xs" muted>{t('When the cashier types the customer’s number on the till, the order gives a stamp after the ERP has read it, usually by the next morning. It starts for a card once one stamped receipt carried the same number, so nobody collects stamps on another person’s number.')}</T>
        {o.program ? <T size="xs" muted>{t('A change counts for every card at once. Rewards that are ready keep the words and the day they had.')}</T> : null}
        <Button label={t('Save the rules')} busy={busy} onPress={() => { void save(); }} />
      </Card>
      <Card title={t('Phone wallets')}>
        {wallet(o.wallet.apple, 'Apple Wallet')}
        {wallet(o.wallet.google, 'Google Wallet')}
        <T size="xs" muted>{t('Without them the customer still has the card as a page on the phone. Apple Wallet needs the company’s Apple developer account and Google Wallet a free Google issuer account. Their keys go on the server, and the button then appears on the card.')}</T>
      </Card>
    </>
  );
}
