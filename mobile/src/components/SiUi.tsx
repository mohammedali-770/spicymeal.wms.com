// Sales Intelligence building blocks: figure tiles with their change, a column chart (with the comparison as dots),
// a heat table, and a list that shows a wide table as one small card per row (the full table goes out as CSV).
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ShareCsv } from '@/components/BooksUi';
import { Card, T } from '@/components/ui';
import { useSession } from '@/lib/session';
import { delta, heat, scale, siCsv, fileStem, type CsvCol, type SiRow } from '@/lib/si-core';
import { color, radius, shadow, space } from '@/lib/theme';

export const SERIES = [color.accent, color.teal, color.gold, color.violet, color.info];

export function Delta({ cur, prev, pp, invert, vs }: { cur: number | null | undefined; prev: number | null | undefined; pp?: boolean; invert?: boolean; vs?: string }) {
  const { t } = useSession();
  const d = delta(cur, prev, { pp, invert });
  if (!d) return null;
  return <T size="xs" weight="600" color={d.tone === 'ok' ? color.ok : d.tone === 'bad' ? color.bad : color.ink3}>{`${d.text}${vs ? ` ${t('vs')} ${vs}` : ''}`}</T>;
}

export interface TileSpec { label: string; value: string; sub?: ReactNode; hot?: boolean; def?: string }
export function Tiles({ items }: { items: TileSpec[] }) {
  const { t } = useSession();
  return (
    <View style={s.grid}>
      {items.map((x) => (
        <View key={x.label} style={[s.tile, x.hot && s.hot]} accessible accessibilityLabel={`${t(x.label)}: ${x.value}`}>
          <T size="lg" weight="700" color={x.hot ? '#fff' : color.ink} numberOfLines={1}>{x.value}</T>
          <T size="xs" weight="500" color={x.hot ? 'rgba(255,255,255,0.9)' : color.ink2} numberOfLines={2}>{t(x.label)}</T>
          {typeof x.sub === 'string' ? <T size="xs" muted>{x.sub}</T> : x.sub ?? null}
          {x.def ? <T size="xs" color={x.hot ? '#fff' : color.ink4}>{t(x.def)}</T> : null}
        </View>
      ))}
    </View>
  );
}

export function SiCard({ title, sub, right, children }: { title: string; sub?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <Card title={title} right={right} bodyStyle={{ gap: space.sm }}>
      {sub ? <T size="xs" muted>{sub}</T> : null}
      {children}
    </Card>
  );
}

/** Columns per bucket; several series side by side; the comparison period as dots matched by position. Tap a column for its figures. */
export function Columns({ cats, bars, line, fmt, onOpen }: {
  cats: { short: string; full: string }[]; bars: { name: string; values: (number | null)[] }[]; line?: { name: string; values: (number | null)[] };
  fmt: (v: number | null) => string; onOpen?: (i: number) => void;
}) {
  const { t } = useSession();
  const [sel, setSel] = useState<number | null>(null);
  const catKey = cats.map((c) => c.full).join('|');
  useEffect(() => { setSel(null); }, [catKey]); // a new period: the old column may not exist any more
  if (!cats.length) return <T muted>{t('No data for this period.')}</T>;
  const all = scale([...bars.map((b) => b.values), ...(line ? [line.values] : [])]);
  const h = all.slice(0, bars.length), lh = line ? all[bars.length] : null;
  const wide = cats.length > 16;
  const colW = Math.max(14, bars.length * 8 + 6);
  const every = Math.ceil(cats.length / (wide ? cats.length : 16));
  const chart = (
    <View style={[s.chart, wide && { width: cats.length * (colW + 3) }]}>
      {cats.map((c, i) => (
        <Pressable key={`${c.full}${i}`} onPress={() => setSel(sel === i ? null : i)} style={[s.col, wide ? { width: colW } : { flex: 1 }, sel === i && s.colOn]}
          accessibilityRole="button" accessibilityLabel={c.full}>
          <View style={s.plot}>
            {bars.map((b, bi) => <View key={b.name} style={[s.bar, { backgroundColor: SERIES[bi % SERIES.length], height: `${Math.max((h[bi][i] ?? 0) * 100, b.values[i] ? 2 : 0)}%` }]} />)}
            {lh && lh[i] != null ? <View style={[s.dot, { bottom: `${(lh[i] ?? 0) * 100}%` }]} /> : null}
          </View>
          <T size="xs" muted numberOfLines={1}>{i % every === 0 ? c.short : ' '}</T>
        </Pressable>
      ))}
    </View>
  );
  return (
    <View style={{ gap: space.xs }}>
      {wide ? <ScrollView horizontal showsHorizontalScrollIndicator={false}>{chart}</ScrollView> : chart}
      <View style={s.legend}>
        {bars.map((b, bi) => <View key={b.name} style={s.key}><View style={[s.sw, { backgroundColor: SERIES[bi % SERIES.length] }]} /><T size="xs">{t(b.name)}</T></View>)}
        {line ? <View style={s.key}><View style={[s.sw, s.swDot]} /><T size="xs">{t(line.name)}</T></View> : null}
      </View>
      {sel != null && sel < cats.length ? (
        <View style={s.tip}>
          <T size="sm" weight="700">{cats[sel].full}</T>
          {bars.map((b) => <T key={b.name} size="sm">{`${t(b.name)}: ${fmt(b.values[sel])}`}</T>)}
          {line ? <T size="sm" muted>{`${t(line.name)}: ${fmt(line.values[sel])}`}</T> : null}
          {onOpen ? <Pressable onPress={() => onOpen(sel)} accessibilityRole="link"><T size="sm" weight="600" color={color.accent}>{t('Open the orders')}</T></Pressable> : null}
        </View>
      ) : <T size="xs" muted>{t('Tap a column to see its figures.')}</T>}
    </View>
  );
}

/** A heat table: rows × columns, a cell's colour follows its value against the largest one. Scrolls sideways. */
export function Heat({ rows, cols, vals, fmt, max, head }: { rows: string[]; cols: string[]; vals: (number | null)[][]; fmt: (v: number) => string; max?: number; head?: string }) {
  const a = heat(vals, max);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View>
        <View style={s.hRow}>
          <View style={s.hHead}><T size="xs" weight="600" color={color.ink3}>{head ?? ''}</T></View>
          {cols.map((c, i) => <View key={`${c}${i}`} style={s.hCell}><T size="xs" weight="600" color={color.ink3} numberOfLines={1}>{c}</T></View>)}
        </View>
        {rows.map((r, ri) => (
          <View key={`${r}${ri}`} style={s.hRow}>
            <View style={s.hHead}><T size="xs" weight="600" numberOfLines={2}>{r}</T></View>
            {cols.map((_, ci) => {
              const v = vals[ri]?.[ci] ?? null, k = a[ri]?.[ci] ?? null;
              return (
                <View key={ci} style={[s.hCell, k != null && { backgroundColor: `rgba(200,16,46,${(0.06 + k * 0.6).toFixed(3)})` }]}>
                  <T size="xs" color={k != null && k > 0.6 ? '#fff' : v == null ? color.ink4 : color.ink}>{v == null ? '—' : fmt(v)}</T>
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

/** A wide table on a phone: one line per row with its main figure, the other figures in small print under it. */
export function RowList<R extends SiRow>({ rows, title, main, figures, onOpen, canOpen, empty, limit = 30 }: {
  rows: R[]; title: (r: R) => string; main?: (r: R) => string; figures: (r: R) => [string, string][]; onOpen?: (r: R) => void; canOpen?: (r: R) => boolean; empty?: string; limit?: number;
}) {
  const { t } = useSession();
  const [all, setAll] = useState(false);
  if (!rows.length) return <T muted>{t(empty ?? 'No data for this period.')}</T>;
  const shown = all ? rows : rows.slice(0, limit);
  return (
    <View>
      {shown.map((r, i) => {
        const opens = !!onOpen && (!canOpen || canOpen(r));
        const body = <>
          <View style={s.rTop}><T weight="600" style={{ flex: 1 }} numberOfLines={2}>{title(r)}</T>{main ? <T weight="700">{main(r)}</T> : null}{opens ? <T color={color.ink4}>›</T> : null}</View>
          <T size="xs" muted>{figures(r).filter(([, v]) => v !== '').map(([k, v]) => (k ? `${t(k)} ${v}` : v)).join(' · ')}</T>
        </>;
        return opens ? <Pressable key={i} onPress={() => onOpen?.(r)} style={({ pressed }) => [s.rLine, pressed && { opacity: 0.7 }]} accessibilityRole="button">{body}</Pressable>
          : <View key={i} style={s.rLine}>{body}</View>;
      })}
      {rows.length > limit && !all ? <Pressable onPress={() => setAll(true)} style={s.more} accessibilityRole="button"><T size="sm" weight="600" color={color.accent}>{t('Show all {n}', { n: rows.length })}</T></Pressable> : null}
    </View>
  );
}

/** The table's CSV, named after the table and the period. */
export function SiCsv({ name, period, cols, rows }: { name: string; period?: { from: string; to: string } | null; cols: CsvCol[]; rows: SiRow[] }) {
  const { t } = useSession();
  return <ShareCsv name={fileStem(name, period)} make={() => siCsv(cols, rows, t)} />;
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexGrow: 1, flexBasis: '45%', minHeight: 84, backgroundColor: '#fff', borderRadius: radius.lg, padding: space.md, gap: 2, borderWidth: 1, borderColor: color.line, ...shadow.card },
  hot: { backgroundColor: color.accent, borderColor: color.accent },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 150, gap: 3 },
  col: { alignItems: 'center', height: '100%', gap: 2, borderRadius: 4 },
  colOn: { backgroundColor: color.sunk },
  plot: { flex: 1, width: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 1 },
  bar: { flex: 1, maxWidth: 14, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  dot: { position: 'absolute', alignSelf: 'center', width: 6, height: 6, marginBottom: -3, borderRadius: 3, backgroundColor: color.ink, borderWidth: 1, borderColor: '#fff' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  key: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sw: { width: 10, height: 10, borderRadius: 2 },
  swDot: { borderRadius: 5, backgroundColor: color.ink },
  tip: { backgroundColor: color.sunk, borderRadius: radius.md, padding: space.sm, gap: 2 },
  hRow: { flexDirection: 'row' },
  hHead: { width: 96, paddingVertical: 6, paddingRight: 6, justifyContent: 'center' },
  hCell: { width: 52, paddingVertical: 6, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: '#fff' },
  rLine: { paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line, gap: 2 },
  rTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  more: { paddingVertical: space.sm, alignItems: 'center' },
});
