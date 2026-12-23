// "Government Fees" (the website's #/gr/fees): Qiwa, Muqeem, Balady and other government fees paid by GR, with the
// total by type. The GR officer records a fee; accounts post it to the books (paid from a bank or cash account) or
// cancel it; the CFO, the administrator and HR only look.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { ShareCsv } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { feeSheet, GrFeeBadge, GrNav } from '@/components/GrUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange, Stat, Stats } from '@/components/StockUi';
import { Button, Card, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { feeCancelable, feeRows, GR_FEE_ST, grCan, type GrFee, type GrFees, type GrMeta } from '@/lib/gr-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

const sar = (h: number) => (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function GovFees() {
  const p = useLocalSearchParams<{ status?: string; from?: string; to?: string }>();
  const { t, lang, user } = useSession();
  const qc = useQueryClient();
  const c = grCan(user?.role);
  const [status, setStatus] = useState(p.status && GR_FEE_ST[p.status] ? p.status : '');
  const [from, setFrom] = useState(p.from ?? '');
  const [to, setTo] = useState(p.to ?? '');
  const qs = new URLSearchParams({ status, from, to }).toString();
  const q = useQuery({ queryKey: ['gr', 'fees', qs], queryFn: () => api<GrFees>('GET', '/api/gr/fees?' + qs) });
  const m = useQuery({ queryKey: ['gr', 'meta'], queryFn: () => api<GrMeta>('GET', '/api/gr/meta') });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const today = user?.today ?? '';
  const cat = (x: { category: string; category_ar: string | null }) => (lang === 'ar' && x.category_ar ? x.category_ar : x.category);

  const post = (f: GrFee) => m.data && setSheet({
    title: `${t('Post to the books')}: ${f.code}`, ok: t('Post to the books'), done: 'Posted to the books',
    intro: `SAR ${sar(f.amount_h)} · ${f.description}\n${t('The fee is booked as a government expense, paid from the account you choose.')}`,
    fields: [{ name: 'account_id', label: t('Paid from (bank or cash)'), kind: 'choose', required: true,
      options: (m.data.pay_accounts ?? []).map((a) => ({ value: String(a.id), label: `${a.code} · ${lang === 'ar' && a.name_ar ? a.name_ar : a.name_en}` })) }],
    save: async (v) => { await api('POST', `/api/gr/fees/${f.id}/post`, v); },
  });
  const cancel = (f: GrFee) => setSheet({
    title: `${t('Cancel fee')}: ${f.code}`, ok: t('Cancel fee'), done: 'Fee cancelled', danger: true,
    fields: [{ name: 'reason', label: t('Why'), required: true }],
    save: async (v) => { await api('POST', `/api/gr/fees/${f.id}/cancel`, v); },
  });
  const record = () => {
    if (!m.data) return;
    if (!m.data.categories.length) { Alert.alert(t('There is no Government expense category. The administrator can add it in Expense Categories.')); return; }
    setSheet(feeSheet(t, lang, m.data, today, null));
  };

  return (
    <Screen>
      <TopBar title={t('Government Fees')} icon="cash" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <T muted>{t('Qiwa, Muqeem, Balady and other government fees paid by GR')}</T>
        <GrNav except="fees" />
        <View style={os.row}>
          {c.gro ? <Button small label={t('Record a fee')} icon="add" onPress={record} style={{ flex: 1 }} /> : null}
          {q.data ? <ShareCsv name={`government-fees-${today}`} make={() => { const [h, ...r] = feeRows(q.data.rows); return csvOf(h as string[], r); }} /> : null}
        </View>
        <Chips items={[['', t('All')], ...Object.entries(GR_FEE_ST).map(([k, [l]]) => [k, t(l)])] as [string, string][]} value={status} onChange={setStatus} />
        <View style={[os.row, { alignItems: 'center' }]}>
          <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
          {from || to ? <Button small kind="plain" label={t('Clear')} onPress={() => { setFrom(''); setTo(''); }} /> : null}
        </View>
        {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : (
          <>
            {q.data.totals.length ? <Stats>{q.data.totals.map((x) => <Stat key={x.category} value={sar(x.amount_h)} label={cat(x)} />)}</Stats> : null}
            {q.data.rows.map((f) => (
              <Card key={f.id}>
                <View style={os.row}>
                  <T weight="700" style={{ flex: 1 }}>{cat(f)}</T>
                  <T weight="700">{'SAR ' + sar(f.amount_h)}</T>
                </View>
                <T size="sm">{f.description}</T>
                <T size="xs" muted>{[f.code, fmtDate(f.fee_date), f.branch_name, f.receipt_no].filter(Boolean).join(' · ')}</T>
                {f.task_id ? (c.tasks
                  ? <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/gr/task/[id]', params: { id: String(f.task_id) } })}><T size="sm" color={color.accent}>{f.task_number}</T></Pressable>
                  : <T size="sm">{f.task_number}</T>) : null}
                <View style={[os.row, { alignItems: 'center' }]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ alignSelf: 'flex-start' }}><GrFeeBadge status={f.status} /></View>
                    {f.status === 'POSTED' && f.account_name ? <T size="xs" muted>{lang === 'ar' && f.account_name_ar ? f.account_name_ar : f.account_name}</T> : null}
                    {f.cancel_reason ? <T size="xs" muted>{f.cancel_reason}</T> : null}
                  </View>
                  {f.status === 'RECORDED' && c.post ? <Button small label={t('Post to the books')} onPress={() => post(f)} /> : null}
                  {feeCancelable(f, user?.role) ? <Button small kind="plain" label={t('Cancel')} onPress={() => cancel(f)} /> : null}
                </View>
              </Card>
            ))}
            {!q.data.rows.length ? <Empty icon="cash-outline" text={t('No government fees here.')} /> : null}
          </>
        )}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['gr'] }); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
