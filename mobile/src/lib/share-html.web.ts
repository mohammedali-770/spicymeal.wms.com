// In a desktop browser (the preview of the app) the page opens in a new tab, ready to print.
export async function shareHtml(html: string) {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60e3);
}
