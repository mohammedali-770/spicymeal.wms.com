// Come-back messages: three WhatsApp messages that go out by themselves to a few customers a day. Marketing writes and tests them,
// the administrator switches them on, and the results show who came back against the customers left out at random.
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ComponentProps } from 'react';
import { Alert, View } from 'react-native';
import { templateFields } from '@/components/CrmSending';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { os } from '@/components/OrdersUi';
import { Badge, Button, Card, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { backActions, backWho, CRM_FIX, CRM_LANG, CRM_WHY, crmNum, crmPct, crmSay, verdictText, type BackAction, type CrmBack, type CrmBackMessage, type CrmSending } from '@/lib/crm-core';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

const STATE: Record<string, string> = { on: 'Switched on##sending', off: 'Switched off', paused: 'Sending paused' };
const LABEL: Record<BackAction, string> = { see: 'See the message', off: 'Switch off', edit: 'Change##edit', test: 'Send me a test', on: 'Switch on', continue: 'Continue sending' };
const ICON: Record<BackAction, ComponentProps<typeof Button>['icon']> = { see: 'eye-outline', off: 'stop-outline', edit: 'create-outline', test: 'phone-portrait-outline', on: 'play-outline', continue: 'play-outline' };

export function CrmBackCard({ b, s }: { b: CrmBack; s: CrmSending }) {
  const { t } = useSession();
  const qc = useQueryClient();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState('');
  const reload = () => qc.invalidateQueries({ queryKey: ['crm'] });
  const running = b.messages.some((x) => x.state === 'on');
  const say = (e: Error): never => { throw new Error(crmSay(t, e.message)); };

  const words = (x: CrmBackMessage) => (x.message?.lang === 'ar' ? x.text_ar : x.text_en) ?? '';
  const code = (x: CrmBackMessage) => (x.needs_code && x.discount_code ? `${t('Discount code')}: ${x.discount_code}` : '');

  const edit = (x: CrmBackMessage) => {
    const f = templateFields(t, x.message, x.text_ar, x.text_en, x.places);
    setSheet({
      ...f, title: t(x.name), ok: t('Save'), done: 'Saved',
      intro: [f.intro, x.needs_code ? t('Write the code exactly as it was made in LazyWait. The offer is valid for 14 days, counting the day of the message.') : ''].filter(Boolean).join('\n\n'),
      fields: [...f.fields,
        ...(x.needs_code ? [{ name: 'code', label: t('Discount code'), required: true, value: x.discount_code ?? '' }] : []),
        ...(x.days == null ? [] : [{ name: 'days', label: t('Days since the visit'), kind: 'number' as const, required: true, value: String(x.days) }]),
        { name: 'max', label: t('Longest time away (days)'), kind: 'number', required: true, value: String(x.max_away) },
        { name: 'daily', label: t('People a day'), kind: 'number', required: true, value: String(x.daily) }],
      save: async (v) => {
        await api('PUT', `/api/crm/come-back/${x.key}`, { template: v.template.trim(), lang: v.lang, text: v.text, discount_code: v.code, days: v.days, max_away: v.max, daily: v.daily }).catch(say);
        await reload();
      },
    });
  };
  const switchOn = (x: CrmBackMessage) => setSheet({
    title: t('Switch this message on?'), ok: t('Switch on'), done: STATE.on, fields: [],
    intro: [t(x.name), t(...backWho(x)), words(x), code(x), `${t('People a day')}: ${crmNum(x.daily)} · ${t('Sending hours')}: ${s.from} – ${s.to}`,
      t('It goes out every day by itself until somebody switches it off.')].filter(Boolean).join('\n\n'),
    save: async () => { await api('POST', `/api/crm/come-back/${x.key}/switch`, { action: 'on' }).catch(say); await reload(); },
  });
  const act = (x: CrmBackMessage, a: BackAction) => {
    if (a === 'edit') return edit(x);
    if (a === 'on') return switchOn(x);
    if (a === 'see') return Alert.alert(t(x.name), [words(x), code(x), b.can_edit ? t('To change it, switch it off first.') : ''].filter(Boolean).join('\n\n'));
    if (a === 'off') return Alert.alert(t('Switch this message off?'), `${t(x.name)}\n\n${t('The people still waiting do not get it. Only the administrator can switch it on again.')}`,
      [{ text: t('Keep'), style: 'cancel' }, { text: t('Switch off'), style: 'destructive', onPress: () => go(x, a) }]);
    go(x, a);
  };
  const go = (x: CrmBackMessage, a: BackAction) => {
    setBusy(`${x.key}:${a}`);
    api('POST', `/api/crm/come-back/${x.key}/${a === 'test' ? 'test' : 'switch'}`, a === 'test' ? {} : { action: a })
      .then(async () => { await reload(); Alert.alert(t(a === 'test' ? 'Test sent to your phone' : a === 'off' ? 'Switched off' : 'Sending continued')); },
        (e: Error) => Alert.alert(t(a === 'test' ? 'Not sent' : 'Not saved'), crmSay(t, e.message))).finally(() => setBusy(''));
  };

  return (
    <Card title={t('Come-back messages')} bodyStyle={{ gap: space.md }}>
      <T size="sm" muted>{t('They go out by themselves, once a day, to a few customers each. One customer in ten is left out at random, to see what a message really changes. Nobody gets two offers within 60 days. Customers in a campaign that still runs, and customers who mostly use the delivery apps, are left out.')}</T>
      {running && !s.ready ? <Note tone="warn">{t('Nothing goes out now: sending from the ERP is switched off or not ready.')}</Note>
        : running && !b.fresh ? <Note tone="warn">{t('Nobody new is chosen now: the LazyWait data of the last days is not complete. See Data health.')}</Note>
        : !running && !s.ready && b.can_edit ? <T size="sm" muted>{t('First the administrator switches on Sending from the ERP.')}</T> : null}
      {b.messages.map((x) => {
        const acts = backActions(x, b, s.ready), r = x.result;
        const main = !x.message ? (s.ready ? 'edit' : '') : !x.message.tested_at && acts.includes('test') ? 'test' : acts.find((a) => a === 'on' || a === 'continue');
        return (
          <View key={x.key} style={{ gap: 4 }}>
            <View style={os.line}><T weight="600" style={{ flex: 1 }}>{t(x.name)}</T><Badge label={t(STATE[x.state])} tone={x.state === 'on' ? 'ok' : x.state === 'paused' ? 'warn' : 'plain'} /></View>
            <T size="sm">{t(...backWho(x))}</T>
            {x.message ? <T size="xs" muted>{`${x.message.template} · ${t(CRM_LANG[x.message.lang] ?? x.message.lang)} · ${x.message.tested_at ? `${t('Tested')} ${fmtDateTime(x.message.tested_at)}` : t('Not tested yet')}`}</T> : null}
            {x.state === 'off' && x.message?.tested_at && s.ready && b.can_edit && !b.can_switch ? <T size="xs" muted>{t('Ready. The administrator switches it on.')}</T> : null}
            <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('People a day')}</T><T size="sm" weight="500">{crmNum(x.daily)}</T></View>
            <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Sent in 30 days')}</T><T size="sm" weight="500">{crmNum(x.sent)}{x.waiting ? ` · ${t('in line')} ${crmNum(x.waiting)}` : ''}</T></View>
            {x.state !== 'on' || !s.ready ? null : x.next_day && (x.waiting || b.fresh) ? <T size="xs" muted>{`${t('Next messages from')} ${fmtDate(x.next_day)} · ${s.from}`}</T>
              : x.waiting && x.full ? <T size="xs" muted>{t('The most messages for 24 hours went out. The rest follow by themselves.')}</T> : null}
            {x.reasons.map((y) => <T key={y.reason} size="xs" muted>{`${t(CRM_WHY[y.reason] ?? CRM_WHY.other)}: ${crmNum(y.n)}`}</T>)}
            <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Came back within 14 days, all so far')}</T><T size="sm" weight="500">{r ? `${crmNum(r.messaged.back)} / ${crmNum(r.messaged.n)} (${crmPct(r.rate)})` : '—'}</T></View>
            {r?.rate_left_out == null ? null : <T size="xs" muted>{`${t('not messaged')}: ${crmPct(r.rate_left_out)}`}</T>}
            <T size="xs" muted={!r?.verdict} weight={r?.verdict ? '600' : undefined}>{t(!r ? 'Shown 14 days after the first messages' : r.verdict ? verdictText(r.verdict) : 'Too early to compare')}</T>
            {x.state === 'paused' && x.pause_reason ? <Note tone="warn">{t((b.can_edit ? CRM_FIX : CRM_WHY)[x.pause_reason] ?? CRM_WHY.other)}</Note> : null}
            {acts.length ? <View style={[os.row, { flexWrap: 'wrap', gap: space.sm }]}>{acts.map((a) => <Button key={a} small icon={ICON[a]} kind={a === main ? 'primary' : 'plain'} label={t(a === 'edit' && !x.message ? 'Write the message' : LABEL[a])} busy={busy === `${x.key}:${a}`} onPress={() => act(x, a)} />)}</View> : null}
          </View>
        );
      })}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); Alert.alert(t(msg)); }} />
    </Card>
  );
}
