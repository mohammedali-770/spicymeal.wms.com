// Bring in a LazyWait file, native (the website's #/lazywait?tab=import): the CFO or the administrator picks a LazyWait
// sales file (.json), the server checks it (days, closings, what is new or changed, problems) and nothing is saved until
// "Bring in" is pressed. A day or closing already here is replaced, never counted twice.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow } from '@/components/BooksUi';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { readLwFile, type LwCheck, type LwImportRow } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { pickDocument } from '@/lib/pick-file';
import { bytesOf } from '@/lib/sheet-read';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function LwImportScreen() {
  const { t } = useSession();
  const list = useQuery({ queryKey: ['books', 'lazywait', 'imports'], queryFn: () => api<LwImportRow[]>('GET', '/api/lazywait/imports') });
  const [file, setFile] = useState<{ name: string; data: unknown } | null>(null);
  const [res, setRes] = useState<LwCheck | null>(null);
  const [busy, setBusy] = useState('');
  const release = useLeaveGuard(!!res && !busy, 'Leave without bringing it in?', 'Nothing is brought in.');
  const choose = async () => {
    try {
      const pk = await pickDocument(true);
      if (!pk) return;
      const read = readLwFile(new TextDecoder().decode(bytesOf(pk.data)));
      if ('problem' in read) return Alert.alert(t(read.problem));
      setBusy('check'); setRes(null); setFile(null);
      const r = await api<LwCheck>('POST', '/api/lazywait/import', { data: read.data, file_name: pk.name });
      setFile({ name: pk.name, data: read.data }); setRes(r);
    } catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(''); }
  };
  const go = async () => {
    if (!file || !res) return;
    setBusy('go');
    try {
      await api('POST', '/api/lazywait/import', { data: file.data, file_name: file.name, confirm: true });
      release(); Alert.alert(t('Till sales brought in'));
      router.replace({ pathname: '/books/lazywait', params: { tab: 'sales', from: res.summary.date_from ?? '', to: res.summary.date_to ?? '' } });
    } catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(''); }
  };
  const s = res?.summary;
  return (
    <Screen>
      <TopBar title={t('Bring in a file')} icon="cloud-upload" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books/lazywait'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { void list.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Bring in a file')} sub={t('Bring in sales and till closings from a LazyWait file. Nothing is saved until you confirm.')} icon="cloud-upload" />
        <Card title={`1 · ${t('Choose the file')}`} bodyStyle={{ gap: 8, alignItems: 'flex-start' }}>
          <Button small icon="document-outline" busy={busy === 'check'} label={t(file ? 'Choose another file' : 'Choose a file')} onPress={choose} />
          {file ? <T weight="600">{file.name}</T> : <T size="sm" muted>{t('No file chosen yet')}</T>}
          <T size="sm" muted>{t('A LazyWait sales file (.json) with the branches’ daily sales and till closings. A day or closing that is already here is replaced, never counted twice, so a file can be brought in again safely.')}</T>
        </Card>
        {res && s ? (
          <Card title={`2 · ${t('Check, then bring in')}`} bodyStyle={{ gap: 8 }}>
            <Stats>
              <Stat value={String(s.days)} label={t('Branch days')} />
              <Stat value={String(s.closings)} label={t('Till closings')} />
              <Stat value={String(s.added)} label={t('New')} />
              <Stat value={String(s.changed)} label={t('Changed')} />
              <Stat value={String(s.unchanged)} label={t('Already here, the same')} />
            </Stats>
            {s.date_from ? <T size="sm" muted>{`${t('Business days in the file:')} ${fmtDate(s.date_from)} – ${fmtDate(s.date_to ?? '')}`}</T> : null}
            {s.problems.length ? <Note tone="bad">{`${t('The file has problems and cannot be brought in:')}\n${s.problems.slice(0, 20).join('\n')}`}</Note> : null}
            {res.branches.map((b) => (
              <View key={b.lw_id} style={{ gap: 2 }}>
                <View style={[os.row, { flexWrap: 'wrap' }]}>
                  <T weight="600">{b.name_en || b.lw_id}</T>
                  {b.ignored ? <Badge label={t('Not one of ours')} tone="plain" /> : b.branch_id ? <T size="sm" muted>{`→ ${b.branch_name ?? ''}${b.new ? ` (${t('suggested')})` : ''}`}</T> : <Badge label={t('Not matched')} tone="bad" />}
                </View>
                <AmtRow label={`${b.days} ${t('Days')} · ${b.closings} ${t('Closings')}`} values={[b.gross_h]} sub={b.cash_diff_h ? `${t('Cash short / over')} ${sar(b.cash_diff_h)}` : undefined} />
              </View>
            ))}
            {res.branches.some((b) => !b.branch_id && !b.ignored) ? <Note tone="info">{t('Branches that are not matched are brought in but not booked. Match them under Setup.')}</Note> : null}
            <Button icon="cloud-upload-outline" label={t('Bring in')} busy={busy === 'go'} disabled={!!s.problems.length} onPress={go} />
          </Card>
        ) : null}
        <Card title={t('Brought in before')} bodyStyle={{ gap: 6 }}>
          {list.isPending ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => { void list.refetch(); }} /> : list.data.length ? list.data.map((i) => (
            <View key={i.id} style={{ gap: 2, alignItems: 'flex-start' }}>
              <T weight="600">{`${fmtDate(i.date_from)} – ${fmtDate(i.date_to)}`}</T>
              <T size="sm" muted>{[i.imported_at.slice(0, 16).replace('T', ' '), i.file_name ?? '', i.source === 'PUSH' ? t('Automatic') : i.by_name ?? ''].filter(Boolean).join(' · ')}</T>
              <T size="sm" muted>{`${i.day_count} ${t('Branch days')} · ${i.closing_count} ${t('Closings')} · ${i.added_count} ${t('New')} · ${i.changed_count} ${t('Changed')}`}</T>
            </View>
          )) : <Empty icon="cloud-upload-outline" text={t('Nothing brought in yet.')} />}
        </Card>
      </ScrollView>
    </Screen>
  );
}
