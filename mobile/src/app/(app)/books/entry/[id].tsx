// One entry in the books, native (the website's #/gl-entry/:id): its lines (account, branch, detail, debit, credit),
// whether it is automatic, a manual journal or a correction of a closed month, and the record it came from.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow } from '@/components/BooksUi';
import { openScreen } from '@/components/Launcher';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { amt, firstOfMonth, sourceLabel, sourceLink, type Entry } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

const VAT_BOX: Record<string, string> = { PURCHASES: 'VAT on purchases', SALES_ZERO: 'Zero-rated sales' };
export default function EntryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, user } = useSession();
  const r = useQuery({ queryKey: ['books', 'entry', id], queryFn: () => api<Entry>('GET', `/api/gl/entries/${id}`) });
  const e = r.data;
  const link = e ? sourceLink(e) : '';
  const dr = e ? e.lines.reduce((s, l) => s + Math.max(0, l.amount_h), 0) : 0;
  return (
    <Screen>
      <TopBar title={t('Entry')} icon="reader" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books/journal'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : e ? (
          <>
            <PageHead title={e.ref || e.journal_number || `#${e.id}`} sub={`${t(sourceLabel(e))} · ${fmtDate(e.entry_date)}`} icon="reader" />
            <Card bodyStyle={{ gap: 8 }}>
              {e.memo ? <T weight="700">{e.memo}</T> : null}
              <View style={[os.row, { flexWrap: 'wrap' }]}>
                {e.locked ? <Badge label={t('Closed month — never changes')} tone="ok" /> : <T size="sm" muted>{t(e.kind === 'AUTO' ? 'Kept up to date from the record it came from.' : 'Posted by the CFO. It is changed only by a reversing journal.')}</T>}
                {e.seq ? <Badge label={t('Correction of a closed month')} tone="warn" /> : null}
              </View>
              {link ? <Button small icon="open-outline" label={t('Open the record')} onPress={() => openScreen(link, user?.role)} /> : null}
            </Card>
            <Card title={t('Lines')}>
              <AmtRow label="" values={[t('Debit'), t('Credit')]} bold />
              {e.lines.map((l, i) => (
                <AmtRow key={i} acc={l} from={firstOfMonth(e.entry_date)} to={e.entry_date} values={[l.amount_h > 0 ? amt(l.amount_h) : '', l.amount_h < 0 ? amt(-l.amount_h) : '']}
                  sub={[[l.branch_name || l.warehouse_name, l.cc_code].filter(Boolean).join(' '), l.party_name, l.memo, l.vat_box ? `${t(VAT_BOX[l.vat_box] ?? 'VAT on sales')}: ${sar(Math.abs(l.base_h ?? 0))}` : ''].filter(Boolean).join(' · ') || undefined} />
              ))}
              <AmtRow label={t('Total')} values={[amt(dr), amt(dr)]} bold />
            </Card>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
