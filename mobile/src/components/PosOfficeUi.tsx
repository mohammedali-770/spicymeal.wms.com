// Shared pieces of the office POS screens: the row of tabs (Sales, Reports and Shifts are native; Tills, Cashiers,
// Add-ons, Discounts and ZATCA still open the website) and the period box (dates, branch, sales or training tills).
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Choose } from '@/components/Choose';
import { openScreen } from '@/components/Launcher';
import { Chips, os } from '@/components/OrdersUi';
import { DateRange, Toggle } from '@/components/StockUi';
import { Button, Card } from '@/components/ui';
import { posTabs, type PosFilter, type PosTab } from '@/lib/posoffice-core';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

const PATH: Partial<Record<PosTab, string>> = { sales: '/posoffice', report: '/posoffice/report', shifts: '/posoffice/shifts' };

export function PosTabs({ on, f }: { on: PosTab; f: Partial<PosFilter> }) {
  const { t, user } = useSession();
  const go = (k: PosTab) => {
    if (k === on) return;
    const path = PATH[k];
    // the period stays when moving between the native tabs
    if (path) router.replace({ pathname: path as never, params: { from: f.from ?? '', to: f.to ?? '', training: f.training ?? '', ...(k !== 'shifts' ? { branch_id: f.branch_id ?? '' } : {}) } });
    else openScreen(`#/pos?tab=${k}`, user?.role);
  };
  return <Chips<PosTab> items={posTabs(user?.role).map(([k, l]) => [k, t(l)])} value={on} onChange={go} />;
}

// The dates start as the period the server chose (today); "Show" puts the choice in the screen's address.
export function PosPeriod({ applied, shown, branches }: {
  applied: PosFilter; shown?: { from: string; to: string }; branches?: { id: number; branch_name: string }[];
}) {
  const { t } = useSession();
  const [f, setF] = useState<PosFilter>(applied);
  useEffect(() => { if (shown) setF((x) => ({ ...x, from: x.from || shown.from, to: x.to || shown.to })); }, [shown?.from, shown?.to]);
  return (
    <Card bodyStyle={{ gap: space.md }}>
      <DateRange from={f.from} to={f.to} onChange={(from, to) => setF({ ...f, from, to })} />
      {branches ? <Choose label={t('Branch')} value={f.branch_id} onChange={(x) => setF({ ...f, branch_id: x })} none={t('All branches')}
        options={branches.map((b) => ({ value: String(b.id), label: b.branch_name }))} /> : null}
      <Toggle on={f.training === '1'} onChange={(v) => setF({ ...f, training: v ? '1' : '' })} label={t('Training tills only')} />
      <View style={os.row}>
        <Button small icon="search" label={t('Show')} onPress={() => router.setParams({ ...f, ...(f.from > f.to && f.to ? { from: f.to, to: f.from } : {}) })} style={{ flex: 1 }} />
      </View>
    </Card>
  );
}
