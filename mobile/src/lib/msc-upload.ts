// Pictures and videos for the menu screens: chosen from the phone, then sent in the server's 3 MB parts, in order
// (a part that fails is sent again, twice at most), like the website does.
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { api, ApiError } from './api';
import { MS_TYPES, base64Parts, base64Size, splitDataUrl, titleOf } from './msc-core';

export interface MsFile { name: string; mime: string; b64: string }

export async function pickMenuFiles(): Promise<MsFile[]> {
  const r = await DocumentPicker.getDocumentAsync({ type: MS_TYPES, copyToCacheDirectory: true, multiple: true });
  if (r.canceled) return [];
  const out: MsFile[] = [];
  for (const a of r.assets) {
    if (a.uri.startsWith('data:') || a.uri.startsWith('blob:')) { // the web preview
      const blob = await (await fetch(a.uri)).blob();
      const url = await new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => no(f.error); f.readAsDataURL(blob); });
      const d = splitDataUrl(url);
      out.push({ name: a.name, mime: (a.mimeType || d.mime).toLowerCase(), b64: d.b64 });
    } else {
      out.push({ name: a.name, mime: (a.mimeType || '').toLowerCase(), b64: await new File(a.uri).base64() });
    }
  }
  return out;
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
