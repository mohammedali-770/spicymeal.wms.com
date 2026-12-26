// Menu Screens: the play log. What the screens showed in some days: which picture or video, for which campaign or
// message, on which screens, how many times and for how long. One line opens its details.
import Ionicons from '@expo/vector-icons/Ionicons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Choose } from '@/components/Choose';
import { useMsc } from '@/components/MscTabs';
import { useScreenName } from '@/components/MscUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange, Stat, Stats } from '@/components/StockUi';
import { Button, Card, Loading, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { MS_BY, msHours, msPlayedOpen, msPlayedWhat, type MsPlayBy, type MsPlayed, type MsPlays } from '@/lib/msc-core';
import { useSession } from '@/lib/session';
import { num } from '@/lib/si-core';
import { addDays } from '@/lib/stock-core';
import { color, space } from '@/lib/theme';

const plays = (q: Record<string, string>) => api<MsPlays>('GET', `/api/menu-screens/plays?${new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString()}`);

/** The name of a line and the small words under it. */
function useWhat() {
  const { t } = useSession();
  const screen = useScreenName();
  return (r: MsPlayed, by: MsPlayBy) => {
    const w = msPlayedWhat(r, by);
    return { name: by === 'screen' ? screen(r) : by === 'day' ? fmtDate(r.day ?? '') : w.name ?? t(w.say ?? ''), sub: w.sub ? t(w.sub) : null };
  };
}

function Figures({ r }: { r: MsPlayed }) {
  const { t } = useSession();
  return <>
    <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Times shown')}</T><T size="sm" weight="600">{num(r.plays)}</T></View>
    <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Time on screen (hours:minutes)')}</T><T size="sm" weight="600">{msHours(r.seconds)}</T></View>
  </>;
}

export function MscPlays() {
  const { t } = useSession();
  const what = useWhat();
  const { o } = useMsc();
  const today = riyadhToday();
  const [f, setF] = useState({ from: addDays(today, -6), to: today, branch_id: '' });
  const [by, setBy] = useState<MsPlayBy>('file');
  const [open, setOpen] = useState<MsPlayed | null>(null);
  const r = useQuery({ queryKey: ['msc', 'plays', f, by], queryFn: () => plays({ ...f, by }), placeholderData: keepPreviousData });
  const shown = by !== 'screen';
  return <>
    <Card bodyStyle={{ gap: space.sm }}>
      <DateRange from={f.from} to={f.to} onChange={(from, to) => setF({ ...f, from, to })} />
      <Choose label={t('Branch')} value={f.branch_id} none={t('All branches')} onChange={(branch_id) => setF({ ...f, branch_id })} options={(o.data?.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))} />
      <Choose label={t('Group by')} value={by} onChange={(v) => setBy(v as MsPlayBy)} options={MS_BY.map(([value, l]) => ({ value, label: t(l) }))} />
    </Card>
    {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : <>
      <Stats>
        <Stat value={num(r.data.total.plays)} label={t('Times shown')} hot />
        <Stat value={msHours(r.data.total.seconds)} label={t('Time on screen (hours:minutes)')} />
        <Stat value={String(r.data.total.screens)} label={t('Screens that reported')} />
      </Stats>
      {r.isPlaceholderData ? <Loading /> : r.data.rows.length ? r.data.rows.map((x, i) => {
        const w = what(x, by);
        return (
          <Card key={`${by}-${i}`} title={w.name} style={x.plays ? undefined : { opacity: 0.6 }} bodyStyle={{ gap: 4 }}>
            {w.sub ? <T size="xs" muted>{w.sub}</T> : null}
            {x.plays ? <>
              <Figures r={x} />
              {shown ? <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Screens')}</T><T size="sm">{String(x.screens)}</T></View> : null}
              {x.last_at ? <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Last shown')}</T><T size="sm">{fmtDateTime(x.last_at)}</T></View> : null}
              <View style={[os.row, { marginTop: 4 }]}><Button small kind="plain" icon="list-outline" label={t('Details')} onPress={() => setOpen(x)} /></View>
            </> : <T size="sm" muted>{t('Nothing was reported')}</T>}
          </Card>
        );
      }) : <Empty icon="bar-chart-outline" text={t('Nothing was reported for these days')} />}
      <Note tone="info">{t('Every TV counts by itself and reports about every 15 minutes. A TV without internet sends the rest when it is back. The log says what the player showed; it cannot tell whether the TV itself was switched off. It is kept for 13 months.')}</Note>
    </>}
    {open ? <Played line={open} by={by} f={f} onClose={() => setOpen(null)} /> : null}
  </>;
}

// One line opened: a file, a campaign or a message by screen; a screen or a day by file.
function Played({ line, by, f, onClose }: { line: MsPlayed; by: MsPlayBy; f: Record<string, string>; onClose: () => void }) {
  const { t } = useSession();
  const what = useWhat();
  const insets = useSafeAreaInsets();
  const into = msPlayedOpen(line, by);
  const r = useQuery({ queryKey: ['msc', 'plays', f, into], queryFn: () => plays({ ...f, ...into.q, by: into.by }) });
  const w = what(line, by);
  const rows = (r.data?.rows ?? []).filter((x) => x.plays);
  const not = (r.data?.rows.length ?? 0) - rows.length;
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[s.sheet, { paddingBottom: insets.bottom }]}>
        <View style={s.head}>
          <T size="lg" weight="700" style={{ flex: 1 }}>{t(into.by === 'screen' ? 'Where it was shown' : 'What was shown')}</T>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('Close')} hitSlop={12}><Ionicons name="close" size={24} color={color.ink2} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ gap: space.md, padding: space.lg }}>
          <View>
            <T weight="700">{w.name}</T>
            {w.sub ? <T size="xs" muted>{w.sub}</T> : null}
            {r.data ? <T size="xs" muted>{`${fmtDate(r.data.from)} – ${fmtDate(r.data.to)}`}</T> : null}
          </View>
          {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : rows.map((x, i) => {
            const y = what(x, into.by);
            return (
              <Card key={i} title={y.name} bodyStyle={{ gap: 4 }}>
                {y.sub ? <T size="xs" muted>{y.sub}</T> : null}
                <Figures r={x} />
                {x.first_at ? <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('First shown')}</T><T size="sm">{fmtDateTime(x.first_at)}</T></View> : null}
                {x.last_at ? <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Last shown')}</T><T size="sm">{fmtDateTime(x.last_at)}</T></View> : null}
              </Card>
            );
          })}
          {not ? <T size="sm" muted>{`${t('Screens that did not show it')}: ${not}`}</T> : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: color.bg },
  head: { flexDirection: 'row', alignItems: 'center', padding: space.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.line },
});
