// The website build of the app cannot reach the branch printers (Epson's SDK is in the iPad and Android app only).
import type { PrinterRef } from './print-core';

export const printingAvailable = false;
const NO = 'Printing works in the iPad app.';
export async function findPrinters(_seconds?: number): Promise<PrinterRef[]> { throw new Error(NO); }
export async function printPicture(_p: PrinterRef, _png: string, _opts?: { barcode?: string | null; qr?: string | null }): Promise<void> { throw new Error(NO); }
