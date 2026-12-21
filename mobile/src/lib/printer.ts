// The Epson printers themselves (Epson's ePOS SDK through react-native-esc-pos-printer): find the printers on the
// branch network, and print a slip as a picture with a cut. iPad and Android app only; the web copy is printer.web.ts.
import { DiscoveryDeviceType, DiscoveryPortType, Printer, PrinterConstants, PrintersDiscovery, type DeviceInfo } from 'react-native-esc-pos-printer';
import type { PrinterRef } from './print-core';

export const printingAvailable = true;

/** Looks for Epson printers on the branch network (cable or Wi-Fi) for a few seconds. */
export function findPrinters(seconds = 6): Promise<PrinterRef[]> {
  return new Promise((resolve, reject) => {
    let found: DeviceInfo[] = [];
    const offFound = PrintersDiscovery.onDiscovery((list) => { found = list; });
    const offError = PrintersDiscovery.onError((e) => { done(); reject(e); });
    const offStatus = PrintersDiscovery.onStatusChange((s) => { if (s === 'inactive') { done(); resolve(toRefs(found)); } });
    function done() { offFound(); offError(); offStatus(); }
    void PrintersDiscovery.start({ timeout: seconds * 1000, filterOption: { deviceType: DiscoveryDeviceType.TYPE_PRINTER, portType: DiscoveryPortType.PORTTYPE_TCP } });
  });
}
const toRefs = (list: DeviceInfo[]): PrinterRef[] =>
  list.filter((d) => d.target).map((d) => ({ target: d.target, name: d.deviceName || d.target, ip: d.ipAddress || null }));

/** Prints a slip drawn on the iPad (a PNG as base64) on one printer, then cuts. A kitchen ticket can carry a
 *  barcode under the picture, and a tax invoice its ZATCA QR code (printed by the printer, so it scans crisply). Throws with Epson's message when the printer is off, out of paper or busy. */
export async function printPicture(p: PrinterRef, pngBase64: string, opts: { barcode?: string | null; qr?: string | null } = {}) {
  const printer = new Printer({ target: p.target, deviceName: p.name });
  await printer.connect(5000);
  try {
    await printer.addImage({
      source: { uri: `data:image/png;base64,${pngBase64}` },
      width: 576, // 80 mm paper at 203 dpi
      color: PrinterConstants.COLOR_1, mode: PrinterConstants.MODE_MONO, halftone: PrinterConstants.HALFTONE_THRESHOLD, brightness: 1,
    });
    if (opts.barcode) {
      await printer.addTextAlign(PrinterConstants.ALIGN_CENTER);
      // Epson's CODE128 needs the code set first: {B is letters and digits
      await printer.addBarcode({ data: `{B${opts.barcode}`, type: PrinterConstants.BARCODE_CODE128, hri: PrinterConstants.HRI_BELOW, width: 3, height: 80 });
    }
    if (opts.qr) {
      await printer.addTextAlign(PrinterConstants.ALIGN_CENTER);
      // a ZATCA QR is about 85 modules wide; 5 dots a module is about 53 mm on 80 mm paper
      await printer.addSymbol({ data: opts.qr, type: PrinterConstants.SYMBOL_QRCODE_MODEL_2, level: PrinterConstants.LEVEL_M, size: 5 });
    }
    await printer.addFeedLine(1);
    await printer.addCut(PrinterConstants.CUT_FEED);
    await printer.sendData(15000);
  } finally {
    try { await printer.clearCommandBuffer(); } catch { /* nothing to clear */ }
    try { await printer.disconnect(); } catch { /* already closed */ }
  }
}
