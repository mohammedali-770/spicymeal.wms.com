// Applications (the website's #/applications, administrator only): which applications the others see. A hidden one
// leaves everyone else's menus; administrators keep it. Each switch saves at once.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Jewel } from '@/components/Launcher';
import { os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Badge, Card, Note, PageHead, Screen, T, TopBar, ui } from '@/components/ui';
import { api } from '@/lib/api';
import { appChoices, trApp } from '@/lib/apps';
import { ROLE_LABEL } from '@/lib/hr-core';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

export default function AdminApplications() {
  const { t, lang, user, setHiddenApps } = useSession();
  const rows = useMemo(appChoices, []);
  const [busy, setBusy] = useState<string | null>(null);
  const off = user?.hidden_apps ?? [];
  const change = async (id: string, shown: boolean) => {
    if (busy) return;
    setBusy(id);
    try { setHiddenApps((await api<{ hidden: string[] }>('PUT', `/api/admin/apps/${id}`, { shown })).hidden); } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(null); }
  };
  return (
    <Screen>
      <TopBar title={trApp(lang, 'Applications')} icon="apps" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap}>
        <PageHead title={trApp(lang, 'Applications')} sub={t('Choose what the others see. A hidden application leaves their menus and search; administrators still see it.')} icon="apps" />
        {rows.map((a) => (
          <Card key={a.id}>
            <View style={[ui.row, { gap: space.md }]}>
              <Jewel id={a.id} icon={a.icon} size={40} />
              <View style={ui.grow}>
                <T weight="600">{trApp(lang, a.name)}</T>
                <T size="xs" muted>{a.roles.length ? a.roles.map((r) => t(ROLE_LABEL[r] ?? r)).join(lang === 'ar' ? '، ' : ', ') : t('Only administrators')}</T>
              </View>
              {a.locked ? <Badge label={t('Always shown')} tone="plain" />
                : a.roles.length ? <View style={{ opacity: busy === a.id ? 0.5 : 1 }}><Toggle on={!off.includes(a.id)} onChange={(on) => { void change(a.id, on); }} label={t(off.includes(a.id) ? 'Hidden' : 'Shown')} /></View> : null}
            </View>
          </Card>
        ))}
        <Note tone="info">{t('This changes what people see, not what their role is allowed to do. Nothing is deleted, and showing an application again brings it back as it was.')}</Note>
      </ScrollView>
    </Screen>
  );
}
