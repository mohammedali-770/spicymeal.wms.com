// "Money Received" (the website's #/money-received): for one month, each way customers pay, from the sale to the bank, and the
// bank lines whose money still has to be said. The server works out every figure.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, ShareCsv } from '@/components/BooksUi';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { amt } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { locRate, monthChoices } from '@/lib/locate-core';
import { monthName, sar } from '@/lib/me-core';
import { canPlace, MI_BY, MI_CHANNEL, MI_STATE, miAgainst, miNotes, moneyInCsv, type MiLine, type MiMonth, type MiRow } from '@/lib/moneyin-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function MoneyReceived() {
  const p = useLocalSearchParams<{ month?: string; lines?: string }>();
  const { t, lang, user } = useSession();
  const qc = useQueryClient();
  const [month, setMonth] = useState(p.month ?? '');
  const [view, setView] = useState<'open' | 'placed'>(p.lines === 'placed' ? 'placed' : 'open');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const q = useQuery({ queryKey: ['money-received', month], queryFn: () => api<MiMonth>('GET', `/api/money-received${month ? `?month=${month}` : ''}`) });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const o = q.data, x = o?.totals, list = o?.[view];
  const channels = Object.entries(MI_CHANNEL).map(([value, l]) => ({ value, label: t(l) }));
  const account = (a: { name: string; last4: string | null }) => `${a.name}${a.last4 ? ` ••${a.last4}` : ''}`;
  const withLines = o?.statements.filter((a) => a.last) ?? [], noLines = o?.statements.filter((a) => !a.last) ?? [];

  const place = (l: MiLine) => setSheet({
    title: t('Whose money is this?'), ok: t('Save'), done: 'Saved', intro: `${l.description} · ${sar(l.amount_h)}`,
    fields: [
      { name: 'channel', label: t('Whose money'), kind: 'choose', value: l.channel ?? l.hint?.channel ?? '', options: [{ value: '', label: t('Not known') }, ...channels] },
      { name: 'words', label: t('Place every line that has these words (empty: only this line)'), value: l.channel ? '' : l.hint?.words ?? '' },
    ],
    save: async (v) => { await api('PUT', `/api/money-received/lines/${l.id}`, v); },
  });
  const addWords = () => setSheet({
    title: t('Add words'), ok: t('Save'), done: 'Saved', intro: t('Copy words from the bank statement that are always in this provider’s lines and in no others.'),
    fields: [
      { name: 'words', label: t('Words in the line'), required: true },
      { name: 'channel', label: t('Whose money'), kind: 'choose', required: true, options: channels },
      { name: 'direction', label: t('Kind'), kind: 'choose', value: 'CREDIT', options: [{ value: 'CREDIT', label: t('Money in') }, { value: 'DEBIT', label: t('Fee taken out (ANB card machines only)') }] },
    ],
    save: async (v) => { await api('POST', '/api/money-received/words', v); },
  });
  const removeWords = (r: MiMonth['rules'][number]) => setSheet({
    title: t('Remove these words?'), ok: t('Remove'), danger: true, done: 'Removed', intro: `${r.words}\n${t('Lines placed by them go back to the lines to place.')}`, fields: [],
    save: async () => { await api('POST', `/api/money-received/words/${r.id}/remove`); },
  });
  const setFee = () => setSheet({
    title: t('The bank’s fee on ANB card machines'), ok: t('Save'), done: 'Saved', intro: t('From the agreement with the bank. It is used for every month shown here.'),
    fields: [{ name: 'percent', label: t('Fee, % of card sales with VAT on it (empty: not known)'), kind: 'decimal', value: o?.fee_bp == null ? '' : String(o.fee_bp / 100) }],
    save: async (v) => { await api('PUT', '/api/money-received/fee', { percent: v.percent ?? '' }); },
  });

  const channelCard = (r: MiRow) => {
    const gap = r.against ? miAgainst(r.against.diff_h) : null;
    const tillsSub = [r.channel === 'ANB' && o?.rows.some((y) => y.channel === 'HALA') ? t('ANB and Hala together') : '',
      r.against && gap ? `${fmtDate(r.against.from)} – ${fmtDate(r.against.to)}: ${t(gap.text)}${gap.h === undefined ? '' : ` ${sar(gap.h)}`}` : ''].filter(Boolean).join('\n');
    return (
      <Card key={r.channel} title={t(MI_CHANNEL[r.channel])}
        right={r.channel === 'LOCATE' ? <Button small kind="plain" label={t('Open##link')} onPress={() => router.push({ pathname: '/locate', params: { month: o!.month } })} />
          : r.channel === 'CASH' ? <Button small kind="plain" label={t('Open##link')} onPress={() => router.push('/cash')} /> : undefined}>
        <AmtRow label={t('On the tills')} sub={tillsSub || undefined} values={[r.channel === 'HALA' ? t('Counted with ANB') : amt(r.tills_h)]} />
        <AmtRow label={t('Paid by customers')} values={[amt(r.sold_h)]} />
        <AmtRow label={t('Fees')} sub={r.fees_h && r.sold_h && r.sold_h > 0 ? locRate(Math.round((r.fees_h * 10000) / r.sold_h)) : undefined} values={[amt(r.fees_h)]} />
        <AmtRow label={t('Should arrive')} values={[amt(r.expected_h)]} />
        <AmtRow label={t('Reached the bank')} values={[amt(r.banked_h)]} />
        <AmtRow bold label={t('Still to arrive')} values={[amt(r.left_h)]} />
        <View style={{ gap: 4, paddingTop: space.sm }}>
          {miNotes(r).map((n) => {
            const figure = n.h !== undefined ? sar(n.h) : n.n !== undefined ? String(n.n) : '';
            return <T key={n.text} size="sm" muted={!n.warn} color={n.warn ? color.bad : undefined}>{`${t(n.text)}${n.day ? ` ${fmtDate(n.day.slice(0, 10))}` : ''}${figure ? `: ${figure}` : ''}`}</T>;
          })}
        </View>
      </Card>
    );
  };

  return (
    <Screen>
      <TopBar title={t('Money Received')} icon="cash" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <T muted>{t('Each way customers pay, from the sale to the bank: what was sold, the fees, what should arrive and what reached the bank')}</T>
        {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : o && x && list ? <>
          <Choose label={t('Month')} value={o.month} onChange={setMonth} options={monthChoices((user?.today ?? riyadhToday()).slice(0, 7), lang, o.month)} />
          <Stats>
            <Stat value={sar(x.sold_h)} label={t('Paid by customers (SAR)')} />
            <Stat value={sar(x.fees_h)} label={t('Fees we know of (SAR)')} />
            <Stat value={sar(x.expected_h)} label={t('Should arrive (SAR)')} />
            <Stat value={sar(x.banked_h)} label={t('Reached the bank (SAR)')} />
            <Stat value={sar(x.left_h)} label={t('Still to arrive (SAR)')} hot={x.left_h > 100} />
          </Stats>
          {withLines.length ? <T size="sm" muted>{`${t('Bank statements here up to')}: ${withLines.map((a) => `${account(a)} ${fmtDate(a.last!)}`).join(' · ')}`}</T>
            : <Note tone="warn">{t('No bank statement has been brought in, so nothing can be seen at the bank yet.')}</Note>}
          {withLines.length && noLines.length ? <T size="sm" muted>{`${t('No bank statement yet')}: ${noLines.map(account).join(' · ')}`}</T> : null}
          {o.tills.n ? <T size="sm" muted>{`${t('Till closings here')}: ${fmtDate(o.tills.first!)} – ${fmtDate(o.tills.last!)}`}</T>
            : <Note>{t('There are no till closings from LazyWait for this month, so there is nothing to compare the providers with.')}</Note>}
          {o.rows.map(channelCard)}
          <View style={os.row}><ShareCsv name={`money-received-${o.month}`} make={() => moneyInCsv(o, t)} /></View>

          <Card title={t('Bank lines and whose money they are')} bodyStyle={{ gap: space.sm }}>
            <T size="sm" muted>{t('Money in on the statement that is not yet known to be from one of the providers. Say once which words are always in a provider’s lines, and the next ones are placed by themselves.')}</T>
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              <Button small kind={view === 'open' ? 'dark' : 'plain'} label={`${t('To place')} (${o.open.n})`} onPress={() => setView('open')} />
              <Button small kind={view === 'placed' ? 'dark' : 'plain'} label={`${t('Already placed')} (${o.placed.n})`} onPress={() => setView('placed')} />
            </View>
            {list.rows.map((l) => (
              <View key={l.id} style={{ gap: 4, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: color.line }}>
                <View style={os.row}>
                  <T size="sm" muted style={{ flex: 1 }}>{`${fmtDate(l.txn_date)} · ${l.account_name}`}</T>
                  <T weight="700">{amt(l.direction === 'DEBIT' ? -l.amount_h : l.amount_h)}</T>
                </View>
                <T>{l.description}</T>
                {l.reference ? <T size="xs" muted>{l.reference}</T> : null}
                <View style={[os.row, { flexWrap: 'wrap' }]}>
                  <T size="sm" weight={l.channel ? '600' : '400'} muted={!l.channel} style={{ flex: 1 }}>
                    {l.channel ? `${t(MI_CHANNEL[l.channel])}${l.by ? ` · ${t(MI_BY[l.by])}` : ''}` : l.hint ? `${t('Probably')} ${t(MI_CHANNEL[l.hint.channel])}` : t('Not known')}
                  </T>
                  {canPlace(l) ? <Button small kind="plain" label={t(l.channel ? 'Change##edit' : 'Say whose it is')} onPress={() => place(l)} /> : null}
                </View>
              </View>
            ))}
            {!list.rows.length ? <T muted>{t(view === 'open' ? 'Every line of money in is placed.' : 'No lines are placed yet.')}</T> : null}
            {list.n > list.rows.length ? <T size="sm" muted>{`${t('Only the first lines are shown. In all')}: ${list.n}`}</T> : null}
          </Card>

          <Card title={t('What the providers and the cash collector sent')}>
            {o.transfers.map((s, i) => (
              <Line key={i} title={`${t(MI_CHANNEL[s.channel])}${s.branch_name ? ` · ${s.branch_name}` : ''}`}
                sub={[s.day ? fmtDate(s.day) : s.period ? monthName(s.period, lang) : '', s.ref, s.bank ? `${t('At the bank')} ${fmtDate(s.bank.date)}, ${s.bank.account}` : ''].filter(Boolean).join(' · ')}
                onPress={s.invoice_id ? () => router.push({ pathname: '/locate/[id]', params: { id: String(s.invoice_id) } }) : undefined}
                right={<><T weight="700">{sar(s.amount_h)}</T><Badge label={t(MI_STATE[s.state][0])} tone={MI_STATE[s.state][1]} /></>} />
            ))}
            {!o.transfers.length ? <T muted>{t('No transfers are known for this month.')}</T> : null}
          </Card>

          <Card title={t('Words that place a line')} bodyStyle={{ gap: space.sm }}>
            {o.rules.map((r) => (
              <Line key={r.id} title={r.words} sub={[t(MI_CHANNEL[r.channel]), t(r.direction === 'DEBIT' ? 'Fee taken out' : 'Money in'), r.by_name].join(' · ')}
                right={<Button small kind="plain" label={t('Remove')} onPress={() => removeWords(r)} />} />
            ))}
            {!o.rules.length ? <T muted>{t('No words saved yet.')}</T> : null}
            <Button small kind="plain" icon="add" label={t('Add words')} onPress={addWords} />
          </Card>
          <Card title={t('The bank’s fee on ANB card machines')} bodyStyle={{ gap: space.sm }}>
            <T>{o.fee_bp === null ? t('Not known. The bank’s card machine report does not show it.') : `${locRate(o.fee_bp)} ${t('of card sales, VAT included')}`}</T>
            {o.can.fee ? <Button small kind="plain" icon="create-outline" label={t('Set the fee')} onPress={setFee} /> : null}
          </Card>
          <T size="xs" muted>{[
            'ANB’s own card machine lines are placed by themselves.',
            'A transfer has reached the bank when a statement line of the same amount follows it within ten days.',
            'It is marked as not seen only when the statements of all our accounts have gone past that day.',
            'Card machine money of a month is looked for from the 2nd to the 1st of the next month, because the tills settle after midnight.',
            'Nothing here is booked into the books.',
          ].map((s) => t(s)).join(' ')}</T>
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['money-received'] }); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
