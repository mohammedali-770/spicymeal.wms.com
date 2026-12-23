// A campaign level's contact file (Excel): asked for with a POST (send day and language in the body), saved in the
// phone's cache and handed to the share sheet. The file holds customer numbers: the person deletes it after sending.
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { API_URL, authHeaders } from './api';
import { fileNameOf } from './crm-core';

export async function fetchLevelFile(path: string, body: unknown): Promise<{ name: string; bytes: Uint8Array }> {
  let r: Response;
  try {
    r = await fetch(API_URL + path, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  } catch { throw new Error('Could not reach the server. Check the internet and try again.'); }
  if (!r.ok) {
    let m = 'Something went wrong';
    try { m = ((await r.json()) as { error?: string }).error || m; } catch { /* not JSON */ }
    throw new Error(m);
  }
  return { name: fileNameOf(r.headers.get('content-disposition')), bytes: new Uint8Array(await r.arrayBuffer()) };
}

export async function downloadLevelFile(path: string, body: unknown) {
  const { name, bytes } = await fetchLevelFile(path, body);
  const dir = new Directory(Paths.cache, 'crm');
  if (!dir.exists) dir.create({ intermediates: true });
  const file = new File(dir, name.replace(/[\\/:*?"<>|\r\n]/g, '_') || 'contacts.xlsx');
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  await Sharing.shareAsync(file.uri, { mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', dialogTitle: name });
}
