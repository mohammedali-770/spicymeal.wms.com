// The person's mailboxes (fetched once a minute at most, like the website) and the one last opened.
import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { MailAccounts } from './mail-core';
import { prefs } from './storage';

const KEY = 'mail.acc';
let last: string | null = null;
void prefs.get(KEY).then((v) => { if (v && !last) last = v; }, () => undefined);

export const useMailAccounts = () => useQuery({ queryKey: ['mail-accounts'], queryFn: () => api<MailAccounts>('GET', '/api/mail/accounts'), staleTime: 60e3 });

// The mailbox asked for, else the one opened last time, else the first (the person's own come first).
export function pickMailbox(d: MailAccounts, want: string | null | undefined) {
  const ids = d.accounts.map((a) => String(a.id));
  const id = [want, last].find((x) => x && ids.includes(String(x))) ?? ids[0];
  if (id && id !== last) { last = id; void prefs.set(KEY, id).catch(() => undefined); }
  return d.accounts.find((a) => String(a.id) === id) ?? null;
}
