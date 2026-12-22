// Till setup, native (the website's #/lazywait?tab=setup): which of our branches each LazyWait branch is, the account
// each card or other payment type is booked to (the CFO), the groups the branch report adds names into, booking the
// sales into the books (the CFO), and the key for the automatic daily push.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accLabel, LW_GROUPS, lwBranchChoice, lwBranchRows, lwGroupEn, type LwSettings } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Kind = 'pay' | 'source' | 'type';
const KINDS: [Kind, string][] = [['pay', 'Payment methods'], ['source', 'Order sources'], ['type', 'Order types']];
export default function LwSetupScreen() {
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['books', 'lazywait', 'settings'], queryFn: () => api<LwSettings>('GET', '/api/lazywait/settings') });
  const s = r.data, cfo = !!s?.can.settings;
  const [br, setBr] = useState<Record<string, string>>({});
  const [acc, setAcc] = useState<Record<string, string>>({});
  const [grp, setGrp] = useState<Record<string, string>>({});
  const [kind, setKind] = useState<Kind>('pay');
  const [book, setBook] = useState(false);
  const [from, setFrom] = useState('');
  const [busy, setBusy] = useState('');
  const [key, setKey] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  useEffect(() => { if (s) { setBook(s.book); setFrom(s.book_from || s.first_day || ''); } }, [s]);
  const gname = (g: string) => (LW_GROUPS.includes(g) ? t(g) : g);
  const send = async (what: string, method: 'PUT' | 'POST', path: string, body: unknown, done: string) => {
    setBusy(what);
    try { await api(method, path, body); Alert.alert(t(done)); await r.refetch(); return true; }
    catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); return false; }
    finally { setBusy(''); }
  };
  const newKey = () => setSheet({
    title: t('Make a new key?'), ok: t('Make a new key'), done: 'Copy this key now: it is not shown again.', fields: [], danger: !!s?.push_key_at,
    intro: s?.push_key_at ? t('The old key stops working at once.') : t('For when the system is reachable on the internet: a scheduled job can send each day’s sales by itself, with this key. Making a new key stops the old one.'),
    save: async () => { const k = await api<{ key: string }>('POST', '/api/lazywait/push-key'); setKey(k.key); void r.refetch(); },
  });
  const accOpts = (kd: string) => [{ value: '', label: `${t('Default')}: ${accLabel(s?.defaults[kd], lang)}` }, ...(s?.accounts ?? []).map((a) => ({ value: String(a.id), label: accLabel(a, lang) }))];
  return (
    <Screen>
      <TopBar title={t('Setup')} icon="settings" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books/lazywait'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Till Sales (LazyWait)')} sub={t('Which branch is which, where each payment type goes, and whether the sales are booked')} icon="settings" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : s ? <>
          <Card title={t('Branches')} bodyStyle={{ gap: 8 }}>
            <T size="sm" muted>{t('Which of our branches each LazyWait branch is. Sales of a branch that is not matched are kept but not booked.')}</T>
            {s.branches.length ? <>
              {s.branches.map((b) => (
                <Choose key={b.lw_id} label={`${b.name_en || b.lw_id}${b.name_ar ? ` · ${b.name_ar}` : ''}`} value={br[b.lw_id] ?? lwBranchChoice(b)} onChange={(v) => setBr((o) => ({ ...o, [b.lw_id]: v }))}
                  options={[{ value: '', label: t('Not matched yet') }, { value: 'IGNORE', label: t('Not one of our restaurants') }, ...s.our_branches.map((x) => ({ value: String(x.id), label: x.branch_name }))]} />
              ))}
              <Button small icon="checkmark" label={t('Save branches')} busy={busy === 'br'} disabled={!Object.keys(br).length}
                onPress={async () => { if (await send('br', 'PUT', '/api/lazywait/branches', { rows: lwBranchRows(s.branches, br) }, 'Branches saved')) setBr({}); }} />
            </> : <T muted>{t('The branches appear here after the first file is brought in.')}</T>}
          </Card>
          <Card title={t('Payment types')} bodyStyle={{ gap: 8 }}>
            <T size="sm" muted>{t('The account each card or other payment type is booked to until the money arrives: usually the bank account it is paid into, or an account for money to receive.')}</T>
            {s.tenders.length ? <>
              {s.tenders.map((tn) => cfo ? (
                <Choose key={tn.ref} label={`${tn.name} · ${t(tn.kind === 'CARD' ? 'Card' : 'Other')} · ${sar(tn.amount_h)}`} value={acc[tn.ref] ?? (tn.account_id ? String(tn.account_id) : '')} options={accOpts(tn.kind)} onChange={(v) => setAcc((o) => ({ ...o, [tn.ref]: v }))} />
              ) : (
                <View key={tn.ref} style={{ gap: 2 }}>
                  <T weight="600">{`${tn.name} · ${t(tn.kind === 'CARD' ? 'Card' : 'Other')}`}</T>
                  <T size="sm" muted>{accLabel(s.accounts.find((a) => a.id === tn.account_id) ?? s.defaults[tn.kind], lang)}</T>
                </View>
              ))}
              {cfo ? <Button small icon="checkmark" label={t('Save payment types')} busy={busy === 'tn'} disabled={!Object.keys(acc).length}
                onPress={async () => { if (await send('tn', 'PUT', '/api/lazywait/settings', { tenders: s.tenders.map((tn) => ({ ref: tn.ref, account_id: acc[tn.ref] ?? (tn.account_id ? String(tn.account_id) : '') })) }, 'Payment types saved')) setAcc({}); }} />
                : <T size="sm" muted>{t('Only the CFO changes these.')}</T>}
            </> : <T muted>{t('Payment types appear here after till closings are brought in.')}</T>}
          </Card>
          {KINDS.some(([k]) => s.groups[k].length) ? (
            <Card title={t('Names in the branch report')} bodyStyle={{ gap: 8 }}>
              <T size="sm" muted>{t('LazyWait names the same thing differently at different branches. Put each name in a group: names in the same group are added together in the report.')}</T>
              <Chips<Kind> items={KINDS.filter(([k]) => s.groups[k].length).map(([k, l]) => [k, t(l)])} value={kind} onChange={setKind} />
              {s.groups[kind].map((g) => (
                <Field key={g.name} label={`${g.name} · ${sar(g.amount_h)}`} value={grp[`${kind}|${g.name}`] ?? gname(g.group)} maxLength={40} onChangeText={(v) => setGrp((o) => ({ ...o, [`${kind}|${g.name}`]: v }))} />
              ))}
              <T size="xs" muted>{`${t('Usual groups')}: ${LW_GROUPS.map((g) => t(g)).join(' · ')}`}</T>
              <Button small icon="checkmark" label={t('Save groups')} busy={busy === 'gr'} disabled={!Object.keys(grp).length} onPress={async () => {
                const body: Record<Kind, Record<string, string>> = { pay: {}, source: {}, type: {} };
                for (const [k] of KINDS) for (const g of s.groups[k]) body[k][g.name] = lwGroupEn(grp[`${k}|${g.name}`] ?? gname(g.group), t);
                if (await send('gr', 'PUT', '/api/lazywait/groups', body, 'Groups saved')) setGrp({});
              }} />
            </Card>
          ) : null}
          <Card title={t('Booking into the books')} right={<Badge label={t(s.book ? 'Turned on' : 'Turned off')} tone={s.book ? 'ok' : 'plain'} />} bodyStyle={{ gap: 8, alignItems: 'flex-start' }}>
            <T>{s.book ? `${t('Turned on')} · ${t('from')} ${fmtDate(s.book_from ?? '')}` : `${t('Turned off')} · ${t('the sales are kept here only, and the statements show no sales.')}`}</T>
            <T size="sm" muted>{t('When on, each branch’s day is booked as sales, VAT and till sales not yet closed; each till closing is booked as till cash, cards and other payments, and any cash shortage or extra. The Profit & Loss, branch results and VAT return then include the sales, and accounts can see those statements.')}</T>
            {cfo ? <>
              <Chips<string> items={[['1', t('Turned on')], ['0', t('Turned off')]]} value={book ? '1' : '0'} onChange={(v) => setBook(v === '1')} />
              <View style={[os.row, { flexWrap: 'wrap' }]}><T size="sm" weight="500" color={color.ink2}>{t('First business day to book')}</T><DateTimeField mode="date" label={t('First business day to book')} value={from} onChange={(v) => v && setFrom(v)} /></View>
              <Button small icon="checkmark" label={t('Save')} busy={busy === 'bk'} onPress={() => { void send('bk', 'PUT', '/api/lazywait/settings', { book, book_from: from }, book ? 'Till sales are booked' : 'Till sales are no longer booked'); }} />
            </> : <T size="sm" muted>{t('Only the CFO switches booking on or off.')}</T>}
          </Card>
          <Card title={t('Automatic daily push')} bodyStyle={{ gap: 8, alignItems: 'flex-start' }}>
            <T size="sm" muted>{t('For when the system is reachable on the internet: a scheduled job can send each day’s sales by itself, with this key. Making a new key stops the old one.')}</T>
            <T>{s.push_key_at ? `${t('Key made on')} ${fmtDate(s.push_key_at.slice(0, 10))}` : t('No key yet.')}</T>
            {key ? <Note tone="warn">{t('Copy this key now: it is not shown again.')}</Note> : null}
            {key ? <Text selectable style={{ fontFamily: 'monospace', fontSize: 13, color: color.ink, padding: space.sm, backgroundColor: color.chip, borderRadius: 6 }}>{key}</Text> : null}
            <Button small kind="plain" icon="key-outline" label={t('Make a new key')} onPress={newKey} />
          </Card>
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={() => setSheet(null)} />
    </Screen>
  );
}
