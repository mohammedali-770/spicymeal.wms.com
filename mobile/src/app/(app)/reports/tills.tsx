// Tills & Licences, native (the website's #/till-watch, CFO and administrator): a daily look at the ERP's own tills, the
// e-invoices they send to ZATCA, and the licences the administrator lists with the day each one ends. Four tabs, as on the
// website: what to look at, the tills, the e-invoices, the licences. Only the administrator changes the licence list.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';
import { TW_EINV, TW_KIND, TW_STATE, TW_TABS, TW_ZATCA, twByBranch, twLicState, twLicenceBody, twTab, twTitle, type TwLicence, type TwOverview } from '@/lib/tillwatch-core';

// a row of label and figure
function Row({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{label}</T><T size="sm" weight="500" color={tone}>{value}</T></View>;
}
const num = (n: number) => Number(n || 0).toLocaleString('en-US');

export default function TillWatchScreen() {
  const p = useLocalSearchParams<{ tab?: string }>();
  const { t, lang } = useSession();
  const [tab, setTab] = useState(twTab(p.tab));
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['reports', 'till-watch'], queryFn: () => api<TwOverview>('GET', '/api/till-watch') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;

  const edit = (l: TwLicence | null) => setSheet({
    title: l ? t('Edit licence') : t('Add a licence'), ok: t('Save'), done: 'Saved',
    fields: [
      { name: 'name', label: t('Licence or subscription'), required: true, value: l?.name ?? '', max: 120 },
      { name: 'ends_on', label: t('Expires on'), kind: 'date', required: true, value: l?.ends_on ?? '' },
      { name: 'notes', label: t('Notes'), kind: 'long', value: l?.notes ?? '', max: 500 },
    ],
    save: async (v) => { await api(l ? 'PUT' : 'POST', `/api/till-watch/licences${l ? `/${l.id}` : ''}`, twLicenceBody(v)); },
  });
  const remove = (l: TwLicence) => setSheet({
    title: t('Remove this licence?'), ok: t('Remove'), danger: true, done: 'Removed', intro: `${l.name}\n${t('The ERP stops counting its days down. You can add it again later.')}`, fields: [],
    save: async () => { await api('DELETE', `/api/till-watch/licences/${l.id}`); },
  });

  return (
    <Screen>
      <TopBar title={t('Tills & Licences')} icon="hardware-chip-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Tills & Licences')} sub={t('A daily look at the tills, their e-invoices and the licences, so that what needs attention is seen before it stops a branch')} icon="hardware-chip-outline" />
        <Chips items={TW_TABS.map(([k, l]) => [k, t(l)])} value={tab} onChange={setTab} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          <Stats>
            <Stat value={num(d.counts.issues)} label={t('To look at')} hot={d.counts.urgent > 0} />
            <Stat value={num(d.counts.tills_in_use)} label={t('Tills in use')} />
            <Stat value={num(d.counts.einvoices_bad)} label={t('E-invoices that need somebody')} hot={d.counts.einvoices_bad > 0} />
            <Stat value={num(d.counts.licences_soon)} label={t('Licences expired or expiring in 30 days')} hot={d.counts.licences_soon > 0} />
          </Stats>

          {tab === 'look' ? <>
            {d.issues.length ? d.issues.map((i) => (
              <Card key={i.id} bodyStyle={{ gap: 4 }}>
                <View style={os.row}>
                  <Badge label={i.severity === 'HIGH' ? t('Urgent') : t('Warning')} tone={i.severity === 'HIGH' ? 'bad' : 'plain'} />
                  {i.branch_name ? <T size="sm" muted style={{ flex: 1 }}>{i.branch_name}</T> : null}
                </View>
                <T weight="600">{twTitle(i, lang)}</T>
                <T size="xs" muted>{`${t('Since')} ${fmtDateTime(i.first_seen)}`}</T>
              </Card>
            )) : <Empty icon="checkmark-circle-outline" text={t('Nothing to look at right now.')} />}
            <T size="xs" muted>{t('A line goes away by itself once it is no longer true. The administrator and the CFO get a notification for each new one.')}</T>
          </> : null}

          {tab === 'tills' ? <>
            {d.tills.length ? twByBranch(d.tills).map((b) => (
              <Card key={b.branch_id} title={b.branch_name}>
                {b.tills.map((x) => {
                  const st = TW_STATE[x.state];
                  return (
                    <View key={x.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4 }}>
                      <View style={os.row}>
                        <T weight="700" style={{ flex: 1 }}>{[x.letter, x.name].filter(Boolean).join(' · ')}</T>
                        {st ? <Badge label={t(st[0])} tone={st[1]} /> : null}
                      </View>
                      <Row label={t('Last seen')} value={x.last_seen_at ? fmtDateTime(x.last_seen_at) : '—'} tone={x.state === 'quiet' ? color.bad : undefined} />
                      <Row label={t('Last sale')} value={x.last_sale_at ? fmtDateTime(x.last_sale_at) : '—'} />
                      <Row label={t('ZATCA')} value={x.training ? t('No tax invoices') : t(TW_ZATCA[x.zatca_status] ?? x.zatca_status)} />
                    </View>
                  );
                })}
              </Card>
            )) : <Empty icon="hardware-chip-outline" text={t('No tills yet. The administrator adds them in Branch POS.')} />}
            <T size="xs" muted>{t('A till is “Quiet” when it sold in the last 30 days and has not reached the ERP for 3 days or more. Tills are added, linked and switched off in Branch POS.')}</T>
          </> : null}

          {tab === 'einvoices' ? <>
            {d.einvoices.rows.length ? <>
              <T size="sm" muted>{`${t('Days counted')}: ${fmtDate(d.einvoices.from)} – ${fmtDate(d.einvoices.to)}`}</T>
              {d.einvoices.rows.map((x) => (
                <Card key={x.branch_id} title={x.branch_name} right={<T weight="700">{num(x.total)}</T>} bodyStyle={{ gap: 4 }}>
                  <Row label={t('Reported to ZATCA')} value={num(x.reported)} />
                  <Row label={t('Reported with warnings')} value={num(x.warned)} />
                  <Row label={t('Waiting')} value={num(x.waiting)} />
                  <Row label={t('Waiting over 24 hours')} value={x.late ? num(x.late) : '—'} tone={x.late ? color.bad : undefined} />
                  <Row label={t('Refused')} value={x.rejected ? num(x.rejected) : '—'} tone={x.rejected ? color.bad : undefined} />
                  <Row label={t('Not sent')} value={x.failed ? num(x.failed) : '—'} tone={x.failed ? color.bad : undefined} />
                </Card>
              ))}
            </> : <Empty icon="receipt-outline" text={t('No e-invoices from the tills yet.')} />}
            <T size="xs" muted>{t('ZATCA expects each invoice within 24 hours of the sale. “Refused”, “Not sent” and “Waiting over 24 hours” count every such invoice, however old, until ZATCA accepts it or the one issued in its place.')}</T>
            {d.einvoices.stuck.length ? (
              <Card title={t('E-invoices that need somebody')}>
                {d.einvoices.stuck.map((x) => (
                  <View key={x.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4 }}>
                    <View style={os.row}>
                      <T weight="700" style={{ flex: 1 }}>{x.number || '—'}</T>
                      {TW_EINV[x.status] ? <Badge label={t(TW_EINV[x.status])} tone="bad" /> : null}
                    </View>
                    <T size="sm" muted>{[`${x.branch_name} · ${x.till}`, TW_KIND[x.kind] ? t(TW_KIND[x.kind]) : '', x.tries == null ? '' : `${t('Tries')} ${x.tries}`, fmtDateTime(x.received_at)].filter(Boolean).join(' · ')}</T>
                    {x.why ? <T size="sm">{x.why}</T> : null}
                  </View>
                ))}
                <T size="xs" muted>{t('Open Branch POS, then the ZATCA tab: press “Issue again” on a “Refused” invoice, or “Send again” on one “Not sent”. A waiting invoice is sent by the ERP itself once its till is linked to ZATCA.')}</T>
              </Card>
            ) : null}
          </> : null}

          {tab === 'licences' ? <>
            {d.can.edit ? <View style={os.row}><Button small icon="add" label={t('Add a licence')} onPress={() => edit(null)} /></View> : null}
            {d.licences.length ? d.licences.map((l) => {
              const st = twLicState(l);
              return (
                <Card key={l.id} title={l.name} bodyStyle={{ gap: 4 }} right={<Badge label={t(st.label)} tone={st.tone} />}>
                  <Row label={t('Expires')} value={`${fmtDate(l.ends_on)} · ${t(st.left[0], st.left[1] == null ? undefined : { n: st.left[1] })}`} tone={l.days_left < 0 ? color.bad : undefined} />
                  {l.notes ? <T size="sm" muted>{l.notes}</T> : null}
                  {d.can.edit ? (
                    <View style={os.row}>
                      <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => edit(l)} />
                      <Button small kind="plain" icon="trash-outline" label={t('Remove')} onPress={() => remove(l)} />
                    </View>
                  ) : null}
                </Card>
              );
            }) : <Empty icon="document-text-outline" text={t('No licences listed yet.')} />}
            <T size="xs" muted>{`${t('The ERP warns 30 days before a licence or subscription expires and again 7 days before.')} ${d.can.edit ? t('List each one the company depends on, with the day it expires.') : t('The administrator keeps this list.')}`}</T>
          </> : null}
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
