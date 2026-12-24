// "GR Tasks" (the website's #/gr/tasks): renewals, visas and other government work, each with a due date.
// The GR officer adds a task; the administrator and HR only look.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { ShareCsv } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { GrNav, GrTaskBadge, taskSheet } from '@/components/GrUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { GR_TASK_TABS, grCan, grLeft, taskRows, type GrMeta, type GrTask } from '@/lib/gr-core';
import { sarText } from '@/lib/office-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function GovTasks() {
  const p = useLocalSearchParams<{ status?: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const c = grCan(user?.role);
  const [status, setStatus] = useState(GR_TASK_TABS.some(([v]) => v === p.status) ? p.status! : '');
  const q = useQuery({ queryKey: ['gr', 'tasks', status], queryFn: () => api<GrTask[]>('GET', '/api/gr/tasks?status=' + status) });
  const m = useQuery({ queryKey: ['gr', 'meta'], queryFn: () => api<GrMeta>('GET', '/api/gr/meta'), enabled: c.gro });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const today = user?.today ?? '';

  return (
    <Screen>
      <TopBar title={t('GR Tasks')} icon="checkbox" onBack={() => (router.canGoBack() ? router.back() : router.replace('/gr'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <T muted>{t('Renewals, visas and other government work, each with a due date')}</T>
        <GrNav except="tasks" />
        <View style={os.row}>
          {c.gro && m.data ? <Button small label={t('New task')} icon="add" style={{ flex: 1 }}
            onPress={() => setSheet(taskSheet(t, m.data!, today, null, (id) => router.push({ pathname: '/gr/task/[id]', params: { id: String(id) } })))} /> : null}
          {q.data ? <ShareCsv name={`gr-tasks-${today}`} make={() => { const [h, ...r] = taskRows(q.data); return csvOf(h as string[], r); }} /> : null}
        </View>
        <Chips items={GR_TASK_TABS.map(([v, l]) => [v, t(l)] as [string, string])} value={status} onChange={setStatus} />
        {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : (q.data ?? []).map((x) => {
          const open = x.status === 'OPEN' || x.status === 'WAITING';
          const [lw, lv] = grLeft(x.days_left);
          return (
            <Pressable key={x.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/gr/task/[id]', params: { id: String(x.id) } })} style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <Card>
                <View style={os.row}>
                  <T size="sm" muted style={{ flex: 1 }}>{x.number}</T>
                  <GrTaskBadge status={x.status} />
                </View>
                <T weight="700">{x.title}</T>
                <T size="xs" muted>{t(x.kind_label)}</T>
                {x.staff_name || x.branch_name ? <T size="sm">{[x.staff_name, x.staff_no, x.branch_name].filter(Boolean).join(' · ')}</T> : null}
                <View style={os.row}>
                  <T size="sm" weight="700" color={x.overdue ? color.bad : color.ink} style={{ flex: 1 }}>{fmtDate(x.due_date) + (open ? ` · ${t(lw, lv)}` : '')}</T>
                  {x.fees_h ? <T size="sm" muted>{'SAR ' + sarText(x.fees_h)}</T> : null}
                </View>
                {x.return_by ? <T size="xs" color={x.late_return ? color.bad : color.ink3}>{`${t('Back by')} ${fmtDate(x.return_by)}`}</T> : null}
                {x.gov_ref ? <T size="xs" muted>{`${t('Government no.')} ${x.gov_ref}`}</T> : null}
              </Card>
            </Pressable>
          );
        })}
        {q.data && !q.data.length ? <Empty icon="checkbox-outline" text={t('No tasks here.')} /> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['gr'] }); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
