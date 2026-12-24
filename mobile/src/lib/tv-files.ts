// TV mode: the pictures and videos a TV plays are kept on the TV, so it plays with no internet.
// A file comes in parts of 3 MB (as the ERP stores it); each part is checked against its fingerprint before it is kept.
import { Directory, File, Paths } from 'expo-file-system';
import { API_URL } from './api';
import { TvError, fileName, type TvFiles, type TvMedia } from './tv-core';

function folder(): Directory {
  const d = new Directory(Paths.document, 'tv');
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}
const gone = (f: File) => { try { if (f.exists) f.delete(); } catch { /* nothing to delete */ } };

async function part(dir: Directory, m: TvMedia, n: number, url: string, token: string, into: File): Promise<void> {
  gone(into);
  const own = url.startsWith('/'); // a link into the ERP itself needs the TV's key; a signed storage link must not get it
  try {
    await File.downloadFileAsync(own ? API_URL + url : url, into, { headers: own ? { Authorization: `Bearer ${token}` } : undefined, idempotent: true });
  } catch {
    gone(into);
    throw new TvError(0, 'The file could not be downloaded');
  }
  const sum = m.sums?.[n];
  if (sum && (await into.digest('SHA-256')).toLowerCase() !== sum.toLowerCase()) {
    gone(into);
    throw new TvError(422, 'The file arrived damaged');
  }
}

export const tvFiles: TvFiles = {
  freeMb() { const b = Paths.availableDiskSpace; return b > 0 ? Math.floor(b / 1048576) : null; },
  async have(m) {
    const f = new File(folder(), fileName(m));
    return f.exists && f.size === m.size ? f.uri : null;
  },
  async fetch(m, urls, token) {
    const dir = folder();
    // room for the file and a little more, or the TV fills up half way
    if (Paths.availableDiskSpace > 0 && Paths.availableDiskSpace < m.size + 20 * 1048576) throw new TvError(507, 'The TV has no room for this file');
    const whole = new File(dir, `${m.key}.new`);
    gone(whole);
    if (urls.length === 1) await part(dir, m, 0, urls[0], token, whole);
    else {
      whole.create({ overwrite: true });
      const out = whole.open();
      try {
        for (let n = 0; n < urls.length; n += 1) {
          const piece = new File(dir, `${m.key}.${n}.tmp`);
          await part(dir, m, n, urls[n], token, piece);
          out.offset = out.size ?? 0;
          await out.writeBytes(await piece.bytes());
          gone(piece);
        }
      } catch (e) {
        try { out.close(); } catch { /* already closed */ }
        gone(whole);
        throw e;
      }
      out.close();
    }
    if (whole.size !== m.size) { gone(whole); throw new TvError(422, 'The file arrived damaged'); }
    const kept = new File(dir, fileName(m));
    gone(kept);
    whole.rename(fileName(m));
    return kept.uri;
  },
  async drop(m) { gone(new File(folder(), fileName(m))); },
  async tidy(keep) {
    const names = new Set(keep.map(fileName));
    for (const f of folder().list()) {
      if (f instanceof File && !names.has(f.name)) gone(f);
    }
  },
};
