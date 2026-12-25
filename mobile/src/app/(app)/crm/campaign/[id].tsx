// One WhatsApp campaign (the website's #/customers/campaign/:id): its offer and messages, and each level with its status,
// result and the next step. Once sending from the ERP is switched on, a level goes out when a person presses Send;
// otherwise its file is sent from LazyWait.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { CrmProgress } from '@/components/CrmSending';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { CRM_DECISION, CRM_DECISION_SHORT, CRM_LANG, CRM_LEVEL, CRM_LEVEL_TONE, crmNum, crmPct, crmSar, crmSay, levelActions, liftText, sentDay, verdictText,
  type CrmCampaign, type CrmLevel } from '@/lib/crm-core';
import { downloadLevelFile } from '@/lib/crm-file';
import { fmtDate, fmtDateTime } from '@/lib/format';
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

  const erp = !!c?.sending.ready && c.status === 'active';
  const choose = () => {
    if (!c) return;
    const lang = c.message?.lang ?? 'ar';
    const words: Record<string, string> = { ar: c.template_ar ?? '', en: c.template_en ?? '', en_US: c.template_en ?? '' };
    const fills: Record<string, string> = { code: 'the discount code', valid_until: 'the last day', favourite: 'the favourite meal' };
    setSheet({
      title: t('WhatsApp template'), ok: t('Save'), done: 'Saved',
      intro: [t('Write the message in Meta as a marketing template and wait until Meta approves it. Then write its name and words here exactly as they are in Meta.'),
        c.file_vars.length ? `${t('Filled in for each customer')}: ${c.file_vars.map((v, i) => `{{${i + 1}}} ${t(fills[v] ?? v)}`).join(' · ')}` : ''].filter(Boolean).join('\n\n'),
      fields: [{ name: 'template', label: t('Template name in Meta'), required: true, value: c.message?.template ?? '' },
        { name: 'lang', label: t('Template language'), kind: 'choose', required: true, value: lang, options: Object.entries(CRM_LANG).map(([value, l]) => ({ value, label: t(l) })) },
        { name: 'text', label: t('Message'), kind: 'long', max: 1024, required: true, value: words[lang] }],
      change: (name, value, v): Record<string, string> => { if (name !== 'lang') return {}; words[v.lang] = v.text ?? ''; return { text: words[value] ?? '' }; },
      save: async (v) => { await api('PUT', `/api/crm/campaigns/${c.id}/message`, { template: v.template.trim(), lang: v.lang, text: v.text }).catch((e: Error) => { throw new Error(crmSay(t, e.message)); }); await reload(); },
    });
  };
  const act = (key: string, path: string, body: unknown, done: string) => {
    setBusy(key);
    api('POST', path, body).then(async () => { await reload(); Alert.alert(t(done)); }, (e: Error) => Alert.alert(t(key === 'test' ? 'Not sent' : 'Not saved'), crmSay(t, e.message))).finally(() => setBusy(''));
  };
  const changeCode = () => setSheet({
    title: t('Change the code'), ok: t('Save'), done: 'Saved',
    intro: t('Write the code exactly as it was made in LazyWait. It is printed in the files made from now on; files already downloaded keep the old one.'),
    fields: [{ name: 'code', label: t('Discount code'), required: true, value: c?.discount_code ?? '' }],
    save: async (v) => { await api('PUT', `/api/crm/campaigns/${encodeURIComponent(id)}/code`, { discount_code: v.code.trim() }); await reload(); },
  });
  const send = (l: CrmLevel) => setSheet({
    title: `${t('Send')} ${l.code_name ?? ''}`, ok: t('Send'), done: 'The level is in line to be sent', fields: [],
    intro: [`${t('People in this level')}: ${crmNum(l.file_rows ?? l.drawn)}`,
      t('They are checked again first: people who ordered since the list was frozen, opted out, are in another campaign or are shared numbers are left out. The others get the message on WhatsApp.'),
      (c?.message?.lang === 'ar' ? c?.template_ar : c?.template_en) ?? '',
      `${t('Sending hours')}: ${c?.sending.from} – ${c?.sending.to} · ${t('Most messages in 24 hours')}: ${crmNum(c?.sending.daily)}`].filter(Boolean).join('\n\n'),
    save: async () => { await api('POST', `${base}/${l.level}/send`); await reload(); },
  });
  const control = (l: CrmLevel, action: 'pause' | 'continue' | 'stop') => {
    const go = () => act(`${action}${l.level}`, `${base}/${l.level}/sending`, { action }, { pause: 'Sending paused', continue: 'Sending continued', stop: 'Sending stopped' }[action]);
    if (action !== 'stop') { go(); return; }
    Alert.alert(t('Stop sending this level?'), t('Messages that went out stay sent. The people still waiting do not get it, and can be in another campaign later.'),
      [{ text: t('Keep'), style: 'cancel' }, { text: t('Stop sending'), style: 'destructive', onPress: go }]);
  };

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
            {c.can_numbers && c.status === 'active' && c.file_vars.includes('code') ? <View style={os.row}><Button small kind="plain" label={t('Change the code')} icon="create-outline" onPress={changeCode} /></View> : null}
            {erp || c.message ? <>
              <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('WhatsApp template')}</T><T size="sm" weight="600" style={{ flex: 2, textAlign: 'right' }}>{c.message ? `${c.message.template} · ${t(CRM_LANG[c.message.lang] ?? c.message.lang)}` : t('Not chosen yet')}</T></View>
              {c.message ? <T size="xs" muted>{c.message.tested_at ? `${t('Tested')} ${fmtDateTime(c.message.tested_at)}` : t('Not tested yet')}</T> : null}
              {c.can_numbers && c.status === 'active' && !c.levels.some((l) => l.send?.state === 'sending') ? <View style={[os.row, { flexWrap: 'wrap', gap: space.sm }]}>
                <Button small kind={erp && !c.message ? 'primary' : 'plain'} label={t(c.message ? 'Change the template' : 'Choose the template')} icon="create-outline" onPress={choose} />
                {c.message && erp ? <Button small kind={c.message.tested_at ? 'plain' : 'primary'} label={t('Send me a test')} icon="phone-portrait-outline" busy={busy === 'test'} onPress={() => act('test', `/api/crm/campaigns/${c.id}/test`, {}, 'Test sent to your phone')} /> : null}
              </View> : null}
              {c.can_numbers && erp && !c.message?.tested_at ? <T size="xs" muted>{t('Choose the template and send yourself a test. Then a level can be sent.')}</T> : null}
            </> : null}
            <T size="xs" muted>{t(erp ? 'When you send a file from LazyWait instead, name each send in LazyWait with the level’s code (for example {c}) so the system finds its send time and delivery counts by itself.' : 'Name each send in LazyWait with the level’s code (for example {c}) so the system finds its send time and delivery counts by itself.', { c: `SM-${c.code}-L01` })}</T>
          </Card>
          {c.template_ar ? <Card title={t('Arabic message')}><T size="sm" style={{ writingDirection: 'rtl', textAlign: 'right' }}>{c.template_ar}</T></Card> : null}
          {c.template_en ? <Card title={t('English message')}><T size="sm" style={{ writingDirection: 'ltr', textAlign: 'left' }}>{c.template_en}</T></Card> : null}
          <Note tone="info">{t('Without a comparison group, a result shows who came back, not what the message caused.')}</Note>
          {c.levels.map((l) => {
            const res = l.result;
            const acts = levelActions(l, c.can_numbers, erp && !!c.message?.tested_at);
            return (
              <Card key={l.level} title={l.code_name ?? `${t('Level')} ${l.level}`} right={<Badge label={t(l.send?.state === 'paused' ? 'Sending paused' : CRM_LEVEL[l.status] ?? l.status)} tone={l.send?.state === 'paused' ? 'warn' : CRM_LEVEL_TONE[l.status] ?? 'plain'} />} bodyStyle={{ gap: 4 }}>
                <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('People')}</T><T size="sm" weight="500">{crmNum(l.file_rows ?? l.drawn)}</T></View>
                <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Sent')}</T><T size="sm">{day(sentDay(l))}</T></View>
                {res ? <View style={{ gap: 2, marginTop: 4 }}>
                  <T size="sm" weight="600">{`${crmNum(res.contacted.returned)} / ${crmNum(res.contacted.size)} ${t('came back')} (${crmPct(res.rate1)})`}</T>
                  {res.available ? <>
                    <T size="sm">{`${t('not messaged')}: ${crmPct(res.rate2)} · ${t('difference')} ${liftText(res)}`}</T>
                    <T size="sm" weight="600" color={res.verdict === 'more' ? color.ok : res.verdict === 'fewer' ? color.bad : color.ink2}>{t(verdictText(res.verdict))}</T>
                  </> : null}
                  <T size="xs" muted>{`${t('Spend incl. VAT')} ${crmSar(res.contacted.gross)} · ${t('revenue before VAT')} ${crmSar(res.contacted.net)} · ${t('orders')} ${crmNum(res.contacted.orders)} · ${day(res.window.from)} – ${day(res.window.to)}`}</T>
                  {res.note ? <T size="xs" muted>{t(res.note)}</T> : null}
                </View> : null}
                {l.send ? <CrmProgress x={l.send} s={c.sending} /> : null}
                {l.lw_counters ? <T size="xs" muted>{`${t('LazyWait')}: ${l.lw_campaign_name || ''} · ${t('delivered')} ${crmNum(l.lw_counters.delivered)} · ${t('failed')} ${crmNum(l.lw_counters.failed)} · ${t('read')} ${crmNum(l.lw_counters.read)}`}</T> : null}
                {l.dropped ? <T size="xs" muted>{`${t('Left out at release')}: ${crmNum(l.dropped.ordered_since)} ${t('ordered since')}, ${crmNum(l.dropped.opted_out)} ${t('opted out')}, ${crmNum(l.dropped.already_released)} ${t('already in another campaign')}, ${crmNum(l.dropped.shared)} ${t('shared numbers')}`}</T> : null}
                {l.decision ? <T size="xs" muted>{`${t('Decision')}: ${t(CRM_DECISION_SHORT[l.decision] ?? l.decision)}`}</T> : null}
                {acts.length ? <View style={[os.row, { flexWrap: 'wrap', gap: space.sm, marginTop: 4 }]}>
                  {acts.map((a) => a === 'file' || a === 'again'
                    ? <Button key={a} small label={t(a === 'again' ? 'Download again' : 'Get the file')} icon="download-outline" kind={a === 'again' || erp ? 'plain' : 'primary'} busy={busy === `file${l.level}`} onPress={() => getFile(l)} />
                    : a === 'send' ? <Button key={a} small label={t('Send')} icon="paper-plane-outline" onPress={() => send(l)} />
                    : a === 'stop' || a === 'pause' || a === 'continue' ? <Button key={a} small kind={a === 'continue' && c.message?.tested_at ? 'primary' : 'plain'} label={t(a === 'stop' ? 'Stop sending' : a === 'pause' ? 'Pause sending' : 'Continue sending')} icon={a === 'stop' ? 'stop-outline' : a === 'pause' ? 'pause-outline' : 'play-outline'} busy={busy === `${a}${l.level}`} onPress={() => control(l, a)} />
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
