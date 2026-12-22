// Shared pieces of the native books: the links between the statements, "Bring the books up to date", a CSV for the
// share sheet, an account row that opens its statement, and a row of label + amount for the statements.
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { os } from '@/components/OrdersUi';
import { Button, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { accLabel, amt, canBook, type Acc } from '@/lib/books-core';
import { shareText } from '@/lib/share-html';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Icon = React.ComponentProps<typeof Button>['icon'];
export function BooksNav({ except }: { except: string }) {
  const { t } = useSession();
  const all: [string, string, Icon][] = [['/books', 'Books Dashboard', 'speedometer-outline'], ['/books/balance-sheet', 'Balance Sheet', 'document-text-outline'], ['/books/profit-loss', 'Profit & Loss', 'bar-chart-outline'],
    ['/books/cash-flow', 'Cash Flow', 'cash-outline'], ['/books/trial-balance', 'Trial Balance', 'list-outline'], ['/books/journal', 'General Journal', 'reader-outline']];
  return <View style={[os.row, { flexWrap: 'wrap' }]}>{all.filter(([h]) => h !== except).map(([h, l, i]) => <Button key={h} small kind="plain" icon={i} label={t(l)} onPress={() => router.push(h as never)} />)}</View>;
}

// the bookkeeping screens: manual journals, chart, settings, bank lines to book, books check
export function LedgerNav({ except }: { except: string }) {
  const { t } = useSession();
  const all: [string, string, Icon][] = [['/books/journals', 'Manual Journals', 'create-outline'], ['/books/chart', 'Chart of Accounts', 'list-circle-outline'], ['/books/settings', 'Books Settings', 'settings-outline'],
    ['/books/bank-book', 'Bank Lines to Book', 'checkmark-done-outline'], ['/books/check', 'Books Check', 'shield-checkmark-outline']];
  return <View style={[os.row, { flexWrap: 'wrap' }]}>{all.filter(([h]) => h !== except).map(([h, l, i]) => <Button key={h} small kind="plain" icon={i} label={t(l)} onPress={() => router.push(h as never)} />)}</View>;
}

// results and balances: branch results, profit plan, supplier and customer balances, VAT
export function ResultsNav({ except }: { except: string }) {
  const { t } = useSession();
  const all: [string, string, Icon][] = [['/books/branch-results', 'Branch Results', 'grid-outline'], ['/books/profit-plan', 'Profit Plan', 'calendar-outline'], ['/books/parties', 'Supplier & Customer Balances', 'people-outline'], ['/books/vat', 'VAT Return', 'receipt-outline']];
  return <View style={[os.row, { flexWrap: 'wrap' }]}>{all.filter(([h]) => h !== except).map(([h, l, i]) => <Button key={h} small kind="plain" icon={i} label={t(l)} onPress={() => router.push(h as never)} />)}</View>;
}

// accounts and the CFO can ask the server to bring the books up to date (it also does so by itself)
export function RefreshBooks() {
  const { t, user } = useSession();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  if (!canBook(user?.role)) return null;
  const go = async () => {
    setBusy(true);
    try { await api('POST', '/api/gl/refresh'); await qc.invalidateQueries({ queryKey: ['books'] }); Alert.alert(t('The books are up to date')); }
    catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  return <Button small kind="plain" icon="refresh-outline" busy={busy} label={t('Bring the books up to date')} onPress={go} />;
}

export function ShareCsv({ name, make }: { name: string; make: () => string }) {
  const { t } = useSession();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { await shareText(make(), `${name}.csv`, 'text/csv', 'public.comma-separated-values-text'); }
    catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  return <Button small kind="plain" icon="share-outline" busy={busy} label={t('Share (Excel)')} onPress={go} />;
}

export function SalesNote({ on }: { on: boolean }) {
  const { t } = useSession();
  return on ? null : <Note tone="info">{t('Sales are not in the books yet: they will come from the tills (LazyWait) once that link is set up. Until then the figures show costs and expenses only.')}</Note>;
}

// one line of a statement: a name (an account opens its statement for the period), then one or more amounts
export function AmtRow({ label, acc, from, to, values, bold, indent, sub }: { label?: string; acc?: Acc; from?: string; to?: string; values: (number | string)[]; bold?: boolean; indent?: boolean; sub?: string }) {
  const { lang } = useSession();
  const open = acc?.account_id ?? acc?.id;
  const name = acc ? accLabel(acc, lang) : label ?? '';
  const many = values.length > 2;
  const cells = values.map((v, i) => <T key={i} weight={bold ? '700' : '500'} style={{ minWidth: many ? 0 : 86, flexGrow: many ? 1 : 0, flexBasis: many ? 0 : 'auto', textAlign: 'right' }} color={typeof v === 'number' && v < 0 ? color.bad : undefined}>{typeof v === 'number' ? amt(v) : v}</T>);
  // three or more amounts (a comparison, or with the share of sales) go on their own line under the name, so a narrow
  // phone never cuts them or the name
  const body = many ? (
    <View style={[{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4 }, indent && { paddingStart: space.md }]}>
      {name ? <T weight={bold ? '700' : '400'} color={open ? color.accent : undefined}>{name}</T> : null}
      {sub ? <T size="xs" muted>{sub}</T> : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>{cells}</View>
    </View>
  ) : (
    <View style={[os.line, indent && { paddingStart: space.md }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <T weight={bold ? '700' : '400'} color={open ? color.accent : undefined}>{name}</T>
        {sub ? <T size="xs" muted>{sub}</T> : null}
      </View>
      {cells}
    </View>
  );
  return open ? <Pressable onPress={() => router.push({ pathname: '/books/account', params: { account_id: String(open), from: from ?? '', to: to ?? '' } })} accessibilityRole="button">{body}</Pressable> : body;
}
