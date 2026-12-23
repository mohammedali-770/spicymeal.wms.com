// A playlist: its name, its pictures and videos in playing order (pictures for the seconds chosen, videos to the end),
// and whether it is switched on. Tap a picture or video below to add it at the end.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { useMsc } from '@/components/MscTabs';
import { MsThumb } from '@/components/MscUi';
import { Failed, os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { moveItem, type MsMedia } from '@/lib/msc-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

interface Row { media_id: number; seconds: string }

export default function Playlist() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const { pl } = useMsc();
  const media = useQuery({ queryKey: ['msc', 'media'], queryFn: () => api<{ media: MsMedia[] }>('GET', '/api/menu-screens/media') });
  const x = id ? pl.data?.playlists.find((p) => String(p.id) === id) : undefined;
  const [name, setName] = useState('');
  const [active, setActive] = useState(true);
  const [items, setItems] = useState<Row[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('The playlist is not saved.'));
  useEffect(() => {
    if (x) { setName(x.name); setActive(!!x.active); setItems(x.items.map((i) => ({ media_id: i.media_id, seconds: String(i.seconds) }))); }
  }, [x?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = new Map((media.data?.media ?? []).map((m) => [m.id, m]));
  const change = (next: Row[]) => { setItems(next); setDirty(true); };
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const body: Record<string, unknown> = { name, items: items.map((i) => ({ media_id: i.media_id, seconds: Number(i.seconds) || 10 })) };
      if (x) body.active = active;
      await api(x ? 'PUT' : 'POST', x ? `/api/menu-screens/playlists/${x.id}` : '/api/menu-screens/playlists', body);
      await qc.invalidateQueries({ queryKey: ['msc'] });
      release();
      router.back();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const title = t(x ? 'Edit playlist' : 'New playlist');
  return (
    <Screen>
      <TopBar title={title} icon="albums-outline" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        <PageHead title={title} icon="albums-outline" />
        {pl.isPending || media.isPending ? <Loading /> : pl.isError ? <Failed error={pl.error} retry={() => { void pl.refetch(); }} /> : media.isError ? <Failed error={media.error} retry={() => { void media.refetch(); }} />
          : id && !x ? <Note tone="bad">{t('Playlist not found')}</Note> : <>
          <Card bodyStyle={{ gap: space.sm }}>
            <Field label={t('Name')} value={name} onChangeText={(v) => { setName(v); setDirty(true); }} maxLength={80} placeholder={t('Main menu')} />
            {x ? <Toggle on={active} label={t('Switched on')} onChange={(v) => { setActive(v); setDirty(true); }} /> : null}
          </Card>
          <Card title={t('Plays in this order')} bodyStyle={{ gap: 0 }}>
            {items.length ? items.map((it, i) => {
              const m = byId.get(it.media_id);
              return (
                <View key={`${it.media_id}-${i}`} style={s.item}>
                  <T size="xs" muted style={{ width: 18 }}>{String(i + 1)}</T>
                  <MsThumb m={m} w={72} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <T size="sm" weight="500" numberOfLines={2}>{m?.title ?? '?'}</T>
                    {m?.kind === 'IMAGE' ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <TextInput value={it.seconds} onChangeText={(v) => change(items.map((r, k) => (k === i ? { ...r, seconds: v.replace(/\D/g, '') } : r)))}
                          keyboardType="number-pad" style={s.sec} accessibilityLabel={t('seconds')} maxLength={4} />
                        <T size="xs" muted>{t('seconds')}</T>
                      </View>
                    ) : <T size="xs" muted>{t('Plays to the end')}</T>}
                  </View>
                  <View style={{ gap: 4 }}>
                    <Pressable onPress={() => change(moveItem(items, i, -1))} disabled={!i} accessibilityRole="button" accessibilityLabel={t('Up')} style={[s.arrow, !i && { opacity: 0.3 }]}><T>↑</T></Pressable>
                    <Pressable onPress={() => change(moveItem(items, i, 1))} disabled={i === items.length - 1} accessibilityRole="button" accessibilityLabel={t('Down')} style={[s.arrow, i === items.length - 1 && { opacity: 0.3 }]}><T>↓</T></Pressable>
                  </View>
                  <Pressable onPress={() => change(items.filter((_, k) => k !== i))} accessibilityRole="button" accessibilityLabel={t('Take out')} style={s.arrow}><T color={color.bad}>✕</T></Pressable>
                </View>
              );
            }) : <T size="sm" muted>{t('Tap pictures and videos below to add them')}</T>}
          </Card>
          <Card title={t('Add')} bodyStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {(media.data?.media ?? []).map((m) => (
              <Pressable key={m.id} onPress={() => change([...items, { media_id: m.id, seconds: '10' }])} accessibilityRole="button" accessibilityLabel={`${t('Add')} ${m.title}`} style={s.add}>
                <MsThumb m={m} w={96} />
                <T size="xs" numberOfLines={1} style={{ maxWidth: 96 }}>{m.title}</T>
              </Pressable>
            ))}
          </Card>
          {err ? <Note tone="bad">{t(err)}</Note> : null}
          <Button label={t('Save')} icon="checkmark" busy={busy} disabled={!name.trim() || !items.length} onPress={() => { void save(); }} />
        </>}
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  sec: { width: 64, height: 34, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, paddingHorizontal: 8, color: color.ink, backgroundColor: color.panel },
  arrow: { width: 34, height: 34, borderRadius: radius.md, borderWidth: 1, borderColor: color.line2, alignItems: 'center', justifyContent: 'center' },
  add: { padding: 6, borderRadius: radius.md, borderWidth: 1, borderColor: color.line, gap: 4, alignItems: 'center' },
});
