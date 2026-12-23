// One GR task (the website's #/gr/tasks/:id): what, for whom, the due date, the government transaction number,
// its fees and history. The GR officer edits it, marks it waiting for the government, records a fee, marks it done
// (a licence then gets its new expiry date) or cancels it.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { feeSheet, GrFeeBadge, GrTaskBadge, taskSheet } from '@/components/GrUi';
import { Failed, os } from '@/components/OrdersUi';
import { KV } from '@/components/StaffUi';
import { Button, Card, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { grCan, type GrMeta, type GrTaskFull } from '@/lib/gr-core';
import { sarText } from '@/lib/office-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function GovTask() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, user } = useSession();
  const qc = useQueryClient();
  const c = grCan(user?.role);
  const q = useQuery({ queryKey: ['gr', 'task', id], queryFn: () => api<GrTaskFull>('GET', '/api/gr/tasks/' + id) });
  const m = useQuery({ queryKey: ['gr', 'meta'], queryFn: () => api<GrMeta>('GET', '/api/gr/meta'), enabled: c.gro });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const x = q.data;
  const open = !!x && (x.status === 'OPEN' || x.status === 'WAITING');
  const can = c.gro && open && !!m.data;
  const today = user?.today ?? '';
  const done = () => { void qc.invalidateQueries({ queryKey: ['gr'] }); };
  const wait = async () => {
    if (!x) return;
    setBusy(true);
    try { await api('PUT', `/api/gr/tasks/${x.id}`, { status: x.status === 'WAITING' ? 'OPEN' : 'WAITING' }); done(); }
    catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const finish = () => x && setSheet({
    title: `${t('Done')}: ${x.title}`, ok: t('Mark done'), done: 'Task done',
    intro: x.maint_document_id ? t('Give the new expiry date and the licence is renewed in the list.') : x.staff_id ? t('HR is told, to add the new copy to the employee file.') : undefined,
    fields: [
      ...(x.maint_document_id ? [{ name: 'new_expiry', label: t('New expiry date'), kind: 'date' as const }, { name: 'new_reference', label: t('New reference no. (optional)') }] : []),
      { name: 'note', label: t('Note') },
    ],
    save: async (v) => { await api('POST', `/api/gr/tasks/${x.id}/done`, v); },
  });
  const cancel = () => x && setSheet({
    title: `${t('Cancel task')}: ${x.number}`, ok: t('Cancel task'), done: 'Task cancelled', danger: true,
    fields: [{ name: 'reason', label: t('Why'), required: true }],
    save: async (v) => { await api('POST', `/api/gr/tasks/${x.id}/cancel`, v); },
  });

  return (
    <Screen>
      <TopBar title={x?.number ?? t('GR Tasks')} icon="checkbox" onBack={() => (router.canGoBack() ? router.back() : router.replace('/gr/tasks'))} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : x ? (
        <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
          <View style={os.row}>
            <View style={{ flex: 1, gap: 2 }}>
              <T size="lg" weight="700">{x.title}</T>
              <T size="sm" muted>{t(x.kind_label)}</T>
            </View>
            <GrTaskBadge status={x.status} />
          </View>
          {can ? (
            <View style={{ gap: space.sm }}>
              <View style={os.row}>
                <Button small label={t('Done')} icon="checkmark" onPress={finish} style={{ flex: 1 }} />
                <Button small kind="plain" label={t('Record a fee')} icon="cash" onPress={() => setSheet(feeSheet(t, lang, m.data!, today, x))} style={{ flex: 1 }} />
              </View>
              <View style={os.row}>
                <Button small kind="plain" label={t(x.status === 'WAITING' ? 'Back to open' : 'Waiting for the government')} busy={busy} onPress={() => { void wait(); }} style={{ flex: 1 }} />
                <Button small kind="plain" label={t('Edit')} onPress={() => setSheet(taskSheet(t, m.data!, today, x, () => undefined))} />
              </View>
            </View>
          ) : null}
          <Card>
            <KV label={t('Due')} none="—">{<T weight="600" color={x.overdue ? color.bad : color.ink}>{fmtDate(x.due_date)}</T>}</KV>
            {x.staff_id ? (
              <KV label={t('Employee')} none="—"><Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/hr/person/[id]', params: { id: String(x.staff_id) } })}>
                <T color={color.accent}>{[x.staff_name, x.staff_no].filter(Boolean).join(' · ')}</T></Pressable></KV>
            ) : null}
            {x.branch_name ? <KV label={t('Branch')} none="—">{x.branch_name}</KV> : null}
            {x.kind === 'EXIT_REENTRY' && x.return_by ? <KV label={t('Must be back by')} none="—">{<T color={x.late_return ? color.bad : color.ink}>{fmtDate(x.return_by)}</T>}</KV> : null}
            {x.gov_ref ? <KV label={t('Government transaction no.')} none="—">{x.gov_ref}</KV> : null}
            {x.notes ? <KV label={t('Notes')} none="—">{x.notes}</KV> : null}
            <KV label={t('Started by')} none="—">{`${x.created_by_name ?? ''} · ${fmtDateTime(x.created_at)}`}</KV>
            {x.closed_at ? <KV label={t(x.status === 'DONE' ? 'Done' : 'Cancelled')} none="—">{`${x.closed_by_name ?? ''} · ${fmtDateTime(x.closed_at)}${x.close_note ? '\n' + x.close_note : ''}`}</KV> : null}
          </Card>
          <Card title={t('Fees')}>
            {x.fees.length ? x.fees.map((f) => (
              <View key={f.id} style={{ gap: 2, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line }}>
                <View style={os.row}>
                  <T weight="600" style={{ flex: 1 }}>{lang === 'ar' && f.category_ar ? f.category_ar : f.category}</T>
                  <T weight="700">{'SAR ' + sarText(f.amount_h)}</T>
                </View>
                <T size="sm">{f.description}</T>
                <View style={os.row}><T size="xs" muted style={{ flex: 1 }}>{`${f.code} · ${fmtDate(f.fee_date)}`}</T><GrFeeBadge status={f.status} /></View>
              </View>
            )) : <T muted>{t('No fees recorded for this task.')}</T>}
          </Card>
          <Card title={t('History')}>
            {x.history.map((h, i) => (
              <View key={i} style={{ gap: 2 }}>
                <T size="sm">{h.summary}</T>
                <T size="xs" muted>{`${h.by_name ?? ''} · ${fmtDateTime(h.at)}`}</T>
              </View>
            ))}
          </Card>
          {can ? <Button kind="plain" label={t('Cancel task')} icon="close-circle" onPress={cancel} /> : null}
        </ScrollView>
      ) : null}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); done(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
