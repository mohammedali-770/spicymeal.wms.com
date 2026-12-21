// A photo or a PDF for HR (medical report, renewed ID): take a photo, choose one, or choose a file.
// Returns a data URL the server takes as it is, with a file name, or null when the person cancels.
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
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

export async function pickDocument(): Promise<Picked | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/jpeg', 'image/png'], copyToCacheDirectory: true, multiple: false });
  const a = r.canceled ? null : r.assets[0];
  if (!a) return null;
  if (a.uri.startsWith('data:')) return { data: a.uri, name: a.name };
  const type = a.mimeType || (a.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : a.name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
  return { data: `data:${type};base64,${await new File(a.uri).base64()}`, name: a.name };
}
