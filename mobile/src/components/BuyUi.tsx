// Pieces the Purchasing screens share: the order, invoice and statement badges, the supplier field, and one line of
// goods arriving (quantity, price, and the optional expiry date, supplier batch and weight).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Choose, type ChoiceOption } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { ItemName } from '@/components/OrdersUi';
import { Badge, Field, T } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { INV_STATE, PO_STATE, ST_RESULT, type InLine, type InvState, type PoStatus } from '@/lib/buy-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export function PoBadge({ status }: { status: PoStatus }) {
  const { t } = useSession();
  const [w, tone] = PO_STATE[status] ?? [status, 'plain'];
  return <Badge label={t(w)} tone={tone} />;
}
export function InvBadge({ state }: { state: InvState }) {
  const { t } = useSession();
  const [w, tone] = INV_STATE[state] ?? [state, 'plain'];
  return <Badge label={t(w)} tone={tone} />;
}
export function StBadge({ result }: { result: string }) {
  const { t } = useSession();
  const [w, tone] = ST_RESULT[result] ?? [result, 'plain'];
  return <Badge label={t(w)} tone={tone} />;
}

const NEW = '__new';
// A supplier from the list, or a new one typed in (the website's text box with suggestions). value is the name.
export function SupplierPick({ value, onChange, suppliers }: { value: string; onChange: (name: string) => void; suppliers: { id: number; supplier_name: string }[] }) {
  const { t } = useSession();
  const known = suppliers.some((x) => x.supplier_name === value);
  const [typing, setTyping] = useState(!!value && !known);
  return (
    <View style={{ gap: space.sm }}>
      <Choose label={t('Supplier')} required value={typing ? NEW : value} placeholder={t('Select supplier')}
        onChange={(v) => { if (v === NEW) { setTyping(true); onChange(''); } else { setTyping(false); onChange(v); } }}
        options={[...suppliers.map((x) => ({ value: x.supplier_name, label: x.supplier_name })), { value: NEW, label: t('New supplier…') }]} />
      {typing ? <Field label={t('New supplier name')} value={value} onChangeText={onChange} placeholder={t('e.g. ABC Food')} autoCorrect={false} /> : null}
    </View>
  );
}

// One line of goods arriving. With `item` the item is fixed (against an order); otherwise it is chosen from `items`.
export function InLineEdit({ line, onChange, onRemove, items, item, kg, hint }: {
  line: InLine; onChange: (l: InLine) => void; onRemove?: () => void; items?: ChoiceOption[]; kg?: boolean;
  item?: { name: string; ar?: string | null; code: string }; hint?: string;
}) {
  const { t, user } = useSession();
  const [more, setMore] = useState(!!(line.expiry || line.lot || line.kg));
  const set = (k: keyof InLine) => (v: string) => onChange({ ...line, [k]: v });
  return (
    <View style={s.line}>
      <View style={[s.row, { alignItems: item ? 'center' : 'flex-end' }]}>
        {item ? <ItemName name={item.name} ar={item.ar} code={item.code} />
          : <View style={{ flex: 1 }}><Choose label={t('Item')} value={line.item} onChange={set('item')} options={items ?? []} placeholder={t('Choose an item')} /></View>}
        {onRemove ? <Pressable onPress={onRemove} hitSlop={8} style={{ paddingBottom: item ? 0 : 12 }} accessibilityRole="button" accessibilityLabel={t('Remove')}><Ionicons name="trash-outline" size={20} color={color.ink3} /></Pressable> : null}
      </View>
      {hint ? <T size="xs" muted>{hint}</T> : null}
      <View style={s.row}>
        <View style={{ flex: 1 }}><Field label={t('Quantity')} value={line.qty} keyboardType="number-pad" placeholder="0" onChangeText={(v) => set('qty')(v.replace(/[^\d]/g, ''))} /></View>
        <View style={{ flex: 1 }}><Field label={t('Unit price SAR')} value={line.price} keyboardType="decimal-pad" placeholder="0.00" onChangeText={set('price')} /></View>
      </View>
      {more ? (
        <View style={{ gap: space.sm }}>
          <View style={[s.row, { alignItems: 'center' }]}>
            <T size="sm" weight="500" color={color.ink2}>{t('Expiry date')}</T>
            <DateTimeField mode="date" label={t('Expiry date')} value={line.expiry || ''} min={user?.today} onChange={set('expiry')} />
            {line.expiry ? <Pressable onPress={() => set('expiry')('')} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('Clear')}><Ionicons name="close-circle" size={18} color={color.ink3} /></Pressable> : null}
          </View>
          <View style={s.row}>
            <View style={{ flex: 1 }}><Field label={t('Supplier batch no.')} value={line.lot} onChangeText={set('lot')} maxLength={40} autoCorrect={false} /></View>
            {kg ? <View style={{ width: 100 }}><Field label={t('Weight kg')} value={line.kg} keyboardType="decimal-pad" placeholder="kg" onChangeText={set('kg')} /></View> : null}
          </View>
        </View>
      ) : (
        <Pressable onPress={() => setMore(true)} hitSlop={6} accessibilityRole="button" style={{ alignSelf: 'flex-start' }}>
          <T size="sm" weight="600" color={color.accent}>{t(kg ? '+ Expiry date, batch no. and weight' : '+ Expiry date and batch no.')}</T>
        </Pressable>
      )}
    </View>
  );
}

// Sends goods received. When the server finds a possible duplicate (same supplier invoice or the same goods on the
// same day) nothing is saved: the person sees what was found and may save it anyway with a reason.
export function useSendReceipt(): [(path: string, body: object, done: (r: { status?: string }) => void) => Promise<void>, ReactNode] {
  const { t } = useSession();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const send = async (path: string, body: object, done: (r: { status?: string }) => void) => {
    try { done(await api<{ status?: string }>('POST', path, body)); } catch (e) {
      const d = e instanceof ApiError ? e.data as { duplicate?: boolean; duplicates?: { what: string; detail: string }[] } : {};
      if (!d.duplicate) throw e;
      setSheet({
        title: t('Possible duplicate'), ok: t('Save anyway'), danger: true, done: '',
        intro: [t((e as Error).message), ...(d.duplicates ?? []).map((x) => `• ${x.what} — ${x.detail}`), t('Nothing was saved. Save it only if this really is another delivery.')].join('\n'),
        fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }],
        save: async (v) => { done(await api<{ status?: string }>('POST', path, { ...body, override_reason: v.reason })); },
      });
    }
  };
  return [send, <FormSheet key="dup" spec={sheet} onClose={() => setSheet(null)} onDone={() => setSheet(null)} />];
}

const s = StyleSheet.create({
  line: { gap: space.sm, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
  row: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' },
});
