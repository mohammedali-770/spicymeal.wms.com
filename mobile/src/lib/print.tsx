// Printing on the till: its printer settings and the queue of slips waiting to print, both kept on the iPad (a slip
// waits there while the printer is off or out of paper, and prints when it is back). The slips themselves are drawn
// by PrintHost and sent by printer.ts.
import { useCallback, useEffect, useState } from 'react';
import {
  addJobs, defaultPrintSettings, dropJob, fullInvoiceSlip, jobsForSale, kitchenSlip, receiptSlip, refundSlip, retryJobs, sellerAddress, testSlip,
  type PrinterRef, type PrinterRole, type PrintQueue, type PrintSettings, type PrintStore, type SlipContext,
} from './print-core';
import { uuid, type PosOrder, type PosRefundKept } from './pos-core';
import type { PosTill } from './pos';
import { posData } from './storage';
import type { TaxDoc } from './tax-core';

export const printStore: PrintStore = {
  async get() { return (await posData.get<PrintQueue>('printq')) ?? { jobs: [] }; },
  async set(q) { await posData.set('printq', q); },
};

export function usePrinting(till: PosTill) {
  const [settings, setSettings] = useState<PrintSettings>(defaultPrintSettings());
  const [queue, setQueue] = useState<PrintQueue>({ jobs: [] });
  const reload = useCallback(async () => setQueue(await printStore.get()), []);

  useEffect(() => {
    (async () => {
      setSettings({ ...defaultPrintSettings(), ...((await posData.get<PrintSettings>('printers')) ?? {}) });
      await reload();
    })();
  }, [reload]);

  const ctx = (cashierName?: string | null): SlipContext => ({
    branchName: till.boot?.terminal.branch_name ?? '', tillLetter: till.boot?.terminal.letter ?? '', tillName: till.boot?.terminal.name ?? '',
    training: till.training, cashierName: cashierName ?? till.cashier?.name ?? null,
    seller: till.boot?.zatca ? { name: till.boot.zatca.seller.name, vatNumber: till.boot.zatca.seller.vatNumber, address: sellerAddress(till.boot.zatca.seller), env: till.boot.zatca.env } : null,
  });
  const add = async (jobs: Parameters<typeof addJobs>[1]) => { if (jobs.length) setQueue(await addJobs(printStore, jobs)); };

  return {
    settings, queue, reload,
    async save(next: PrintSettings) { await posData.set('printers', next); setSettings(next); },
    /** After a sale: the receipt and the kitchen ticket, for the printers that print on their own. */
    afterSale(o: PosOrder, changeH: number) {
      const c = ctx();
      return add(jobsForSale(settings, { receipt: receiptSlip(o, c, { changeH }), kitchen: kitchenSlip(o, c) }, new Date(), uuid));
    },
    /** Print a receipt or kitchen ticket again, marked as a copy. */
    reprint(o: PosOrder, role: PrinterRole) {
      const c = ctx();
      const slip = role === 'receipt' ? receiptSlip(o, c, { reprint: true }) : kitchenSlip(o, c, { reprint: true });
      return add([{ id: uuid(), role, slip, created_at: new Date().toISOString() }]);
    },
    /** A refund's slip on the receipt printer (always, when one is set: the customer keeps it with the money). */
    refund(o: PosOrder, r: PosRefundKept, opts: { reprint?: boolean } = {}) {
      if (!settings.receipt) return Promise.resolve();
      return add([{ id: uuid(), role: 'receipt', slip: refundSlip(o, r, ctx(), opts), created_at: new Date().toISOString() }]);
    },
    /** The full tax invoice of a sale to a company, or its credit note, on the receipt printer. */
    fullInvoice(o: PosOrder, d: TaxDoc) {
      return add([{ id: uuid(), role: 'receipt', slip: fullInvoiceSlip(o, d, ctx()), created_at: new Date().toISOString() }]);
    },
    test(role: PrinterRole, p: PrinterRef) {
      return add([{ id: uuid(), role, slip: testSlip(role, p, ctx(), new Date()), created_at: new Date().toISOString() }]);
    },
    async retry(id?: string) { setQueue(await retryJobs(printStore, new Date(), id)); },
    async drop(id: string) { setQueue(await dropJob(printStore, id)); },
  };
}

export type Printing = ReturnType<typeof usePrinting>;
