// One fixed asset, native (the website's #/fixed-assets/:id): its cost, depreciation so far, book value and monthly
// charge, the details, and the depreciation month by month. Accounts change it or record it as sold or written off;
// the CFO cancels one entered by mistake.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, faSheet, ShareCsv } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Stat } from '@/components/StockUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accLabel, amt, csvOf, FA_CAT, FA_FUND, FA_LOC, FA_STATE, sarNum, type FaDetail, type FaList, type Options } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { monthName, sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function AssetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['books', 'asset', id], queryFn: () => api<FaDetail>('GET', `/api/assets/${id}`) });
  const o = useQuery({ queryKey: ['books', 'options'], queryFn: () => api<Options>('GET', '/api/gl/options') });
  const l = useQuery({ queryKey: ['books', 'assets', 'maint'], enabled: !!r.data?.can.edit, queryFn: () => api<FaList>('GET', '/api/assets') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const a = r.data;
  const cash = (o.data?.accounts ?? []).filter((x) => x.active && x.grp === 'CASH' && x.sys_key !== 'CLEARING').map((x) => ({ value: String(x.id), label: accLabel(x, lang) }));
  const info = (k: string, v: string) => <View style={{ gap: 2, alignItems: 'flex-start' }}><T size="xs" muted>{t(k)}</T><T>{v}</T></View>;
  return (
    <Screen>
      <TopBar title={a ? a.code : t('Fixed Assets')} icon="car" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books/fixed-assets'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : a ? (
          <>
            <PageHead title={`${a.code} · ${a.name}`} sub={t(FA_CAT[a.category] ?? a.category)} icon="car" />
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              <Badge label={t(FA_STATE[a.status]?.[0] ?? a.status)} tone={FA_STATE[a.status]?.[1] ?? 'plain'} />
              {a.can.edit && o.data && l.data ? <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => setSheet(faSheet(t, lang, o.data, l.data.maint_assets, a, today, () => {}))} /> : null}
              {a.can.dispose ? <Button small kind="plain" icon="exit-outline" label={t('Sold or written off')} onPress={() => setSheet({
                title: t('Sold or written off'), ok: t('Save'), done: 'Saved', intro: t('Cost and depreciation leave the books; the gain or loss is booked by itself. Depreciation stops the month before.'),
                fields: [{ name: 'date', label: t('Date'), kind: 'date', required: true, value: today }, { name: 'proceeds', label: t('Money received (SAR, before VAT)'), kind: 'decimal' },
                  { name: 'account_id', label: t('Into'), kind: 'choose', value: '', options: [{ value: '', label: '—' }, ...cash] }, { name: 'note', label: t('What happened (sold, scrapped, stolen…)'), kind: 'long', required: true }],
                save: async (v) => { await api('POST', `/api/assets/${a.id}/dispose`, v); },
              })} /> : null}
              {a.can.cancel ? <Button small kind="plain" icon="close-outline" label={t('Cancel')} onPress={() => setSheet({
                title: t('Cancel this asset?'), ok: t('Cancel asset'), danger: true, done: 'Cancelled', intro: t('Use this only for an asset entered by mistake. It leaves the books.'),
                fields: [{ name: 'reason', label: t('Reason (required)'), kind: 'long', required: true }], save: async (v) => { await api('POST', `/api/assets/${a.id}/cancel`, v); },
              })} /> : null}
              <ShareCsv name={`asset-${a.code}`} make={() => csvOf([t('Month'), t('Depreciation (SAR)'), t('Depreciated so far'), t('Book value'), t('Booked')], a.schedule.map((s) => [s.month, sarNum(s.amount_h), sarNum(s.accumulated_h), sarNum(s.book_value_h), s.booked ? t('Yes') : '']))} />
            </View>
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              {([[a.cost_h, 'Cost (SAR)'], [a.accumulated_h, 'Depreciated so far (SAR)'], [a.book_value_h, 'Book value (SAR)'], [a.monthly_h, 'Each month (SAR)']] as [number, string][]).map(([v, k]) => <View key={k} style={{ flexBasis: '45%', flexGrow: 1 }}><Stat value={amt(v)} label={t(k)} /></View>)}
            </View>
            <Card bodyStyle={{ gap: 10 }}>
              {info('Where', a.branch_name || t(FA_LOC[a.location ?? ''] ?? ''))}
              {info('Went into use on', fmtDate(a.acquired_date))}
              {info('Useful life', `${a.life_months} ${t('months')}`)}
              {info('Worth at the end', sar(a.salvage_h))}
              {info('How it was paid for', [t(FA_FUND[a.funding] ?? a.funding), a.supplier_name, a.paid_code ? accLabel({ code: a.paid_code, name_en: a.paid_en ?? '', name_ar: a.paid_ar }, lang) : ''].filter(Boolean).join(' · '))}
              {a.opening_accum_h ? info('Depreciation charged before the books started', sar(a.opening_accum_h)) : null}
              {a.invoice_no ? info('Invoice number', a.invoice_no) : null}
              {a.maint_asset_id ? <Line title={a.maint_asset_name ?? ''} sub={t('Maintenance record')} onPress={() => router.push({ pathname: '/maint/asset/[id]', params: { id: String(a.maint_asset_id) } })} /> : null}
              {a.disposed_date ? info('Left the books on', `${fmtDate(a.disposed_date)} · ${sar(a.disposal_proceeds_h || 0)}${a.disposal_note ? ` · ${a.disposal_note}` : ''}`) : null}
              {a.notes ? info('Notes', a.notes) : null}
            </Card>
            <Card title={t('Depreciation month by month')}>
              {a.schedule.length ? <>
                <AmtRow label="" values={[t('Depreciation (SAR)'), t('Book value')]} bold />
                {a.schedule.map((s) => <AmtRow key={s.month} label={monthName(s.month, lang)} sub={s.booked ? t('Booked') : undefined} values={[s.amount_h, s.book_value_h]} />)}
              </> : <T size="sm" muted>{t('Nothing to depreciate.')}</T>}
            </Card>
          </>
        ) : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
