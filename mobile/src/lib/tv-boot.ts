// Asks Android to open the app when the device starts (modules/tv-boot), for a device linked as a menu screen.
// Does nothing on iPhone, on the web, and in a build made before the module was added. Android 10 and later ignore it
// unless the app may display over other apps, which it does not ask for (see TV.md).
import { requireOptionalNativeModule } from 'expo';

const native = requireOptionalNativeModule<{ setStart(on: boolean): Promise<boolean> }>('TvBoot');
export async function startAtBoot(on: boolean): Promise<void> {
  try { await native?.setStart(on); } catch { /* the screen still plays; it only does not open by itself */ }
}
