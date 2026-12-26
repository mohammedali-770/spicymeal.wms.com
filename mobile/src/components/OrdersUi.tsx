// Small pieces the Orders & Delivery screens share: the order badge, an item's two names, the quantity stepper,
// an order row, the bottom action bar, empty and failed states.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, Note, SourceTag, T } from '@/components/ui';
import { fmtDate } from '@/lib/format';
import { badgeOf, stepQty, type OrderRow } from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

export function OrderBadge({ status, diffs = 0 }: { status?: string; diffs?: number }) {
  const { t } = useSession();
  const b = badgeOf(status, diffs);
  return <Badge label={t(b.phrase, b.vars)} tone={b.tone} />;
}

// The item's name in the person's language first, the other underneath (the website shows both).
export function ItemName({ name, ar, code, strong = true }: { name: string; ar?: string | null; code?: string; strong?: boolean }) {
  const { lang } = useSession();
  const first = lang === 'ar' && ar ? ar : name;
  const second = lang === 'ar' && ar ? name : ar;
  return (
    <View style={{ flex: 1, gap: 1 }}>
      <T weight={strong ? '600' : '400'} numberOfLines={2}>{first}</T>
      {second || code ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {code ? <T size="xs" muted>{code}</T> : null}
          {second ? <T size="xs" muted numberOfLines={1} style={{ flexShrink: 1 }}>{second}</T> : null}
        </View>
      ) : null}
    </View>
  );
}

// − [ 12 ] +  — whole numbers only; a wrong entry turns red.
export function Stepper({ value, onChange, label, editable = true, placeholder = '0' }: { value: string; onChange: (v: string) => void; label: string; editable?: boolean; placeholder?: string }) {
  const { t } = useSession();
  const bad = value.trim() !== '' && !/^\d+$/.test(value.trim());
  const has = !bad && Number(value) > 0;
  return (
    <View style={s.stepper}>
      <Pressable onPress={() => onChange(stepQty(value, -1))} disabled={!editable} hitSlop={6} style={({ pressed }) => [s.stepBtn, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={t('Less')}>
        <Ionicons name="remove" size={18} color={color.ink2} />
      </Pressable>
      <TextInput
        value={value} onChangeText={(v) => onChange(v.replace(/[^\d]/g, ''))} editable={editable} keyboardType="number-pad" selectTextOnFocus
        placeholder={placeholder} placeholderTextColor={color.ink4} accessibilityLabel={label}
        style={[s.qty, has && s.qtyHas, bad && s.qtyBad]}
      />
      <Pressable onPress={() => onChange(stepQty(value, 1))} disabled={!editable} hitSlop={6} style={({ pressed }) => [s.stepBtn, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={t('More')}>
        <Ionicons name="add" size={18} color={color.ink2} />
      </Pressable>
    </View>
  );
}

// One order in a list: date (or branch), source, badge, totals; tap to open.
export function OrderCard({ o, branch, right }: { o: OrderRow; branch?: boolean; right?: ReactNode }) {
  const { t } = useSession();
  return (
    <Pressable onPress={() => router.push({ pathname: '/orders/[id]', params: { id: String(o.id) } })} accessibilityRole="button"
      style={({ pressed }) => [s.card, pressed && { opacity: 0.75 }]}>
      <View style={s.cardTop}>
        <View style={{ flex: 1, gap: 2 }}>
          <T weight="700">{branch ? o.branch_name : fmtDate(o.order_date)}</T>
          <T size="sm" muted>{branch ? fmtDate(o.order_date) + (o.driver_name ? '  ·  ' + o.driver_name : '') : t('{n} item(s)', { n: o.line_count })}</T>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <SourceTag code={o.source_code} />
          <OrderBadge status={o.status} diffs={o.discrepancies} />
          {o.urgent ? <Badge tone="bad" label={t('Urgent')} /> : null}
        </View>
      </View>
      <View style={s.cardBottom}>
        <Num label={t('Requested')} v={o.requested_total} />
        <Num label={t('Accepted')} v={o.accepted_at || o.accepted_total ? o.accepted_total : null} />
        <Num label={t('Received')} v={o.status === 'RECEIVED' ? o.received_total : null} />
      </View>
      {right}
    </Pressable>
  );
}
function Num({ label, v }: { label: string; v: number | null | undefined }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <T size="xs" muted>{label}</T>
      <T weight="700" style={{ fontVariant: ['tabular-nums'] }}>{v === null || v === undefined ? '—' : String(v)}</T>
    </View>
  );
}

// The website's sticky action bar: a summary on the start side, the buttons on the end.
export function ActionBar({ children, summary }: { children: ReactNode; summary?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.bar, { paddingBottom: insets.bottom + space.sm }]}>
      {summary ? <View>{summary}</View> : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>{children}</View>
    </View>
  );
}

export function Failed({ error, retry }: { error: Error; retry: () => void }) {
  const { t } = useSession();
  return <View style={{ padding: space.lg, gap: space.md }}><Note tone="bad">{t(error.message)}</Note><Button label={t('Try again')} onPress={retry} /></View>;
}
export function Empty({ icon, text: words, action }: { icon: string; text: string; action?: ReactNode }) {
  return (
    <View style={s.empty}>
      <Ionicons name={icon as never} size={44} color={color.line3} />
      <T muted style={{ textAlign: 'center' }}>{words}</T>
      {action}
    </View>
  );
}

// A row of choice chips (filters, dates).
export function Chips<V extends string>({ items, value, onChange }: { items: [V, string][]; value: V; onChange: (v: V) => void }) {
  const { lang } = useSession();
  return (
    <View style={s.chips}>
      {items.map(([v, l]) => {
        const on = v === value;
        return (
          <Pressable key={v || 'all'} onPress={() => onChange(v)} style={[s.chip, on && s.chipOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <T size="sm" weight="600" color={on ? '#fff' : color.ink2} style={{ fontFamily: font(lang, '600') }}>{l}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export const os = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line },
  cat: { paddingTop: space.md, paddingBottom: 4 },
});

const s = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepBtn: { width: 34, height: 38, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: color.chip },
  qty: { width: 56, height: 38, borderRadius: radius.md, borderWidth: 1, borderColor: color.line2, backgroundColor: color.panel, textAlign: 'center', fontSize: text.md, fontWeight: '700', color: color.ink },
  qtyHas: { borderColor: color.accent, backgroundColor: color.goldTint },
  qtyBad: { borderColor: color.bad, backgroundColor: color.badSoft },
  card: { backgroundColor: color.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, padding: space.md, gap: space.sm },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  cardBottom: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: color.line },
  bar: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm, backgroundColor: color.panel, borderTopWidth: 1, borderTopColor: color.line },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: 50, paddingHorizontal: space.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 12, height: 32, borderRadius: 16, justifyContent: 'center', backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  chipOn: { backgroundColor: color.accent, borderColor: color.accent },
});
