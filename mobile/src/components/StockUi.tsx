// Pieces the Inventory screens share: a search box, a from–to date row, a figure tile, a small group table.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { Badge, Card, Note, T } from '@/components/ui';
import { authSource } from '@/lib/api';
import { useSession } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { REQUEST_STATE, sar, TRANSFER_STATE, qty, signed, type Group, type StockRequest, type Transfer, type Usage, type UsageLine, type UsageSales } from '@/lib/stock-core';
import { color, font, radius, space, text } from '@/lib/theme';

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const { lang } = useSession();
  return (
    <View style={s.search}>
      <Ionicons name="search" size={17} color={color.ink3} />
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={color.ink4} autoCorrect={false} accessibilityLabel={placeholder}
        style={[s.searchIn, { fontFamily: font(lang), textAlign: lang === 'ar' ? 'right' : 'left' }]} />
      {value ? <Pressable onPress={() => onChange('')} hitSlop={10}><Ionicons name="close-circle" size={17} color={color.ink3} /></Pressable> : null}
    </View>
  );
}

export function Toggle({ on, onChange, label, tone = color.accent }: { on: boolean; onChange: (v: boolean) => void; label: string; tone?: string }) {
  return (
    <Pressable onPress={() => onChange(!on)} style={[s.flag, on && { borderColor: tone, backgroundColor: color.goldTint }]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={16} color={on ? tone : color.ink3} />
      <T size="sm" weight="600" color={on ? tone : color.ink2}>{label}</T>
    </Pressable>
  );
}

export function DateRange({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const { t } = useSession();
  return (
    <View style={s.range}>
      <T size="sm" weight="500" color={color.ink2}>{t('From')}</T>
      <DateTimeField mode="date" label={t('From')} value={from} onChange={(v) => v && onChange(v, to)} />
      <T size="sm" weight="500" color={color.ink2}>{t('To')}</T>
      <DateTimeField mode="date" label={t('To')} value={to} onChange={(v) => v && onChange(from, v)} />
    </View>
  );
}

export function Stat({ value, label, hot }: { value: string; label: string; hot?: boolean }) {
  return (
    <View style={[s.stat, hot && { borderColor: color.accent, backgroundColor: color.goldTint }]}>
      <T size="lg" weight="700" color={hot ? color.accent : color.ink}>{value}</T>
      <T size="xs" muted>{label}</T>
    </View>
  );
}
export function Stats({ children }: { children: React.ReactNode }) {
  return <View style={s.stats}>{children}</View>;
}

// "By reason" / "By item" / "By branch": label, quantity, value.
export function GroupCard({ title, rows, label, empty, entries }: { title: string; rows: Group[]; label: (g: Group) => string; empty: string; entries?: boolean }) {
  const { t } = useSession();
  return (
    <Card title={title}>
      {rows.length ? rows.map((g) => (
        <View key={String(g.key)} style={s.grow}>
          <T style={{ flex: 1 }} numberOfLines={2}>{label(g)}</T>
          {entries ? <T size="sm" muted style={s.n}>{t('{n} entries', { n: g.entries ?? 0 })}</T> : null}
          <T weight="600" style={s.n}>{String(g.quantity)}</T>
          <T weight="700" style={[s.n, { minWidth: 84 }]}>{sar(g.value_h)}{g.unpriced ? ' *' : ''}</T>
        </View>
      )) : <T muted>{empty}</T>}
    </Card>
  );
}

const s = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 40, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  searchIn: { flex: 1, fontSize: text.base, color: color.ink },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 32, borderRadius: 16, borderWidth: 1, borderColor: color.line2, backgroundColor: color.panel },
  range: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: { flexGrow: 1, flexBasis: '45%', padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, backgroundColor: color.panel, gap: 2 },
  grow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line },
  n: { minWidth: 48, textAlign: 'right', fontVariant: ['tabular-nums'] },
});

// What a branch used between two counts (the website's usageTable).
// What the sales explain: how the expected figure is worked out, and how much of what was sold has no recipe yet.
function UsageSalesNote({ s }: { s: UsageSales }) {
  const { t, lang } = useSession();
  const top = s.missing.slice(0, 5).map((m) => `${(lang === 'ar' && m.name_ar) || m.name || '—'}${m.size ? ` (${m.size})` : ''}: ${qty(m.portions)}`).join(' · ');
  return (
    <View style={{ gap: 2 }}>
      <T size="xs" muted>{t('Expected from sales = portions sold between the two counts × the menu recipes. Difference = used − expected from sales.')}</T>
      {s.linked && s.orders_unread ? <T size="xs" color={color.bad}>{t('The items of {n} of {m} orders are not read from the till yet, so the expected figures are too low.', { n: qty(s.orders_unread), m: qty(s.orders ?? 0) })}</T> : null}
      {!s.linked ? <T size="xs" color={color.bad}>{t('No till is linked to this branch, so there are no sales to compare with.')}</T>
        : !s.portions ? s.orders_unread ? null : <T size="xs" muted>{t('No sales were found between the two counts.')}</T>
          : !s.without_recipe ? <T size="xs" muted>{t('{n} portions sold, all with a recipe.', { n: qty(s.portions) })}</T>
            : <>
              <T size="xs" color={color.bad}>{t('{n} of {m} portions sold have no menu recipe, so the expected figures may be too low.', { n: qty(s.without_recipe), m: qty(s.portions) })}</T>
              <T size="xs" muted>{t('Most sold without a recipe:') + ' ' + top}</T>
            </>}
    </View>
  );
}
export function UsageCard({ u, money }: { u: Usage; money?: boolean }) {
  const { t } = useSession();
  const red = (l: UsageLine) => !!u.sales?.enough && (l.gap ?? 0) >= 1; // counts are whole numbers: less than 1 is rounding; with recipes missing nothing is judged
  if (!u.ready) return <Note>{t('Usage appears after two stock counts. Count today, count again later, and the system works out what was used in between.')}</Note>;
  return (
    <Card title={`${u.branch.branch_name} · ${fmtDate(u.from ?? '')} → ${fmtDate(u.to ?? '')}`}>
      {money ? <T size="sm" muted>{t('Used SAR {a} · Waste SAR {b}', { a: sar(u.used_value_h), b: sar(u.waste_value_h) })}</T> : null}
      {money && u.over_value_h ? <T size="sm" muted={!u.lines?.some(red)} color={u.lines?.some(red) ? color.bad : undefined}>{t('Used above expected SAR {a}', { a: sar(u.over_value_h) })}</T> : null}
      {money && u.under_value_h ? <T size="sm" muted>{t('Used below expected SAR {a}', { a: sar(u.under_value_h) })}</T> : null}
      {(u.lines ?? []).map((l) => (
        <View key={l.item_code} style={{ gap: 2, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <T weight="600" style={{ flex: 1 }} numberOfLines={1}>{l.item_code + ' ' + l.item_name}</T>
            <T weight="700" color={l.used < 0 ? color.bad : color.ink}>{t('Used {n}', { n: l.used })}</T>
            {money ? <T size="sm" style={{ minWidth: 70, textAlign: 'right' }}>{l.used_value_h == null ? '—' : sar(l.used_value_h)}</T> : null}
          </View>
          <T size="xs" muted>{t('Opening {a} · received {b} · in {c} · out {d} · waste {e} · returned {f} · closing {g}', { a: l.opening, b: l.received, c: l.transfers_in || 0, d: l.transfers_out || 0, e: l.waste || 0, f: l.returned || 0, g: l.closing })}</T>
          {l.expected != null && l.gap != null ? (
            <T size="xs" color={red(l) ? color.bad : color.ink3}>{t('Expected from sales: {a}', { a: qty(l.expected) }) + ' · ' + t('Difference: {n}', { n: signed(l.gap) })
              + (money && l.gap_value_h != null ? ' · ' + t('SAR {a}', { a: signed(l.gap_value_h, sar(l.gap_value_h)) }) : '')}</T>
          ) : null}
        </View>
      ))}
      {!u.lines?.length ? <T muted>{t('No item was counted in both counts.')}</T> : null}
      <T size="xs" muted>{t('Used = opening count + received + transfers in − transfers out − waste − returned to the warehouse or factory − closing count.')
        + (u.negative ? ' ' + t('{n} item(s) show a negative figure: a count or a receipt is probably wrong.', { n: u.negative }) : '')
        + (u.not_comparable ? ' ' + t('{n} item(s) were not in the earlier count.', { n: u.not_comparable }) : '')}</T>
      {u.sales ? <UsageSalesNote s={u.sales} /> : null}
    </Card>
  );
}

// One transfer between branches, with its lines and state.
// A stock request between branches: who asked, for whom, what, and where it stands.
export function RequestCard({ r, children }: { r: StockRequest; children?: React.ReactNode }) {
  const { t } = useSession();
  const st = REQUEST_STATE[r.status] ?? [r.status, 'plain'];
  const who = r.from_name ? r.from_name + ' → ' + r.to_name : `${t('For')} ${r.to_name} · ${t('from any branch')}`;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <T weight="700" style={{ flex: 1 }}>{who}</T>
        <Badge tone={st[1]} label={t(st[0])} />
      </View>
      <T size="xs" muted>{fmtDateTime(r.created_at) + (r.note ? ' · ' + r.note : '') + (r.decide_note ? ' · ' + r.decide_note : '')}</T>
      {r.lines.map((l, k) => (
        <View key={k} style={{ flexDirection: 'row', gap: space.sm }}>
          <T size="sm" style={{ flex: 1 }}>{l.item_code + ' ' + l.item_name}</T>
          <T size="sm" weight="700">{l.approved_quantity != null && l.approved_quantity !== l.quantity ? `${l.approved_quantity} / ${l.quantity}` : String(l.quantity)}</T>
        </View>
      ))}
      {children}
    </Card>
  );
}

export function TransferCard({ x, children }: { x: Transfer; children?: React.ReactNode }) {
  const { t } = useSession();
  const st = TRANSFER_STATE[x.status] ?? [x.status, 'plain'];
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <T weight="700" style={{ flex: 1 }}>{x.from_name + ' → ' + x.to_name}</T>
        <Badge tone={st[1]} label={t(st[0])} />
      </View>
      <T size="xs" muted>{fmtDateTime(x.created_at) + (x.note ? ' · ' + x.note : '') + (x.decide_note ? ' · ' + x.decide_note : '')}</T>
      {x.lines.map((l, k) => {
        const part = l.received_quantity != null && l.received_quantity !== l.quantity;
        const rest = part ? [`${t('arrived')} ${l.received_quantity}`, l.lost_quantity == null ? t('not answered yet') : `${t('came back')} ${l.quantity - l.received_quantity! - l.lost_quantity}, ${t('lost')} ${l.lost_quantity}`].join(', ') : '';
        return (
          <View key={k} style={{ gap: 2 }}>
            <View style={{ flexDirection: 'row', gap: space.sm }}><T size="sm" style={{ flex: 1 }}>{l.item_code + ' ' + l.item_name}</T><T size="sm" weight="700">{String(l.quantity)}</T></View>
            {part ? <T size="xs" color={l.lost_quantity ? color.bad : color.ink3}>{rest}</T> : null}
          </View>
        );
      })}
      {x.settle_note ? <T size="xs" muted>{x.settle_note}</T> : null}
      {children}
    </Card>
  );
}

// Photos a branch added (waste, receiving): small thumbnails; tap one to see it larger.
export function Photos({ ids, base = '/api/photos', onRemove }: { ids: number[]; base?: string; onRemove?: (id: number) => void }) {
  const { t } = useSession();
  const [big, setBig] = useState<number | null>(null);
  if (!ids?.length) return null;
  return (
    <View style={[{ flexDirection: 'row', gap: space.sm }, { flexWrap: 'wrap' }]}>
      {ids.map((id) => (
        <Pressable key={id} onPress={() => setBig(big === id ? null : id)} accessibilityRole="imagebutton" accessibilityLabel={t('Photo')}>
          <Image source={authSource(`${base}/${id}`)} style={big === id ? { width: 240, height: 240, borderRadius: radius.md } : { width: 56, height: 56, borderRadius: radius.sm, backgroundColor: color.chip }} />
        </Pressable>
      ))}
      {onRemove && big != null && ids.includes(big) ? <Pressable onPress={() => { const id = big; setBig(null); onRemove(id); }} accessibilityRole="button" style={{ alignSelf: 'flex-end', paddingVertical: space.sm }}><T size="sm" color={color.bad}>{t('Remove photo')}</T></Pressable> : null}
    </View>
  );
}

