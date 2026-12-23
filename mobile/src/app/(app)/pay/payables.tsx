// Payables calendar, native (the website's #/payables): everything owed to suppliers and contractors, grouped by
// when it falls due, with totals per group and per supplier.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { openScreen } from '@/components/Launcher';
import { Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { PAY_BUCKET, PAY_KIND, PAY_STAGE, type Payables } from '@/lib/pay-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function PayablesScreen() {
  const { t, user } = useSession();
  const r = useQuery({ queryKey: ['pay', 'payables'], queryFn: () => api<Payables>('GET', '/api/finance/payables') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const title = t('Payables Calendar');
  const p = r.data;
  return (
    <Screen>
      <TopBar title={title} icon="calendar" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={title} sub={p ? `${t('Everything owed to suppliers and contractors, by due date')} · ${fmtDate(p.today)}` : t('Everything owed to suppliers and contractors, by due date')} icon="calendar" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : (
          <>
            <Stats>
              {Object.keys(PAY_BUCKET).map((k) => <Stat key={k} value={sar(p!.buckets[k]?.amount_h ?? 0)} label={`${t(PAY_BUCKET[k])} · ${p!.buckets[k]?.count ?? 0}`} hot={k === 'OVERDUE' && !!p!.buckets[k]?.count} />)}
              <Stat value={sar(p!.total_h)} label={t('Total owed (SAR)')} />
            </Stats>
            {p!.no_terms ? <Note tone="warn">{t('{n} supplier(s) have no payment terms, so their invoices have no due date.', { n: p!.no_terms })}</Note> : null}
            {p!.unpriced ? <Note tone="warn">{t('{n} delivery(ies) have no prices yet and are not counted in the totals.', { n: p!.unpriced })}</Note> : null}
            {p!.amount_unknown ? <Note tone="warn">{t('{n} recurring bill(s) have no amount yet, so they are not counted in the totals.', { n: p!.amount_unknown })}</Note> : null}
            {p!.rows.length ? Object.keys(PAY_BUCKET).map((k) => {
              const rows = p!.rows.filter((x) => x.bucket === k);
              if (!rows.length) return null;
              return (
                <Card key={k} title={t(PAY_BUCKET[k])} right={<T weight="700" color={k === 'OVERDUE' ? color.bad : color.ink2}>SAR {sar(p!.buckets[k]?.amount_h ?? 0)}</T>}>
                  {rows.map((x, i) => {
                    const [w, tone] = PAY_STAGE[x.stage] ?? [x.stage, 'plain'];
                    return (
                      <Line key={`${x.href}-${i}`} onPress={() => openScreen(`#/${x.href}`, user?.role)} title={x.supplier_name}
                        sub={`${t(PAY_KIND[x.kind] ?? x.kind)}${x.title ? ` · ${x.title}` : ''}\n${x.ref} · ${t('Due')} ${x.due_date ? fmtDate(x.due_date) : '—'}`}
                        right={<>
                          {x.amount_h == null ? <T size="xs" muted>{t(x.kind === 'RECURRING' ? 'Amount not known yet' : 'Not priced')}</T> : <T weight="700" color={k === 'OVERDUE' ? color.bad : undefined}>{sar(x.amount_h)}</T>}
                          <Badge label={t(w)} tone={tone} />
                        </>} />
                    );
                  })}
                </Card>
              );
            }) : <Empty icon="checkmark-circle-outline" text={t('Nothing is owed right now.')} />}
            {p!.by_supplier.length ? (
              <Card title={t('By supplier')}>
                {p!.by_supplier.map((s) => (
                  <Line key={s.supplier_name} title={s.supplier_name}
                    sub={`${t('Open items')} ${s.count} · ${t('Next due')} ${s.next_due ? fmtDate(s.next_due) : '—'}${s.overdue_h ? `\n${t('Overdue')} ${sar(s.overdue_h)}` : ''}`}
                    right={<T weight="700">{sar(s.amount_h)}</T>} />
                ))}
              </Card>
            ) : null}
            <T size="xs" muted>{t('Invoices not yet in a payment request are shown with {n}% VAT added as an estimate. Due date = delivery date + the supplier’s payment terms.', { n: p!.vat_rate_bp / 100 })}</T>
          </>
        )}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
