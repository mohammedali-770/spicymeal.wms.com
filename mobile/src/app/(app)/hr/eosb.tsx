// End of service, native (the website's HrEosb): what would be owed if everyone left today, and the final
// settlements: the CFO approves, HR or accounts mark them paid, HR cancels a draft.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { custodyWarning } from '@/components/HrCustody';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { withPaySource } from '@/components/PaySource';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { isHrM, type Eosb, type SettlementRow } from '@/lib/hr-core';
import { hrStatus, sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HrEosb() {
  const { t, user } = useSession();
  const r = useQuery({ queryKey: ['hr', 'eosb'], queryFn: () => api<Eosb>('GET', '/api/hr/eosb') });
  const s = useQuery({ queryKey: ['hr', 'settlements'], queryFn: () => api<{ settlements: SettlementRow[] }>('GET', '/api/hr/settlements') });
  const reload = () => { void r.refetch(); void s.refetch(); };
  useFocusEffect(useCallback(reload, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const role = user?.role ?? '';
  const act = (x: SettlementRow, a: 'approve' | 'cancel') => Alert.alert(t(a === 'approve' ? 'Approve this settlement?' : 'Cancel this settlement?'), `${x.name} · SAR ${sar(x.total_h)}`, [
    { text: t('No'), style: 'cancel' },
    { text: t('Yes'), onPress: () => { setBusy(`${a}${x.id}`); api('POST', `/api/hr/settlements/${x.id}`, { action: a }).then(() => { Alert.alert(t('Saved')); reload(); }).catch((e: Error) => Alert.alert(t(e.message))).finally(() => setBusy(null)); } },
  ]);
  const paid = (x: SettlementRow) => withPaySource(t, ['BANK', 'CASH'], setSheet, (from) => ({
    title: t('Settlement paid'), ok: t('Save'), done: 'Saved', intro: custodyWarning(t, x.custody_h) || undefined,
    fields: [{ name: 'paid_date', label: t('Date paid'), kind: 'date', required: true, value: user?.today },
      { name: 'method', label: t('How'), kind: 'choose', value: 'BANK', options: [{ value: 'BANK', label: t('Bank transfer') }, { value: 'CASH', label: t('Cash') }] }, ...from],
    save: async (v) => { await api('POST', `/api/hr/settlements/${x.id}`, { ...v, action: 'paid' }); },
  }));
  return (
    <Screen>
      <TopBar title={t('End of service')} icon="briefcase" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={reload} tintColor={color.accent} />}>
        <PageHead title={t('End of service')} sub={r.data ? `${t('Owed if everyone left today')}: SAR ${sar(r.data.total_h)}` : undefined} icon="briefcase" />
        {s.isError ? <Failed error={s.error} retry={reload} /> : (
          <Card title={t('Final settlements')}>
            {s.isPending ? <Loading /> : s.data.settlements.length ? s.data.settlements.map((x) => {
              const [w, tone] = hrStatus(x.status);
              const btns = [
                x.status === 'DRAFT' && role === 'CFO' ? <Button key="a" small label={t('Approve')} busy={busy === `approve${x.id}`} disabled={!!busy} onPress={() => act(x, 'approve')} /> : null,
                x.status === 'APPROVED' && ['HR_MANAGER', 'ACCOUNTANT'].includes(role) ? <Button key="p" small label={t('Paid')} onPress={() => paid(x)} /> : null,
                x.status === 'DRAFT' && isHrM(role) ? <Button key="c" small kind="plain" label={t('Cancel')} busy={busy === `cancel${x.id}`} disabled={!!busy} onPress={() => act(x, 'cancel')} /> : null,
              ].filter(Boolean);
              return (
                <View key={x.id} style={{ gap: 6 }}>
                  <Line title={<>{x.name}  <T size="xs" muted>{x.staff_no}</T></>}
                    sub={`${t('Last day')} ${fmtDate(x.last_day)} · ${t('Gratuity')} ${sar(x.gratuity_h)} · ${t('Leave pay')} ${sar(x.leave_pay_h)} · ${t('Advances')} ${sar(x.advances_h)}`}
                    right={<><T weight="700">SAR {sar(x.total_h)}</T><Badge label={t(w)} tone={tone} /></>} />
                  {btns.length ? <View style={[os.row, { justifyContent: 'flex-end' }]}>{btns}</View> : null}
                </View>
              );
            }) : <T muted>{t('No settlements.')}</T>}
          </Card>
        )}
        {r.isError ? <Failed error={r.error} retry={reload} /> : (
          <Card title={t('What is owed to each person')}>
            {r.isPending ? <Loading /> : r.data.rows.length ? r.data.rows.map((x) => (
              <Line key={x.staff_id} onPress={() => router.push({ pathname: '/hr/person/[id]', params: { id: String(x.staff_id) } })}
                title={<>{x.name}  <T size="xs" muted>{x.staff_no}</T></>}
                sub={[x.place, x.start_date ? `${t('Since')} ${fmtDate(x.start_date)}` : '', `${x.years} ${t('years')}`].filter(Boolean).join(' · ')}
                right={<T weight="700">{sar(x.full_h)}</T>} />
            )) : <T muted>{t('Nobody has a start date and pay in their file yet.')}</T>}
          </Card>
        )}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); reload(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
