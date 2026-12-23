// Branch POS, ZATCA (the website's #/pos?tab=zatca, administrator and CFO): the company's tax details printed on
// every invoice, each till's link to ZATCA, and the invoices the tills signed with what ZATCA answered. Sandbox or
// simulation only while the POS is a test system. Refused or unsent invoices can be sent again; the XML can be shared.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { PosTabs } from '@/components/PosOfficeUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api, API_URL, authHeaders } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { ZATCA_FIELDS, ZATCA_INV, ZATCA_UNIT, zatcaBody, zatcaForm, zatcaProblem, zatcaUnlinks, type ZatcaInvoice, type ZatcaOverview, type ZatcaSettings } from '@/lib/posoffice2-core';
import { useSession } from '@/lib/session';
import { shareText } from '@/lib/share-html';
import { color, space } from '@/lib/theme';

export default function PosZatcaScreen() {
  const { t } = useSession();
  const qc = useQueryClient();
  const p = useLocalSearchParams<{ status?: string }>();
  const status = p.status ?? '';
  const o = useQuery({ queryKey: ['posoffice', 'zatca'], queryFn: () => api<ZatcaOverview>('GET', '/api/pos/zatca') });
  const list = useQuery({ queryKey: ['posoffice', 'zatca', 'invoices', status], queryFn: () => api<ZatcaInvoice[]>('GET', `/api/pos/zatca/invoices?status=${encodeURIComponent(status)}`) });
  const [f, setF] = useState<ZatcaSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const d = o.data;
  const start = d ? zatcaForm(d.settings) : null;
  useEffect(() => { if (d && !f) setF(zatcaForm(d.settings)); }, [d, f]);
  const dirty = !!f && !!start && JSON.stringify(f) !== JSON.stringify(start);
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const fail = (e: unknown) => Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e));

  const doSave = async () => {
    if (!f) return;
    setSaving(true);
    try {
      await api('PUT', '/api/pos/zatca/settings', zatcaBody(f));
      const next = await qc.fetchQuery({ queryKey: ['posoffice', 'zatca'], queryFn: () => api<ZatcaOverview>('GET', '/api/pos/zatca'), staleTime: 0 }); // never the copy from before saving
      setF(zatcaForm(next.settings)); release(); Alert.alert(t('Saved'));
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setSaving(false); }
  };
  const save = () => {
    if (!f || !d) return;
    const bad = zatcaProblem(f);
    if (bad) { const hint = ZATCA_FIELDS.find(([k]) => k === bad.field)?.[2].hint; Alert.alert(t('Check this field'), [t(bad.phrase), hint ? t(hint) : ''].filter(Boolean).join(': ')); return; }
    if (zatcaUnlinks(d.settings, f)) {
      Alert.alert(t('Unlink every till from ZATCA?'), t('Changing the environment or the VAT number unlinks every till from ZATCA. Each till then links again with a new one-time code.'), [
        { text: t('Cancel'), style: 'cancel' }, { text: t('Save'), style: 'destructive', onPress: () => { void doSave(); } }]);
    } else void doSave();
  };
  const retry = async (x: ZatcaInvoice) => {
    setBusy(x.id);
    try { await api('POST', `/api/pos/zatca/invoices/${x.id}/retry`); await qc.invalidateQueries({ queryKey: ['posoffice', 'zatca'] }); Alert.alert(t('Sent again')); } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const xml = async (x: ZatcaInvoice) => {
    setBusy(x.id);
    try {
      let r: Response;
      try { r = await fetch(`${API_URL}/api/pos/zatca/invoices/${x.id}/xml`, { headers: authHeaders() }); } catch { throw new Error('Could not reach the server. Check the internet and try again.'); }
      if (!r.ok) throw new Error('Something went wrong');
      await shareText(await r.text(), `invoice-${x.number || x.id}.xml`, 'application/xml', 'public.xml');
    } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const counts = d?.counts ?? {};
  const filters: [string, string][] = [['', t('All')], ...Object.entries(ZATCA_INV).map(([k, [l]]): [string, string] => [k, counts[k] ? `${t(l)} (${counts[k]})` : t(l)])];

  return (
    <Screen>
      <TopBar title={t('Branch POS')} icon="cash-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={o.isRefetching || list.isRefetching} onRefresh={() => { void o.refetch(); void list.refetch(); }} tintColor={color.accent} />}>
          <PageHead title={t('ZATCA e-invoices')} sub={t('Sandbox or simulation only while the POS is a test system.')} icon="shield-checkmark-outline" />
          <PosTabs on="zatca" f={{}} />
          {o.isPending || (d && !f) ? <Loading /> : o.isError || !d || !f ? <Failed error={o.error ?? new Error(t('Not found'))} retry={() => { void o.refetch(); }} /> : <>
            {!d.complete ? <Note tone="warn">{t('Fill in the company’s tax details before linking any till to ZATCA.')}</Note> : null}
            <Card title={t('Company tax details')} bodyStyle={{ gap: space.md }}>
              <T size="xs" muted>{t('Printed on every invoice. Changing the environment or the VAT number unlinks every till from ZATCA.')}</T>
              <Choose label={t('ZATCA environment')} value={f.env} onChange={(v) => setF({ ...f, env: v })}
                options={d.envs.map((e) => ({ value: e, label: t(e === 'sandbox' ? 'Sandbox (developer portal)' : 'Simulation') }))} />
              {ZATCA_FIELDS.map(([k, label, opt]) => (
                <Field key={k} label={t(label)} required={k !== 'industry'} value={f[k as keyof ZatcaSettings]} maxLength={opt.max ?? 120}
                  keyboardType={opt.pattern ? 'number-pad' : 'default'}
                  placeholder={opt.hint ? t(opt.hint) : undefined} onChangeText={(v) => setF({ ...f, [k]: v })} />
              ))}
              <Button icon="checkmark" label={t('Save')} busy={saving} disabled={!dirty} onPress={save} />
            </Card>
            <Card title={t('Tills and ZATCA')}>
              <T size="xs" muted>{t('To link a till: on the iPad open the POS till, then ZATCA, and type the one-time code from the Fatoora portal (in the sandbox the code is 123345).')}</T>
              {!d.units.length ? <T size="sm" muted>{t('No POS tills yet.')}</T> : d.units.map((u) => {
                const [word, tone] = ZATCA_UNIT[u.status] ?? [u.status, 'plain'];
                return (
                  <View key={u.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 3 }}>
                    <View style={os.row}>
                      <T size="sm" weight="600" style={{ flex: 1 }}>{`${u.branch_name} · ${u.letter} · ${u.name}`}</T>
                      {u.training ? <Badge label={t('Training')} tone="warn" dot={false} /> : <Badge label={t(word)} tone={tone} />}
                    </View>
                    {u.training ? <T size="xs" muted>{t('No tax invoices')}</T> : u.onboarded_at ? <T size="xs" muted>{`${t('Linked on')}: ${fmtDateTime(u.onboarded_at)}`}</T> : null}
                  </View>
                );
              })}
            </Card>
          </>}
          <Card title={t('Invoices from the tills')} bodyStyle={{ gap: space.sm }}>
            <Chips<string> items={filters} value={status} onChange={(v) => router.setParams({ status: v })} />
            {list.isPending ? <Loading /> : list.isError || !list.data ? <Failed error={list.error ?? new Error(t('Not found'))} retry={() => { void list.refetch(); }} />
              : !list.data.length ? <Empty icon="document-text-outline" text={t('No invoices yet.')} /> : list.data.map((x) => {
                const [word, tone] = ZATCA_INV[x.status] ?? [x.status, 'plain'];
                const msgs = x.result?.messages ?? [];
                return (
                  <View key={x.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4 }}>
                    <View style={[os.row, { flexWrap: 'wrap' }]}>
                      <T weight="700" style={{ flex: 1 }}>{`${x.number ?? ''} #${x.icv}`}</T>
                      <Badge label={t(word)} tone={tone} />
                    </View>
                    <T size="xs" muted>{`${t(x.kind === 'CREDIT' ? 'Credit note' : 'Invoice')} · ${x.branch_name} · ${x.letter} · ${fmtDateTime(x.received_at)}`}</T>
                    {msgs.length ? <T size="xs" color={tone === 'bad' ? color.bad : color.ink2}>{msgs.join(' · ')}</T> : null}
                    <View style={[os.row, { flexWrap: 'wrap' }]}>
                      <Button small kind="plain" icon="share-outline" label={t('Share XML')} busy={busy === x.id} onPress={() => { void xml(x); }} />
                      {['REJECTED', 'FAILED'].includes(x.status) ? <Button small icon="refresh" label={t('Send again')} disabled={busy === x.id} onPress={() => { void retry(x); }} /> : null}
                    </View>
                  </View>
                );
              })}
            {list.data && list.data.length >= 200 ? <Note tone="info">{t('Showing the latest 200.')}</Note> : null}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
