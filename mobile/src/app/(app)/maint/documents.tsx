// Licenses & Documents, native (the website's Documents): government licenses, certificates and vehicle papers with
// their expiry. The supervisor adds, edits, records a renewal or starts a renewal job; accounts and the CFO look.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetField, type SheetSpec } from '@/components/FormSheet';
import { activeField, contractorOptions, locFields, Place, techOptions } from '@/components/MaintRegUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import type { Meta } from '@/lib/maint-core';
import { DOC_STATE, DOC_TABS, isOn, withActive, type Doc } from '@/lib/maint-reg-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function Documents() {
  const p = useLocalSearchParams<{ status?: string }>();
  const { t, user } = useSession();
  const sup = user?.role === 'MAINT_SUPERVISOR';
  const [st, setSt] = useState(p.status ?? '');
  const meta = useQuery({ queryKey: ['maint', 'meta'], queryFn: () => api<Meta & { doc_types: string[] }>('GET', '/api/maint/meta') });
  const all = useQuery({ queryKey: ['maint', 'documents'], queryFn: () => api<Doc[]>('GET', '/api/maint/documents') });
  useFocusEffect(useCallback(() => { void all.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const list = (all.data ?? []).filter((d) => !st || d.status === st);
  const count = (v: string) => (v ? (all.data ?? []).filter((d) => d.status === v).length : all.data?.length ?? 0);
  const m = meta.data;

  const edit = (d: Doc | null) => {
    if (!m) return;
    const types = [...new Set([...m.doc_types, ...(d ? [d.doc_type] : [])])];
    const v: Record<string, string> = {
      doc_type: d?.doc_type ?? m.doc_types[0] ?? '', title: d?.title ?? '', location_type: d?.location_type ?? 'BRANCH', branch_id: d?.branch_id ? String(d.branch_id) : '',
      asset_id: d?.asset_id ? String(d.asset_id) : '', reference_no: d?.reference_no ?? '', issued_on: d?.issued_on ?? '', expires_on: d?.expires_on ?? '',
      remind_days: String(d?.remind_days ?? 30), notes: d?.notes ?? '', active: d && isOn(d.active) ? '1' : '',
    };
    const fields: SheetField[] = [
      { name: 'doc_type', label: t('Type'), kind: 'choose', options: types.map((x) => ({ value: x, label: t(x) })) },
      { name: 'title', label: t('Name'), placeholder: t('e.g. Jish Baladiya license') },
      ...locFields(m, t, d),
      { name: 'reference_no', label: t('Reference / license no.') },
      { name: 'issued_on', label: t('Issued on'), kind: 'date' },
      { name: 'expires_on', label: t('Expires on'), kind: 'date', required: true },
      { name: 'remind_days', label: t('Warn … days before'), kind: 'number' },
      { name: 'notes', label: t('Notes'), kind: 'long' },
      ...activeField(t('Status'), d ? [['1', t('Active')], ['', t('Inactive (no longer needed)')]] : null),
    ];
    setSheet({
      title: d ? `${t('Edit')}: ${d.title}` : t('Add document'), ok: t('Save'), done: 'Document saved', fields: fields.map((f) => ({ ...f, value: v[f.name] ?? '' })),
      save: async (x) => { await api(d ? 'PUT' : 'POST', `/api/maint/documents${d ? `/${d.id}` : ''}`, withActive(x, !!d)); },
    });
  };
  const renew = (d: Doc) => setSheet({
    title: `${t('Renewed')}: ${d.title}`, ok: t('Save renewal'), done: 'Renewal saved', intro: `${t('Current expiry')} ${fmtDate(d.expires_on)}.`,
    fields: [
      { name: 'expires_on', label: t('New expiry date'), kind: 'date', required: true },
      { name: 'reference_no', label: t('New reference no. (optional)') },
      { name: 'issued_on', label: t('Issued on'), kind: 'date', value: user?.today },
      { name: 'note', label: t('Note') },
    ],
    save: async (x) => { await api('POST', `/api/maint/documents/${d.id}/renew`, x); },
  });
  const job = (d: Doc) => m && setSheet({
    title: `${t('Renewal job for')} ${d.title}`, ok: t('Create job'), done: 'Job created',
    fields: [
      { name: 'tech_id', label: t('Technician / staff'), kind: 'choose', options: techOptions(m, t), value: '' },
      { name: 'contractor_id', label: t('Contractor / agent'), kind: 'choose', options: contractorOptions(m, t), value: '' },
    ],
    save: async (x) => {
      const made = await api<{ id: number; number: string }>('POST', `/api/maint/documents/${d.id}/job`, x);
      setTimeout(() => router.push({ pathname: '/maint/[id]', params: { id: String(made.id) } }), 300);
    },
  });

  return (
    <Screen>
      <TopBar title={t('Licenses & Documents')} icon="document-text" onBack={() => (router.canGoBack() ? router.back() : router.replace('/maint'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={all.isRefetching} onRefresh={() => { void all.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Licenses & Documents')} sub={t('Government licenses, certificates and vehicle papers — with expiry reminders')} icon="document-text" />
        {sup ? <Button icon="add" label={t('Add document')} onPress={() => edit(null)} disabled={!m} /> : null}
        <Chips items={DOC_TABS.map(([v, l]) => [v, `${t(l)} ${count(v)}`] as [string, string])} value={st} onChange={setSt} />
        {all.isPending ? <Loading /> : all.isError ? <Failed error={all.error} retry={() => { void all.refetch(); }} /> : list.length ? list.map((d) => {
          const ds = DOC_STATE[d.status];
          return (
            <Card key={d.id} title={d.title} style={isOn(d.active) ? undefined : { opacity: 0.65 }} right={ds ? <Badge label={t(ds[0])} tone={ds[1]} /> : undefined} bodyStyle={{ gap: 6 }}>
              <T size="sm" muted>{t(d.doc_type)}{d.reference_no ? ` · ${d.reference_no}` : ''}</T>
              <T size="sm"><Place type={d.location_type} branch={d.location_name} />{d.asset_name ? ` · ${d.asset_name}${d.asset_tag ? ` (${d.asset_tag})` : ''}` : ''}</T>
              <T size="sm" weight="600" color={d.status === 'EXPIRED' ? color.bad : color.ink}>
                {t('Expires')} {fmtDate(d.expires_on)} · {d.days_left < 0 ? t('{n} days ago', { n: -d.days_left }) : t('in {n} days', { n: d.days_left })}
              </T>
              <T size="xs" muted>{t('remind {n}d before', { n: d.remind_days })}</T>
              <View style={[os.row, { flexWrap: 'wrap' }]}>
                {d.open_job_id ? <Button small kind="dark" label={d.open_job_number ?? t('Open job')} onPress={() => router.push({ pathname: '/maint/[id]', params: { id: String(d.open_job_id) } })} />
                  : sup && isOn(d.active) ? <Button small kind="plain" label={t('Start renewal job')} onPress={() => job(d)} disabled={!m} /> : null}
                {sup ? <Button small kind="plain" label={t('Renewed')} onPress={() => renew(d)} /> : null}
                {sup ? <Button small kind="plain" label={t('Edit')} onPress={() => edit(d)} disabled={!m} /> : null}
              </View>
            </Card>
          );
        }) : <Empty icon="document-text-outline" text={t('No documents.')} />}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void all.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
