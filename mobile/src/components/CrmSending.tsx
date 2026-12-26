// Campaign levels sent by the ERP itself on the company's WhatsApp: the administrator's settings card, and how one level is going.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { os } from '@/components/OrdersUi';
import { Badge, Button, Card, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { CRM_FIX, CRM_HOURS, CRM_LANG, CRM_WHY, crmNum, crmSay, type CrmSend, type CrmSending } from '@/lib/crm-core';
import { fmtDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

/** The fields of a WhatsApp template: its name and language in Meta, and its words. Each language keeps its own words. */
export function templateFields(t: (s: string) => string, m: { template: string; lang: string } | null | undefined, ar: string | null, en: string | null, vars: string[]): Pick<SheetSpec, 'intro' | 'fields' | 'change'> {
  const lang = m?.lang ?? 'ar';
  const words: Record<string, string> = { ar: ar ?? '', en: en ?? '', en_US: en ?? '' };
  const fills: Record<string, string> = { code: 'the discount code', valid_until: 'the last day', favourite: 'the favourite meal', branch: 'the name of the branch', rate_link: 'the link to the rating page' };
  return {
    intro: [t('Write the message in Meta as a marketing template and wait until Meta approves it. Then write its name and words here exactly as they are in Meta.'),
      vars.length ? `${t('Filled in for each customer')}: ${vars.map((v, i) => `{{${i + 1}}} ${t(fills[v] ?? v)}`).join(' · ')}` : ''].filter(Boolean).join('\n\n'),
    fields: [{ name: 'template', label: t('Template name in Meta'), required: true, value: m?.template ?? '' },
      { name: 'lang', label: t('Template language'), kind: 'choose', required: true, value: lang, options: Object.entries(CRM_LANG).map(([value, l]) => ({ value, label: t(l) })) },
      { name: 'text', label: t('Message'), kind: 'long', max: 1024, required: true, value: words[lang] }],
    change: (name, value, v): Record<string, string> => { if (name !== 'lang') return {}; words[v.lang] = v.text ?? ''; return { text: words[value] ?? '' }; },
  };
}

export function CrmSendingCard({ s }: { s: CrmSending }) {
  const { t } = useSession();
  const qc = useQueryClient();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const hours = CRM_HOURS.map((h) => ({ value: h, label: h }));
  const change = () => setSheet({
    title: t('Sending from the ERP'), ok: t('Save'), done: 'Saved',
    intro: t('WhatsApp has its own limit for each number: 250 customers in 24 hours for a new one, more after a while. Keep this limit at or under it.'),
    fields: [{ name: 'on', label: t('Send campaigns from the ERP'), kind: 'choose', required: true, value: s.on ? '1' : '0', options: [{ value: '1', label: t('Switched on##sending') }, { value: '0', label: t('Switched off') }] },
      ...(s.on ? [] : [{ name: 'agreed', label: t('The customers on these lists agreed to receive offers from us on WhatsApp'), kind: 'choose' as const, value: '0', options: [{ value: '1', label: t('Yes') }, { value: '0', label: t('No') }] }]),
      { name: 'daily', label: t('Most messages in 24 hours'), kind: 'number', required: true, value: String(s.daily) },
      { name: 'from', label: t('Send from'), kind: 'choose', required: true, value: s.from, options: hours }, { name: 'to', label: t('Send until'), kind: 'choose', required: true, value: s.to, options: hours }],
    save: async (v) => { await api('PUT', '/api/crm/sending', { on: v.on === '1', agreed: v.agreed === '1', daily: Number(v.daily), from: v.from, to: v.to }).catch((e: Error) => { throw new Error(crmSay(t, e.message)); }); await qc.invalidateQueries({ queryKey: ['crm'] }); },
  });
  return (
    <Card title={t('Sending from the ERP')} right={<Badge label={t(s.on ? 'Switched on##sending' : 'Switched off')} tone={s.on ? 'ok' : 'plain'} />} bodyStyle={{ gap: space.sm }}>
      <T size="sm" muted>{t(s.on ? 'Each level goes out on the company’s WhatsApp when a person presses Send.' : 'While this is off, each level goes out as a file sent from LazyWait.')}</T>
      {s.on ? <>
        <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Sent in the last 24 hours')}</T><T size="sm" weight="500">{`${crmNum(s.used)} / ${crmNum(s.daily)}`}</T></View>
        <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Sending hours')}</T><T size="sm" weight="500">{`${s.from} – ${s.to}`}</T></View>
      </> : null}
      {s.missing.length && (s.on || s.can_change) ? <Note tone="warn">{`${t('WhatsApp is not ready for campaigns yet. Missing on the server')}: ${s.missing.join(', ')}`}</Note> : null}
      {!s.ready && s.in_line ? <Note tone="warn">{`${t('Messages waiting in line until sending works again')}: ${crmNum(s.in_line)}`}</Note> : null}
      {s.can_change ? <Button small kind="plain" label={t('Change sending')} icon="settings-outline" onPress={change} /> : null}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); Alert.alert(t(msg)); }} />
    </Card>
  );
}

/** How a level sent from the ERP is going, and why some people did not get it. */
export function CrmProgress({ x, s }: { x: CrmSend; s: CrmSending }) {
  const { t } = useSession();
  const parts: [string, number][] = [['in line', x.waiting], ['sent', x.sent], ['delivered', x.delivered], ['read', x.read], ['answered', x.replied], ['not sent', x.failed + x.skipped]];
  return (
    <View style={{ gap: 2, marginTop: 4 }}>
      <T size="sm">{parts.filter(([k, n]) => n || !['in line', 'not sent'].includes(k)).map(([k, n]) => `${t(k)} ${crmNum(n)}`).join(' · ')}</T>
      {x.state === 'done' || !x.waiting ? null : !s.ready ? <Note tone="warn">{t('Nothing goes out now: sending from the ERP is switched off or not ready. The people in line wait.')}</Note>
        : x.state === 'paused' ? null : x.next_day ? <T size="xs" muted>{`${t('Next messages from')} ${fmtDate(x.next_day)} · ${s.from}`}</T>
        : x.full ? <T size="xs" muted>{t('The most messages for 24 hours went out. The rest follow by themselves.')}</T> : null}
      {x.reasons.map((r) => <T key={r.reason} size="xs" muted>{`${t(CRM_WHY[r.reason] ?? CRM_WHY.other)}: ${crmNum(r.n)}`}</T>)}
      {x.state === 'paused' && x.pause_reason ? <Note tone="warn">{t(CRM_FIX[x.pause_reason] ?? CRM_WHY.other)}</Note> : null}
    </View>
  );
}
