// The phone's own count of time since it was started (modules/steady-clock). Changing the phone's clock does not move
// it, so it tells how long ago something happened. null in a build made before the module was added.
import { requireOptionalNativeModule } from 'expo';
import type { Tick } from './real-time';

const native = requireOptionalNativeModule<{ read(): Tick }>('SteadyClock');
export function steadyNow(): Tick | null {
  try { return native ? native.read() : null; } catch { return null; }
}
