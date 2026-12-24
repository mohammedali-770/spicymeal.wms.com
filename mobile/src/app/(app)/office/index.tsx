// The office overview, native (the website's #/home for the administrator, accounts, the CFO and HR): the tiles that
// say what is waiting, the main action, and for accounts and the CFO the top branches this month.
// Each tile opens its screen (natively once the app has it, else the website).
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { openScreen } from '@/components/Launcher';
import { Tiles } from '@/components/OfficeUi';
import { Failed, os } from '@/components/OrdersUi';
import { Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { isHidden } from '@/lib/apps';
import { hrNav } from '@/lib/apps-core';
import { monthName } from '@/lib/me-core';
import { adminTiles, cutoff, financeTiles, hrTiles, officeOf, sarText, type AdminHome, type FinanceHome, type HrHome } from '@/lib/office-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

const PATH = { admin: '/api/admin/home', finance: '/api/finance/home', hr: '/api/hr/home' } as const;

export default function Office() {
  const { view } = useLocalSearchParams<{ view?: string }>();
  const { t, lang, user } = useSession();
  // ?view=hr: the HR overview (the website's #/hr) for accounts, the CFO and the administrator too
  const kind = view === 'hr' ? 'hr' : officeOf(user?.role);
  const cfo = user?.role === 'CFO';
  const q = useQuery({ queryKey: ['office', kind], enabled: !!kind, queryFn: () => api<AdminHome & FinanceHome & HrHome>('GET', PATH[kind!]) });
  // Back from a screen that changed something (an approval, a check): the numbers are fetched again.
  useFocusEffect(useCallback(() => { if (kind) void q.refetch(); }, [kind])); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (href: string) => openScreen(href, user?.role);
  const month = (ym: string) => monthName(ym, lang);
  const title = kind === 'admin' ? 'Administration' : kind === 'hr' ? 'HR' : cfo ? 'CFO' : 'Accounts';
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const top = <TopBar title={t(title)} icon="grid-outline" onBack={back} />;
  if (!kind) return <Screen>{top}<View style={os.wrap}><Note tone="warn">{t('Not available for your role')}</Note></View></Screen>;
  if (q.isPending) return <Screen>{top}<Loading /></Screen>;
  if (q.isError) return <Screen>{top}<Failed error={q.error} retry={() => void q.refetch()} /></Screen>;
  const h = q.data;

  let sub = '', action: { label: string; href: string } | null = null, body: React.ReactNode = null;
  if (kind === 'admin') {
    const c = cutoff(h.settings);
    sub = t('Users, branches, items and settings');
    action = { label: 'Open the dashboard', href: '#/dashboard' };
    body = <>
      <Tiles tiles={adminTiles(h)} onOpen={open} />
      <Card>
        <View style={os.row}>
          <View style={{ flex: 1 }}>
            <T size="sm" muted>{t('Order cut-off')}</T>
            <T weight="600">{c.time ? `${c.time} · ${t(c.phrase)}` : t(c.phrase)}</T>
          </View>
          <Button small kind="plain" label={t('Edit')} onPress={() => open('#/settings')} />
        </View>
      </Card>
    </>;
  } else if (kind === 'finance') {
    sub = `${month(h.month)} · ${t('today')} ${fmtDate(h.today)}`;
    action = cfo ? { label: 'Review payment requests', href: '#/requests?status=SUBMITTED' } : { label: 'New payment request', href: '#/requests/new' };
    body = <>
      <Tiles tiles={financeTiles(h, cfo, month)} onOpen={open} />
      <Card title={t('Top branches this month')} right={<Button small kind="plain" label={t('All branches')} onPress={() => open('#/summary')} />}>
        {h.top_branches.length ? h.top_branches.map((b) => (
          <Pressable key={b.branch_id} onPress={() => open(`#/statement?branch_id=${b.branch_id}&month=${h.month}`)} accessibilityRole="button"
            style={({ pressed }) => [{ gap: 2, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: color.line }, pressed && { opacity: 0.7 }]}>
            <View style={os.row}><T weight="700" style={{ flex: 1 }}>{b.branch_name}</T><T weight="700">{sarText(b.total_value_h)}</T></View>
            <T size="xs" muted>
              {`${t('Warehouse')} ${sarText(b.wh_value_h)} · ${t('Factory')} ${sarText(b.fac_value_h)}`}{b.returned_qty ? ` · ${t('Returned')} ${sarText(-b.returned_value_h || 0)}` : ''}
            </T>
          </Pressable>
        )) : <T muted>{t('No valued issues yet this month. Add item cost prices to see values.')}</T>}
      </Card>
    </>;
  } else {
    sub = `${t('Today')} ${fmtDate(h.today)}`;
    if (user?.role === 'HR_MANAGER') action = { label: 'Requests waiting', href: '#/hr/requests' };
    body = <>
      <Tiles tiles={hrTiles(h, user?.role === 'HR_MANAGER', month)} onOpen={open} />
      {user?.role === 'HR_MANAGER' ? (
        <Note tone="info">{t('Before go-live: check the leave figures and GOSI rates in HR settings, pin each workplace on the map in Workplaces, and give each employee a login from their file.')}</Note>
      ) : null}
      {/* the HR menu this person has (the website's side menu) */}
      <View style={[os.row, { flexWrap: 'wrap' }]}>
        {(user ? hrNav(user) : []).filter(([href]) => href.startsWith('#/hr/') && !isHidden(user, href)).map(([href, words]) => (
          <Button key={href} small kind="plain" label={t(words)} onPress={() => open(href)} />
        ))}
      </View>
    </>;
  }

  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 40 }]} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={color.accent} />}>
        <T muted>{sub}</T>
        {action ? <Button icon="arrow-forward" label={t(action.label)} onPress={() => open(action!.href)} /> : null}
        {body}
      </ScrollView>
    </Screen>
  );
}
