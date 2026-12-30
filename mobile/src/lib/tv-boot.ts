// Asks Android to open the app when the device starts (modules/tv-boot), for a device linked as a menu screen.
// Android 10 and later do it only after someone allowed the app to "display over other apps" in the device's settings,
// once per device: mayOpenItself says whether that is still missing and askToOpenItself opens that page (see TV.md).
// Does nothing on iPhone, on the web, and in a build made before the module was added.
import { requireOptionalNativeModule } from 'expo';

const native = requireOptionalNativeModule<{
  setStart(on: boolean): Promise<boolean>;
  canOpen?(): Promise<boolean>;
  askToOpen?(): Promise<boolean>;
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
