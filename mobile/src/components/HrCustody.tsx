// Cashier custody (the website's custodyCard and custodyForm in public/hr.js): the change money a cashier carries,
// given at signing and handed back on leaving. It is not sales cash and is not taken from pay. HR records it; a
// record made by mistake is cancelled with a reason and stays in the file.
import { View } from 'react-native';
import type { SheetField, SheetSpec } from '@/components/FormSheet';
import { withPaySource } from '@/components/PaySource';
import { Badge, Button, Card, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { custodyStart, type Custody } from '@/lib/hr-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

type Who = { id: number; staff_no: string; name: string };
type Translate = ReturnType<typeof useSession>['t'];

export function custodySheet(t: Translate, kind: 'GIVEN' | 'RETURNED', s: Who, held_h: number, today: string, startDate: string | null | undefined, from: SheetField[]): SheetSpec {
  const v = custodyStart(kind, held_h, today, startDate);
  const give = kind === 'GIVEN';
  return {
    title: t(give ? 'Custody given' : 'Custody returned'), ok: t('Save'), done: 'Saved', intro: `${s.staff_no} · ${s.name}`,
    fields: [
      { name: 'amount', label: t('Amount (SAR)'), kind: 'decimal', required: true, value: v.amount },
      { name: 'day', label: t(give ? 'Date given' : 'Date returned'), kind: 'date', required: true, value: v.day }, ...from,
      { name: 'note', label: t('Note (optional)'), max: 300 },
    ],
    save: async (x) => { await api('POST', `/api/hr/people/${s.id}/custody`, { ...x, kind }); },
  };
}
// Opens the form once the petty cash boxes are known.
export function openCustody(open: (s: SheetSpec) => void, t: Translate, kind: 'GIVEN' | 'RETURNED', s: Who, held_h: number, today: string, startDate?: string | null) {
  withPaySource(t, ['CASH'], open, (from) => custodySheet(t, kind, s, held_h, today, startDate, from), kind === 'RETURNED');
}
export const cancelCustodySheet = (t: Translate, recordId: number): SheetSpec => ({
  title: t('Cancel this custody record?'), ok: t('Cancel the record'), done: 'Cancelled', danger: true, intro: t('For a mistake. The record stays in the file, marked as cancelled.'),
  fields: [{ name: 'reason', label: t('Reason'), required: true, max: 300 }],
  save: async (x) => { await api('POST', `/api/hr/custody/${recordId}/cancel`, x); },
});

// On a person's file and on "Advances, letters and documents". With `edit` (HR), the buttons to record and cancel.
export function CustodyCard({ c, edit }: { c: Custody | undefined; edit?: { person: Who & { status: string }; startDate?: string | null; open: (s: SheetSpec) => void } }) {
  const { t, user } = useSession();
  if (!c || (!c.entries.length && !edit)) return null;
  const today = user?.today ?? '';
  return (
    <Card title={t('Cashier custody')}>
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <T size="sm" muted style={{ flex: 1 }}>{t('Holds now')}</T>
          <T size="lg" weight="700">{`SAR ${sar(c.held_h)}`}</T>
        </View>
        {c.entries.map((x) => (
          <View key={x.id} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: color.line, gap: 3, opacity: x.cancelled_at ? 0.6 : 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <T size="sm" weight="600" style={{ flex: 1 }}>{`${fmtDate(x.day)} · ${t(x.kind === 'GIVEN' ? 'Given' : 'Returned')}`}</T>
              {x.cancelled_at ? <Badge label={t('Cancelled')} tone="plain" /> : null}
              <T size="sm" weight="700" style={x.cancelled_at ? { textDecorationLine: 'line-through' } : undefined}>{sar(x.amount_h)}</T>
            </View>
            {x.note || x.cancel_reason ? <T size="xs">{[x.note, x.cancel_reason].filter(Boolean).join(' ')}</T> : null}
            <T size="xs" muted>{`${t('Recorded by')}: ${x.by_name}`}</T>
            {edit && !x.cancelled_at ? <Button small kind="plain" icon="close-circle-outline" label={t('Cancel')} onPress={() => edit.open(cancelCustodySheet(t, x.id))} style={{ alignSelf: 'flex-start' }} /> : null}
          </View>
        ))}
        {edit ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {c.held_h > 0 ? <Button small kind="plain" icon="return-down-back-outline" label={t('Record return')} onPress={() => openCustody(edit.open, t, 'RETURNED', edit.person, c.held_h, today)} /> : null}
          {edit.person.status === 'ACTIVE' ? <Button small icon="cash-outline" label={t('Record custody given')} onPress={() => openCustody(edit.open, t, 'GIVEN', edit.person, c.held_h, today, c.held_h ? null : edit.startDate)} /> : null}
        </View> : null}
      </View>
    </Card>
  );
}

// the warning on a settlement for someone who still holds custody
export const custodyWarning = (t: Translate, h: number | undefined) =>
  (h && h > 0 ? `${t('Still holds cashier custody of')} SAR ${sar(h)}. ${t('Take it back before paying. It is not deducted here.')}` : '');
