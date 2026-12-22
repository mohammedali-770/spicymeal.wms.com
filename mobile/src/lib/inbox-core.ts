// Messages and requests: the shapes of /api/inbox, /api/inbox/:id and /api/people (spicymeal-wms/src/inbox.js),
// and the small rules the website's screens use (public/comms.js). Pure logic, so it can be tested without a phone.

export type Box = 'todo' | 'sent' | 'all' | 'messages' | 'done' | 'archived';
export const BOXES: [Box, string][] = [['todo', 'For me to do'], ['sent', 'Asked by me'], ['all', 'All'], ['messages', 'Messages'], ['done', 'Finished'], ['archived', 'Put away']];
export const EMPTY: Record<Box, [string, string]> = {
  todo: ['Nothing waiting for you', 'Requests people send you stay here until they are done.'],
  sent: ['No open requests from you', 'Ask someone for something with New request — you will see here when it is done.'],
  done: ['Nothing finished yet', 'Requests that are done or cancelled move here.'],
  archived: ['Nothing put away', 'Put a conversation away to tidy your list. It comes back when someone writes.'],
  all: ['No messages yet', 'Start one with New message or New request.'],
  messages: ['No messages yet', 'Start one with New message or New request.'],
};

export interface ThreadRow {
  id: number; kind: 'MESSAGE' | 'REQUEST'; subject: string; status: 'OPEN' | 'DONE' | 'CANCELLED'; priority: 'NORMAL' | 'URGENT';
  due_date: string | null; late: boolean; to_label: string; created_by: number; created_by_name: string | null;
  assignee_id: number | null; assignee_name: string | null; updated_at: string; unread: number; archived: boolean;
  last: { by: string | null; kind: string; text: string; at: string } | null;
}
export interface InboxList { box: Box; threads: ThreadRow[]; open_requests_for_me?: number; unread_messages?: number }
export interface Post { id: number; user_id: number | null; name: string | null; kind: 'TEXT' | 'WHATSAPP' | 'FORWARD' | 'STATUS' | string; body: string | null; created_at: string; details: Record<string, unknown> | null }
export interface ThreadDetail {
  thread: ThreadRow & { link: string | null; created_at: string; closed_at: string | null; closed_by_name: string | null };
  members: { id: number; name: string; job: string; active: boolean }[];
  posts: Post[]; last_read: number;
  can: { reply: boolean; take: boolean; pass: boolean; done: boolean; reopen: boolean; cancel: boolean; add: boolean };
}
export interface Directory {
  people: { id: number; name: string; role: string; job: string; branch_name?: string | null }[];
  teams: { id: number; name: string; members: { id: number; name: string }[] }[];
  roles: { role: string; label: string; count: number }[];
  me: number;
}
export type To = { user: number } | { team: number } | { role: string };
export interface Option { key: string; to: To; label: string; sub: string; kind: 'user' | 'team' | 'role'; find: string }

const addDays = (ymd: string, n: number) => { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const riyadhToday = (now = new Date()) => new Date(now.getTime() + 3 * 3600e3).toISOString().slice(0, 10);

// "Due today", "Late 19/12/2026"… and how loud it should look.
export function due(d: string, late: boolean, today = riyadhToday()): { word: string; showDate: boolean; tone: 'bad' | 'warn' | 'plain' } {
  const word = late ? 'Late' : d === today ? 'Due today' : d === addDays(today, 1) ? 'Due tomorrow' : 'Due';
  return { word, showDate: word === 'Due' || late, tone: late ? 'bad' : d <= addDays(today, 1) ? 'warn' : 'plain' };
}

// Who the row is about: "To X" for what I started, "From Y" for the rest, and who has an open request.
export function rowWho(t: ThreadRow, me: number): { dir: 'To' | 'From'; name: string; with?: { phrase: string; name?: string } } {
  const mine = t.created_by === me;
  const out: ReturnType<typeof rowWho> = { dir: mine ? 'To' : 'From', name: (mine ? t.to_label : t.created_by_name) || '—' };
  if (t.kind === 'REQUEST' && t.status === 'OPEN') {
    out.with = t.assignee_id === me ? { phrase: 'With you' } : t.assignee_id ? { phrase: 'With {name}', name: t.assignee_name ?? '' } : { phrase: 'Anyone can take it' };
  }
  return out;
}
export const lastLine = (t: ThreadRow) => (t.last && t.last.text && (t.last.kind === 'TEXT' || t.last.kind === 'WHATSAPP') ? `${t.last.by || ''}: ${t.last.text}` : '');

// What a STATUS or FORWARD post says, like the website's postHtml.
export function systemLine(p: Post): { phrase: string; vars: Record<string, string>; tone: 'ok' | 'bad' | 'plain' } {
  const who = p.name || '—';
  const d = (p.details ?? {}) as { to?: string; assignee?: string; status?: string; took?: boolean };
  if (p.kind === 'FORWARD') {
    if (d.assignee && d.assignee !== d.to) return { phrase: '{who} passed it to {to} (now with {a})', vars: { who, to: d.to ?? '', a: d.assignee }, tone: 'plain' };
    return { phrase: '{who} passed it to {to}', vars: { who, to: d.to ?? '' }, tone: 'plain' };
  }
  const what = d.took ? '{who} is on it' : ({ DONE: '{who} marked it done', OPEN: '{who} opened it again', CANCELLED: '{who} cancelled it' } as Record<string, string>)[d.status ?? ''] ?? '{who}';
  return { phrase: what, vars: { who }, tone: d.status === 'DONE' ? 'ok' : d.status === 'CANCELLED' ? 'bad' : 'plain' };
}

// The day headings of a conversation and where "New" starts.
export function chatItems(d: Pick<ThreadDetail, 'posts' | 'last_read'>, me: number): ({ type: 'day'; day: string } | { type: 'post'; post: Post; firstNew: boolean })[] {
  const out: ReturnType<typeof chatItems> = [];
  let day = '', newShown = false;
  for (const p of d.posts) {
    const pd = riyadhToday(new Date(p.created_at));
    if (pd !== day) { day = pd; out.push({ type: 'day', day }); }
    const isNew = !newShown && p.id > d.last_read && p.user_id !== me;
    if (isNew) newShown = true;
    out.push({ type: 'post', post: p, firstNew: isNew });
  }
  return out;
}
export const dayWord = (day: string, today = riyadhToday()) => (day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : null);

// The choices in the "To" picker: teams, jobs, then people (not me), like the website's peoplePicker.
export function options(dir: Directory, { people = true, groups = true, teams }: { people?: boolean; groups?: boolean; teams?: boolean } = {}): Option[] {
  teams ??= groups;
  return [
    ...(teams ? dir.teams.map((t): Option => ({ key: `t${t.id}`, to: { team: t.id }, label: t.name, sub: `Team · ${t.members.length}`, kind: 'team', find: `${t.name} ${t.members.map((m) => m.name).join(' ')}` })) : []),
    ...(groups ? dir.roles.map((r): Option => ({ key: `r${r.role}`, to: { role: r.role }, label: r.label, sub: `Everyone with this job · ${r.count}`, kind: 'role', find: r.label })) : []),
    ...(people ? dir.people.filter((p) => p.id !== dir.me).map((p): Option => ({ key: `u${p.id}`, to: { user: p.id }, label: p.name, sub: [p.job, p.branch_name].filter(Boolean).join(' · '), kind: 'user', find: `${p.name} ${p.job} ${p.branch_name ?? ''}` })) : []),
  ];
}
// Search by any word, in any order, ignoring case and Arabic letter forms.
const fold = (s: string) => s.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
export function search(opts: Option[], q: string, extra: (o: Option) => string = () => ''): Option[] {
  const words = fold(q.trim()).split(/\s+/).filter(Boolean);
  if (!words.length) return opts;
  return opts.filter((o) => { const hay = fold(`${o.find} ${extra(o)}`); return words.every((w) => hay.includes(w)); });
}
export const quickDates = (today = riyadhToday()): [string, string][] => [['Today', today], ['Tomorrow', addDays(today, 1)], ['In 3 days', addDays(today, 3)], ['In a week', addDays(today, 7)], ['No date', '']];

// "now", "5 min", "3 h", then the date, like the website's ago().
export function ago(iso: string, t: (p: string, v?: Record<string, string | number>) => string, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60e3));
  if (m < 1) return t('now');
  if (m < 60) return t('{n} min', { n: m });
  if (m < 24 * 60) return t('{n} h', { n: Math.floor(m / 60) });
  const d = riyadhToday(new Date(iso));
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
}
