// A WebView the screen can talk to: the library's generic types leave out the ref, so this names what the ref can
// do (run a line of script in the page). Pages that post messages back are the Signatures viewer and pad.
import type { ForwardRefExoticComponent, RefAttributes } from 'react';
import { WebView, type WebViewProps } from 'react-native-webview';

export interface WebViewHandle { injectJavaScript: (js: string) => void }
export type { WebViewMessageEvent } from 'react-native-webview';
export const ScriptWebView = WebView as unknown as ForwardRefExoticComponent<WebViewProps & RefAttributes<WebViewHandle>>;
