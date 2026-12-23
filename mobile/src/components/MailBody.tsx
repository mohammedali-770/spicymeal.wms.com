// The email's own text and pictures, shown apart from the app: no script runs, nothing is fetched from the
// internet, and a tapped link opens in the phone's browser or mail app.
import { Linking } from 'react-native';
import { WebView } from 'react-native-webview';
import { bodyDoc, outsideLink, type Mail } from '@/lib/mail-core';

export function MailBody({ mail }: { mail: Pick<Mail, 'html' | 'text'> }) {
  return (
    <WebView
      source={{ html: bodyDoc(mail) }}
      originWhitelist={['about:*', 'data:*']}
      javaScriptEnabled={false}
      domStorageEnabled={false}
      allowFileAccess={false}
      incognito
      setSupportMultipleWindows={false}
      style={{ flex: 1, backgroundColor: 'transparent' }}
      onShouldStartLoadWithRequest={(r) => {
        if (r.url.startsWith('about:') || r.url.startsWith('data:')) return true;
        if (outsideLink(r.url)) void Linking.openURL(r.url);
        return false;
      }}
    />
  );
}
