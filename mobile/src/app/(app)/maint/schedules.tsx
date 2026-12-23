// Mandatory Schedules, native (the website's Schedules): repeating work; a job is made before each due date.
// The supervisor adds and edits them.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetField, type SheetSpec } from '@/components/FormSheet';
import { activeField, contractorOptions, locFields, Place, techOptions } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { priorityLabel, type Meta } from '@/lib/maint-core';
import { every, isOn, scheduleValues, UNITS, withActive, type Schedule } from '@/lib/maint-reg-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function Schedules() {
  const { t, user } = useSession();
  const sup = user?.role === 'MAINT_SUPERVISOR';
  const meta = useQuery({ queryKey: ['maint', 'meta'], queryFn: () => api<Meta & { doc_types: string[] }>('GET', '/api/maint/meta') });
  const list = useQuery({ queryKey: ['maint', 'schedules'], queryFn: () => api<Schedule[]>('GET', '/api/maint/schedules') });
  useFocusEffect(useCallback(() => { void list.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const today = user?.today ?? '';

  const edit = (s: Schedule | null) => {
    const m = meta.data;
    if (!m) return;
    const v = scheduleValues(s, today);
    const base: SheetField[] = [
      { name: 'title', label: t('Work to do'), required: true, placeholder: t('e.g. Van oil change and service') },
      { name: 'category', label: t('Type'), kind: 'choose', options: m.categories.map((c) => ({ value: c.code, label: t(c.label) })) },
      { name: 'priority', label: t('Priority'), kind: 'choose', options: m.priorities.map((p) => ({ value: p, label: t(priorityLabel(p)) })) },
      ...locFields(m, t, s),
      { name: 'every_n', label: t('Repeat every'), kind: 'number', required: true },
      { name: 'every_unit', label: t('Unit'), kind: 'choose', options: UNITS.map(([value, l]) => ({ value, label: t(l) })) },
      { name: 'next_due', label: t('Next due date'), kind: 'date', required: true },
      { name: 'lead_days', label: t('Create the job … days before'), kind: 'number' },
      { name: 'tech_id', label: t('Technician'), kind: 'choose', options: techOptions(m, t) },
      { name: 'contractor_id', label: t('Contractor'), kind: 'choose', options: contractorOptions(m, t) },
      { name: 'details', label: t('Checklist / details'), kind: 'long' },
      ...activeField(t('Status'), s ? [['1', t('Active')], ['', t('Paused')]] : null),
    ];
    const fields = base.map((f) => ({ ...f, value: v[f.name] ?? '' }));
    setSheet({
      title: s ? `${t('Edit')}: ${s.title}` : t('Add schedule'), ok: t('Save'), done: 'Schedule saved', fields,
      save: async (x) => { await api(s ? 'PUT' : 'POST', `/api/maint/schedules${s ? `/${s.id}` : ''}`, withActive(x, !!s)); },
    });
  };

  return (
    <Screen>
      <TopBar title={t('Mandatory Schedules')} icon="calendar" onBack={() => (router.canGoBack() ? router.back() : router.replace('/maint'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { void list.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Mandatory Schedules')} sub={t('Repeating work — a job is created automatically before each due date')} icon="calendar" />
        {sup ? <Button icon="add" label={t('Add schedule')} onPress={() => edit(null)} disabled={!meta.data} /> : null}
        {list.isPending ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => { void list.refetch(); }} /> : list.data.length ? list.data.map((s) => {
          const [ph, vars] = every(s);
          const late = s.next_due < today;
          return (
            <Card key={s.id} title={s.title} style={isOn(s.active) ? undefined : { opacity: 0.65 }}
              right={sup ? <Button small kind="plain" label={t('Edit')} onPress={() => edit(s)} disabled={!meta.data} /> : undefined} bodyStyle={{ gap: 6 }}>
              <T size="sm" muted>{t(s.category_label)}{isOn(s.active) ? '' : ` · ${t('paused')}`}{isOn(s.active) && isOn(s.asset_retired) ? ` · ${t('Retired: no new jobs')}` : ''}</T>
              <T size="sm"><Place type={s.location_type} branch={s.location_name} />{s.asset_name ? ` · ${s.asset_name}` : ''}</T>
              <View style={os.row}>
                <Badge label={t(ph, vars)} tone="navy" dot={false} />
                <T size="xs" muted>{t('job created {n} day(s) ahead', { n: s.lead_days })}</T>
              </View>
              <View style={os.row}>
                <T size="sm" weight="600" color={late ? color.bad : color.ink}>{t('Next due')} {fmtDate(s.next_due)}</T>
                <View style={{ flex: 1 }} />
                <T size="sm" muted>{s.tech_name || s.contractor_name || '—'}</T>
              </View>
              <View style={os.row}>
                {s.open_job_id ? <Button small kind="dark" label={t('Open job')} onPress={() => router.push({ pathname: '/maint/[id]', params: { id: String(s.open_job_id) } })} /> : null}
                <T size="xs" muted>{t('{n} job(s) so far', { n: s.jobs })}</T>
              </View>
            </Card>
          );
        }) : <Empty icon="calendar-outline" text={t('No schedules yet. Add things like vehicle services, fire extinguisher checks, AC filter cleaning or pest control.')} />}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void list.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
