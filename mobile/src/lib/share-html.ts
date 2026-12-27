// A page or file made in the app (QR labels, the payroll bank file) handed to the phone's share sheet, from where it
// can be printed, saved or sent.
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export async function shareFile(content: string | Uint8Array, name: string, mimeType: string, UTI: string) {
  const dir = new Directory(Paths.cache, 'pages');
  if (!dir.exists) dir.create({ intermediates: true });
  const file = new File(dir, name);
  if (file.exists) file.delete();
  file.create();
  file.write(content);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  await Sharing.shareAsync(file.uri, { mimeType, UTI, dialogTitle: name });
}
export const shareText = (text: string, name: string, mimeType: string, UTI: string) => shareFile(text, name, mimeType, UTI);
export const shareHtml = (html: string, name: string) => shareText(html, name, 'text/html', 'public.html');
