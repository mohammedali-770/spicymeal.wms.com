// An email's attachment: fetched with the person's sign-in into the phone's cache, then handed to the phone's
// share sheet (open in Files, Preview, WhatsApp…).
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { API_URL, authHeaders } from './api';

export async function openAttachment(path: string, name: string, type: string) {
  const dir = new Directory(Paths.cache, 'mail');
  if (!dir.exists) dir.create({ intermediates: true });
  const safe = name.replace(/[\\/:*?"<>|\r\n]/g, '_') || 'attachment';
  const file = new File(dir, safe);
  if (file.exists) file.delete();
  const got = await File.downloadFileAsync(API_URL + path, file, { headers: authHeaders(), idempotent: true });
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  await Sharing.shareAsync(got.uri, { mimeType: type || undefined, dialogTitle: name, UTI: undefined });
}
