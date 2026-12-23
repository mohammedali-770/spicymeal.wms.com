// Add screens: choose the branches and the screen numbers; each new screen gets a login, shown once.
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { LoginsSheet } from '@/components/MscUi';
import { useMsc } from '@/components/MscTabs';
import { Failed, os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import type { MsLogin } from '@/lib/msc-core';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

export default function AddScreens() {
  const { t } = useSession();
  const qc = useQueryClient();
  const { o, pl } = useMsc();
  const [br, setBr] = useState<number[]>([]);
  const [slots, setSlots] = useState<number[]>([1, 2]);
  const [playlist, setPlaylist] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [made, setMade] = useState<MsLogin[] | null>(null);
  const add = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api<{ made: MsLogin[] }>('POST', '/api/menu-screens/screens', { branch_ids: br, slots, playlist_id: playlist || null });
      await qc.invalidateQueries({ queryKey: ['msc'] });
      if (r.made.length) setMade(r.made); else setErr('Every branch chosen already has those screens');
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const flip = (list: number[], v: number) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  return (
    <Screen>
      <TopBar title={t('Add screens')} icon="tv-outline" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={os.wrap}>
        <PageHead title={t('Add screens')} icon="tv-outline" />
        {o.isPending || pl.isPending ? <Loading /> : o.isError ? <Failed error={o.error} retry={() => { void o.refetch(); }} /> : <>
          <Card title={t('Branches')} right={<Button small kind="plain" label={t('All branches')} onPress={() => setBr(o.data.branches.map((b) => b.id))} />} bodyStyle={{ gap: 4 }}>
            {o.data.branches.map((b) => <Toggle key={b.id} on={br.includes(b.id)} label={b.branch_name} onChange={() => setBr(flip(br, b.id))} />)}
          </Card>
          <Card title={t('Screens in each branch')} bodyStyle={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
              {[1, 2, 3, 4].map((n) => <Toggle key={n} on={slots.includes(n)} label={`${t('Screen')} ${n}`} onChange={() => setSlots(flip(slots, n).sort())} />)}
            </View>
          </Card>
          <Card bodyStyle={{ gap: space.sm }}>
            <Choose label={t('Playlist to start with')} value={playlist} onChange={setPlaylist}
              options={[{ value: '', label: t('Nothing (the screen shows the logo)') }, ...(pl.data?.playlists ?? []).filter((x) => x.active).map((x) => ({ value: String(x.id), label: x.name }))]} />
            <T size="xs" muted>{t('A branch that already has a screen with that number keeps it.')}</T>
            {err ? <Note tone="bad">{t(err)}</Note> : null}
            <Button label={br.length ? `${t('Add screens')} (${br.length * slots.length})` : t('Add screens')} icon="add" busy={busy} disabled={!br.length || !slots.length} onPress={() => { void add(); }} />
          </Card>
        </>}
      </ScrollView>
      <LoginsSheet made={made} onClose={() => { setMade(null); router.back(); }} />
    </Screen>
  );
}
