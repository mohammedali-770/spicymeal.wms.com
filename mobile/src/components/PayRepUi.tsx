// Shared pieces of the native payment reports: the links between them, the filters, a breakdown with bars, the
// figures of two periods side by side, and a list of due periods.
import { router } from 'expo-router';
import { View } from 'react-native';
import { Choose } from '@/components/Choose';
import { Line } from '@/components/MaintRegUi';
import { os } from '@/components/OrdersUi';
import { Badge, Button, Card, Note, T } from '@/components/ui';
import { fmtDate } from '@/lib/format';
import { monthName, sar } from '@/lib/me-core';
import { change, groupName, type Figures, type Group, type PrFilters, type PrOptions, type Row } from '@/lib/payrep-core';
import { occState } from '@/lib/rc-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export function PrNav({ except }: { except: string }) {
  const { t } = useSession();
  const all: [string, string, React.ComponentProps<typeof Button>['icon']][] = [['/pay/dashboard', 'Dashboard', 'speedometer-outline'], ['/pay/reports', 'Reports', 'bar-chart-outline'], ['/pay/calendar', 'Calendar', 'calendar-outline'], ['/pay/alerts', 'Alerts', 'alert-circle-outline']];
  return <View style={[os.row, { flexWrap: 'wrap' }]}>{all.filter(([h]) => h !== except).map(([h, l, i]) => <Button key={h} small kind="plain" icon={i} label={t(l)} onPress={() => router.push(h as never)} />)}</View>;
}

export function PrFilterBar({ options, value, onChange }: { options: PrOptions; value: PrFilters; onChange: (v: PrFilters) => void }) {
  const { t, lang } = useSession();
  const on = !!(value.category_id || value.cost_center_id || value.payee);
  return (
    <>
      <Choose label={t('Category')} value={value.category_id} onChange={(v) => onChange({ ...value, category_id: v })}
        options={[{ value: '', label: t('All') }, ...options.categories.map((c) => ({ value: String(c.id), label: (lang === 'ar' && c.name_ar ? c.name_ar : c.name_en) }))]} />
      <Choose label={t('Cost center')} value={value.cost_center_id} onChange={(v) => onChange({ ...value, cost_center_id: v })}
        options={[{ value: '', label: t('All') }, { value: 'none', label: t('Not allocated') }, ...options.cost_centers.map((c) => ({ value: String(c.id), label: `${c.code} · ${c.name}` }))]} />
      <Choose label={t('Paid to')} value={value.payee} onChange={(v) => onChange({ ...value, payee: v })}
        options={[{ value: '', label: t('All') }, ...options.payees.map((p) => ({ value: p.key, label: p.label ?? '' }))]} />
      {on ? <Note>{t('A filter is on: the figures below are only for what was chosen. For a cost center, only its share of each expense and payment is counted.')}</Note> : null}
    </>
  );
}

export function Change({ now, before }: { now: number; before: number }) {
  const c = change(now, before, sar);
  return c ? <T size="xs" weight="600" color={c.up ? color.bad : color.ok}>{c.text}</T> : <T size="xs" muted>—</T>;
}

// one breakdown: the expense with a bar, what was paid and what is still to pay (or the period before, to compare)
export function GroupCard({ title, rows, dim, compare, before }: { title: string; rows: Group[]; dim: string; compare?: boolean; before?: string }) {
  const { t, lang } = useSession();
  if (!rows.length) return <Card title={t(title)}><T size="sm" muted>{t('Nothing in this period.')}</T></Card>;
  const max = Math.max(...rows.map((r) => Math.max(r.expense_h, r.b_expense_h ?? 0)), 1);
  const tot = (k: keyof Group) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  return (
    <Card title={t(title)} bodyStyle={{ gap: space.md }}>
      {rows.map((r) => (
        <View key={r.key} style={{ gap: 4 }}>
          <View style={os.row}><T weight="600" style={{ flex: 1 }}>{groupName(dim, r, t, lang, (m) => monthName(m, lang), fmtDate)}</T><T weight="700">{sar(r.expense_h)}</T></View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: color.line, overflow: 'hidden' }}><View style={{ width: `${Math.max(2, Math.round((r.expense_h * 100) / max))}%`, height: 6, backgroundColor: color.accent }} /></View>
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            {compare ? <><T size="xs" muted>{`${t(before ?? 'Before')}: ${sar(r.b_expense_h ?? 0)}`}</T><Change now={r.expense_h} before={r.b_expense_h ?? 0} /></> : null}
            <T size="xs" muted>{`${t('Paid')}: ${sar(r.paid_h)}`}</T>
            {compare ? null : <T size="xs" muted>{`${t('Still to pay')}: ${sar(r.outstanding_h)}`}</T>}
          </View>
        </View>
      ))}
      <View style={[os.row, { borderTopWidth: 1, borderTopColor: color.line, paddingTop: space.sm }]}>
        <T weight="700" style={{ flex: 1 }}>{t('Total')}</T><T weight="700">{sar(tot('expense_h'))}</T>
      </View>
      <View style={[os.row, { flexWrap: 'wrap' }]}>
        {compare ? <><T size="xs" muted>{`${t(before ?? 'Before')}: ${sar(tot('b_expense_h'))}`}</T><Change now={tot('expense_h')} before={tot('b_expense_h')} /></> : null}
        <T size="xs" muted>{`${t('Paid')}: ${sar(tot('paid_h'))}`}</T>
        {compare ? null : <T size="xs" muted>{`${t('Still to pay')}: ${sar(tot('outstanding_h'))}`}</T>}
      </View>
    </Card>
  );
}

// figures of this period next to the one before, with the change
export function FiguresCard({ rows, a, b, labels, title }: { rows: [string, string][]; a: Figures; b: Figures; labels: [string, string]; title?: string }) {
  const { t } = useSession();
  return (
    <Card title={title} bodyStyle={{ gap: space.sm }}>
      <View style={os.row}><View style={{ flex: 1 }} /><T size="xs" muted style={{ width: 96, textAlign: 'right' }}>{labels[0]}</T><T size="xs" muted style={{ width: 96, textAlign: 'right' }}>{labels[1]}</T></View>
      {rows.map(([l, k]) => {
        const now = Number((a as unknown as Record<string, number>)[k]), was = Number((b as unknown as Record<string, number>)[k]);
        return (
          <View key={k} style={{ gap: 2 }}>
            <View style={os.row}><T size="sm" style={{ flex: 1 }}>{t(l)}</T><T size="sm" weight="700" style={{ width: 96, textAlign: 'right' }}>{sar(now)}</T><T size="sm" muted style={{ width: 96, textAlign: 'right' }}>{sar(was)}</T></View>
            <View style={{ alignItems: 'flex-end' }}><Change now={now} before={was} /></View>
          </View>
        );
      })}
    </Card>
  );
}

// due periods, tapping one opens it
export function OccList({ rows, k = 'amount_h', empty }: { rows: Row[]; k?: 'amount_h' | 'still_h'; empty: string }) {
  const { t } = useSession();
  if (!rows.length) return <T size="sm" muted>{t(empty)}</T>;
  return (
    <>
      {rows.map((o) => {
        const [w, tone] = occState(o);
        return (
          <Line key={`${o.id}-${o.due_date}`} onPress={() => router.push({ pathname: '/pay/due/[id]', params: { id: String(o.id) } })} title={o.name}
            sub={[`${o.code} · ${t('Due')} ${fmtDate(o.due_date)}${o.days_overdue ? ` · ${t('{n} day(s) late', { n: o.days_overdue })}` : ''}`, o.payee].filter(Boolean).join('\n')}
            right={<>
              <T weight="700" color={o.overdue ? color.bad : undefined}>{sar(Number(o[k] ?? 0))}</T>
              {o.estimated ? <T size="xs" muted>{t('estimate')}</T> : null}
              <Badge label={t(w)} tone={tone} />
            </>} />
        );
      })}
    </>
  );
}
