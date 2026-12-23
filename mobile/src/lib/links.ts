// The two public pages on the website (no sign-in): Apple wants both within reach inside the app.
import { API_URL } from './api';
import type { Lang } from './i18n';

export type PublicPage = 'privacy' | 'support';
export const publicPage = (page: PublicPage, lang: Lang) => `${API_URL}/${page}#${lang}`;
