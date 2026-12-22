// Email, native (the website's #/mail): the mailbox chosen, its folders, and the emails in the folder, newest first,
// 40 to a page. Search, unread only, pull to check for new email. An email opens on its own screen.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { Chips, Empty, Failed } from '@/components/OrdersUi';
import { Avatar } from '@/components/PeoplePicker';
import { SearchBox } from '@/components/StockUi';
import { Button, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { riyadhToday } from '@/lib/inbox-core';
import { FOLDER_ICON, folderWord, listsTo, mlWhen, pages, showUnseen, who, type MailList, type MailRow } from '@/lib/mail-core';
import { pickMailbox, useMailAccounts } from '@/lib/mail-hooks';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function MailScreen() {
  const { t, user } = useSession();
  const q = useLocalSearchParams<{ acc?: string; folder?: string }>();
  const today = user?.today ?? riyadhToday();
  const acc = useMailAccounts();
  const [accId, setAccId] = useState<string | null>(q.acc ?? null);
  const a = acc.data ? pickMailbox(acc.data, accId) : null;
  const [folder, setFolder] = useState(q.folder ?? '');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [typed, setTyped] = useState('');
  const [unread, setUnread] = useState<'0' | '1'>('0');
  useEffect(() => { const h = setTimeout(() => { setSearch(typed.trim()); setPage(1); }, 500); return () => clearTimeout(h); }, [typed]);

  const list = useQuery({
    queryKey: ['mail', a?.id, folder, page, search, unread],
    queryFn: () => api<MailList>('GET', `/api/mail/${a!.id}/messages?` + new URLSearchParams({ folder, page: String(page), search, unread: unread === '1' ? '1' : '' })),
    // Keep showing the last page while the next loads, but never another mailbox's emails.
    enabled: !!a, placeholderData: (prev, q0) => (q0 && q0.queryKey[1] === a?.id ? prev : undefined),
  });
  // Back from an email (read, moved, deleted): the list is fetched again.
  useFocusEffect(useCallback(() => { if (a) void list.refetch(); }, [a?.id])); // eslint-disable-line react-hooks/exhaustive-deps
  const l = list.data;
  const sentList = l ? listsTo(l) : false;
  const go = (path: string, params: Record<string, string>) => router.push({ pathname: path as never, params });

  const top = (
    <TopBar title={t('Email')} icon="mail-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
  );
  if (acc.isPending) return <Screen>{top}<Loading /></Screen>;
  if (acc.isError) return <Screen>{top}<Failed error={acc.error} retry={() => void acc.refetch()} /></Screen>;
  if (!a) {
    return (
      <Screen>{top}
        <Empty icon="mail-outline" text={t(acc.data.can_add_personal ? 'Connect your work email address once with its password. Your mail stays on the mail host; nothing is copied here.' : 'Ask the administrator to give you a shared mailbox.')}
          action={<View style={{ gap: space.sm, alignSelf: 'stretch' }}>
            <T weight="700" style={{ textAlign: 'center' }}>{t('No mailbox connected yet')}</T>
            {acc.data.can_add_personal ? <Button icon="add" label={t('Connect my mailbox')} onPress={() => go('/mail/mailbox', { kind: 'PERSONAL' })} /> : null}
            {acc.data.is_admin ? <Button kind="plain" icon="settings-outline" label={t('Mailbox settings')} onPress={() => go('/mail/settings', {})} /> : null}
          </View>} />
      </Screen>
    );
  }

  const head = (
    <View style={{ gap: space.sm }}>
      <View style={s.row}>
        {acc.data.accounts.length > 1 ? (
          <View style={{ flex: 1 }}>
            <Choose label={t('Mailbox')} value={String(a.id)} onChange={(v) => { setAccId(v); setFolder(''); setPage(1); }}
              options={acc.data.accounts.map((x) => ({ value: String(x.id), label: x.label, sub: x.kind === 'SHARED' ? `${x.email} · ${t('Shared')}` : x.email }))} />
          </View>
        ) : <T weight="600" style={{ flex: 1 }} numberOfLines={1}>{a.email}</T>}
        <Pressable onPress={() => go('/mail/settings', {})} style={s.icon} accessibilityRole="button" accessibilityLabel={t('Mailbox settings')}><Ionicons name="settings-outline" size={20} color={color.ink2} /></Pressable>
      </View>
      {l ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {l.folders.map((f) => {
            const on = f.path === l.folder, w = folderWord(f);
            return (
              <Pressable key={f.path} onPress={() => { setFolder(f.path); setPage(1); setTyped(''); setSearch(''); }} style={[s.folder, on && s.folderOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                <Ionicons name={(f.special && FOLDER_ICON[f.special]) as never ?? 'folder-outline'} size={15} color={on ? '#fff' : color.ink2} />
                <T size="sm" weight="600" color={on ? '#fff' : color.ink2}>{w.phrase ? t(w.phrase) : w.name}</T>
                {showUnseen(f) ? <View style={[s.count, on && { backgroundColor: '#fff' }]}><T size="xs" weight="700" color={on ? color.accent : '#fff'}>{f.unseen}</T></View> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      <SearchBox value={typed} onChange={setTyped} placeholder={t('Search this folder')} />
      <View style={s.row}>
        <Chips items={[['0', t('All')], ['1', t('Unread')]]} value={unread} onChange={(v) => { setUnread(v); setPage(1); }} />
        <View style={{ flex: 1 }} />
        <Button small icon="create-outline" label={t('New email')} onPress={() => go('/mail/compose', { acc: String(a.id) })} />
      </View>
      {list.isError ? (
        <View style={{ gap: space.sm }}>
          <Note tone="bad">{t((list.error as Error).message)}</Note>
          <Button kind="plain" icon="settings-outline" label={t('Mailbox settings')} onPress={() => go('/mail/settings', {})} />
        </View>
      ) : null}
    </View>
  );
  const n = l ? pages(l) : 1;
  const foot = l && n > 1 ? (
    <View style={[s.row, { justifyContent: 'center', paddingVertical: space.md }]}>
      <Button small kind="plain" icon="chevron-back" label={t('Newer')} disabled={page <= 1} onPress={() => setPage(page - 1)} />
      <T size="sm" muted>{t('Page {n} of {m}', { n: page, m: n })} · {t('{n} emails', { n: l.total })}</T>
      <Button small kind="plain" icon="chevron-forward" label={t('Older')} disabled={page >= n} onPress={() => setPage(page + 1)} />
    </View>
  ) : null;

  const row = ({ item: m }: { item: MailRow }) => {
    const name = sentList ? who(m.to) : who(m.from);
    return (
      <Pressable onPress={() => go('/mail/message', { acc: String(a.id), folder: l!.folder, uid: String(m.uid) })} style={({ pressed }) => [s.mail, pressed && { opacity: 0.7 }]}
        accessibilityRole="button" accessibilityLabel={`${m.seen ? '' : t('Unread') + ', '}${name}, ${m.subject}`}>
        <Avatar name={name || '?'} size={38} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={s.row}>
            {!m.seen ? <View style={s.dot} /> : null}
            <T weight={m.seen ? '500' : '700'} numberOfLines={1} style={{ flex: 1 }}>{name || t('(no sender)')}</T>
            <T size="xs" muted>{mlWhen(m.date, today)}</T>
          </View>
          <View style={s.row}>
            <T size="sm" weight={m.seen ? '400' : '600'} color={m.seen ? color.ink2 : color.ink} numberOfLines={1} style={{ flex: 1 }}>{m.subject || t('(no subject)')}</T>
            {m.attachment ? <Ionicons name="attach" size={15} color={color.ink3} accessibilityLabel={t('Has attachments')} /> : null}
            {m.flagged ? <Ionicons name="star" size={14} color={color.gold} accessibilityLabel={t('Flagged')} /> : null}
            {m.answered ? <Ionicons name="arrow-undo" size={14} color={color.ink3} accessibilityLabel={t('Replied')} /> : null}
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <Screen>
      {top}
      <FlatList
        data={list.isError ? [] : l?.messages ?? []}
        keyExtractor={(m) => String(m.uid)}
        renderItem={row}
        ListHeaderComponent={head}
        ListHeaderComponentStyle={{ marginBottom: space.sm }}
        ListFooterComponent={foot ?? undefined}
        ListEmptyComponent={list.isError ? undefined : !l || list.isFetching && !l.messages.length ? <View style={{ paddingVertical: 40, gap: space.sm, alignItems: 'center' }}><Loading /><T muted>{t('Opening the mailbox…')}</T></View>
          : <Empty icon="mail-open-outline" text={t(search ? 'No email matches this search' : unread === '1' ? 'Nothing unread' : 'This folder is empty')} />}
        contentContainerStyle={{ padding: space.lg, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => void list.refetch()} tintColor={color.accent} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      />
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  icon: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2, alignSelf: 'flex-end' },
  folder: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  folderOn: { backgroundColor: color.accent, borderColor: color.accent },
  count: { minWidth: 20, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: color.accent },
  mail: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: color.line },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.accent },
});
