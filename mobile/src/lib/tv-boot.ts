// Asks Android to open the app when the device starts (modules/tv-boot), for a device linked as a menu screen.
// Android 10 and later do it only after someone allowed the app to "display over other apps" in the device's settings,
// once per device: mayOpenItself says whether that is still missing and askToOpenItself opens that page (see TV.md).
// Does nothing on iPhone, on the web, and in a build made before the module was added.
import { requireOptionalNativeModule } from 'expo';
import type { TvAppInfo } from './tv-update';

const native = requireOptionalNativeModule<{
  setStart(on: boolean): Promise<boolean>;
  canOpen?(): Promise<boolean>;
  askToOpen?(): Promise<boolean>;
  code?(): number;
  updateInfo?(): Promise<{ code: number; can: boolean; silent: boolean; lastCode: number; lastHow: string }>;
  install?(uri: string, byHand: boolean): Promise<boolean>;
}>('TvBoot');

export async function startAtBoot(on: boolean): Promise<void> {
  try { await native?.setStart(on); } catch { /* the screen still plays; it only does not open by itself */ }
}
// true also where there is nothing to ask for
export async function mayOpenItself(): Promise<boolean> {
  try { return (await native?.canOpen?.()) ?? true; } catch { return true; }
}
export async function askToOpenItself(): Promise<void> {
  try { await native?.askToOpen?.(); } catch { /* the words on the screen say where the setting is */ }
}

// The app's own updates on a TV (tv-update.ts).
/** The build number of this app, or null where it cannot be read. */
export function buildCode(): number | null {
  try { return native?.code?.() || null; } catch { return null; }
}
export async function updateInfo(): Promise<TvAppInfo | null> {
  const i = await native?.updateInfo?.();
  if (!i) return null;
  return { code: i.code, can: i.can, silent: i.silent, last: i.lastHow === 'ASK' || i.lastHow === 'FAILED' ? { code: i.lastCode, how: i.lastHow } : null };
}
export async function installUpdate(uri: string, byHand: boolean): Promise<void> {
  if (!(await native?.install?.(uri, byHand))) throw new Error('The update could not be installed');
}
