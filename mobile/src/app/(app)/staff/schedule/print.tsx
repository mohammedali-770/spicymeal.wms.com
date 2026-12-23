// Print a schedule (the website's #/staff/schedules/:id/print): one page for each person, for each branch, or everyone
// week by week, in English or Arabic, with or without times and notes. The phone's own print window prints it, or it is
// shared as a PDF. People whose days off should not show can be chosen; the schedule itself is not changed.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Print from 'expo-print';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useRef, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { HtmlPreview } from '@/components/HtmlPreview';
import { Chips, Failed, os } from '@/components/OrdersUi';
import { MultiChips } from '@/components/StaffUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { translate } from '@/lib/i18n';
import { SC_JOB, printHtml, type PrintOpts, type SchedPage } from '@/lib/sched-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function SchedulePrint() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['staff', 'schedule', id], queryFn: () => api<SchedPage>('GET', `/api/schedules/${encodeURIComponent(id)}`) });
  const [o, setO] = useState<PrintOpts>({ layout: 'person', job: 'all', times: true, notes: true, ar: lang === 'ar' });
  const [busy, setBusy] = useState<'' | 'print' | 'pdf'>('');
  const d = r.data;
  const set = <K extends keyof PrintOpts>(k: K, x: PrintOpts[K]) => setO((p) => ({ ...p, [k]: x }));
  const html = d ? printHtml(d, o, (x) => translate(o.ar ? 'ar' : 'en', x), (x) => fmtDate(x)) : '';
  const go = async (how: 'print' | 'pdf') => {
    setBusy(how);
    try {
      if (how === 'print') await Print.printAsync({ html, orientation: Print.Orientation.landscape });
      else {
        const f = await Print.printToFileAsync({ html, width: 842, height: 595 });
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
        else Alert.alert(t('Sharing is not available on this device.'));
      }
    } catch (e) { Alert.alert(t('Not printed'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(''); }
  };
  // One change at a time, each built from the list the last save left, so two quick taps never undo each other.
  const [hiding, setHiding] = useState(false);
  const lock = useRef(false);
  const hide = async (sid: string) => {
    const cur = qc.getQueryData<SchedPage>(['staff', 'schedule', id]);
    if (!cur || lock.current) return;
    lock.current = true;
    const now = new Set(cur.people.filter((p) => p.hide_off).map((p) => String(p.staff_id)));
    if (now.has(sid)) now.delete(sid); else now.add(sid);
    setHiding(true);
    try {
      await api('PUT', `/api/schedules/${encodeURIComponent(id)}`, { hide_off: [...now].map(Number) });
      qc.setQueryData<SchedPage>(['staff', 'schedule', id], (x) => (x ? { ...x, people: x.people.map((p) => ({ ...p, hide_off: now.has(String(p.staff_id)) })) } : x));
    } catch (e) { Alert.alert(t('Not saved'), e instanceof Error ? t(e.message) : String(e)); }
    finally { lock.current = false; setHiding(false); }
  };
  const layouts: [PrintOpts['layout'], string][] = d?.schedule.kind === 'BRANCH' ? [['person', 'One page for each person'], ['place', 'One page for each branch'], ['team', 'Everyone, week by week']]
    : [['person', 'One page for each person'], ['team', 'Everyone, week by week']];
  const once = d ? d.people.filter((p, i, a) => a.findIndex((x) => x.staff_id === p.staff_id) === i) : [];
  return (
    <Screen>
      <TopBar title={t('Print the schedule')} icon="print-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/staff/schedule/[id]', params: { id } }))} />
      <ScrollView contentContainerStyle={os.wrap}>
        {r.isPending ? <Loading /> : r.isError || !d ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : <>
          <PageHead title={t('Print the schedule')} sub={`${d.schedule.name} · ${t('Version')} ${d.schedule.version}`} icon="print-outline" />
          <Card bodyStyle={{ gap: space.md }}>
            <T size="sm" weight="500" color={color.ink2}>{t('Layout')}</T>
            <Chips items={layouts.map(([k, l]) => [k, t(l)] as [PrintOpts['layout'], string])} value={o.layout} onChange={(x) => set('layout', x)} />
            {d.jobs.length > 1 ? <>
              <T size="sm" weight="500" color={color.ink2}>{t('Who')}</T>
              <Chips items={[['all', t('Everyone')] as [string, string], ...d.jobs.map((j) => [j, t(SC_JOB[j] ?? j)] as [string, string])]} value={o.job} onChange={(x) => set('job', x)} />
            </> : null}
            <T size="sm" weight="500" color={color.ink2}>{t('Language of the sheet')}</T>
            <Chips items={[['en', 'English'], ['ar', 'العربية']]} value={o.ar ? 'ar' : 'en'} onChange={(x) => set('ar', x === 'ar')} />
            <Toggle on={o.times} onChange={(x) => set('times', x)} label={t('Show the times')} />
            <Toggle on={o.notes} onChange={(x) => set('notes', x)} label={t('Show the notes')} />
          </Card>
          {d.schedule.status === 'ACTIVE' && once.length ? (
            <Card title={`${t('Do not show the days off of these people')} (${once.filter((p) => p.hide_off).length})`} bodyStyle={{ gap: space.sm }}>
              <T size="xs" muted>{t('Their days off are left blank on the sheet and are not counted on it. Notes that mention them are left out of everyone\'s sheet. The schedule itself is not changed.')}</T>
              <MultiChips options={once.map((p) => [String(p.staff_id), `${p.staff_no} ${p.name.trim().split(/\s+/)[0]}`])} value={once.filter((p) => p.hide_off).map((p) => String(p.staff_id))} onChange={(x) => { void hide(x); }} />
              {hiding ? <T size="xs" muted>{t('Saving…')}</T> : null}
            </Card>
          ) : null}
          <View style={[os.row, { gap: space.sm }]}>
            <Button icon="print-outline" label={t('Print')} busy={busy === 'print'} disabled={!!busy} onPress={() => { void go('print'); }} style={{ flex: 1 }} />
            <Button kind="plain" icon="share-outline" label={t('Share as PDF')} busy={busy === 'pdf'} disabled={!!busy} onPress={() => { void go('pdf'); }} style={{ flex: 1 }} />
          </View>
          <T size="xs" muted>{t('Names and notes are printed as they are recorded.')}</T>
          <Card title={t('Preview')} bodyStyle={{ height: 520, padding: 0, overflow: 'hidden' }}>
            <HtmlPreview html={html} />
          </Card>
        </>}
      </ScrollView>
    </Screen>
  );
}
