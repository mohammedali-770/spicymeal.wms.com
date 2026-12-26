// Shared by the Company Sales screens: the next day to follow up, and the form of a lead.
import { View } from 'react-native';
import type { SheetField, SheetSpec } from '@/components/FormSheet';
import { os } from '@/components/OrdersUi';
import { Badge, T } from '@/components/ui';
import { api } from '@/lib/api';
import { sarIn } from '@/lib/buy-core';
import type { Lead, LeadRow, Person } from '@/lib/companysales-core';
import { fmtDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export function NextDay({ l }: { l: Pick<LeadRow, 'next_date' | 'late' | 'due'> }) {
  const { t } = useSession();
  if (!l.next_date) return null;
  return (
    <View style={os.row}>
      <T size="sm" weight="600" color={l.late ? color.bad : color.ink}>{`${t('Follow up on')} ${fmtDate(l.next_date)}`}</T>
      {l.late ? <Badge label={t('Late')} tone="bad" /> : l.due ? <Badge label={t('Today')} tone="info" /> : null}
    </View>
  );
}
/** ymd + n days. */
export const plusDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const nextFields = (t: (p: string) => string, today: string, cur?: { next_date: string | null; next_step: string | null } | null): SheetField[] => [
  { name: 'next_date', label: t('Follow up on'), kind: 'date', required: true, min: today, value: cur?.next_date && cur.next_date >= today ? cur.next_date : plusDays(today, 1) },
  { name: 'next_step', label: t('Next step'), max: 200, value: cur?.next_step ?? '', placeholder: t('For example: call about the quote') },
];
export function leadSheet(t: (p: string) => string, l: Lead | null, owners: Person[], me: number | undefined, today: string, saved?: (x: Lead) => void): SheetSpec {
  const own = String(l?.owner_id ?? me ?? '');
  return {
    title: t(l ? 'Change this lead' : 'New lead'), ok: t('Save'), done: l ? 'Lead saved' : 'Lead added',
    fields: [
      { name: 'company', label: t('Company'), max: 120, required: true, value: l?.company ?? '' }, { name: 'contact_name', label: t('Contact person'), max: 120, value: l?.contact_name ?? '' },
      { name: 'phone', label: t('Phone'), max: 30, value: l?.phone ?? '' }, { name: 'email', label: t('Email'), max: 120, value: l?.email ?? '' },
      { name: 'wants', label: t('What they need'), kind: 'long', required: true, max: 500, value: l?.wants ?? '' },
      { name: 'value', label: t('Expected value before VAT (SAR)'), kind: 'decimal', value: l ? sarIn(l.value_h) : '' }, { name: 'source', label: t('How they reached us'), max: 120, value: l?.source ?? '' },
      { name: 'owner_id', label: t('Who follows up'), kind: 'choose', required: true, value: own, options: (l && !owners.some((o) => o.id === l.owner_id) ? [{ id: l.owner_id, name: l.owner_name }, ...owners] : owners).map((o) => ({ value: String(o.id), label: o.name })) },
      ...(l ? [] : nextFields(t, today)),
    ],
    save: async (v) => { const x = await api<Lead & { gone?: boolean }>(l ? 'PUT' : 'POST', l ? `/api/company-sales/${l.id}` : '/api/company-sales', v); if (!x.gone) saved?.(x); },
  };
}
