// Marketing → Ratings: customers are asked on WhatsApp, the day after, how their order was. Marketing writes and tests the message,
// the administrator switches it on; the answers and the average of each branch are below it.
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ComponentProps } from 'react';
import { Alert, Linking, View } from 'react-native';
import { templateFields } from '@/components/CrmSending';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import type { Go } from '@/components/MktTabs';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { followState } from '@/lib/complaints-core';
import { backActions, CRM_FIX, CRM_LANG, CRM_WHY, crmNum, crmSay, type BackAction } from '@/lib/crm-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { RT_REASON, rtAvg, rtLine, rtQs, rtStars, type Ratings, type RtRow, type RtSetup } from '@/lib/ratings-core';
import { useSession } from '@/lib/session';
import { riyadhToday } from '@/lib/staff-core';
import { color, space } from '@/lib/theme';

const STATE: Record<string, string> = { on: 'Switched on##sending', off: 'Switched off', paused: 'Sending paused' };
const LABEL: Record<BackAction, string> = { see: 'See the message', off: 'Switch off', edit: 'Change##edit', test: 'Send me a test', on: 'Switch on', continue: 'Continue sending' };
const ICON: Record<BackAction, ComponentProps<typeof Button>['icon']> = { see: 'eye-outline', off: 'stop-outline', edit: 'create-outline', test: 'phone-portrait-outline', on: 'play-outline', continue: 'play-outline' };
const WHO = 'Customers who ordered yesterday, picked at random from every branch. The same customer is asked again after {n} days at the earliest';

export function MktRatings({ days, low, go }: { days: string; low: boolean; go: Go }) {
  const { t } = useSession();
  const qs = rtQs(days, low), period = qs.slice(5).split('&')[0];
  const r = useQuery({ queryKey: ['mkt', 'ratings', qs], placeholderData: keepPreviousData, queryFn: () => api<Ratings>('GET', `/api/ratings?${qs}`) });
  const chips = <Chips items={[['7', t('7 days')], ['30', t('30 days')], ['90', t('90 days')]]} value={period} onChange={(v) => go({ days: v })} />;
  if (r.isPending) return <>{chips}<Loading /></>;
  if (r.isError) return <>{chips}<Failed error={r.error} retry={() => { void r.refetch(); }} /></>;
  const d = r.data, all = low ? d.totals.low : d.totals.rated;
  return <>
    {chips}
    <Stats>
      <Stat value={rtAvg(d.totals.average)} label={t('Average rating, out of 5')} hot />
      <Stat value={crmNum(d.totals.asked)} label={t('Customers asked')} />
      <Stat value={crmNum(d.totals.rated)} label={t('Ratings received')} />
      <Stat value={crmNum(d.totals.low)} label={t('3 stars or less')} />
    </Stats>
    <RequestCard s={d.setup} />
    <Card title={t('By branch, lowest first')} bodyStyle={{ gap: 6 }}>
      {d.branches.length ? d.branches.map((b) => (
        <View key={b.lw_branch} style={{ gap: 2 }}>
          <View style={os.line}><T size="sm" weight="500" style={{ flex: 1 }}>{b.branch_name}</T><T size="sm" weight="600">{rtAvg(b.average)}</T></View>
          <T size="xs" muted>{rtLine(b, t)}</T>
        </View>
      )) : <T size="sm" muted>{t('Nobody was asked in this period')}</T>}
      <T size="xs" muted>{t('A few ratings say little about a branch: compare branches over 90 days.')}</T>
    </Card>
    <T weight="600">{t('What customers said')}</T>
    <Chips items={[['', t('All')], ['1', t('3 stars or less')]]} value={low ? '1' : ''} onChange={(v) => go({ low: v })} />
    <Note tone="info">{`${t('3 stars or less opens a complaint by itself.')} ${t('When the customer chose no reason, its subject is “Food or taste complaint” until somebody changes it.')}`}</Note>
    <Button small kind="plain" icon="flag-outline" label={t('Complaints to settle')} onPress={() => go({ tab: 'complaints', status: 'FOLLOW' })} style={{ alignSelf: 'flex-start' }} />
    {d.ratings.length ? d.ratings.map((x) => <RatingCard key={x.id} x={x} />) : <Empty icon="star-outline" text={t(low ? 'No rating of 3 stars or less in this period' : 'No ratings in this period')} />}
    {all > d.shown ? <T size="xs" muted>{`${t('Only the newest are listed')}: ${crmNum(d.shown)} / ${crmNum(all)}`}</T> : null}
  </>;
}

function RatingCard({ x }: { x: RtRow }) {
  const { t } = useSession();
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const show = () => {
    setBusy(true);
    api<{ phone: string }>('POST', `/api/ratings/${x.id}/number`).then((n) => setPhone(n.phone), (e: Error) => Alert.alert(t('Something went wrong'), t(e.message))).finally(() => setBusy(false));
  };
  return (
    <Card title={x.branch_name} bodyStyle={{ gap: 4 }}
      right={x.complaint ? <Badge label={t(followState(x.complaint)[0])} tone={followState(x.complaint)[1]} /> : undefined}>
      <View accessible accessibilityLabel={`${x.stars} / 5`}><T size="lg" color={color.gold}>{rtStars(x.stars)}</T></View>
      {x.complaint?.state === 'SETTLED' && x.complaint.late ? <T size="xs" muted>{t('After the deadline')}</T> : null}
      <T size="xs" muted>{`${fmtDate(riyadhToday(new Date(x.rated_at)))} · ${t('Order')} ${x.order_number} · ${fmtDate(x.order_day)}`}</T>
      {x.reason ? <T size="sm" weight="500">{t(RT_REASON[x.reason])}</T> : null}
      {x.comment ? <T size="sm">{x.comment}</T> : x.reason ? null : <T size="sm" muted>{t('No comment')}</T>}
      {!x.complaint && x.stars <= 3 && x.open ? <T size="xs" muted>{t('The complaint opens in 30 minutes at most')}</T> : null}
      {phone ? <Button small icon="call-outline" kind="plain" label={phone} onPress={() => { void Linking.openURL(`tel:${phone}`); }} style={{ alignSelf: 'flex-start' }} />
        : <Button small icon="eye-outline" kind="plain" label={t('Show full number (logged)')} busy={busy} onPress={show} style={{ alignSelf: 'flex-start' }} />}
    </Card>
  );
}

function RequestCard({ s }: { s: RtSetup }) {
  const { t } = useSession();
  const qc = useQueryClient();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState('');
  const reload = () => qc.invalidateQueries({ queryKey: ['mkt', 'ratings'] });
  const say = (e: Error): never => { throw new Error(crmSay(t, e.message)); };
  const m = s.message, ready = s.sending.ready, who = t(WHO, { n: s.gap }), title = t('Rating request on WhatsApp');
  const words = m?.lang === 'ar' ? s.text_ar : s.text_en;
  const acts = backActions(s, { can_edit: true, can_switch: s.can_switch }, ready);
  const main = !m ? (ready ? 'edit' : '') : !m.tested_at && acts.includes('test') ? 'test' : acts.find((a) => a === 'on' || a === 'continue');

  const edit = () => {
    const f = templateFields(t, m, s.text_ar, s.text_en, s.places);
    setSheet({ ...f, title, ok: t('Save'), done: 'Saved',
      fields: [...f.fields, { name: 'daily', label: t('People a day'), kind: 'number', required: true, value: String(s.daily) },
        { name: 'gap', label: t('Days before the same customer is asked again'), kind: 'number', required: true, value: String(s.gap) }],
      save: async (v) => { await api('PUT', '/api/ratings/message', { template: v.template.trim(), lang: v.lang, text: v.text, daily: v.daily, gap: v.gap }).catch(say); await reload(); } });
  };
  const switchOn = () => setSheet({ title: t('Ask customers for a rating?'), ok: t('Switch on'), done: STATE.on, fields: [],
    intro: [who, words, `${t('People a day')}: ${crmNum(s.daily)} · ${t('Sending hours')}: ${s.sending.from} – ${s.sending.to}`, t('It goes out every day by itself until somebody switches it off.')].join('\n\n'),
    save: async () => { await api('POST', '/api/ratings/switch', { action: 'on' }).catch(say); await reload(); } });
  const go = (a: BackAction) => {
    setBusy(a);
    api('POST', `/api/ratings/${a === 'test' ? 'test' : 'switch'}`, a === 'test' ? {} : { action: a })
      .then(async () => { await reload(); Alert.alert(t(a === 'test' ? 'Test sent to your phone' : a === 'off' ? 'Switched off' : 'Sending continued')); },
        (e: Error) => Alert.alert(t(a === 'test' ? 'Not sent' : 'Not saved'), crmSay(t, e.message))).finally(() => setBusy(''));
  };
  const act = (a: BackAction) => {
    if (a === 'edit') return edit();
    if (a === 'on') return switchOn();
    if (a === 'see') return Alert.alert(title, `${words}\n\n${t('To change it, switch it off first.')}`);
    if (a === 'off') return Alert.alert(t('Stop asking for ratings?'), t('The people still waiting do not get it. Only the administrator can switch it on again.'),
      [{ text: t('Keep'), style: 'cancel' }, { text: t('Switch off'), style: 'destructive', onPress: () => go(a) }]);
    go(a);
  };
  return (
    <Card title={title} right={<Badge label={t(STATE[s.state])} tone={s.state === 'on' ? 'ok' : s.state === 'paused' ? 'warn' : 'plain'} />} bodyStyle={{ gap: 6 }}>
      <T size="sm">{who}</T>
      <T size="xs" muted>{t('People who opted out, shared numbers, delivery app orders and customers who just got an offer are left out. The message goes out in the sending hours, under the same limit as campaigns.')}</T>
      <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('People a day')}</T><T size="sm" weight="500">{crmNum(s.daily)}</T></View>
      {s.waiting ? <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('People waiting for the message')}</T><T size="sm" weight="500">{crmNum(s.waiting)}</T></View> : null}
      {m ? <T size="xs" muted>{`${m.template} · ${t(CRM_LANG[m.lang] ?? m.lang)} · ${m.tested_at ? `${t('Tested')} ${fmtDateTime(m.tested_at)}` : t('Not tested yet')}`}</T> : null}
      {s.state !== 'on' || !ready ? null : s.full ? <T size="xs" muted>{t('The most messages for 24 hours went out. The rest follow by themselves.')}</T>
        : s.next_day ? <T size="xs" muted>{`${t('Next messages from')} ${fmtDate(s.next_day)} · ${s.sending.from}`}</T> : null}
      {s.reasons.length ? <T size="xs" muted>{`${t('Not sent in 30 days')} · ${s.reasons.map((y) => `${t(CRM_WHY[y.reason] ?? CRM_WHY.other)}: ${crmNum(y.n)}`).join(' · ')}`}</T> : null}
      {s.state === 'paused' && s.pause_reason ? <Note tone="warn">{t(CRM_FIX[s.pause_reason] ?? CRM_WHY.other)}</Note> : null}
      {ready ? null : s.state === 'on' ? <Note tone="warn">{t('Nothing goes out now: sending from the ERP is switched off or not ready.')}</Note> : <T size="sm" muted>{t('First the administrator switches on Sending from the ERP.')}</T>}
      {s.state === 'off' && m?.tested_at && ready && !s.can_switch ? <T size="xs" muted>{t('Ready. The administrator switches it on.')}</T> : null}
      <View style={[os.row, { flexWrap: 'wrap', gap: space.sm }]}>{acts.map((a) => <Button key={a} small icon={ICON[a]} kind={a === main ? 'primary' : 'plain'} label={t(a === 'edit' && !m ? 'Write the message' : LABEL[a])} busy={busy === a} onPress={() => act(a)} />)}</View>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); Alert.alert(t(msg)); }} />
    </Card>
  );
}
