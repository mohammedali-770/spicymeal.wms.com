// Signatures (the website's #/sign, public/esign.js): the rules the phone screens share, kept out of the screens so
// they can be tested. A document is a PDF or a picture that someone uploaded; a mark is one signature or stamp
// placed on a page, kept as fractions of the page (x, y, w, h in 0..1) so it lands in the same place at any size.
import type { NativeRoute } from './orders-core.ts';

export type SignStatus = 'OPEN' | 'DONE' | 'CANCELLED';
export interface SignRow {
  id: number; title: string; mime: string; pages: number | null; status: SignStatus; created_by: number; created_at: string; done_at: string | null;
  created_by_name: string; parties: number; signed: number; marks: number; mine: boolean; to_sign: boolean;
}
export interface SignList { docs: SignRow[]; to_sign: number; open: number; done: number; has_signature: boolean }
export interface SignParty { id: number; user_id: number; name: string; role: string; asked_at: string; signed_at: string | null; declined_at: string | null; decline_reason: string | null }
export interface SignMark { id: number; user_id: number; name: string; kind: 'SIGNATURE' | 'TEXT'; page: number; x: number; y: number; w: number; h: number; text: string | null; sha256: string; signed_at: string; ip: string | null; stamp_id?: number | null; stamp_name?: string | null }
/** A company stamp this person may place (kept by the administrator on the website). */
export interface SignStamp { id: number; name: string }
export interface SignDoc {
  id: number; title: string; mime: string; size: number; sha256: string; pages: number | null; note: string | null; status: SignStatus;
  created_by: number; created_by_name: string; created_at: string; done_at: string | null; cancelled_at: string | null; cancel_reason: string | null;
  parties: SignParty[]; marks: SignMark[]; can_sign: boolean; can_manage: boolean; mine: boolean; my_party: SignParty | null; has_signature: boolean; stamps?: SignStamp[];
}
/** A signature or stamp placed on the page but not saved yet (what the viewer sends back to be saved). */
export interface NewMark { kind: 'SIGNATURE' | 'TEXT'; page: number; x: number; y: number; w: number; h: number; image?: string; text?: string; stamp_id?: number }

export const SG_MAX_FILE = 3 * 1024 * 1024;   // the server's limit (src/esign.js MAX_DOC)
export const SG_STATUS: Record<SignStatus, [string, 'info' | 'ok' | 'plain']> = { OPEN: ['Open', 'info'], DONE: ['Finished', 'ok'], CANCELLED: ['Cancelled', 'plain'] };

/** Every signed-in role has the Signatures screen (the website adds it to every menu). */
export function signRoute(href: string, _role: string | undefined): NativeRoute | null {
  const [path] = href.split('?');
  if (path === '#/sign') return { pathname: '/sign' };
  const m = /^#\/sign\/(\d+)$/.exec(path);
  return m ? { pathname: '/sign/[id]', params: { id: m[1] } } : null;
}

/** The file to upload: a PDF, JPEG or PNG of at most 3 MB, or the reason it cannot be. */
export function signFileProblem(dataUrl: string): string | null {
  const m = /^data:(application\/pdf|image\/jpeg|image\/png);base64,/.exec(dataUrl);
  if (!m) return 'The file must be a PDF or a picture (JPEG or PNG)';
  if ((dataUrl.length - m[0].length) * 0.75 > SG_MAX_FILE) return 'The file is too large (at most 3 MB)';
  return null;
}

/** The title the upload form starts with: the file's name without its extension. */
export const titleFromName = (name: string) => name.trim().replace(/\.(pdf|jpe?g|png)$/i, '').trim().slice(0, 160);

/** The short line under a document in the list: "2/3 signed", "1 signature", "4 signatures" or nothing. */
export function signCount(d: Pick<SignRow, 'parties' | 'signed' | 'marks'>): [string, Record<string, number>] | null {
  if (d.parties) return ['{a}/{b} signed', { a: d.signed, b: d.parties }];
  if (d.marks === 1) return ['1 signature', {}];
  if (d.marks) return ['{n} signatures', { n: d.marks }];
  return null;
}

/** What one person asked to sign did: Signed, Declined (with the reason), or Waiting. */
export const partyState = (p: SignParty): ['Signed' | 'Declined' | 'Waiting', 'ok' | 'bad' | 'plain'] =>
  p.signed_at ? ['Signed', 'ok'] : p.declined_at ? ['Declined', 'bad'] : ['Waiting', 'plain'];

/** Which buttons the document screen shows, the same rules as the website's side card. */
export function signActions(d: Pick<SignDoc, 'status' | 'can_sign' | 'can_manage' | 'marks' | 'my_party'>) {
  const open = d.status === 'OPEN';
  return {
    sign: open && d.can_sign,
    download: d.marks.length > 0,
    ask: d.can_manage,
    finish: d.can_manage && d.marks.length > 0,
    decline: open && !!d.my_party && !d.my_party.signed_at && !d.my_party.declined_at,
    cancel: d.can_manage,
  };
}

/** The file name of the signed copy handed to the share sheet. */
export const signedPdfName = (title: string) => `${title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'document'} - signed.pdf`;

/** What a mark is called in the record: a company stamp, a date or name stamp, or a signature. */
export const markKind = (m: Pick<SignMark, 'kind' | 'stamp_id'>) => (m.stamp_id ? 'company stamp' : m.kind === 'TEXT' ? 'stamp' : 'signature');

/** The first 12 characters of a fingerprint, as the website shows it. */
export const shortHash = (hash: string) => `${String(hash).slice(0, 12)}…`;

/** A JSON value placed inside a <script>: "</" is escaped so the page cannot be broken by a title or a name. */
export const jsonForScript = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
