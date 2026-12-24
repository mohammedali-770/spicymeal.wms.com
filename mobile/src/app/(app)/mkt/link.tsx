// Add or edit a short link: what it opens, how long it works, the offer it belongs to and its place on the link page.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import type { MkLink, MkLinks } from '@/lib/mkt-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function LinkForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['mkt', 'links'], queryFn: () => api<MkLinks>('GET', '/api/marketing/links') });
  const x = id ? r.data?.links.find((l) => String(l.id) === id) : undefined;
  const [f, setF] = useState({ name: '', target: '', code: '', last_day: '', offer_id: '', title_ar: '', title_en: '', place: '' });
  const [onPage, setOnPage] = useState(false);
  const [active, setActive] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('The link is not saved.'));
  useEffect(() => {
    if (!x) return;
    setF({ name: x.name, target: x.target, code: x.code, last_day: x.last_day ?? '', offer_id: x.offer_id ? String(x.offer_id) : '', title_ar: x.title_ar ?? '', title_en: x.title_en ?? '', place: x.place ? String(x.place) : '' });
    setOnPage(!!x.on_page); setActive(!!x.active);
  }, [x?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof typeof f) => (v: string) => { setF((o) => ({ ...o, [k]: v })); setDirty(true); };
  const ok = f.name.trim() && f.target.trim() && (!onPage || (f.title_ar.trim() && f.title_en.trim()));
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const l = await api<MkLink>(x ? 'PUT' : 'POST', x ? `/api/marketing/links/${x.id}` : '/api/marketing/links', { ...f, on_page: onPage, active });
      await qc.invalidateQueries({ queryKey: ['mkt'] });
      release();
      router.dismissTo({ pathname: '/mkt', params: { tab: 'links', link: String(l.id) } });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const title = t(x ? 'Edit link' : 'Add a link');
  return (
    <Screen>
      <TopBar title={title} icon="link-outline" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        <PageHead title={title} icon="link-outline" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : id && !x ? <Note tone="bad">{t('Link not found')}</Note> : <>
          <Card bodyStyle={{ gap: space.sm }}>
            <Field label={t('Link name (only staff see it)')} required value={f.name} onChangeText={set('name')} maxLength={120} />
            <Field label={t('Address it opens')} required value={f.target} onChangeText={set('target')} maxLength={1000} placeholder="https://" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
            {r.data.pages.length ? <Choose label={t('Or one of our information pages')} value={r.data.pages.some((p) => p.path === f.target) ? f.target : ''} none="—"
              options={r.data.pages.map((p) => ({ value: p.path, label: lang === 'ar' ? p.title_ar : p.title_en }))} onChange={(v) => { if (v || r.data.pages.some((p) => p.path === f.target)) set('target')(v); }} /> : null}
            {x ? <View style={{ gap: 2 }}><T size="sm" muted>{t('Short name')}</T><T weight="600">{x.code}</T></View>
              : <Field label={t('Short name (empty = made for you)')} value={f.code} onChangeText={set('code')} maxLength={30} autoCapitalize="none" autoCorrect={false} />}
            <Toggle on={!!f.last_day} label={t('It stops working on a date')} onChange={(v) => set('last_day')(v ? f.last_day || riyadhToday() : '')} />
            {f.last_day ? <View style={{ gap: 4 }}>
              <T size="sm" weight="500" color={color.ink2}>{`${t('Works until')} · ${fmtDate(f.last_day)}`}</T>
              <DateTimeField mode="date" value={f.last_day} onChange={set('last_day')} label={t('Works until')} />
            </View> : null}
            <Choose label={t('Offer it belongs to')} value={f.offer_id} none="—" options={r.data.offers.map((o) => ({ value: String(o.id), label: o.name, sub: `${fmtDate(o.start_day)} – ${fmtDate(o.end_day)}` }))} onChange={set('offer_id')} />
          </Card>
          <Card bodyStyle={{ gap: space.sm }}>
            <Toggle on={onPage} label={t('Show it on the link page')} onChange={(v) => { setOnPage(v); setDirty(true); }} />
            {onPage ? <>
              <Field label={t('Arabic title on the page')} required value={f.title_ar} onChangeText={set('title_ar')} maxLength={80} />
              <Field label={t('English title on the page')} required value={f.title_en} onChangeText={set('title_en')} maxLength={80} />
              <Field label={t('Place on the page (1 = first)')} value={f.place} onChangeText={set('place')} maxLength={2} keyboardType="number-pad" />
            </> : null}
            {x ? <Toggle on={active} label={t('The link is switched on')} onChange={(v) => { setActive(v); setDirty(true); }} /> : null}
            <T size="xs" muted>{t('A link that has ended or is switched off opens the link page. Links are never deleted, because a printed QR code may still be scanned.')}</T>
            {err ? <Note tone="bad">{t(err)}</Note> : null}
            <Button label={t('Save')} icon="checkmark" busy={busy} disabled={!ok} onPress={() => { void save(); }} />
          </Card>
        </>}
      </ScrollView>
    </Screen>
  );
}
