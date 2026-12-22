// Record or edit an offer for the offer check: its name, days, code, branches (none = every branch) and notes.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { offerBranches, type MkOffer } from '@/lib/mkt-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function OfferForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['mkt', 'offers'], queryFn: () => api<{ offers: MkOffer[]; branches: { lw_id: string; name_en: string | null }[] }>('GET', '/api/marketing/offers') });
  const x = id ? r.data?.offers.find((o) => String(o.id) === id) : undefined;
  const [f, setF] = useState({ name: '', start_day: '', end_day: '', code: '', notes: '' });
  const [br, setBr] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('The offer is not saved.'));
  useEffect(() => {
    if (x) { setF({ name: x.name, start_day: x.start_day, end_day: x.end_day, code: x.code ?? '', notes: x.notes ?? '' }); setBr(offerBranches(x)); }
  }, [x?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof typeof f) => (v: string) => { setF((o) => ({ ...o, [k]: v })); setDirty(true); };
  const ok = f.name.trim() && f.start_day && f.end_day && f.end_day >= f.start_day;
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const o = await api<MkOffer>(x ? 'PUT' : 'POST', x ? `/api/marketing/offers/${x.id}` : '/api/marketing/offers', { ...f, lw_branches: br });
      await qc.invalidateQueries({ queryKey: ['mkt'] });
      release();
      router.dismissTo({ pathname: '/mkt', params: { tab: 'offers', offer: String(o.id) } });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const title = t(x ? 'Edit offer' : 'Record an offer');
  return (
    <Screen>
      <TopBar title={title} icon="pricetags-outline" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        <PageHead title={title} icon="pricetags-outline" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : <>
          <Card bodyStyle={{ gap: space.sm }}>
            <Field label={t('Offer name')} value={f.name} onChangeText={set('name')} maxLength={120} />
            <View style={{ gap: 4 }}>
              <T size="sm" weight="500" color={color.ink2}>{`${t('First day')}${f.start_day ? ` · ${fmtDate(f.start_day)}` : ''}`}</T>
              <DateTimeField mode="date" value={f.start_day} onChange={set('start_day')} label={t('First day')} />
            </View>
            <View style={{ gap: 4 }}>
              <T size="sm" weight="500" color={color.ink2}>{`${t('Last day')}${f.end_day ? ` · ${fmtDate(f.end_day)}` : ''}`}</T>
              <DateTimeField mode="date" value={f.end_day} min={f.start_day || undefined} onChange={set('end_day')} label={t('Last day')} />
            </View>
            <Field label={t('Code (if any)')} value={f.code} onChangeText={set('code')} maxLength={40} autoCapitalize="characters" />
          </Card>
          <Card title={t('Branches (none ticked = every branch)')} bodyStyle={{ gap: 4 }}>
            {r.data.branches.map((b) => (
              <Toggle key={b.lw_id} on={br.includes(b.lw_id)} label={b.name_en || b.lw_id}
                onChange={() => { setBr((o) => (o.includes(b.lw_id) ? o.filter((z) => z !== b.lw_id) : [...o, b.lw_id])); setDirty(true); }} />
            ))}
          </Card>
          <Card bodyStyle={{ gap: space.sm }}>
            <Field label={t('Notes (what the offer was, where it was announced)')} value={f.notes} onChangeText={set('notes')} multiline numberOfLines={3} />
            {err ? <Note tone="bad">{t(err)}</Note> : null}
            <Button label={t('Save')} icon="checkmark" busy={busy} disabled={!ok} onPress={() => { void save(); }} />
          </Card>
        </>}
      </ScrollView>
    </Screen>
  );
}
