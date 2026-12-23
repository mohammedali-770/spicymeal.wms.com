// One WhatsApp campaign (the website's #/customers/campaign/:id): its offer and messages, and each level with its status,
// result and the next step: get the file, mark as sent, measure, decide. The system never sends a message itself.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { CRM_DECISION, CRM_DECISION_SHORT, CRM_LEVEL, CRM_LEVEL_TONE, crmNum, crmPct, crmSar, levelActions, liftText, verdictText,
  type CrmCampaign, type CrmLevel } from '@/lib/crm-core';
import { downloadLevelFile } from '@/lib/crm-file';
import { fmtDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

const day = (d?: string | null) => (d ? fmtDate(d) : '—');

export default function Campaign() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['crm', 'campaign', id], queryFn: () => api<CrmCampaign>('GET', `/api/crm/campaigns/${encodeURIComponent(id)}`) });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState('');
  const c = r.data;
  const base = `/api/crm/campaigns/${encodeURIComponent(id)}/levels`;
  const reload = () => qc.invalidateQueries({ queryKey: ['crm'] });

  const getFile = (l: CrmLevel) => {
    const file = async (body: unknown) => { await downloadLevelFile(`${base}/${l.level}/file`, body); await reload(); };
    if (l.released_at) {
      setBusy(`file${l.level}`);
      file({}).then(() => Alert.alert(t('File downloaded. Keep it private and delete it after sending.')), (e: Error) => Alert.alert(t('Not sent'), t(e.message))).finally(() => setBusy(''));
      return;
    }
    const needsDay = c?.file_vars.includes('valid_until');
    setSheet({
      title: `${t('Release')} ${l.code_name ?? ''}`, ok: t('Release and download'), done: 'File downloaded. Keep it private and delete it after sending.',
      intro: t('The level is checked again first: people who ordered since the list was frozen, opted out, are in another released file or are shared numbers are left out. Then the file is made and the people in it are recorded as shared.'),
      fields: [
        ...(needsDay ? [{ name: 'send_day', label: t('Planned send day'), kind: 'date' as const, required: true }] : []),
        { name: 'lang', label: t('Language of the file’s words'), kind: 'choose', value: 'ar', required: true, options: [{ value: 'ar', label: t('Arabic') }, { value: 'en', label: t('English') }] },
      ],
      save: async (v) => { await file({ send_day: v.send_day || undefined, lang: v.lang }); },
    });
  };
  const markSent = (l: CrmLevel) => setSheet({
    title: t('Mark as sent'), ok: t('Save'), done: 'Saved',
    intro: t('Use the day from LazyWait’s campaign record. If the LazyWait campaign name contains the level’s code, the system fills this in by itself overnight.'),
    fields: [{ name: 'send_day', label: t('Send day'), kind: 'date', required: true }, { name: 'name', label: t('Name in LazyWait') }],
    save: async (v) => { await api('POST', `${base}/${l.level}/sent`, { send_day: v.send_day, lw_campaign_name: v.name?.trim() || undefined }); await reload(); },
  });
  const measure = (l: CrmLevel) => {
    setBusy(`measure${l.level}`);
    api('POST', `${base}/${l.level}/measure`).then(async () => { await reload(); Alert.alert(t('Measured')); }, (e: Error) => Alert.alert(t('Not sent'), t(e.message))).finally(() => setBusy(''));
  };
  const decide = (l: CrmLevel) => setSheet({
    title: t('What next?'), ok: t('Save'), done: 'Saved',
    fields: [{ name: 'decision', label: t('Decision'), kind: 'choose', value: 'next', required: true, options: CRM_DECISION.map(([v, x]) => ({ value: v, label: t(x) })) }],
    save: async (v) => { await api('POST', `${base}/${l.level}/decide`, { decision: v.decision }); await reload(); },
  });

  return (
    <Screen>
      <TopBar title={t('Campaign')} icon="megaphone-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/crm', params: { tab: 'campaigns' } }))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : c ? <>
          <PageHead title={`${c.code} v${c.version} · ${c.name}`} sub={`${t('Data to')} ${day(c.freeze_day)} · ${t(c.status === 'active' ? 'Active' : c.status === 'replaced' ? 'Replaced by a newer version' : 'Stopped')}`} icon="megaphone-outline" />
          <Card bodyStyle={{ gap: space.sm }}>
            <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Offer')}</T><T size="sm" weight="500" style={{ flex: 2, textAlign: 'right' }}>{c.offer || '—'}</T></View>
            {c.discount_code ? <>
              <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Discount code')}</T><T size="sm" weight="600">{c.discount_code}</T></View>
              <T size="xs" muted>{t('Create it in LazyWait before the level is sent.')}</T>
            </> : null}
            <T size="xs" muted>{t('Name each send in LazyWait with the level’s code (for example {c}) so the system finds its send time and delivery counts by itself.', { c: `SM-${c.code}-L01` })}</T>
          </Card>
          {c.template_ar ? <Card title={t('Arabic message')}><T size="sm" style={{ writingDirection: 'rtl', textAlign: 'right' }}>{c.template_ar}</T></Card> : null}
          {c.template_en ? <Card title={t('English message')}><T size="sm" style={{ writingDirection: 'ltr', textAlign: 'left' }}>{c.template_en}</T></Card> : null}
          <Note tone="info">{t('Without a comparison group, a result shows who came back, not what the message caused.')}</Note>
          {c.levels.map((l) => {
            const res = l.result;
            const acts = levelActions(l, c.can_numbers);
            return (
              <Card key={l.level} title={l.code_name ?? `${t('Level')} ${l.level}`} right={<Badge label={t(CRM_LEVEL[l.status] ?? l.status)} tone={CRM_LEVEL_TONE[l.status] ?? 'plain'} />} bodyStyle={{ gap: 4 }}>
                <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('People')}</T><T size="sm" weight="500">{crmNum(l.file_rows ?? l.drawn)}</T></View>
                <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Sent')}</T><T size="sm">{day(l.send_day)}</T></View>
                {res ? <View style={{ gap: 2, marginTop: 4 }}>
                  <T size="sm" weight="600">{`${crmNum(res.contacted.returned)} / ${crmNum(res.contacted.size)} ${t('came back')} (${crmPct(res.rate1)})`}</T>
                  {res.available ? <>
                    <T size="sm">{`${t('not messaged')}: ${crmPct(res.rate2)} · ${t('difference')} ${liftText(res)}`}</T>
                    <T size="sm" weight="600" color={res.verdict === 'more' ? color.ok : res.verdict === 'fewer' ? color.bad : color.ink2}>{t(verdictText(res.verdict))}</T>
                  </> : null}
                  <T size="xs" muted>{`${t('Spend incl. VAT')} ${crmSar(res.contacted.gross)} · ${t('revenue before VAT')} ${crmSar(res.contacted.net)} · ${t('orders')} ${crmNum(res.contacted.orders)} · ${day(res.window.from)} – ${day(res.window.to)}`}</T>
                  {res.note ? <T size="xs" muted>{t(res.note)}</T> : null}
                </View> : null}
                {l.lw_counters ? <T size="xs" muted>{`${t('LazyWait')}: ${l.lw_campaign_name || ''} · ${t('delivered')} ${crmNum(l.lw_counters.delivered)} · ${t('failed')} ${crmNum(l.lw_counters.failed)} · ${t('read')} ${crmNum(l.lw_counters.read)}`}</T> : null}
                {l.dropped ? <T size="xs" muted>{`${t('Left out at release')}: ${crmNum(l.dropped.ordered_since)} ${t('ordered since')}, ${crmNum(l.dropped.opted_out)} ${t('opted out')}, ${crmNum(l.dropped.already_released)} ${t('already in another file')}, ${crmNum(l.dropped.shared)} ${t('shared numbers')}`}</T> : null}
                {l.decision ? <T size="xs" muted>{`${t('Decision')}: ${t(CRM_DECISION_SHORT[l.decision] ?? l.decision)}`}</T> : null}
                {acts.length ? <View style={[os.row, { flexWrap: 'wrap', gap: space.sm, marginTop: 4 }]}>
                  {acts.map((a) => a === 'file' || a === 'again'
                    ? <Button key={a} small label={t(a === 'again' ? 'Download again' : 'Get the file')} icon="download-outline" kind={a === 'again' ? 'plain' : 'primary'} busy={busy === `file${l.level}`} onPress={() => getFile(l)} />
                    : a === 'sent' ? <Button key={a} small kind="plain" label={t('Mark as sent')} icon="paper-plane-outline" onPress={() => markSent(l)} />
                    : a === 'measure' ? <Button key={a} small kind="plain" label={t('Measure')} icon="stats-chart-outline" busy={busy === `measure${l.level}`} onPress={() => measure(l)} />
                    : <Button key={a} small kind="plain" label={t('Decide')} icon="git-branch-outline" onPress={() => decide(l)} />)}
                </View> : null}
              </Card>
            );
          })}
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
