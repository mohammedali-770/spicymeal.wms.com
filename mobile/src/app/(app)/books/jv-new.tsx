// New manual journal, native (the website's #/journals/new): date, kind (journal or opening balances), what it is for,
// and two or more lines of account, debit or credit, branch and note, with the totals and whether they balance.
// Accounts send it to the CFO; the CFO's own journal is posted at once.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accLabel, jvSend, jvTotals, type Jv, type JvLine, type Options } from '@/lib/books-core';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

const blank = (): JvLine => ({ account_id: '', debit: '', credit: '', branch_id: '', memo: '' });
export default function NewJournal() {
  const p = useLocalSearchParams<{ kind?: string; date?: string }>();
  const { t, lang, user } = useSession();
  const cfo = user?.role === 'CFO';
  const o = useQuery({ queryKey: ['books', 'options'], queryFn: () => api<Options>('GET', '/api/gl/options') });
  const [date, setDate] = useState(p.date || user?.today || riyadhToday());
  const [kind, setKind] = useState(p.kind === 'OPENING' ? 'OPENING' : 'JOURNAL');
  const [memo, setMemo] = useState('');
  const [lines, setLines] = useState<JvLine[]>([blank(), blank()]);
  const [busy, setBusy] = useState(false);
  const dirty = !!memo.trim() || lines.some((l) => l.account_id || l.debit || l.credit);
  const release = useLeaveGuard(dirty && !busy, 'Leave without saving?', 'The journal is not saved.');
  const tot = jvTotals(lines);
  const set = (i: number, k: keyof JvLine, v: string) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v, ...(k === 'debit' && v ? { credit: '' } : k === 'credit' && v ? { debit: '' } : {}) } : l)));
  const save = async () => {
    if (!memo.trim()) return Alert.alert(t('Say what the journal is for'));
    if (tot.bad) return Alert.alert(t('Write amounts as numbers, for example 1250.00'));
    if (!tot.balanced) return Alert.alert(t('Debits and credits must be equal'));
    setBusy(true);
    try {
      const j = await api<Jv>('POST', '/api/gl/journals', { date, kind, memo: memo.trim(), lines: jvSend(lines) });
      release();
      Alert.alert(t(j.status === 'POSTED' ? 'Journal posted' : 'Sent to the CFO'));
      router.replace({ pathname: '/books/jv/[id]', params: { id: String(j.id) } });
    } catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  const accounts = (o.data?.accounts ?? []).filter((a) => a.active).map((a) => ({ value: String(a.id), label: accLabel(a, lang) }));
  const branches = [{ value: '', label: t('No branch') }, ...(o.data?.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))];
  return (
    <Screen>
      <TopBar title={t('New journal')} icon="create" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books/journals'))} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
          <PageHead title={t('New journal')} sub={t(cfo ? 'Your journal is posted as soon as you save it' : 'It goes to the CFO to post')} icon="create" />
          {o.isPending ? <Loading /> : (
            <>
              <Card bodyStyle={{ gap: space.md }}>
                <View style={[os.row, { flexWrap: 'wrap' }]}><T size="sm" weight="500" color={color.ink2}>{t('Date')}</T><DateTimeField mode="date" label={t('Date')} value={date} onChange={(v) => v && setDate(v)} /></View>
                <Choose label={t('Kind')} value={kind} onChange={setKind} options={[{ value: 'JOURNAL', label: t('Journal') }, { value: 'OPENING', label: t('Opening balances') }]} />
                <Field label={t('What it is for')} required value={memo} onChangeText={setMemo} maxLength={300} placeholder={t('For example: rent for March accrued, or opening bank balance')} />
              </Card>
              {lines.map((l, i) => (
                <Card key={i} title={`${t('Line')} ${i + 1}`} right={lines.length > 2 ? <Button small kind="plain" icon="trash-outline" label={t('Remove')} onPress={() => setLines((ls) => ls.filter((_, j) => j !== i))} /> : null} bodyStyle={{ gap: space.md }}>
                  <Choose label={t('Account')} required value={l.account_id} onChange={(v) => set(i, 'account_id', v)} options={accounts} placeholder={t('Choose an account')} />
                  <View style={{ flexDirection: 'row', gap: space.md }}>
                    <View style={{ flex: 1 }}><Field label={t('Debit (SAR)')} value={l.debit} onChangeText={(v) => set(i, 'debit', v)} keyboardType="decimal-pad" placeholder="0.00" /></View>
                    <View style={{ flex: 1 }}><Field label={t('Credit (SAR)')} value={l.credit} onChangeText={(v) => set(i, 'credit', v)} keyboardType="decimal-pad" placeholder="0.00" /></View>
                  </View>
                  <Choose label={t('Branch')} value={l.branch_id} onChange={(v) => set(i, 'branch_id', v)} options={branches} />
                  <Field label={t('Note')} value={l.memo} onChangeText={(v) => set(i, 'memo', v)} maxLength={200} />
                </Card>
              ))}
              <Button kind="plain" icon="add" label={t('Add line')} onPress={() => setLines((ls) => [...ls, blank()])} />
              <Card bodyStyle={{ gap: 6 }}>
                <View style={os.row}><T style={{ flex: 1 }}>{t('Debit')}</T><T weight="700">{sar(tot.dr)}</T></View>
                <View style={os.row}><T style={{ flex: 1 }}>{t('Credit')}</T><T weight="700">{sar(tot.cr)}</T></View>
                {tot.dr || tot.cr ? (tot.balanced ? <T weight="600" color={color.ok}>{t('Balanced')}</T> : <T weight="600" color={color.bad}>{`${t('Difference')} ${sar(Math.abs(tot.dr - tot.cr))}`}</T>) : null}
              </Card>
              {kind === 'OPENING' ? <Note tone="info">{t('Opening balances are entered once, when the books start. The difference goes to the opening balances account until it is moved to capital and retained earnings.')}</Note> : null}
              <Button icon="checkmark" busy={busy} label={t(cfo ? 'Post journal' : 'Send to the CFO')} onPress={save} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
