// "Government Relations" (the website's #/gr, and the GR officer's overview): every government paper that expires,
// employee papers from HR and licences and vehicle papers from Maintenance, soonest first. The GR officer adds a
// licence, records a renewal and starts a GR task from a paper; the administrator and HR only look.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, View } from 'react-native';
import { ShareCsv } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { docSheet, GrNav, renewSheet, startSheet } from '@/components/GrUi';
import { Tiles } from '@/components/OfficeUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { boardRows, filterBoard, GR_BOARD_TABS, GR_SOURCE_TABS, GR_SRC, grCan, grLeft, grRoute, grTiles, type GrHome, type GrMeta, type GrPaper } from '@/lib/gr-core';
import { DOC_STATE } from '@/lib/maint-reg-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function GovHome() {
  const p = useLocalSearchParams<{ status?: string; source?: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const c = grCan(user?.role);
  const h = useQuery({ queryKey: ['gr', 'home'], queryFn: () => api<GrHome>('GET', '/api/gr/home') });
  const b = useQuery({ queryKey: ['gr', 'board'], queryFn: () => api<GrPaper[]>('GET', '/api/gr/board') });
  const m = useQuery({ queryKey: ['gr', 'meta'], queryFn: () => api<GrMeta>('GET', '/api/gr/meta'), enabled: c.gro });
  const [status, setStatus] = useState(p.status ?? '');
  const [source, setSource] = useState(p.source ?? '');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const all = b.data ?? [];
  const list = filterBoard(all, status, source);
  const today = h.data?.today ?? user?.today ?? '';
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['gr'] }); };
  const open = (href: string) => {
    const r = grRoute(href, user?.role);
    if (!r) return;
    if (r.pathname === '/gr') setStatus(r.params?.status ?? ''); else router.push(r as never);
  };
  const stateWord = (s: string) => t(DOC_STATE[s]?.[0] ?? s);

  const head = h.data ? (
    <View style={{ gap: space.md, marginBottom: space.sm }}>
      <T muted>{`${t('Today')} ${fmtDate(h.data.today)} · ${t('Iqamas, passports, health certificates, licences and vehicle papers in one list')}`}</T>
      <GrNav except="board" />
      <Tiles tiles={grTiles(h.data)} onOpen={open} />
      <View style={os.row}>
        {c.gro && m.data ? <Button small label={t('Add licence or certificate')} icon="add" onPress={() => setSheet(docSheet(t, m.data!, null))} style={{ flex: 1 }} /> : null}
        <ShareCsv name={`gr-expiry-${h.data.today}`} make={() => { const [hd, ...r] = boardRows(list, stateWord); return csvOf(hd as string[], r); }} />
      </View>
      <Chips items={GR_BOARD_TABS.map(([v, l]) => [v, `${t(l)} ${v ? all.filter((r) => r.status === v).length : all.length}`] as [string, string])} value={status} onChange={setStatus} />
      <Chips items={GR_SOURCE_TABS.map(([v, l]) => [v, t(l)] as [string, string])} value={source} onChange={setSource} />
    </View>
  ) : undefined;

  const err = h.error ?? b.error;
  return (
    <Screen>
      <TopBar title={t('Government Relations')} icon="document-text" onBack={router.canGoBack() ? () => router.back() : undefined} />
      {err ? <Failed error={err} retry={() => { void h.refetch(); void b.refetch(); }} /> : h.isPending || b.isPending ? <Loading /> : (
        <FlatList data={list} keyExtractor={(r) => `${r.source}:${r.id}`} ListHeaderComponent={head} contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}
          refreshControl={<RefreshControl refreshing={h.isRefetching || b.isRefetching} onRefresh={() => { void h.refetch(); void b.refetch(); }} tintColor={color.accent} />}
          ListEmptyComponent={<Empty icon="document-text-outline" text={t('No government papers with an expiry date yet. Employee papers are added in HR; licences and vehicle papers here or in Maintenance.')} />}
          ListFooterComponent={<Note tone="info">{t('Employee papers (Iqama, ID, passport, health certificate, driving licence) are kept in each employee\'s file in HR. Licences, certificates and vehicle papers are the same list Maintenance sees.')}</Note>}
          renderItem={({ item: r }) => {
            const [st, tone] = DOC_STATE[r.status] ?? [r.status, 'plain'];
            const [lw, lv] = grLeft(r.days_left);
            return (
              <Card style={{ marginBottom: space.sm }}>
                <View style={os.row}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T weight="700">{r.title || r.label}</T>
                    <T size="xs" muted>{r.title ? r.label : t(GR_SRC[r.source])}</T>
                  </View>
                  <Badge label={t(st)} tone={tone} />
                </View>
                {r.source === 'HR' && r.staff_id ? (
                  <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/hr/person/[id]', params: { id: String(r.staff_id) } })}>
                    <T size="sm" color={color.accent}>{[r.who, r.staff_no].filter(Boolean).join(' · ')}</T>
                  </Pressable>
                ) : r.who ? <T size="sm">{r.who}</T> : null}
                <T size="sm" muted>{[r.place, r.reference].filter(Boolean).join(' · ') || '—'}</T>
                <View style={os.row}>
                  <T weight="700" color={r.status === 'EXPIRED' ? color.bad : color.ink} style={{ flex: 1 }}>{`${fmtDate(r.expires_on)} · ${t(lw, lv)}`}</T>
                  {r.task_id ? <Button small kind="plain" label={r.task_number ?? ''} onPress={() => router.push({ pathname: '/gr/task/[id]', params: { id: String(r.task_id) } })} />
                    : c.gro ? <Button small kind="plain" label={t('Start task')} onPress={() => setSheet(startSheet(t, r, today))} /> : null}
                </View>
                {c.gro && r.source === 'MAINT' && m.data ? (
                  <View style={os.row}>
                    <Button small label={t('Renewed')} icon="refresh" onPress={() => setSheet(renewSheet(t, r, today, fmtDate))} style={{ flex: 1 }} />
                    <Button small kind="plain" label={t('Edit')} onPress={() => setSheet(docSheet(t, m.data!, r))} style={{ flex: 1 }} />
                  </View>
                ) : null}
              </Card>
            );
          }} />
      )}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); refresh(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
