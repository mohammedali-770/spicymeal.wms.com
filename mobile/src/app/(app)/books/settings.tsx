// Books Settings, native (the website's #/gl-mappings): what the automatic entries use. The financial year's first
// month, which bank or cash account each "Paid from" is, which account each expense category books to and which branch
// each cost center belongs to. Each choice is saved at once and applied to every month still open.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { LedgerNav } from '@/components/BooksUi';
import { Choose } from '@/components/Choose';
import { openScreen } from '@/components/Launcher';
import { Failed, os } from '@/components/OrdersUi';
import { Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accLabel, amt, canBook, type Mappings, type Options } from '@/lib/books-core';
import { monthName } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function BooksSettings() {
  const { t, lang, user } = useSession();
  const can = canBook(user?.role);
  const m = useQuery({ queryKey: ['books', 'mappings'], queryFn: () => api<Mappings>('GET', '/api/gl/mappings') });
  const o = useQuery({ queryKey: ['books', 'options'], queryFn: () => api<Options>('GET', '/api/gl/options') });
  useFocusEffect(useCallback(() => { void m.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [saving, setSaving] = useState('');
  const put = async (kind: string, ref: string | number | undefined, value: string) => {
    if (!can) return;
    setSaving(`${kind}:${ref ?? ''}`);
    try { await api('PUT', '/api/gl/mappings', { kind, ref: ref == null ? undefined : String(ref), value: value === '' ? null : value }); await m.refetch(); Alert.alert(t('Saved — the books are updated')); }
    catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setSaving(''); }
  };
  const d = m.data, acc = o.data?.accounts ?? [];
  const accOpts = (f: (a: Options['accounts'][number]) => boolean, cur: number | null) => acc.filter((a) => (a.active || a.id === cur) && f(a)).map((a) => ({ value: String(a.id), label: accLabel(a, lang) }));
  const expAcc = (a: Options['accounts'][number]) => ['EXPENSE', 'COST'].includes(a.type ?? '') || a.grp === 'FIXED_ASSET' || a.grp === 'OTHER_CURRENT_ASSET';
  const catName = (c: Mappings['categories'][number]) => (lang === 'ar' && c.name_ar ? c.name_ar : c.name_en);
  return (
    <Screen>
      <TopBar title={t('Books Settings')} icon="settings" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={m.isRefetching} onRefresh={() => { void m.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Books Settings')} sub={t('What the automatic entries use. A change is applied to every month that is still open.')} icon="settings" />
        <LedgerNav except="/books/settings" />
        {m.isPending || o.isPending ? <Loading /> : m.isError ? <Failed error={m.error} retry={() => { void m.refetch(); }} /> : d ? (
          <>
            <Card bodyStyle={{ gap: space.sm }}>
              <Choose label={t('The financial year starts in')} value={String(d.fy_start_month)} onChange={(v) => { void put('FY', undefined, v); }}
                options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: monthName(`2026-${String(i + 1).padStart(2, '0')}`, lang).replace(/ 2026$/, '') }))} />
            </Card>
            <Card title={t('Payments: which bank or cash account')} bodyStyle={{ gap: space.md }}>
              <T size="sm" muted>{t('The “Paid from” written on each paid payment request. The system reads the last 4 digits of the IBAN; choose the account here when it cannot.')}</T>
              {d.paid_from.length ? d.paid_from.map((p) => (
                <View key={p.text} style={{ gap: 4 }}>
                  <T weight="600">{p.text}</T>
                  <T size="xs" muted>{`${t('Payments')}: ${p.payments} · SAR ${amt(p.total_h)}`}</T>
                  <Choose label={t('Account in the books')} value={p.account_id ? String(p.account_id) : ''} onChange={(v) => { void put('PAIDFROM', p.text, v); }}
                    options={[{ value: '', label: t('Not known (payments not tied to a bank)') }, ...accOpts((a) => a.grp === 'CASH' && a.sys_key !== 'CLEARING', p.account_id)]} />
                </View>
              )) : <T size="sm" muted>{t('No paid payment requests yet.')}</T>}
            </Card>
            <Card title={t('Expense categories: which account')} bodyStyle={{ gap: space.md }}>
              <T size="sm" muted>{t("Recurring bills and petty cash are booked to the account of their category. A sub-category without its own account uses its parent's.")}</T>
              {d.categories.map((c) => (
                <View key={c.id} style={{ paddingStart: c.parent_id ? space.lg : 0 }}>
                  <Choose label={catName(c)} value={c.account_id ? String(c.account_id) : ''} onChange={(v) => { void put('EXPCAT', c.id, v); }}
                    options={[{ value: '', label: `${t('Automatic')}: ${accLabel(acc.find((a) => a.id === c.default_account_id), lang) || '—'}` }, ...accOpts(expAcc, c.account_id)]} />
                </View>
              ))}
            </Card>
            <Card title={t('Cost centers: which branch')} bodyStyle={{ gap: space.md }}>
              <T size="sm" muted>{t('Costs of a cost center are shown under its branch in Profit & Loss and Branch Results. The system matches the branch written on the cost center; correct it here.')}</T>
              {d.cost_centers.length ? d.cost_centers.map((c) => (
                <View key={c.id} style={{ gap: 4 }}>
                  <Choose label={`${c.code} · ${c.name}${c.branch ? ` (${c.branch})` : ''}`} value={c.set ? (c.branch_id ? String(c.branch_id) : '0') : ''} onChange={(v) => { void put('CC_BRANCH', c.id, v); }}
                    options={[{ value: '', label: t(c.branch_id ? 'Automatic' : 'No branch (head office)') }, { value: '0', label: t('Head office — not a branch') }, ...(o.data?.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))]} />
                  {!c.set && c.branch_id ? <T size="xs" muted>{o.data?.branches.find((b) => b.id === c.branch_id)?.branch_name ?? ''}</T> : null}
                </View>
              )) : <T size="sm" muted>{t('No cost centers.')}</T>}
            </Card>
            {saving ? <T size="xs" muted>{t('Saving…')}</T> : null}
            {can ? <Button kind="plain" icon="create-outline" label={t('Enter opening balances')} onPress={() => openScreen('#/journals/new?kind=OPENING', user?.role)} /> : null}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
