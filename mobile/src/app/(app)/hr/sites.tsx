// Workplaces on the map, native (the website's HrSites): the pin and distance each workplace allows for clocking in.
// Stand at the workplace and press "Use where I am", or type the latitude and longitude from a map.
import { useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, RefreshControl, ScrollView, View } from 'react-native';
import { Failed, os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { coord, type Sites } from '@/lib/hr-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Row = { lat: string; lng: string; rad: string };

export default function HrSites() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['hr', 'sites'], queryFn: () => api<Sites>('GET', '/api/hr/sites') });
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (!r.data) return;
    setRows(Object.fromEntries(r.data.places.map((p) => [p.ref, { lat: p.site ? String(p.site.lat) : '', lng: p.site ? String(p.site.lng) : '', rad: String(p.site?.radius_m ?? r.data.default_radius) }])));
  }, [r.data]);
  const set = (ref: string, k: keyof Row) => (v: string) => setRows((o) => ({ ...o, [ref]: { ...o[ref], [k]: v } }));
  const here = async (ref: string) => {
    setBusy(`here${ref}`);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) throw new Error('Allow location to use where you are.');
      const w = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setRows((o) => ({ ...o, [ref]: { ...o[ref], lat: w.coords.latitude.toFixed(6), lng: w.coords.longitude.toFixed(6) } }));
      Alert.alert(t('Found within {n} m', { n: Math.round(w.coords.accuracy ?? 0) }));
    } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(null); }
  };
  const save = (ref: string) => {
    const x = rows[ref];
    const lat = coord(x.lat, 90), lng = coord(x.lng, 180);
    if (lat == null || lng == null) { Alert.alert(t('Type a latitude and longitude, or use where you are.')); return; }
    setBusy(`save${ref}`);
    api('PUT', '/api/hr/sites', { ref, lat, lng, radius_m: Number(x.rad) || r.data?.default_radius })
      .then(() => { Alert.alert(t('Saved')); void r.refetch(); }).catch((e: Error) => Alert.alert(t(e.message))).finally(() => setBusy(null));
  };
  return (
    <Screen>
      <TopBar title={t('Workplaces on the map')} icon="location" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Workplaces on the map')} sub={t('People clock in only within the distance of their workplace’s pin.')} icon="location" />
        <Note tone="info">{t('Stand at the workplace and press Use where I am, or type the latitude and longitude from Google Maps (press and hold the place, then copy the numbers).')}</Note>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.places.map((p) => {
          const x = rows[p.ref] ?? { lat: '', lng: '', rad: '' };
          return (
            <Card key={p.ref} title={t(p.label)}>
              <View style={[os.row, { gap: space.sm }]}>
                <View style={{ flex: 1 }}><Field label={t('Latitude')} value={x.lat} onChangeText={set(p.ref, 'lat')} keyboardType="numbers-and-punctuation" /></View>
                <View style={{ flex: 1 }}><Field label={t('Longitude')} value={x.lng} onChangeText={set(p.ref, 'lng')} keyboardType="numbers-and-punctuation" /></View>
              </View>
              <Field label={t('Distance (m)')} value={x.rad} onChangeText={set(p.ref, 'rad')} keyboardType="number-pad" />
              <View style={[os.row, { flexWrap: 'wrap', marginTop: space.sm }]}>
                <Button small kind="plain" icon="navigate-outline" label={t('Use where I am')} busy={busy === `here${p.ref}`} disabled={!!busy} onPress={() => { void here(p.ref); }} />
                {p.site ? <Button small kind="plain" icon="map-outline" label={t('Map')} onPress={() => { void Linking.openURL(`https://www.google.com/maps?q=${p.site!.lat},${p.site!.lng}`); }} /> : null}
                <Button small label={t('Save')} busy={busy === `save${p.ref}`} disabled={!!busy} onPress={() => save(p.ref)} />
              </View>
            </Card>
          );
        })}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
