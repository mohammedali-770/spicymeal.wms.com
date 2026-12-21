import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar, ui } from '@/components/ui';
import type { Task } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';
import { hhmm, useCached } from '@/lib/useCached';

// Tasks from the warehouse manager. Mirrors DriverTasks on the website.
export default function DriverTasks() {
  const { t, lang, send } = useSession();
  const q = useCached<Task[]>('driver.tasks', '/api/driver/tasks');
  const qc = useQueryClient();
  const [doing, setDoing] = useState<Task | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  if (q.isPending) return <Screen><TopBar title={t('My Tasks')} icon="checkbox" /><Loading /></Screen>;
  if (q.isError || !q.data) {
    return <Screen><TopBar title={t('My Tasks')} icon="checkbox" /><View style={{ padding: space.lg, gap: space.md }}><Note tone="bad">{t(q.error?.message || 'Something went wrong')}</Note><Button label={t('Try again')} onPress={() => { void q.refetch(); }} /></View></Screen>;
  }
  const tasks = q.data.data;
  const open = tasks.filter((x) => x.status === 'OPEN');
  const finished = tasks.filter((x) => x.status !== 'OPEN').slice(0, 20);

  const markDone = async () => {
    if (!doing) return;
    setBusy(true);
    try {
      const how = await send({ method: 'POST', path: `/api/driver/tasks/${doing.id}/done`, body: { note }, label: `Task done: ${doing.title}` });
      setDoing(null);
      setNote('');
      if (how === 'queued') Alert.alert(t('Task done'), t('Saved on the phone. It will be sent when you are back online.'));
      await qc.invalidateQueries({ queryKey: ['driver.tasks'] });
      await qc.invalidateQueries({ queryKey: ['driver.route'] });
    } catch (e) {
      Alert.alert(t('Something went wrong'), t((e as Error).message));
    } finally { setBusy(false); }
  };

  return (
    <Screen>
      <TopBar title={t('My Tasks')} icon="checkbox" />
      <ScrollView contentContainerStyle={s.wrap} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <PageHead icon="checkbox" title={t('My Tasks')} sub={t('{n} open', { n: open.length })}
          updatedAt={hhmm(q.data.savedAt ?? new Date(q.dataUpdatedAt).toISOString())} onRefresh={() => { void q.refetch(); }} refreshing={q.isRefetching} />
        {q.data.savedAt ? <Note tone="info">{t('Showing what was saved at {t}', { t: hhmm(q.data.savedAt) })}</Note> : null}
        {open.length ? open.map((x) => (
          <Card key={x.id} edge={x.overdue ? color.accent : undefined}>
            <View style={[ui.row, { alignItems: 'flex-start' }]}>
              <T size="lg" weight="600" style={ui.grow}>{x.title}</T>
              {x.due_date ? <Badge tone={x.overdue ? 'bad' : 'plain'} dot={!!x.overdue} label={x.overdue ? `${t('Overdue')} · ${fmtDate(x.due_date)}` : t('Due {t}', { t: fmtDate(x.due_date) })} /> : null}
            </View>
            {x.details ? <T>{x.details}</T> : null}
            <T muted>{t('From {name}', { name: x.created_by_name })} · {fmtDateTime(x.created_at)}</T>
            <Button icon="checkmark" label={t('Mark done')} onPress={() => { setNote(''); setDoing(x); }} />
          </Card>
        )) : <Card><T muted style={{ textAlign: 'center' }}>{t('No open tasks.')}</T></Card>}
        {finished.length ? (
          <Card title={t('Recently finished')} bodyStyle={{ paddingVertical: 0, gap: 0 }}>
            {finished.map((x, i) => (
              <View key={x.id} style={[ui.row, { paddingVertical: 12, alignItems: 'flex-start' }, i > 0 && { borderTopWidth: 1, borderTopColor: color.line }]}>
                <View style={ui.grow}><T color={color.ink3}>{x.title}</T>{x.done_note ? <T size="sm" muted>{x.done_note}</T> : null}</View>
                <Badge tone={x.status === 'DONE' ? 'ok' : 'plain'} label={x.status === 'DONE' ? `${t('Done')} ${x.done_at ? fmtDateTime(x.done_at) : ''}` : t('Cancelled')} />
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>

      <Modal visible={!!doing} transparent animationType="fade" onRequestClose={() => setDoing(null)}>
        <View style={s.scrim}>
          <View style={[s.sheet, { direction: lang === 'ar' ? 'rtl' : 'ltr' }]}>
            <T size="lg" weight="600">{t('Done: {name}?', { name: doing?.title ?? '' })}</T>
            <Field label={t('Note (optional)')} value={note} onChangeText={setNote} multiline maxLength={500} />
            <View style={ui.row}>
              <Button label={t('Cancel')} kind="plain" onPress={() => setDoing(null)} style={ui.grow} />
              <Button label={t('Mark done')} onPress={markDone} busy={busy} style={ui.grow} />
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  scrim: { flex: 1, backgroundColor: 'rgba(48,33,34,.46)', justifyContent: 'center', padding: space.xl },
  sheet: { backgroundColor: color.panel, borderRadius: radius.xl, padding: space.xl, gap: space.lg, boxShadow: '0 8px 18px -4px rgba(48,33,34,0.12), 0 44px 96px -16px rgba(48,33,34,0.36)' },
});
