// Warehouse or factory "Branch Returns" (the website's #/returns): goods a branch sends back, with photos. The manager
// confirms what arrived (it goes back into stock as a "Branch return" adjustment) or refuses the return with a reason.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { ReturnCard } from '@/components/ReturnsUi';
import { Button, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { readArrived, type BranchReturn } from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function BranchReturns() {
  const { t } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['branch-returns'], queryFn: () => api<BranchReturn[]>('GET', '/api/branch-stock/returns') });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ['branch-returns'] }); await qc.invalidateQueries({ queryKey: ['manager-home'] }); };
  const waiting = (q.data ?? []).filter((r) => r.status === 'SENT');
  const done = (q.data ?? []).filter((r) => r.status !== 'SENT');

  const arrived = (r: BranchReturn) => setSheet({
    title: `${t('Return from {name}', { name: r.branch_name })}`, ok: t('Confirm'), intro: t('Enter what arrived. It goes back into stock.'),
    fields: [
      ...r.lines.map((l) => ({ name: 'q' + l.item_id, label: `${l.item_code} ${l.item_name} · ${t('Sent')} ${l.quantity}`, kind: 'number' as const, value: String(l.quantity) })),
      { name: 'note', label: t('Note (optional)'), placeholder: t('e.g. One bag missing'), max: 300 },
    ],
    save: async (v) => {
      const a = readArrived(r.lines, v);
      if (a.bad) throw new Error(t('Whole numbers only'));
      const res = await api<{ units: number }>('POST', `/api/branch-stock/returns/${r.id}`, { action: 'receive', received: a.received, note: v.note?.trim() ?? '' });
      await refresh();
      return res.units ? undefined : t('Return received — nothing arrived');
    },
    done: 'Return received',
  });
  const refuse = (r: BranchReturn) => setSheet({
    title: t('Refuse this return?'), ok: t('Refuse'), danger: true, intro: t('Nothing goes back into stock. The branch sees the reason.'),
    fields: [{ name: 'note', label: t('Reason'), kind: 'long', required: true, max: 300 }],
    save: async (v) => { await api('POST', `/api/branch-stock/returns/${r.id}`, { action: 'refuse', note: v.note.trim() }); await refresh(); },
    done: 'Return refused',
  });

  return (
    <Screen>
      <TopBar title={t('Branch Returns')} icon="file-tray" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : (
        <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
          <T muted>{t('Goods branches send back to you. Confirm what arrives: it goes back into stock.')}</T>
          {waiting.length ? <T size="md" weight="700">{t('On the way to you')}</T> : null}
          {waiting.map((r) => (
            <ReturnCard key={r.id} r={r} branch>
              <View style={os.row}>
                <Button small kind="plain" label={t('Refuse')} style={{ flex: 1 }} onPress={() => refuse(r)} />
                <Button small label={t('Arrived')} style={{ flex: 1 }} onPress={() => arrived(r)} />
              </View>
            </ReturnCard>
          ))}
          {!waiting.length ? <Empty icon="file-tray-outline" text={t('No return is on its way to you.')} /> : null}
          <T size="md" weight="700">{t('Returns')}</T>
          {done.map((r) => <ReturnCard key={r.id} r={r} branch />)}
          {!done.length ? <T muted>{t('No returns yet.')}</T> : null}
        </ScrollView>
      )}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg, warning) => { setSheet(null); Alert.alert(warning ?? t(msg)); }} />
    </Screen>
  );
}
