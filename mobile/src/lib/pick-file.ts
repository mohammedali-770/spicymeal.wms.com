// A photo or a PDF for HR (medical report, renewed ID): take a photo, choose one, or choose a file.
// Returns a data URL the server takes as it is, with a file name, or null when the person cancels.
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export interface Picked { data: string; name: string }

export async function pickPhoto(camera: boolean): Promise<Picked | null> {
  if (camera) {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) throw new Error('Allow the camera for this app in Settings.');
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, base64: true, exif: false };
  const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  const a = r.canceled ? null : r.assets[0];
  if (!a) return null;
  const type = a.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
  const data = a.base64 ? `data:${type};base64,${a.base64}` : a.uri.startsWith('data:') ? a.uri : `data:${type};base64,${await new File(a.uri).base64()}`;
  return { data, name: a.fileName || (type === 'image/png' ? 'photo.png' : 'photo.jpg') };
}

// any: every kind of file (an email's attachment), not only a PDF or a photo.
export async function pickDocument(any = false): Promise<Picked | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: any ? '*/*' : ['application/pdf', 'image/jpeg', 'image/png'], copyToCacheDirectory: true, multiple: false });
  const a = r.canceled ? null : r.assets[0];
  if (!a) return null;
  if (a.uri.startsWith('data:')) return { data: a.uri, name: a.name };
  if (a.uri.startsWith('blob:')) { // the web preview: read the browser's copy of the file
    const blob = await (await fetch(a.uri)).blob();
    return { data: await new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => no(f.error); f.readAsDataURL(blob); }), name: a.name };
  }
  const type = a.mimeType || (any ? 'application/octet-stream' : a.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : a.name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
  return { data: `data:${type};base64,${await new File(a.uri).base64()}`, name: a.name };
}

// Several PDFs at once (the Locate invoices, one per branch).
export async function pickPdfs(): Promise<Picked[]> {
  const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: true });
  const out: Picked[] = [];
  for (const a of r.canceled ? [] : r.assets) out.push({ data: `data:application/pdf;base64,${await base64Of(a.uri)}`, name: a.name });
  return out;
}
async function base64Of(uri: string): Promise<string> {
  if (uri.startsWith('data:')) return uri.slice(uri.indexOf(',') + 1);
  if (!uri.startsWith('blob:')) return new File(uri).base64();
  const blob = await (await fetch(uri)).blob(); // the web preview: read the browser's copy of the file
  const data = await new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => no(f.error); f.readAsDataURL(blob); });
  return data.slice(data.indexOf(',') + 1);
}

// A photo for the warehouse (receiving): taken or chosen, then shrunk to at most 1280 px as a JPEG, like the
// website does before sending (phone photos are several MB; the server takes 2.5 MB at most).
export async function pickSmallPhoto(camera: boolean): Promise<string | null> {
  if (camera) {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) throw new Error('Allow the camera for this app in Settings.');
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false };
  const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  const a = r.canceled ? null : r.assets[0];
  if (!a) return null;
  const wide = (a.width || 0) >= (a.height || 0);
  const big = Math.max(a.width || 0, a.height || 0) > 1280;
  const out = await manipulateAsync(a.uri, big ? [{ resize: wide ? { width: 1280 } : { height: 1280 } }] : [], { compress: 0.8, format: SaveFormat.JPEG, base64: true });
  return out.base64 ? `data:image/jpeg;base64,${out.base64}` : null;
}

// Several .json files at once (the staffing facts sheet): each read as text. A file over 2 MB is not read; its name
// comes back in "skipped" like a file that is not JSON.
export async function pickJsonFiles(): Promise<{ files: { name: string; text: string }[]; skipped: string[] } | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true, multiple: true });
  if (r.canceled) return null;
  const files: { name: string; text: string }[] = [], skipped: string[] = [];
  for (const a of r.assets) {
    if (!/\.json$/i.test(a.name)) continue;
    if ((a.size ?? 0) > 2 * 1024 * 1024) { skipped.push(a.name); continue; }
    try {
      const text = a.uri.startsWith('data:') || a.uri.startsWith('blob:') ? await (await fetch(a.uri)).text() : await new File(a.uri).text();
      files.push({ name: a.name, text });
    } catch { skipped.push(a.name); }
  }
  return { files, skipped };
}
