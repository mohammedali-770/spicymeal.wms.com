// Email (the website's mail.js): the person's mailboxes, the folders and emails, one email, writing one, and
// mailbox settings. Mail is read live from the company mail host by the server (src/mail.js).
// Pure functions only, so they can be tested without a phone.

// ── shapes (GET /api/mail/accounts, /api/mail/shared, /api/mail/:id/messages, /api/mail/:id/message) ──
export interface Addr { name: string; address: string }
export interface MailAccount {
  id: number; kind: 'PERSONAL' | 'SHARED'; label: string; email: string; from_name: string | null; imap_host: string; imap_port: number;
  smtp_host: string; smtp_port: number; username: string; signature: string; save_sent: boolean; last_ok_at: string | null; last_error: string | null;
  can_manage?: boolean; access?: { user_id: number | null; role: string | null; name: string | null }[];
}
export interface MailAccounts { accounts: MailAccount[]; can_add_personal: boolean; is_admin: boolean }
export interface Folder { path: string; name: string; special: Special | null; unseen: number; total: number | null }
export type Special = 'inbox' | 'drafts' | 'sent' | 'archive' | 'junk' | 'trash' | 'flagged' | 'all';
export interface MailRow { uid: number; subject: string; from: Addr[]; to: Addr[]; date: string | null; seen: boolean; flagged: boolean; answered: boolean; attachment: boolean; size: number }
export interface MailList { folder: string; folders: Folder[]; page: number; page_size: number; messages: MailRow[]; total: number }
export interface MailFile { index: number; name: string; type: string; size: number }
export interface Mail {
  uid: number; folder: string; subject: string; date: string | null; from: Addr[]; to: Addr[]; cc: Addr[]; bcc: Addr[]; reply_to: Addr[];
  html: string | null; text: string; attachments: MailFile[]; message_id: string | null; references: string[]; flagged: boolean; draft: boolean;
}

// ── folders ──
export const FOLDER_LABEL: Record<Special, string> = { inbox: 'Inbox', drafts: 'Drafts', sent: 'Sent mail', archive: 'Archive', junk: 'Junk', trash: 'Deleted', flagged: 'Flagged', all: 'All mail' };
export const FOLDER_ICON: Partial<Record<Special, string>> = { inbox: 'mail-outline', drafts: 'document-text-outline', sent: 'paper-plane-outline', archive: 'archive-outline', junk: 'warning-outline', trash: 'trash-outline' };
// A known folder gets its name in the person's language; others keep the name the mail host gave them.
export const folderWord = (f: Pick<Folder, 'special' | 'name' | 'path'>): { phrase?: string; name: string } =>
  (f.special && FOLDER_LABEL[f.special] ? { phrase: FOLDER_LABEL[f.special], name: FOLDER_LABEL[f.special] } : { name: f.name || f.path });
// The unread count is shown on folders people read from, not on Sent, Deleted or Drafts.
export const showUnseen = (f: Folder) => f.unseen > 0 && f.special !== 'sent' && f.special !== 'trash' && f.special !== 'drafts';
// In Sent and Drafts the list shows who the email went to.
export const listsTo = (list: Pick<MailList, 'folder' | 'folders'>) => ['sent', 'drafts'].includes(list.folders.find((f) => f.path === list.folder)?.special ?? '');
export const pages = (l: Pick<MailList, 'total' | 'page_size'>) => Math.max(1, Math.ceil(l.total / l.page_size));

// ── people and sizes ──
export const who = (list: Addr[] | undefined) => (list || []).map((x) => x.name || x.address).join(', ');
export const whoFull = (list: Addr[] | undefined) => (list || []).map((x) => (x.name ? `${x.name} <${x.address}>` : x.address)).join(', ');
export const mlSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const riyadh = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600e3).toISOString();
// Today: the time; this year: day/month; older: the full date (Riyadh time, like the website).
export function mlWhen(iso: string | null, today: string): string {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return '';
  const r = riyadh(iso), d = r.slice(0, 10);
  if (d === today) return r.slice(11, 16);
  if (d.slice(0, 4) === today.slice(0, 4)) return `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
}

// ── writing ──
export type Mode = 'reply' | 'all' | 'forward' | 'draft';
export const MODE_TITLE: Record<Mode | 'new', string> = { new: 'New email', reply: 'Reply', all: 'Reply all', forward: 'Forward', draft: 'Draft' };
export const asMode = (v: unknown): Mode | null => (v === 'reply' || v === 'all' || v === 'forward' || v === 'draft' ? v : null);
export const addrList = (list: Addr[] | undefined) => (list || []).map((x) => (x.name ? `"${x.name.replace(/"/g, '')}" <${x.address}>` : x.address)).join(', ');
export const prefixed = (p: string, s: string) => (new RegExp('^' + p + ':', 'i').test(s || '') ? s : `${p}: ${s || ''}`);
export const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// What the person typed, as the email's HTML: paragraphs kept, links left as they are typed.
export const plainToHtml = (s: string) => {
  const t = String(s ?? '').replace(/\r\n?/g, '\n');
  return t.split(/\n{2,}/).map((p) => `<p dir="auto">${esc(p).replace(/\n/g, '<br>')}</p>`).join('') || '<p><br></p>';
};
// HTML as plain text, for a draft opened again and for a signature (the app writes plain text).
export function htmlToText(html: string): string {
  return String(html ?? '')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<(style|script|head)[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(p|div|li|blockquote|h[1-6]|tr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
// A signature written with formatting on the website (colours, sizes, links, pictures) that the app would lose.
export const richSignature = (html: string) => /<(?!\/?(br|div|p|span)\b)[a-z]/i.test(html || '') || /\sstyle=/i.test(html || '');
export const sigHtml = (sig: string) => (sig ? `<div class="ml-sig"><br>-- <br>${sig}</div>` : '');

// The email being answered or forwarded, under what the person writes (the website's quoted / fwdHead).
type Fmt = (iso: string) => string;
type Tr = (phrase: string, vars?: Record<string, string | number>) => string;
const origBody = (m: Mail) => (m.html ? m.html : `<pre>${esc(m.text)}</pre>`);
export const quotedHtml = (m: Mail, t: Tr, fmt: Fmt) =>
  `<br><blockquote><p>${esc(t('On {d}, {w} wrote:', { d: m.date ? fmt(m.date) : '', w: whoFull(m.from) }))}</p>${origBody(m)}</blockquote>`;
export const forwardHtml = (m: Mail, t: Tr, fmt: Fmt) =>
  `<br><p>---------- ${esc(t('Forwarded message'))} ----------<br>${esc(t('From'))}: ${esc(whoFull(m.from))}<br>${esc(t('Date'))}: ${m.date ? fmt(m.date) : ''}<br>${esc(t('Subject'))}: ${esc(m.subject)}<br>${esc(t('To'))}: ${esc(whoFull(m.to))}</p>${origBody(m)}`;

// The fields a reply, reply-all, forward or draft starts with.
export function startFields(orig: Mail | null, mode: Mode | null, mine: string[]): { to: string; cc: string; bcc: string; subject: string; text: string } {
  const out = { to: '', cc: '', bcc: '', subject: '', text: '' };
  if (!orig || !mode) return out;
  if (mode === 'draft') return { to: addrList(orig.to), cc: addrList(orig.cc), bcc: addrList(orig.bcc), subject: orig.subject, text: orig.html ? htmlToText(orig.html) : orig.text };
  if (mode === 'forward') return { ...out, subject: prefixed('Fwd', orig.subject) };
  const back = orig.reply_to.length ? orig.reply_to : orig.from;
  const me = new Set(mine.map((x) => x.toLowerCase()));
  const cc = mode === 'all' ? [...orig.to, ...orig.cc].filter((x) => !me.has(String(x.address).toLowerCase()) && !back.some((b) => b.address === x.address)) : [];
  return { ...out, to: addrList(back), cc: addrList(cc), subject: prefixed('Re', orig.subject) };
}
export const hasRecipient = (f: { to: string; cc: string; bcc: string }) => !!(f.to.trim() || f.cc.trim() || f.bcc.trim());
export const MAX_FILES = 3 * 1024 * 1024;
// A data: URL's size in bytes, from its base64 length.
export const dataSize = (data: string) => { const b = data.slice(data.indexOf(',') + 1); return Math.floor((b.length * 3) / 4) - (b.endsWith('==') ? 2 : b.endsWith('=') ? 1 : 0); };

// ── reading: the email's own HTML, shown apart from the app ──
// No script runs, and nothing is fetched from the internet (pictures sent inside the email are data: and show).
export const CSP = "default-src 'none'; img-src data: cid:; style-src 'unsafe-inline'; font-src data:";
export const hasRemotePictures = (html: string | null) => !!html && /<img\b[^>]*\bsrc\s*=\s*["']?https?:/i.test(html);
export function bodyDoc(m: Pick<Mail, 'html' | 'text'>): string {
  const style = 'html,body{margin:0}body{padding:4px 16px 24px;font:15px/1.55 -apple-system,system-ui,Roboto,"Segoe UI",Tahoma,sans-serif;color:#1f1a17;overflow-wrap:anywhere;word-break:break-word}'
    + 'img{max-width:100%;height:auto}pre{white-space:pre-wrap;font:inherit}blockquote{margin:0 0 0 8px;padding-left:10px;border-left:3px solid #e2d8c7;color:#5b524b}a{color:#b0102a}table{max-width:100%}';
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<style>${style}</style></head><body dir="auto">${m.html || `<pre>${esc(m.text)}</pre>`}</body></html>`;
}
// Only web and mail links leave the email (in the phone's browser or mail app); everything else stays put.
export const outsideLink = (url: string) => /^(https?:|mailto:|tel:)/i.test(url);

// ── mailbox settings (the website's PRESETS) ──
export const PRESETS: [string, string, string, string][] = [
  ['zoho', 'Zoho Mail (company domain)', 'imappro.zoho.com', 'smtppro.zoho.com'],
  ['zoho-free', 'Zoho Mail (zoho.com address)', 'imap.zoho.com', 'smtp.zoho.com'],
  ['zoho-eu', 'Zoho Mail Europe', 'imappro.zoho.eu', 'smtppro.zoho.eu'],
  ['godaddy', 'GoDaddy Workspace email', 'imap.secureserver.net', 'smtpout.secureserver.net'],
  ['hostinger', 'Hostinger', 'imap.hostinger.com', 'smtp.hostinger.com'],
  ['cpanel', 'cPanel hosting (mail.your-domain)', 'mail.{domain}', 'mail.{domain}'],
  ['other', 'Other (enter the servers)', '', ''],
];
export const IMAP_PORTS = [993, 143], SMTP_PORTS = [465, 587, 25, 2525];
export const presetOf = (imapHost: string | undefined) => (PRESETS.find((p) => p[2] && p[2] === imapHost) ?? PRESETS[PRESETS.length - 1])[0];
// The servers a mail host uses, for an address (cPanel uses mail.<the address's domain>). null = typed by hand.
export function presetHosts(preset: string, email: string): { imap_host: string; smtp_host: string } | null {
  const p = PRESETS.find((x) => x[0] === preset);
  if (!p || p[0] === 'other') return null;
  const dom = (email.split('@')[1] || '').trim();
  return { imap_host: p[2].replace('{domain}', dom), smtp_host: p[3].replace('{domain}', dom) };
}

// ── the website's addresses ──
export type NativeRoute = { pathname: string; params?: Record<string, string> };
export function mailRoute(href: string): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  if (path === '#/mail') return { pathname: '/mail', params: query };
  if (path === '#/mail/new') return { pathname: '/mail/compose', params: query };
  if (path === '#/mail/settings') return { pathname: '/mail/settings' };
  return null;
}
