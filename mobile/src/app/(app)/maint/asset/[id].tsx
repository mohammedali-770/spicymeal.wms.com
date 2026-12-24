// One vehicle or piece of equipment, native (the website's AssetDetail, also opened from its QR label): its details,
// what maintenance has spent on it, the books (accounts, CFO, administrator), its jobs, schedules, documents and history.
// "Report a problem" for everyone who may; Move, Change status, Edit and Print label for the supervisor.
// Everyone below the supervisor, accounts and the administrator gets the simple AssetScan page instead.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { openScreen } from '@/components/Launcher';
import { MaintJobCard } from '@/components/MaintJobCard';
import { AssetScan } from '@/components/AssetScan';
import { assetSheet, Info, Line, Place } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { LOC_LABEL, type Meta } from '@/lib/maint-core';
import { A_STATE, BOOKS_FLAG, every, FA_STATE, fullAssetPage, isOn, shareOfCost, W_STATE, type AssetDetail as Detail } from '@/lib/maint-reg-core';
import { useSession } from '@/lib/session';
import { sar } from '@/lib/stock-core';
import { color, space } from '@/lib/theme';

type AMeta = Meta & { asset_types: { code: string; label: string }[] };

export default function AssetPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  // the supervisor, technicians, accounts, the CFO and the administrator see everything; everyone else reports a problem
  return fullAssetPage(user?.role) ? <AssetDetail id={id} /> : <AssetScan id={id} />;
}

function AssetDetail({ id }: { id: string }) {
  const { t, user } = useSession();
  const role = user?.role;
  const sup = role === 'MAINT_SUPERVISOR';
  const jobs = role !== 'ADMIN'; // the administrator sees job summaries here but cannot open a job (as on the website)
  const a = useQuery({ queryKey: ['maint', 'asset', id], queryFn: () => api<Detail>('GET', `/api/maint/assets/${id}`) });
  const meta = useQuery({ queryKey: ['maint', 'meta'], queryFn: () => api<AMeta>('GET', '/api/maint/meta'), enabled: sup });
  const drivers = useQuery({ queryKey: ['drivers'], queryFn: () => api<{ id: number; name: string }[]>('GET', '/api/drivers'), enabled: sup });
  useFocusEffect(useCallback(() => { void a.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/maint'));
  const d = a.data;
  const m = meta.data;

  const move = () => d && m && setSheet({
    title: `${t('Move')} ${d.code ?? d.name}`, ok: t('Move'), done: 'Moved',
    fields: [
      { name: 'location_type', label: t('Move to'), kind: 'choose', value: d.location_type, options: Object.entries(LOC_LABEL).map(([value, l]) => ({ value, label: t(l) })) },
      { name: 'branch_id', label: t('Branch (if moved to a branch)'), kind: 'choose', value: d.branch_id ? String(d.branch_id) : '', options: [{ value: '', label: '—' }, ...(m.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))] },
      { name: 'note', label: t('Note (optional)') },
    ],
    save: async (x) => { await api('POST', `/api/maint/assets/${d.id}/move`, x); },
  });
  const status = () => d && setSheet({
    title: `${t('Status of')} ${d.code ?? d.name}`, ok: t('Save'), done: 'Saved',
    intro: t('Jobs change the status by themselves too: starting the work sets Under repair, and closing the last open job sets Working.'),
    fields: [
      { name: 'status', label: t('Status'), kind: 'choose', value: d.status, options: Object.entries(A_STATE).map(([value, [l]]) => ({ value, label: t(l) })) },
      { name: 'note', label: t('Note (required when retiring: sold, scrapped, stolen…)'), kind: 'long' },
    ],
    save: async (x) => { await api('POST', `/api/maint/assets/${d.id}/status`, x); },
  });

  if (a.isPending) return <Screen><TopBar title={t('Vehicles & Equipment')} icon="car" onBack={back} /><Loading /></Screen>;
  if (a.isError || !d) return <Screen><TopBar title={t('Vehicles & Equipment')} icon="car" onBack={back} /><Failed error={a.error ?? new Error('Not found')} retry={() => { void a.refetch(); }} /></Screen>;
  const st = A_STATE[d.status];
  const w = d.warranty_state ? W_STATE[d.warranty_state] : null;
  const flag = d.books_flag ? BOOKS_FLAG[d.books_flag] : null;
  const costs = d.cost_h !== undefined;
  const bought = d.books_list ? d.books?.cost_h ?? 0 : 0;
  const share = shareOfCost(d.cost_h, bought);
  const placeCell = (type: string | null, place: string | null) => <Place type={type} branch={place} />;

  return (
    <Screen>
      <TopBar title={d.code ?? t('Vehicles & Equipment')} icon={d.kind === 'VEHICLE' ? 'car' : 'construct'} onBack={back} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={a.isRefetching} onRefresh={() => { void a.refetch(); }} />}>
        <PageHead title={d.name} sub={d.type_label ? t(d.type_label) : t(d.kind === 'VEHICLE' ? 'Vehicle' : 'Equipment')} icon={d.kind === 'VEHICLE' ? 'car' : 'construct'} />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          {st ? <Badge label={t(st[0])} tone={st[1]} /> : null}
          {w ? <Badge label={t(w[0])} tone={w[1]} /> : null}
        </View>
        {d.status === 'OUT_OF_ORDER' ? <Note tone="warn">{t('Out of order: reported as not working and waiting for repair.')}</Note> : null}
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          {d.can.report ? <Button small icon="construct" label={t('Report a problem')} onPress={() => router.push({ pathname: '/maint/new', params: { asset: String(d.id) } })} /> : null}
          {d.can.move ? <Button small kind="plain" label={t('Move')} onPress={move} disabled={!m} /> : null}
          {d.can.status ? <Button small kind="plain" label={t('Change status')} onPress={status} /> : null}
          {d.can.edit ? <Button small kind="plain" label={t('Edit')} disabled={!m}
            onPress={() => m && setSheet(assetSheet(m, drivers.data ?? [], d, t, () => undefined))} /> : null}
          {d.can.label ? <Button small kind="plain" icon="qr-code-outline" label={t('Print label')} onPress={() => router.push({ pathname: '/maint/labels', params: { ids: String(d.id) } })} /> : null}
        </View>

        {costs ? (
          <Stats>
            <Stat value={sar(d.cost_h)} label={t('Maintenance spent (SAR)')} hot />
            <Stat value={sar(d.work_h ?? 0)} label={t('Contractors and own work (SAR)')} />
            <Stat value={sar(d.parts_h ?? 0)} label={t('Parts from stock (SAR)')} />
            <Stat value={String(d.jobs)} label={t('Jobs')} />
          </Stats>
        ) : null}

        <Card bodyStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          <Info k={t('Asset code')}>{d.code}</Info>
          <Info k={t('Where')}>{placeCell(d.location_type, d.branch_name)}</Info>
          <Info k={t('Plate / serial')}>{d.tag}</Info>
          <Info k={t('Brand')}>{d.brand}</Info>
          <Info k={t('Model')}>{d.model}</Info>
          <Info k={t('Driver')}>{d.driver_name}</Info>
          <Info k={t('Bought on')}>{d.purchase_date ? fmtDate(d.purchase_date) : ''}</Info>
          <Info k={t('Bought from')}>{d.supplier_name}</Info>
          <Info k={t('Warranty until')}>{d.warranty_until ? fmtDate(d.warranty_until) : ''}</Info>
          <Info k={t('Notes')}>{d.notes}</Info>
        </Card>

        {d.books_list ? (
          <Card title={t('In the books (Fixed Assets)')} right={flag ? <Badge label={t(flag[0])} tone={flag[1]} /> : undefined} bodyStyle={{ gap: space.sm }}>
            {d.books_list.length ? (
              <>
                {d.books_list.map((f) => (
                  <Line key={f.id} title={`${f.code} · ${f.name}`} onPress={role === 'ADMIN' || role === 'ACCOUNTANT' || role === 'CFO' ? () => openScreen(`#/fixed-assets/${f.id}`, role) : undefined}
                    sub={`${t('Went into use')} ${fmtDate(f.acquired_date)} · ${t(FA_STATE[f.status] ?? f.status)}${isOn(f.fully_depreciated) && f.status === 'IN_USE' ? ` · ${t('Fully depreciated')}` : ''}`}
                    right={<><T weight="700">{sar(f.book_value_h)}</T><T size="xs" muted>{t('Cost SAR')} {sar(f.cost_h)} · {t('Depreciated so far')} {sar(f.accumulated_h)}</T>
                      {f.status === 'IN_USE' && !isOn(f.fully_depreciated) ? <T size="xs" muted>{t('Each month')} {sar(f.monthly_h)}</T> : null}</>} />
                ))}
                <Stats>
                  <Stat value={sar(bought)} label={t('Bought for')} />
                  <Stat value={sar(d.cost_h)} label={t('Maintenance spent')} />
                  <Stat value={sar(bought + d.cost_h)} label={t('Cost of owning it so far')} />
                  <Stat value={share == null ? '—' : `${share}%`} label={t('Maintenance as a share of the cost')} />
                </Stats>
              </>
            ) : <T muted>{t(d.status === 'RETIRED' ? 'Not in Fixed Assets.' : 'Not in Fixed Assets yet. Accounts add it under Fixed Assets and choose this record as its maintenance record.')}</T>}
            {d.books_flag === 'RETIRED_STILL_IN_BOOKS' ? <Note tone="warn">{t('Maintenance has retired this, but the books still depreciate it. Record it as sold or written off under Fixed Assets.')}</Note> : null}
            {d.books_flag === 'LEFT_BOOKS_STILL_USED' ? <Note tone="warn">{t('The books show this as sold or written off, but maintenance still has it in use.')}</Note> : null}
          </Card>
        ) : null}

        {d.by_year?.length ? (
          <Card title={t('Maintenance spent by year')} bodyStyle={{ gap: 0 }}>
            {d.by_year.map((y) => (
              <Line key={y.year} title={y.year} sub={`${t('{n} job(s)', { n: y.jobs })} · ${t('Contractors and own work')} ${sar(y.work_h)} · ${t('Parts from stock')} ${sar(y.parts_h)}`} right={<T weight="700">{sar(y.total_h)}</T>} />
            ))}
          </Card>
        ) : null}

        <T size="lg" weight="600">{t('Jobs')}</T>
        {d.jobs_list.length ? d.jobs_list.map((j) => <MaintJobCard key={j.id} j={j} showWhere={false} open={jobs} />) : <T muted>{t('No jobs yet.')}</T>}

        {d.schedules?.length ? (
          <Card title={t('Schedules')} bodyStyle={{ gap: 0 }}>
            {d.schedules.map((s, i) => { const [ph, vars] = every(s); return <Line key={i} dim={!isOn(s.active)} title={s.title} sub={t(ph, vars)} right={<T size="sm">{fmtDate(s.next_due)}</T>} />; })}
          </Card>
        ) : null}
        {d.documents?.length ? (
          <Card title={t('Licenses & Documents')} bodyStyle={{ gap: 0 }}>
            {d.documents.map((x, i) => <Line key={i} dim={!isOn(x.active)} title={x.title} sub={t(x.doc_type)} right={<T size="sm">{fmtDate(x.expires_on)}</T>} />)}
          </Card>
        ) : null}

        <Card title={t('History')} bodyStyle={{ gap: 0 }}>
          {d.history.length ? d.history.map((l, i) => (
            <Line key={i} onPress={l.job_id && jobs ? () => router.push({ pathname: '/maint/[id]', params: { id: String(l.job_id) } }) : undefined}
              title={l.kind === 'ADDED' ? <>{t('Added at')} {placeCell(l.to_location_type, l.to_place)}</>
                : l.kind === 'MOVED' ? <>{t('Moved')} {placeCell(l.from_location_type, l.from_place)} → {placeCell(l.to_location_type, l.to_place)}</>
                  : <>{l.from_status ? `${t(A_STATE[l.from_status]?.[0] ?? l.from_status)} → ` : ''}{t(A_STATE[l.to_status ?? '']?.[0] ?? l.to_status ?? '')}{l.job_number ? ` · ${l.job_number}` : ''}</>}
              sub={[fmtDate(l.at.slice(0, 10)), l.user_name, l.note].filter(Boolean).join(' · ')} />
          )) : <T muted>{t('History is kept from the day the register started.')}</T>}
        </Card>
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void a.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
