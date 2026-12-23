// Web version of steady-clock.ts (the browser preview): the page's own timer, which starts again on every load.
import type { Tick } from './real-time';

const boot = Math.random().toString(36).slice(2);
export const steadyNow = (): Tick | null => ({ ms: performance.now(), boot });
