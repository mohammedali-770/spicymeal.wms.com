// Pieces the Locate invoice screens share: the agreed deal's form and the list of checks.
import { View } from 'react-native';
import type { SheetSpec } from '@/components/FormSheet';
import { T } from '@/components/ui';
import { api } from '@/lib/api';
import { amt } from '@/lib/books-core';
import type { Lang } from '@/lib/i18n';
import { LOC_CHECK, locWhy, monthChoices, type LocCheck, type LocDeal } from '@/lib/locate-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export function dealSheet(v: Partial<LocDeal>, thisMonth: string, t: (p: string) => string, lang: Lang): SheetSpec {
  const share = (bp: number | null | undefined) => (bp == null ? '' : String(bp / 100));
  return {
    title: t('The deal with Locate'), ok: t('Save deal'), done: 'Deal saved', intro: t('Each invoice is checked against the newest deal that had started by its month.'),
    fields: [
      { name: 'from_month', label: t('From month'), kind: 'choose', required: true, value: v.from_month ?? thisMonth, options: monthChoices(thisMonth, lang, v.from_month) },
      { name: 'sales', label: t('Sales commission (% of sales before VAT)'), kind: 'decimal', required: true, value: share(v.sales_bp) },
      { name: 'paid', label: t('Commission on orders paid in the app (%)'), kind: 'decimal', required: true, value: share(v.paid_bp) },
      { name: 'delivery_max', label: t('Most that delivery offers may cost (% of sales before VAT, optional)'), kind: 'decimal', value: share(v.delivery_max_bp) },
      { name: 'note', label: t('What was agreed (for example: we do not sign with other delivery apps)'), kind: 'long', max: 500, value: v.note ?? '' },
    ],
    save: async (x) => { await api('POST', '/api/locate/deals', x); },
  };
}

export function Checks({ list }: { list: LocCheck[] }) {
  const { t, lang } = useSession();
  return list.map((c, i) => {
    const [what, todo] = LOC_CHECK[c.code] ?? [c.code, ''], why = locWhy(c, t, lang);
    return (
      <View key={i} style={{ gap: 2, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line }}>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <T weight="600" style={{ flex: 1 }}>{t(what)}</T>
          <T weight="700" color={c.level === 'OVER' ? color.bad : undefined}>{amt(c.amount_h)}</T>
        </View>
        {why ? <T size="sm" muted>{why}</T> : null}
        {todo ? <T size="sm">{t(todo)}</T> : null}
      </View>
    );
  });
}
