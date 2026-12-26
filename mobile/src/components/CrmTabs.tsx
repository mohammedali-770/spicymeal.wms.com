// The five tabs of Customers & Campaigns: overview, campaigns, find a customer, opt-outs and data health.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { CrmBackCard } from '@/components/CrmBack';
import { CrmSendingCard } from '@/components/CrmSending';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { CRM_CHANNEL, CRM_STAGE, campaignNow, crmCanNumbers, crmNum, crmPct, crmSar, optOutLines,
  type CrmCampaigns, type CrmCustomer, type CrmHealth, type CrmOverview } from '@/lib/crm-core';
import { fmtDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

const Line = ({ label, value, tone }: { label: string; value: string; tone?: string }) => (
  <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{label}</T><T size="sm" weight="500" color={tone}>{value}</T></View>
);
const day = (d?: string | null) => (d ? fmtDate(d) : '—');

export function CrmOverviewTab() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['crm', 'overview'], queryFn: () => api<CrmOverview>('GET', '/api/crm/overview') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const o = r.data;
  if (!o.as_of) return <Empty icon="people-outline" text={t(o.note || 'No customer profiles yet.')} />;
  return <>
    <T size="sm" muted>{`${t('Profiles as of')} ${day(o.as_of)}`}</T>
    <Stats>
      <Stat value={crmNum(o.tags.customers || 0)} label={t('Customers with a usable number')} hot />
      <Stat value={crmPct(o.coverage.percent)} label={t('Sales in the last 30 days that carry a customer number')} />
      <Stat value={crmNum(o.shared_numbers)} label={t('Staff, branch or relay numbers left out')} />
      <Stat value={crmNum(o.opted_out)} label={t('Opted out')} />
    </Stats>
    <Note tone="info">{t('Every customer figure covers only customers whose number was on their order. Walk-ins and delivery-app orders often carry none.')}</Note>
    <Card title={t('Where customers are')} bodyStyle={{ gap: 6 }}>
      {o.stages.map((s) => (
        <View key={s.stage} style={os.line}>
          <T size="sm" style={{ flex: 1 }}>{t(CRM_STAGE[s.stage] ?? s.stage)}</T>
          <View style={{ alignItems: 'flex-end' }}>
            <T size="sm" weight="600">{`${crmNum(s.n)} ${t('customers')}`}</T>
            <T size="xs" muted>{`${crmSar(s.revenue)} ${t('SAR')}`}</T>
          </View>
        </View>
      ))}
      <T size="xs" muted>{t('Revenue since history start, before VAT (SAR)')}</T>
    </Card>
    <Card title={t('Usual way of ordering')} bodyStyle={{ gap: 6 }}>
      {o.channels.map((c) => <Line key={c.channel} label={t(CRM_CHANNEL[c.channel] ?? c.channel)} value={crmNum(c.n)} />)}
    </Card>
    <T size="xs" muted>{t(o.revenue_note)}</T>
  </>;
}

export function CrmCampaignsTab() {
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['crm', 'campaigns'], queryFn: () => api<CrmCampaigns>('GET', '/api/crm/campaigns') });
  const [preset, setPreset] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const o = r.data;
  const pick = preset || o.presets[0]?.key || '';
  const build = async () => {
    setBusy(true); setErr('');
    try {
      const c = await api<{ id: number; code: string; version: number }>('POST', '/api/crm/campaigns', { preset: pick });
      await qc.invalidateQueries({ queryKey: ['crm'] });
      router.push({ pathname: '/crm/campaign/[id]', params: { id: String(c.id) } });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return <>
    <T size="sm" muted>{`${t('Complete data through')} ${day(o.complete_through)}`}</T>
    {o.can_numbers && o.presets.length ? (
      <Card title={t('Build a campaign')} bodyStyle={{ gap: space.sm }}>
        <Choose label={t('Ready-made campaign')} value={pick} options={o.presets.map((p) => ({ value: p.key, label: `${p.key} · ${p.name}` }))} onChange={setPreset} />
        <T size="xs" muted>{t('Build Campaign 4 first: Campaigns 1, 2 and 3 leave out its customers. The list is frozen on the newest complete day and split at random into levels. Building again makes a new version; the old one is kept.')}</T>
        {err ? <Note tone="bad">{t(err)}</Note> : null}
        <Button label={t('Build')} icon="construct-outline" busy={busy} onPress={() => { void build(); }} />
      </Card>
    ) : null}
    <CrmSendingCard s={o.sending} />
    <CrmBackCard b={o.come_back} s={o.sending} />
    {o.campaigns.length ? o.campaigns.map((c) => {
      const [now, vars] = campaignNow(c);
      return (
        <Pressable key={c.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/crm/campaign/[id]', params: { id: String(c.id) } })}>
          <Card title={`${c.code} v${c.version}`} right={<Badge label={vars ? t(now, { n: vars.n, s: t(String(vars.s)) }) : t(now)} tone={c.status === 'active' ? 'info' : 'plain'} />} bodyStyle={{ gap: 4 }}>
            <T size="sm" weight="500">{c.name}</T>
            <Line label={t('Customers')} value={crmNum(c.size)} />
            <Line label={t('Data to')} value={day(c.freeze_day)} />
          </Card>
        </Pressable>
      );
    }) : <Empty icon="megaphone-outline" text={t('No campaigns yet')} />}
  </>;
}

export function CrmFindTab() {
  const { t, lang } = useSession();
  const [phone, setPhone] = useState('');
  const [c, setC] = useState<CrmCustomer | null>(null);
  const [full, setFull] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const find = async () => {
    setBusy(true); setErr('');
    try {
      // sent in the body, never in the address
      const got = await api<CrmCustomer>('POST', '/api/crm/customer', { phone });
      setC(got); setFull(''); setPhone('');
    } catch (e) { setErr((e as Error).message); setC(null); } finally { setBusy(false); }
  };
  const reveal = async () => {
    if (!c) return;
    setBusy(true); setErr('');
    try { setFull((await api<{ phone: string }>('POST', '/api/crm/reveal', { id: c.id })).phone); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const pr = c?.profile;
  return <>
    <Card bodyStyle={{ gap: space.sm }}>
      <Field label={t('Mobile number')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="off" textContentType="none" onSubmitEditing={() => { if (phone.trim()) void find(); }} />
      <Button label={t('Find')} icon="search" busy={busy && !c} disabled={!phone.trim()} onPress={() => { void find(); }} />
    </Card>
    {err ? <Note tone="bad">{t(err)}</Note> : null}
    {c ? <>
      <Card title={full || c.masked} bodyStyle={{ gap: space.sm }}>
        {c.opted_out ? <Note tone="warn">{t('Opted out')}</Note> : null}
        {c.shared ? <Note tone="warn">{t('A shared staff, branch or relay number: not a customer')}</Note> : null}
        {pr ? <>
          <Stats>
            <Stat value={t(CRM_STAGE[pr.stage] ?? '—')} label={t('Stage')} hot />
            <Stat value={crmNum(pr.visit_days)} label={t('Visit days')} />
            <Stat value={crmSar(pr.revenue)} label={t('Revenue before VAT (SAR)')} />
            <Stat value={t(CRM_CHANNEL[pr.top_channel] ?? '—')} label={t('Usual way of ordering')} />
          </Stats>
          <Line label={t('First visit')} value={day(pr.first_day)} />
          <Line label={t('Last visit')} value={day(pr.last_day)} />
          <Line label={t('Favourite meal')} value={(lang === 'ar' && c.favourite?.name_ar) || c.favourite?.name_en || '—'} />
        </> : null}
        {c.can_reveal && !full ? <Button label={t('Show full number (logged)')} icon="eye-outline" kind="plain" small busy={busy} onPress={() => { void reveal(); }} /> : null}
      </Card>
      <Card title={t('Orders')} bodyStyle={{ gap: 6 }}>
        {c.history.length ? c.history.map((h, i) => (
          <View key={i} style={os.line}>
            <View style={{ flex: 1 }}>
              <T size="sm">{day(h.day)}</T>
              <T size="xs" muted>{`${t(h.kind)} · ${t(CRM_CHANNEL[h.channel] ?? '—')}`}</T>
            </View>
            <T size="sm" weight="500">{crmSar(h.total)}</T>
          </View>
        )) : <T size="sm" muted>—</T>}
        <T size="xs" muted>{t('Total incl. VAT')}</T>
      </Card>
    </> : null}
  </>;
}

export function CrmOptOutsTab() {
  const { t, user } = useSession();
  const [nums, setNums] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<{ added: number; already: number; invalid: number; total: number } | null>(null);
  if (!crmCanNumbers(user?.role)) return <Empty icon="hand-left-outline" text={t('Only the administrator and marketing can enter opt-outs.')} />;
  const lines = optOutLines(nums);
  const add = async () => {
    setBusy(true); setErr('');
    try {
      setRes(await api('POST', '/api/crm/optouts', { numbers: nums, note }));
      setNums(''); setNote('');
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return <>
    <Card bodyStyle={{ gap: space.sm }}>
      <Field label={t('Numbers, one per line')} value={nums} onChangeText={setNums} multiline numberOfLines={6} keyboardType="phone-pad" autoComplete="off" textContentType="none" />
      <Field label={t('Where they came from (optional)')} value={note} onChangeText={setNote} maxLength={200} />
      {err ? <Note tone="bad">{t(err)}</Note> : null}
      <Button label={lines.length ? `${t('Add opt-outs')} (${lines.length})` : t('Add opt-outs')} icon="hand-left-outline" busy={busy} disabled={!lines.length} onPress={() => { void add(); }} />
    </Card>
    {res ? <Note tone="ok">{`${crmNum(res.added)} ${t('added')} · ${crmNum(res.already)} ${t('already opted out')} · ${crmNum(res.invalid)} ${t('not a valid mobile')} · ${crmNum(res.total)} ${t('opted out in total')}`}</Note> : null}
  </>;
}

export function CrmHealthTab() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['crm', 'health'], queryFn: () => api<CrmHealth>('GET', '/api/crm/health') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const h = r.data;
  const name = Object.fromEntries((h.branches || []).map((b) => [b.id, b.name]));
  return <>
    {!h.lazywait_connected ? <Note tone="warn">{t('LazyWait is not connected yet. The administrator connects it in Settings.')}</Note> : null}
    {!h.keys_set ? <Note tone="warn">{t('The keys for customer numbers are not set (CUSTOMER_KEY_SECRET, CRM_PHONE_ENC_KEY). Keep an offline copy of both.')}</Note> : null}
    <Stats>
      <Stat value={day(h.complete_through)} label={t('Complete from the history start through')} />
      <Stat value={crmNum(h.orders_not_read)} label={t('Orders whose customer and lines are not read yet')} />
      <Stat value={crmNum(h.days_not_checked)} label={t('Days not checked against LazyWait yet')} />
      <Stat value={crmNum(h.problems)} label={t('Branch-days that do not match LazyWait')} hot={!!h.problems} />
    </Stats>
    <Card title={t('Branch-days that do not match')} bodyStyle={{ gap: 6 }}>
      {h.mismatched.length ? h.mismatched.map((d, i) => (
        <View key={i} style={{ gap: 2 }}>
          <T size="sm" weight="500">{`${day(d.day)} · ${name[d.lw_branch] || d.lw_branch}`}</T>
          <Line label={t('Paid orders (ours / LazyWait)')} value={`${crmNum(d.settled)} / ${crmNum(d.lw_settled)}`} tone={color.bad} />
          <Line label={t('Gross incl. VAT (ours / LazyWait)')} value={`${crmSar(d.gross)} / ${crmSar(d.lw_gross)}`} />
        </View>
      )) : <T size="sm" muted>{t('None')}</T>}
    </Card>
    <Card title={t('Last LazyWait pulls')} bodyStyle={{ gap: space.sm }}>
      {h.runs.length ? h.runs.map((x, i) => (
        <View key={i} style={{ gap: 2 }}>
          <View style={os.row}>
            <T size="sm" weight="500" style={{ flex: 1 }}>{`${String(x.started_at).slice(0, 16).replace('T', ' ')} · ${t(x.kind)}`}</T>
            <Badge label={t(x.status)} tone={x.status === 'ok' || x.status === 'done' ? 'ok' : x.status === 'running' ? 'info' : 'warn'} />
          </View>
          <T size="xs" muted>{`${x.date_from || ''} … ${x.date_to || ''} · ${t('Orders')} ${crmNum(x.orders)} · ${t('Read in detail')} ${crmNum(x.details)}`}</T>
          {x.note ? <T size="xs" muted>{x.note}</T> : null}
        </View>
      )) : <T size="sm" muted>{t('No pulls yet')}</T>}
    </Card>
  </>;
}
