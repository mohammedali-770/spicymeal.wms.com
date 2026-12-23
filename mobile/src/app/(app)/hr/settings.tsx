// HR settings, native (the website's HrSettings): attendance rules, pay, GOSI rates and documents and letters.
// HR changes them (written to the change log); accounts, the CFO and the administrator can read them.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { isHrM, SETTINGS_FORM, settingsBody, settingValues } from '@/lib/hr-core';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

export default function HrSettings() {
  const { t, user } = useSession();
  const ro = !isHrM(user?.role);
  const r = useQuery({ queryKey: ['hr', 'settings'], queryFn: () => api<{ settings: Record<string, unknown> }>('GET', '/api/hr/settings') });
  const [v, setV] = useState<Record<string, string>>({});
  const [start, setStart] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (r.data) { const x = settingValues(r.data.settings); setV(x); setStart(x); } }, [r.data]);
  const dirty = Object.keys(v).some((k) => v[k] !== start[k]);
  useLeaveGuard(dirty && !busy, 'Leave without saving?', 'The settings you changed are not saved.');
  const set = (k: string) => (x: string) => setV((o) => ({ ...o, [k]: x }));
  const save = () => {
    setBusy(true);
    api('PUT', '/api/hr/settings', settingsBody(v)).then(() => { setStart(v); Alert.alert(t('Saved')); return r.refetch(); })
      .catch((e: Error) => Alert.alert(t('Not sent'), t(e.message))).finally(() => setBusy(false));
  };
  return (
    <Screen>
      <TopBar title={t('HR Settings')} icon="settings" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        <PageHead title={t('HR Settings')} sub={t('Changes are written to the change log.')} icon="settings" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : SETTINGS_FORM.map(([title, fields]) => (
          <Card key={title} title={t(title)} bodyStyle={{ gap: space.sm }}>
            {title === 'GOSI' ? <Note tone="warn">{t('Check these rates with GOSI before the first payroll: they changed for new Saudi employees from July 2024.')}</Note> : null}
            {fields.map(([k, label, kind]) => kind === 'yesno' ? (
              <Choose key={k} label={t(label)} value={v[k] ?? ''} onChange={ro ? () => undefined : set(k)} options={[{ value: 'true', label: t('Yes') }, { value: 'false', label: t('No') }]} />
            ) : (
              <Field key={k} label={t(label)} value={v[k] ?? ''} onChangeText={set(k)} editable={!ro}
                keyboardType={kind === 'number' ? 'number-pad' : kind === 'decimal' ? 'decimal-pad' : 'default'} />
            ))}
          </Card>
        ))}
        {!ro && r.data ? <Button icon="checkmark" label={t('Save')} busy={busy} disabled={!dirty} onPress={save} /> : null}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
