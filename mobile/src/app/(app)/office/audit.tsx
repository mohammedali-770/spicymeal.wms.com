// Change Log (the website's #/audit, accounts and the CFO): who changed what and when. Entries cannot be edited or
// deleted. The period starts as the last 7 days (the server's choice); filters by action, person and words.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Share, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { openScreen } from '@/components/Launcher';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { actionName, auditLink, auditQuery, changeLines, type AuditPage } from '@/lib/admin2-core';
import { ROLE_LABEL as ROLE_WORD } from '@/lib/hr-core';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Filter = { from: string; to: string; action: string; user_id: string; q: string };

export default function AuditLog() {
  const { t, user } = useSession();
  const p = useLocalSearchParams<Partial<Filter>>();
  const applied: Filter = { from: p.from ?? '', to: p.to ?? '', action: p.action ?? '', user_id: p.user_id ?? '', q: p.q ?? '' };
  const r = useQuery({ queryKey: ['audit', applied], queryFn: () => api<AuditPage>('GET', `/api/finance/audit?${auditQuery(applied)}`) });
  const [f, setF] = useState<Filter>(applied);
  // the period the server chose fills the date fields
  useEffect(() => { if (r.data) setF((x) => ({ ...x, from: x.from || r.data.from, to: x.to || r.data.to })); }, [r.data]);
  const name = (a: string) => { const n = actionName(a); return n.known ? t(n.text) : n.text; };
  const d = r.data;
  const share = () => {
    if (!d) return;
    const rows = [[t('When'), t('User'), t('Role'), t('Action'), t('Details')].join('\t'),
      ...d.entries.map((a) => [fmtDateTime(a.at), a.user_name || t('System'), a.user_role ? t(ROLE_WORD[a.user_role] ?? a.user_role) : '', name(a.action), a.summary].join('\t'))];
    void Share.share({ message: rows.join('\n'), title: `change-log-${d.from}-to-${d.to}` });
  };
  return (
    <Screen>
      <TopBar title={t('Change Log')} icon="time-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Change Log')} sub={t('Who changed what and when: entries cannot be edited or deleted')} icon="time-outline" />
        <Card bodyStyle={{ gap: space.md }}>
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            <View style={[os.row, { gap: 6 }]}><T size="sm" color={color.ink2}>{t('From')}</T><DateTimeField mode="date" label={t('From')} value={f.from} onChange={(x) => setF({ ...f, from: x })} /></View>
            <View style={[os.row, { gap: 6 }]}><T size="sm" color={color.ink2}>{t('To')}</T><DateTimeField mode="date" label={t('To')} value={f.to} onChange={(x) => setF({ ...f, to: x })} /></View>
          </View>
          <Choose label={t('Action')} value={f.action} onChange={(x) => setF({ ...f, action: x })} none={t('All')} options={(d?.actions ?? []).map((a) => ({ value: a, label: name(a) }))} />
          <Choose label={t('User')} value={f.user_id} onChange={(x) => setF({ ...f, user_id: x })} none={t('All')} options={(d?.users ?? []).map((u) => ({ value: String(u.id), label: u.name }))} />
          <Field label={t('Contains')} value={f.q} onChangeText={(x) => setF({ ...f, q: x })} placeholder={t('e.g. W0001, Jish, PR-2026')} maxLength={60} />
          <View style={os.row}>
            <Button small icon="search" label={t('Show')} onPress={() => router.setParams({ ...f })} style={{ flex: 1 }} />
            {d?.entries.length ? <Button small kind="plain" icon="share-outline" label={t('Share the list')} onPress={share} /> : null}
          </View>
        </Card>
        {r.isPending ? <Loading /> : r.isError || !d ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} />
          : !d.entries.length ? <Empty icon="time-outline" text={t('No changes in this period.')} /> : <>
            <Card>
              {d.entries.map((a) => {
                const link = auditLink(a);
                const lines = changeLines(a.details);
                return (
                  <Pressable key={a.id} disabled={!link} onPress={() => link && openScreen(link, user?.role)} accessibilityRole={link ? 'button' : undefined}
                    style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4 }}>
                    <View style={[os.row, { flexWrap: 'wrap' }]}>
                      <Badge label={name(a.action)} tone="plain" dot={false} />
                      <T size="xs" muted style={{ flex: 1, textAlign: 'right' }}>{fmtDateTime(a.at)}</T>
                    </View>
                    <T size="sm">{a.summary}</T>
                    {lines.map((c, i) => <T key={i} size="xs" muted>{`${c.label}: ${c.from} → ${c.to}`}</T>)}
                    <T size="xs" muted>{[a.user_name || t('System'), a.user_role ? t(ROLE_WORD[a.user_role] ?? a.user_role) : ''].filter(Boolean).join(' · ')}{link ? <T size="xs" color={color.accent} weight="600">{`  ${t('View')} ›`}</T> : null}</T>
                  </Pressable>
                );
              })}
            </Card>
            {d.entries.length >= 1000 ? <Note tone="info">{t('Showing the latest 1000: narrow the filter.')}</Note> : null}
          </>}
      </ScrollView>
    </Screen>
  );
}
