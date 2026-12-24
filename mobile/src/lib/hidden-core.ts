// The app's own side of hidden applications (Administration → Applications): which native screens they close. Buttons
// inside the app go straight to a screen without a website link, so the screens are checked too, not only the links.
import { hiddenLink, navFor, type AppDef, type Screen, type UserLike } from './apps-core.ts';
import { nativeRoute, POS_HREF } from './route-core.ts';

/** The screens that only hidden applications lead to. '#/home' does not keep one open: for some roles it is simply the
    first screen of an application (Marketing, GR Officer). A record inside one still opens from another application. */
export function hiddenRoutes(NAV: Record<string, Screen[]>, APPS: AppDef[], me: UserLike): Set<string> {
  const off = new Set<string>(), on = new Set<string>();
  if (me.role === 'ADMIN' || !me.hidden_apps?.length) return off;
  for (const href of [...navFor(NAV, me).map((n) => n[0]), POS_HREF]) {
    const to = nativeRoute(href, me.role)?.pathname;
    if (to && href !== '#/home') (hiddenLink(NAV, APPS, me, href) ? off : on).add(to);
  }
  for (const p of on) off.delete(p);
  return off;
}
/** A link to a hidden application, under any of its names. */
export const linkClosed = (NAV: Record<string, Screen[]>, APPS: AppDef[], me: UserLike, href: string): boolean =>
  hiddenLink(NAV, APPS, me, href) || hiddenRoutes(NAV, APPS, me).has(nativeRoute(href, me.role)?.pathname ?? '');
