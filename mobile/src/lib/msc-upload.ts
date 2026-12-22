// Pictures and videos for the menu screens: chosen from the phone, then sent in the server's 3 MB parts, in order
// (a part that fails is sent again, twice at most), like the website does.
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { api, ApiError } from './api';
import { MS_TYPES, base64Parts, base64Size, splitDataUrl, titleOf } from './msc-core';

export interface MsPick { name: string; mime: string; size: number | null; uri: string }
export interface MsFile { name: string; mime: string; b64: string }
const MAX: Record<string, number> = { IMAGE: 15 * 1024 * 1024, VIDEO: 60 * 1024 * 1024 };

/** The chosen files, not yet read: each is read only when its turn to upload comes, so a batch of videos never sits in memory at once. */
export async function pickMenuFiles(): Promise<MsPick[]> {
  const r = await DocumentPicker.getDocumentAsync({ type: MS_TYPES, copyToCacheDirectory: true, multiple: true });
  if (r.canceled) return [];
  return r.assets.map((a) => ({ name: a.name, mime: (a.mimeType || '').toLowerCase(), size: a.size ?? null, uri: a.uri }));
}

/** Refuses a file of the wrong kind or too big before reading it. */
export function checkPick(p: MsPick): string | null {
  const mime = p.mime === 'image/jpg' ? 'image/jpeg' : p.mime;
  if (p.mime && !MS_TYPES.includes(mime)) return 'Pictures must be JPEG, PNG or WebP; videos must be MP4 or WebM';
  const max = MAX[mime.startsWith('video/') ? 'VIDEO' : 'IMAGE'];
  if (p.size != null && p.size > max) return mime.startsWith('video/') ? 'Videos can be 60 MB at most' : 'Pictures can be 15 MB at most';
  return null;
}

export async function readPick(p: MsPick): Promise<MsFile> {
  if (p.uri.startsWith('data:') || p.uri.startsWith('blob:')) { // the web preview
    const blob = await (await fetch(p.uri)).blob();
    const url = await new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => no(f.error); f.readAsDataURL(blob); });
    const d = splitDataUrl(url);
    return { name: p.name, mime: p.mime || d.mime, b64: d.b64 };
  }
  return { name: p.name, mime: p.mime, b64: await new File(p.uri).base64() };
}

export async function uploadMenuFile(f: MsFile, say: (part: number, parts: number) => void) {
  const mime = f.mime === 'image/jpg' ? 'image/jpeg' : f.mime;
  if (!MS_TYPES.includes(mime)) throw new Error('Pictures must be JPEG, PNG or WebP; videos must be MP4 or WebM');
  const start = await api<{ id: number; parts: number; part_size: number }>('POST', '/api/menu-screens/media', { title: titleOf(f.name), mime, size: base64Size(f.b64) });
  const parts = base64Parts(f.b64, start.part_size);
  for (let n = 0; n < start.parts; n += 1) {
    say(n, start.parts);
    for (let tries = 0; ; tries += 1) {
      try { await api('POST', `/api/menu-screens/media/${start.id}/parts/${n}`, { data: `data:${mime};base64,${parts[n]}` }); break; } catch (e) {
        if (!(e instanceof ApiError && e.status === 0) || tries >= 2) throw e;
      }
    }
  }
}
