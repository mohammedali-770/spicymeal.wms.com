// A page of HTML shown as it is (the print preview): no script runs and nothing is fetched.
import { WebView } from 'react-native-webview';

export function HtmlPreview({ html }: { html: string }) {
  return <WebView source={{ html }} originWhitelist={['about:*', 'data:*']} javaScriptEnabled={false} domStorageEnabled={false} allowFileAccess={false} incognito style={{ flex: 1, backgroundColor: '#fff' }} />;
}
