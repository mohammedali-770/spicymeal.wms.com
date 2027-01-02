// Record or edit an offer: its name, days, code, branches (none = every branch) and notes for the offer check, and what
// customers see of it on the website, the offers page and in the AI's answers.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { erpPicture } from '@/components/MscUi';
import { Failed, os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { offerBranches, type MkOffer } from '@/lib/mkt-core';
import { pickSmallPhoto } from '@/lib/pick-file';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function OfferForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['mkt', 'offers'], queryFn: () => api<{ offers: MkOffer[]; branches: { lw_id: string; name_en: string | null }[] }>('GET', '/api/marketing/offers') });
  const x = id ? r.data?.offers.find((o) => String(o.id) === id) : undefined;
  const [f, setF] = useState({ name: '', start_day: '', end_day: '', code: '', notes: '', title_ar: '', title_en: '', text_ar: '', text_en: '' });
  const [show, setShow] = useState(false);
  // the picture now on the server, and what was chosen here: undefined = unchanged, null = removed, text = a new one
  const [now, setNow] = useState<string | null>(null);
  const [pic, setPic] = useState<string | null | undefined>(undefined);
  const made = useRef<number | null>(null); // a new offer whose picture did not go through is saved again, not recorded twice
  const [br, setBr] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('The offer is not saved.'));
  useEffect(() => {
    if (!x) return;
    setF({ name: x.name, start_day: x.start_day, end_day: x.end_day, code: x.code ?? '', notes: x.notes ?? '', title_ar: x.title_ar ?? '', title_en: x.title_en ?? '', text_ar: x.text_ar ?? '', text_en: x.text_en ?? '' });
    setBr(offerBranches(x)); setShow(!!x.web_show);
    if (x.photo) erpPicture(`/api/marketing/offers/${x.id}/photo?v=${encodeURIComponent(x.photo)}`).then(setNow, () => setNow(null));
  }, [x?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof typeof f) => (v: string) => { setF((o) => ({ ...o, [k]: v })); setDirty(true); };
  const ok = f.name.trim() && f.start_day && f.end_day && f.end_day >= f.start_day && (!show || (f.title_ar.trim() && f.title_en.trim()));
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const old = x?.id ?? made.current;
      const o = await api<MkOffer>(old ? 'PUT' : 'POST', old ? `/api/marketing/offers/${old}` : '/api/marketing/offers', { ...f, lw_branches: br, web_show: show });
      made.current = o.id;
      if (pic) await api('PUT', `/api/marketing/offers/${o.id}/photo`, { photo: pic });
      else if (pic === null && o.photo) await api('DELETE', `/api/marketing/offers/${o.id}/photo`);
      await qc.invalidateQueries({ queryKey: ['mkt'] });
      release();
      router.dismissTo({ pathname: '/mkt', params: { tab: 'offers', offer: String(o.id) } });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const choose = async () => {
    try { const p = await pickSmallPhoto(false); if (p) { setPic(p); setDirty(true); } } catch (e) { setErr((e as Error).message); }
  };
  const shown = pic === undefined ? now : pic;
  const has = pic === undefined ? !!x?.photo : !!pic;
  const title = t(x ? 'Edit offer' : 'Record an offer');
  return (
    <Screen>
      <TopBar title={title} icon="pricetags-outline" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        <PageHead title={title} icon="pricetags-outline" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : <>
          <Card bodyStyle={{ gap: space.sm }}>
            <Field label={t('Offer name')} value={f.name} onChangeText={set('name')} maxLength={120} />
            <View style={{ gap: 4 }}>
              <T size="sm" weight="500" color={color.ink2}>{`${t('First day')}${f.start_day ? ` · ${fmtDate(f.start_day)}` : ''}`}</T>
              <DateTimeField mode="date" value={f.start_day} onChange={set('start_day')} label={t('First day')} />
            </View>
            <View style={{ gap: 4 }}>
              <T size="sm" weight="500" color={color.ink2}>{`${t('Last day of the offer')}${f.end_day ? ` · ${fmtDate(f.end_day)}` : ''}`}</T>
              <DateTimeField mode="date" value={f.end_day} min={f.start_day || undefined} onChange={set('end_day')} label={t('Last day of the offer')} />
            </View>
            <Field label={t('Code (if any)')} value={f.code} onChangeText={set('code')} maxLength={40} autoCapitalize="characters" />
          </Card>
          <Card title={t('Branches (none ticked = every branch)')} bodyStyle={{ gap: 4 }}>
            {r.data.branches.map((b) => (
              <Toggle key={b.lw_id} on={br.includes(b.lw_id)} label={b.name_en || b.lw_id}
                onChange={() => { setBr((o) => (o.includes(b.lw_id) ? o.filter((z) => z !== b.lw_id) : [...o, b.lw_id])); setDirty(true); }} />
            ))}
          </Card>
          <Card bodyStyle={{ gap: space.sm }}>
            <Field label={t('Notes (what the offer was, where it was announced)')} value={f.notes} onChangeText={set('notes')} multiline numberOfLines={3} />
          </Card>
          <Card title={t('What customers see')} bodyStyle={{ gap: space.sm }}>
            <T size="sm" muted>{t('The website, the offers page and the AI that answers customers show this from the first day to the last day. The offer name, the code and the notes are never shown.')}</T>
            <Toggle on={show} label={t('Show this offer to customers')} onChange={(v) => { setShow(v); setDirty(true); }} />
            <Field label={t('Title in Arabic')} value={f.title_ar} onChangeText={set('title_ar')} maxLength={80} />
            <Field label={t('Title in English')} value={f.title_en} onChangeText={set('title_en')} maxLength={80} />
            <Field label={t('Text in Arabic')} value={f.text_ar} onChangeText={set('text_ar')} maxLength={600} multiline numberOfLines={3} />
            <Field label={t('Text in English')} value={f.text_en} onChangeText={set('text_en')} maxLength={600} multiline numberOfLines={3} />
            {shown ? <Image source={{ uri: shown }} style={{ width: 160, height: 160, borderRadius: radius.md }} resizeMode="cover" accessibilityLabel={t('Picture')} /> : null}
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              <Button small kind="plain" icon="image-outline" label={t(has ? 'Change picture' : 'Choose picture')} onPress={() => { void choose(); }} />
              {has ? <Button small kind="plain" icon="trash-outline" label={t('Remove picture')} onPress={() => { setPic(x?.photo ? null : undefined); setDirty(true); }} /> : null}
            </View>
            {show && !(f.title_ar.trim() && f.title_en.trim()) ? <T size="sm" muted>{t('Write the title for customers in Arabic and in English')}</T> : null}
          </Card>
          <Card bodyStyle={{ gap: space.sm }}>
            {err ? <Note tone="bad">{t(err)}</Note> : null}
            <Button label={t('Save')} icon="checkmark" busy={busy} disabled={!ok} onPress={() => { void save(); }} />
          </Card>
        </>}
      </ScrollView>
    </Screen>
  );
}
