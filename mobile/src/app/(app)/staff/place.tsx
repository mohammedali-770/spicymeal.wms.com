// One workplace's facts (the website's #/staff/place?ref=…): its shifts and own shift times, opening hours and busy days,
// and how many people each job needs on each shift. Anything left empty stays "not recorded".
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { TimeOrNone } from '@/components/StaffUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { SF_DAY, SF_NEED, SF_PATTERN, badWhole, placeForm, type PlaceForm, type PlacePage } from '@/lib/staff-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function StaffPlace() {
  const { ref } = useLocalSearchParams<{ ref: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['staff', 'place', ref], queryFn: () => api<PlacePage>('GET', `/api/staff/place?ref=${encodeURIComponent(ref)}`) });
  const [start, setStart] = useState<PlaceForm | null>(null);
  const [v, setV] = useState<PlaceForm | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (r.data && !start) { const f = placeForm(r.data); setStart(f); setV(f); } }, [r.data, start]);
  const dirty = !!start && !!v && JSON.stringify(v) !== JSON.stringify(start);
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const d = r.data;
  const set = <K extends keyof PlaceForm>(k: K, x: PlaceForm[K]) => setV((s) => (s ? { ...s, [k]: x } : s));
  const setDay = (day: string, k: 'open' | 'close' | 'closed', x: string | boolean) => setV((s) => (s ? { ...s, hours: { ...s.hours, [day]: { ...s.hours[day], [k]: x } } } : s));
  const problem = !v ? '' : badWhole(v.ss_rank, 1, 99) ? t('Support priority must be a whole number from 1 to 99.')
    : Object.values(v.needs).some((x) => badWhole(x, 0, 40)) ? t('People needed must be a whole number from 0 to 40.') : '';
  const save = async () => {
    if (!v || problem) return;
    setBusy(true);
    try {
      await api('PUT', `/api/staff/place?ref=${encodeURIComponent(ref)}`, v);
      await qc.invalidateQueries({ queryKey: ['staff'] });
      release();
      Alert.alert(t('Saved'));
      router.back();
    } catch (e) { Alert.alert(t('Not saved'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  return (
    <Screen>
      <TopBar title={d?.label ?? t('Workplace')} icon="business-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/staff/places'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        {r.isPending || (d && !v) ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d && v ? <>
          <PageHead title={d.label} sub={t(d.branch ? 'Branch' : 'Workplace (not a branch)')} icon="business-outline" />
          <Card bodyStyle={{ gap: space.md }}>
            <Choose label={t('Shifts')} value={v.shift_pattern} none={t('Not recorded')} options={Object.entries(SF_PATTERN).map(([k, l]) => ({ value: k, label: t(l) }))} onChange={(x) => set('shift_pattern', x)} />
            <Field label={t('Support services priority (1 = gets support first)')} value={v.ss_rank} onChangeText={(x) => set('ss_rank', x)} keyboardType="number-pad" maxLength={2} />
            <TimeOrNone label={t('Day shift from')} value={v.day_start} onChange={(x) => set('day_start', x)} />
            <TimeOrNone label={t('Day shift to')} value={v.day_end} onChange={(x) => set('day_end', x)} />
            <TimeOrNone label={t('Evening shift from')} value={v.eve_start} onChange={(x) => set('eve_start', x)} />
            <TimeOrNone label={t('Evening shift to')} value={v.eve_end} onChange={(x) => set('eve_end', x)} />
            <T size="xs" muted>{t('Leave the shift times empty to use the times on the Rules page.')}</T>
          </Card>
          <Card title={t('Opening hours')} bodyStyle={{ gap: space.sm }}>
            {d.days.map((day) => {
              const h = v.hours[day];
              return (
                <View key={day} style={{ gap: space.xs, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line }}>
                  <View style={os.line}>
                    <T weight="700" style={{ flex: 1 }}>{t(SF_DAY[day] ?? day)}</T>
                    <Toggle on={h.closed} onChange={(x) => setDay(day, 'closed', x)} label={t('Closed all day')} tone={color.bad} />
                  </View>
                  {!h.closed ? <>
                    <TimeOrNone label={t('Opens')} value={h.open} onChange={(x) => setDay(day, 'open', x)} />
                    <TimeOrNone label={t('Closes')} value={h.close} onChange={(x) => setDay(day, 'close', x)} />
                  </> : null}
                  <Choose label={t('Busy rank (1 = busiest)')} value={v.busy[day]} none="—" options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: String(n), label: String(n) }))}
                    onChange={(x) => set('busy', { ...v.busy, [day]: x })} />
                </View>
              );
            })}
            <T size="xs" muted>{t('A closing time after midnight is fine (for example 01:00).')}</T>
          </Card>
          <Card title={t('People needed on each shift')} bodyStyle={{ gap: space.sm }}>
            {d.need_roles.map((role) => (
              <View key={role} style={{ gap: space.xs }}>
                <T weight="600">{t(SF_NEED[role] ?? role)}</T>
                <View style={[os.row, { gap: space.sm }]}>
                  {(['day', 'eve'] as const).map((s) => (
                    <View key={s} style={{ flex: 1 }}>
                      <Field label={t(s === 'day' ? 'Day shift' : 'Evening shift')} value={v.needs[`${role}_${s}`]} keyboardType="number-pad" maxLength={2}
                        onChangeText={(x) => set('needs', { ...v.needs, [`${role}_${s}`]: x })} />
                    </View>
                  ))}
                </View>
              </View>
            ))}
            <T size="xs" muted>{t('Empty means not recorded. 0 means nobody is needed.')}</T>
          </Card>
          <Card bodyStyle={{ gap: space.md }}>
            <Field label={t('Note')} value={v.note} onChangeText={(x) => set('note', x)} maxLength={1000} multiline />
            {problem ? <Note tone="bad">{problem}</Note> : null}
            <Button label={t('Save')} icon="checkmark" busy={busy} disabled={!dirty || !!problem} onPress={() => { void save(); }} />
            {!dirty ? <T size="xs" muted>{t('Nothing has changed yet.')}</T> : null}
          </Card>
        </> : null}
      </ScrollView>
    </Screen>
  );
}
