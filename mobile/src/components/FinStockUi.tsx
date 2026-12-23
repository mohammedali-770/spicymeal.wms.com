// Shared pieces of the finance stock screens: an item's price history (cost prices or transfer prices), opened in place.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { os } from '@/components/OrdersUi';
import { View } from 'react-native';
import { Button, Loading, T } from '@/components/ui';
import { api } from '@/lib/api';
import type { CostHist } from '@/lib/finstock-core';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export function PriceHistory({ path }: { path: string }) {
  const { t } = useSession();
  const h = useQuery({ queryKey: ['finstock', 'history', path], queryFn: () => api<CostHist[]>('GET', path) });
  if (h.isPending) return <Loading />;
  if (h.isError) return <T size="sm" color={color.bad}>{t(h.error.message)}</T>;
  if (!h.data.length) return <T size="sm" muted>{t('No price set yet.')}</T>;
  return (
    <View style={{ gap: space.xs, alignSelf: 'stretch', paddingTop: space.xs, borderTopWidth: 1, borderColor: color.line }}>
      {h.data.map((c) => (
        <View key={c.id} style={{ flexDirection: 'row', gap: space.sm }}>
          <T size="sm" style={{ width: 92 }}>{fmtDate(c.effective_from)}</T>
          <T size="sm" weight="700" style={{ width: 80 }}>{sar(c.unit_cost_h ?? c.price_h ?? 0)}</T>
          <T size="xs" muted style={{ flex: 1 }}>{[c.note, `${c.created_by_name} · ${fmtDate(c.created_at.slice(0, 10))}`].filter(Boolean).join(' · ')}</T>
        </View>
      ))}
    </View>
  );
}

// the links between the finance stock screens
type Icon = React.ComponentProps<typeof Button>['icon'];
export function FinStockNav({ except }: { except: string }) {
  const { t, user } = useSession();
  const fin = user?.role === 'ACCOUNTANT' || user?.role === 'CFO';
  const all: [string, string, Icon][] = [['/books/stock-summary', 'All Branches', 'grid-outline'], ['/books/stock-value', 'Stock Value', 'cube-outline'], ['/books/costs', 'Item Costs', 'pricetag-outline'], ['/books/food-cost', 'Transfer Prices & Food Cost', 'pricetags-outline']];
  return <View style={[os.row, { flexWrap: 'wrap' }]}>{all.filter(([h]) => h !== except && (fin || h === '/books/food-cost')).map(([h, l, i]) => <Button key={h} small kind="plain" icon={i} label={t(l)} onPress={() => router.push(h as never)} />)}</View>;
}
