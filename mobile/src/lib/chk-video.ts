// The video that explains a checklist line. The ERP keeps it in parts of 3 MB: they are joined into one file on the phone,
// kept in the cache (the phone may clear it), so opening it again does not download it again.
import { Directory, File, Paths } from 'expo-file-system';
import { API_URL, authHeaders } from './api';
import { guidePart, guideVideoName, type GuideVideo } from './checklists-core';

const gone = (f: File) => { try { if (f.exists) f.delete(); } catch { /* nothing to delete */ } };
let turn = 0;

export async function chkVideoFile(v: GuideVideo): Promise<string> {
  const dir = new Directory(Paths.cache, 'checklists');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const name = guideVideoName(v);
  const kept = new File(dir, name);
  if (kept.exists && kept.size === v.size) return kept.uri;
  turn += 1; // closed and opened again while it was still coming: each try has its own files
  const whole = new File(dir, `${turn}-${name}.new`), piece = new File(dir, `${turn}-${name}.tmp`);
  try {
    whole.create({ overwrite: true });
    const out = whole.open();
    try {
      for (let n = 0; n < v.parts; n += 1) {
        gone(piece);
        await File.downloadFileAsync(API_URL + guidePart(v.id, n), piece, { headers: authHeaders(), idempotent: true });
        out.offset = out.size ?? 0;
        await out.writeBytes(await piece.bytes());
      }
    } finally { out.close(); }
    if (whole.size !== v.size) throw new Error('short');
    gone(kept);
    whole.rename(name);
    return new File(dir, name).uri;
  } catch {
    gone(whole);
    throw new Error('The video could not be loaded');
  } finally { gone(piece); }
}
