// The branch POS till on this iPad: its link to a till, the menu and cashiers it last received, the cashier signed in,
// their shift, and the sales waiting to be sent. Selling never waits for the server: a sale is saved on the iPad first
// and sent with the next sync (every 30 seconds while the till is open, and right after each sale).
import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';
import {
  buildOrder, emptyOutbox, openShiftFor, pinMatches, putInvoice, putOrder, putRefund, putShift, refundAsOrder, refundPlan, refundProblem, syncOutbox, withQueuedRefunds, updateOutbox, uuid, waitingCount,
  type BasketLine, type OrderType, type Outbox, type PosBoot, type PosBuyer, type PosCashier, type PosDiscount, type PosOrder, type PosPayment, type PosRefundKept, type PosShift, type SyncAnswer,
} from './pos-core';
import { useSession } from './session';
import { isCompanySale, type SaleTax } from './tax-core';
import { posData, posOutbox, tillKey, zatcaKey } from './storage';
import { chainStart, clockOffMin, invoiceLines, makeCsr, newPrivateKey, onboardingDocs, paymentCodeOf, signNext, zatcaName, type InvoiceMark, type ZatcaTill } from './zatca-core';

const NOT_LINKED = 'This iPad is not linked to a till';
const SYNC_EVERY_MS = 30_000;
const REFRESH_EVERY_MS = 5 * 60_000; // menu, cashiers and open shifts are fetched again at least this often
const OTHER_TILL_WAITING = 'Sales or shifts from the till this iPad was linked to are still waiting to be sent. Link it to the same till again, or send them first.';

export type Phase = 'loading' | 'unlinked' | 'ready';

export function usePosTill() {
  const { signOut } = useSession();
  const [phase, setPhase] = useState<Phase>('loading');
  const [boot, setBoot] = useState<PosBoot | null>(null);
  const [outbox, setOutbox] = useState<Outbox>(emptyOutbox());
  const [cashier, setCashier] = useState<PosCashier | null>(null);
  const [shift, setShift] = useState<PosShift | null>(null);
  // training mode (stage 7): switched on this iPad for practice; a training till is always in it
  const [practice, setPractice] = useState(false);
  const [recent, setRecent] = useState<PosOrder[]>([]);
  const [lastSync, setLastSync] = useState<{ at: string; ok: boolean; message?: string } | null>(null);
  const key = useRef<string | null>(null);
  const syncing = useRef(false);
  const refreshedAt = useRef(0);
  const menuEmpty = useRef(true);
  // ZATCA: this iPad's link (its chain of invoices) and its signing key. Signing runs one document at a time.
  const [zatca, setZatca] = useState<ZatcaTill | null>(null);
  const [zatcaError, setZatcaError] = useState<string | null>(null);
  const [reissueError, setReissueError] = useState<string | null>(null);
  const [clockOff, setClockOff] = useState(0); // minutes this iPad's clock is off from the server's
  const zkey = useRef<string | null>(null);
  const signing = useRef<Promise<unknown>>(Promise.resolve());
  const voiding = useRef(new Set<string>()); // a void tapped twice is done once

  const headers = () => ({ 'X-POS-Terminal': key.current ?? '' });
  const reloadOutbox = useCallback(async () => setOutbox(await posOutbox.get()), []);

  // A 401 from the POS is either "this iPad is not linked" (back to the link screen) or the end of the session.
  const handle = useCallback(async (e: unknown) => {
    if (e instanceof ApiError && e.status === 401) {
      if (e.message === NOT_LINKED) { await tillKey.clear(); key.current = null; setCashier(null); setShift(null); setPhase('unlinked'); }
      else await signOut();
    }
    throw e;
  }, [signOut]);

  const refresh = useCallback(async () => {
    const b = await api<PosBoot>('GET', '/api/pos/bootstrap', undefined, { headers: headers(), keepOn401: true }).catch(handle);
    await posData.set('boot', b);
    setClockOff(clockOffMin(b.server_time, Date.now()));
    await reconcileZatca(b);
    void reissue(b);
    const seq = (await posData.get<number>('seq')) ?? 0;
    if (b.last_seq > seq) await posData.set('seq', b.last_seq);
    setBoot(b);
    refreshedAt.current = Date.now();
    menuEmpty.current = !b.menu.items.length;
    return b;
  }, [handle]);

  /** Sends what is waiting, then fetches the menu, cashiers and open shifts again when something was sent, when asked
   *  (Send now, back online), when the menu is empty, or every few minutes, even with nothing to send. */
  const sync = useCallback(async (force = false) => {
    if (syncing.current || !key.current) return;
    syncing.current = true;
    try {
      const r = await syncOutbox(posOutbox, (body) => api<SyncAnswer>('POST', '/api/pos/sync', body, { headers: headers(), keepOn401: true }).catch(handle));
      if (r.last_seq != null) {
        const seq = (await posData.get<number>('seq')) ?? 0;
        if (r.last_seq > seq) await posData.set('seq', r.last_seq);
      }
      setLastSync({ at: new Date().toISOString(), ok: true });
      const stale = Date.now() - refreshedAt.current > REFRESH_EVERY_MS;
      if (force || r.sent || r.refused || stale || menuEmpty.current) await refresh().catch(() => undefined);
    } catch (e) {
      setLastSync({ at: new Date().toISOString(), ok: false, message: (e as Error).message });
    } finally {
      syncing.current = false;
      await reloadOutbox();
    }
  }, [handle, refresh, reloadOutbox]);

  // Start: the till key, then what was saved, then a fresh copy from the server when there is a signal.
  useEffect(() => {
    (async () => {
      key.current = await tillKey.get();
      await reloadOutbox();
      const box = await posOutbox.get();
      setRecent(((await posData.get<PosOrder[]>('recent')) ?? []).map((o) => withQueuedRefunds(o, box.refunds)));
      setPractice(!!(await posData.get<boolean>('training')));
      zkey.current = await zatcaKey.get();
      setZatca(await flushPending());
      if (!key.current) return setPhase('unlinked');
      const saved = await posData.get<PosBoot>('boot');
      if (saved) { setBoot(saved); setPhase('ready'); }
      try { await refresh(); setPhase('ready'); } catch (e) {
        if (!saved && !(e instanceof ApiError && e.status === 401)) setPhase('ready');
      }
      void sync();
    })();
  }, [refresh, reloadOutbox, sync]);

  useEffect(() => {
    if (phase !== 'ready') return;
    const id = setInterval(() => { void sync(); }, SYNC_EVERY_MS);
    const off = NetInfo.addEventListener((s) => { if (s.isConnected !== false && s.isInternetReachable !== false) void sync(true); });
    return () => { clearInterval(id); off(); };
  }, [phase, sync]);

  const training = !!boot?.terminal.training || practice;
  // a sale is practice when marked so, or when made on a fixed training till (older builds did not mark those)
  const isPractice = (o: PosOrder) => !!o.training || !!boot?.terminal.training;
  return {
    phase, boot, outbox, cashier, shift, recent, lastSync,
    /** True in training mode: practice sales, kept apart from real ones and never a tax invoice. */
    training,
    /** True for a practice sale (marked, or made on a fixed training till). */
    isPractice,
    /** Switches training mode on or off; only with nobody signed in, so a shift is never half real and half practice. */
    async setTraining(on: boolean) {
      if (cashier) throw new Error('Sign out first');
      await posData.set('training', on);
      setPractice(on);
    },
    waiting: waitingCount(outbox), zatca, zatcaError, reissueError, clockOff,
    /** True when each sale is signed as a ZATCA simplified tax invoice (not on a training till). */
    get signs() { return !practice && signsNow(boot, zatca); },
    sync, refresh,

    /** The 8-character code from the office screen links this iPad to its till. */
    // Records waiting on this iPad belong to the till it was linked to (the server knows the till by its key), so the
    // iPad moves to another till only once nothing is waiting; its receipts and shifts start afresh for the new till.
    async link(code: string) {
      const r = await api<{ key: string }>('POST', '/api/pos/pair', { code }, { keepOn401: true });
      const b = await api<PosBoot>('GET', '/api/pos/bootstrap', undefined, { headers: { 'X-POS-Terminal': r.key }, keepOn401: true });
      const before = await posData.get<PosBoot>('boot');
      const box = await posOutbox.get();
      if (before && before.terminal.id !== b.terminal.id) {
        if (waitingCount(box)) throw new Error(OTHER_TILL_WAITING);
        await updateOutbox(posOutbox, () => emptyOutbox());
        await Promise.all(['recent', 'shifts', 'seq', 'zatca', 'zatcaChain'].map((k) => posData.remove(k)));
        await zatcaKey.clear(); zkey.current = null; setZatca(null); // the ZATCA link belongs to the till
        setRecent([]);
      }
      await tillKey.set(r.key);
      key.current = r.key;
      await refresh();
      await reloadOutbox();
      setPhase('ready');
    },

    /** Finds the cashier by their PIN, checked on the iPad (PINs differ within a branch), and their open shift
     *  (from this till or another till of the branch). */
    async signInWithPin(pin: string) {
      const found = (boot?.cashiers ?? []).filter((x) => pinMatches(x, pin));
      if (found.length !== 1) return false;
      const c = found[0];
      const local = (await posData.get<PosShift[]>('shifts')) ?? [];
      const box = await posOutbox.get();
      setCashier(c);
      setShift(openShiftFor(c.id, local, boot?.open_shifts ?? [], new Set(box.shifts.map((x) => x.uuid)), training));
      return true;
    },
    signOut() { setCashier(null); setShift(null); },

    async openShift(openingCashH: number) {
      if (!cashier) return;
      const s: PosShift = { uuid: uuid(), cashier_id: cashier.id, opened_at: new Date().toISOString(), opening_cash_h: openingCashH, ...(training ? { training: true } : {}) };
      await remember(s);
      await putShift(posOutbox, s);
      setShift(s);
      await reloadOutbox();
      void sync();
    },

    /** Blind count: the cashier types what they counted; the office compares it with what was expected. */
    async closeShift(countedH: number, note: string | null) {
      if (!cashier || !shift) return;
      const s: PosShift = { ...shift, closed_at: new Date().toISOString(), closed_cashier_id: cashier.id, cash_counted_h: countedH, note };
      await remember(s);
      await putShift(posOutbox, s);
      setShift(null);
      setCashier(null);
      await reloadOutbox();
      void sync();
    },

    /** Saves the sale on the iPad with the next receipt number, then tries to send it. */
    async sell(a: { basket: BasketLine[]; orderType: OrderType; payments: PosPayment[]; discount?: PosDiscount | null; customerName?: string; customerPhone?: string; note?: string; buyer?: PosBuyer | null }) {
      if (!cashier || !shift) throw new Error('Open a shift first');
      const seq = ((await posData.get<number>('seq')) ?? boot?.last_seq ?? 0) + 1;
      const order = buildOrder({ basket: a.basket, seq, cashierId: cashier.id, shiftUuid: shift.uuid, orderType: a.orderType, payments: a.payments, discount: a.discount ?? null,
        customerName: a.customerName, customerPhone: a.customerPhone, note: a.note,
        buyer: a.buyer && !training ? { ...a.buyer, env: boot?.zatca?.env } : null });
      if (training) order.training = true;
      await posData.set('seq', seq);
      // a company gets a full tax invoice from the ERP instead (its credit notes too)
      const signed = isCompanySale(order) ? null : await sign(order, 'invoice', `${boot?.terminal.letter ?? ''}${seq}`);
      if (signed) order.zatca = signed;
      await putOrder(posOutbox, order);
      const list = [order, ...recent.filter((x) => x.uuid !== order.uuid)].slice(0, 30);
      await posData.set('recent', list);
      setRecent(list);
      await reloadOutbox();
      void sync();
      return order;
    },

    /** Voids a sale of this till, with a reason. Sent like a sale. */
    async voidOrder(order: PosOrder, reason: string) {
      if (!cashier) throw new Error('Sign in first');
      const saved = ((await posData.get<PosOrder[]>('recent')) ?? []).find((x) => x.uuid === order.uuid);
      if (voiding.current.has(order.uuid) || saved?.status === 'VOIDED') return;
      if (saved?.refunds?.length) throw new Error('This sale has refunds and can no longer be voided');
      if (isPractice(order) !== training) throw new Error(isPractice(order) ? 'Void a practice sale in training mode' : 'Leave training mode to void a real sale');
      voiding.current.add(order.uuid);
      try {
        const v: PosOrder = { ...order, status: 'VOIDED', status_cashier_id: cashier.id, status_reason: reason, status_at: new Date().toISOString() };
        // a sale that has a tax invoice gets a credit note that cancels it
        if (order.zatca) {
          const credit = await sign(v, 'credit', `${order.zatca.number}-V`, { creditFor: order.zatca.number, reason });
          if (credit) v.zatca_credit = credit;
        }
        await putOrder(posOutbox, v);
        const list = ((await posData.get<PosOrder[]>('recent')) ?? recent).map((x) => (x.uuid === v.uuid ? v : x));
        await posData.set('recent', list);
        setRecent(list);
        await reloadOutbox();
        void sync();
      } finally {
        voiding.current.delete(order.uuid);
      }
    },

    /** Gives money back for a whole sale or chosen items (picks: quantity by line number), the way it was paid. Any cashier
     *  with an open shift, on the sale's business day. Signs a credit note for exactly that amount; sent like a sale. */
    async refund(order: PosOrder, picks: Record<number, number>, reason: string): Promise<{ order: PosOrder; refund: PosRefundKept }> {
      if (!cashier || !shift) throw new Error('Open a shift first');
      if (voiding.current.has(order.uuid)) throw new Error('Wait: this sale is being changed');
      voiding.current.add(order.uuid);
      try {
        const stored = ((await posData.get<PosOrder[]>('recent')) ?? recent).find((x) => x.uuid === order.uuid) ?? order;
        const saved = withQueuedRefunds(stored, (await posOutbox.get()).refunds);
        const now = new Date();
        if (isPractice(saved) !== training) throw new Error(isPractice(saved) ? 'Refund a practice sale in training mode' : 'Leave training mode to refund a real sale');
        const problem = refundProblem(saved, now);
        if (problem === 'voided') throw new Error('This sale is voided and cannot be refunded');
        if (problem === 'other_day') throw new Error('The till refunds only sales of the same business day: ask the office');
        if (problem === 'all_back') throw new Error('Everything on this sale was already given back');
        const plan = refundPlan(saved, picks);
        if (!plan) throw new Error('Pick what is given back');
        const n = (saved.refunds?.length ?? 0) + 1;
        const r: PosRefundKept = {
          uuid: uuid(), order_uuid: saved.uuid, number: `${boot?.terminal.letter ?? ''}${saved.seq}-R${n}`, cashier_id: cashier.id, shift_uuid: shift.uuid,
          created_at: now.toISOString(), reason, lines: plan.lines, amount_h: plan.amount_h, vat_h: plan.vat_h, payments: plan.payments,
          ...(isPractice(saved) ? { training: true } : {}),
        };
        // a sale that has a tax invoice gets a credit note for exactly what is given back
        if (saved.zatca && plan.amount_h > 0) {
          const part = refundAsOrder(saved, r);
          const credit = await sign(part, 'credit', `${saved.zatca.number}-R${n}`, { creditFor: saved.zatca.number, reason, issuedAt: r.created_at });
          if (credit) r.zatca = credit;
        }
        const { zatca: _z, ...out } = r;
        await putRefund(posOutbox, out);
        const next: PosOrder = { ...saved, refunds: [...(saved.refunds ?? []), r] };
        const list = ((await posData.get<PosOrder[]>('recent')) ?? recent).map((x) => (x.uuid === next.uuid ? next : x));
        await posData.set('recent', list);
        setRecent(list);
        await reloadOutbox();
        void sync();
        return { order: next, refund: r };
      } finally {
        voiding.current.delete(order.uuid);
      }
    },

    /** 'test' or 'real' when the ERP makes full tax invoices for companies; 'off' until the office linked them, and in practice. */
    company: (training ? 'off' : boot?.zatca?.company ?? 'off') as 'off' | 'test' | 'real',
    /** A company's details by its whole VAT number, from the office's customers or an earlier sale. Needs a signal. */
    findBuyer: (vat: string) => api<{ found: boolean; buyer: PosBuyer | null }>('GET', `/api/pos/zatca/buyer?vat=${encodeURIComponent(vat)}`, undefined, { headers: headers(), keepOn401: true }).catch(handle) as Promise<{ found: boolean; buyer: PosBuyer | null }>,
    /** The same as taxOf without sending anything first, for the list of sales. */
    taxNow: (o: { uuid: string }) => api<SaleTax>('GET', `/api/pos/zatca/sale/${o.uuid}`, undefined, { headers: headers(), keepOn401: true }).catch(handle) as Promise<SaleTax>,
    /** The tax invoice and credit notes of a sale to a company. Sends the sale first when it still waits on this iPad (null: it still does). */
    async taxOf(o: PosOrder): Promise<SaleTax | null> {
      const waits = async () => { const b = await posOutbox.get(); return b.orders.some((x) => x.uuid === o.uuid) || (b.refunds ?? []).some((r) => r.order_uuid === o.uuid); };
      if (await waits()) await sync();
      // only a void or a refund may still wait: then the invoice made before it is there
      if (await waits()) return await (api<SaleTax>('GET', `/api/pos/zatca/sale/${o.uuid}`, undefined, { headers: headers(), keepOn401: true })).catch(() => null);
      return await api<SaleTax>('GET', `/api/pos/zatca/sale/${o.uuid}`, undefined, { headers: headers(), keepOn401: true }).catch(handle) as SaleTax;
    },
    /** Corrects the company's details after ZATCA refused the invoice (or some were missing) and sends it again. */
    fixBuyer: (o: PosOrder, b: PosBuyer) => api<SaleTax>('POST', `/api/pos/zatca/sale/${o.uuid}/buyer`, b, { headers: headers(), keepOn401: true }).catch(handle) as Promise<SaleTax>,

    receiptNo: (o: PosOrder) => `${boot?.terminal.letter ?? ''}${o.seq}`,

    /** Links this iPad to ZATCA as an invoicing unit: a new key, a certificate request with the code from the Fatoora
     *  portal, ZATCA's checks on three test documents, then the till's own certificate. Needs a signal. */
    async linkZatca(otp: string) {
      const b = boot;
      if (!b?.zatca?.ready) throw new Error('The office has not filled in the company’s tax details yet (Branch POS → ZATCA)');
      if (b.terminal.training) throw new Error('A training till does not issue tax invoices');
      const z = b.zatca;
      const h = { headers: headers(), keepOn401: true };
      let state = await posData.get<ZatcaTill>('zatca');
      let pk = zkey.current;
      // a new link unless this iPad is half-way (linked, checks not passed) with the key it linked with
      if (!(state && state.status === 'COMPLIANCE' && state.terminalId === b.terminal.id && pk && z.unit.status === 'COMPLIANCE')) {
        pk = newPrivateKey((n) => Crypto.getRandomBytes(n));
        const csr = makeCsr(pk, {
          env: z.env === 'production' || z.env === 'simulation' ? z.env : 'sandbox', commonName: `EGS-${b.terminal.letter}-${b.terminal.id}`,
          branchName: b.terminal.branch_name || 'Branch', taxpayerName: z.seller.name, vatNumber: z.seller.vatNumber,
          serial: `1-SpicyMeal|2-POS|3-${uuid()}`, address: `${b.terminal.branch_name}, ${z.seller.city}`, industry: z.seller.industry || 'Restaurant',
        });
        const r = await api<{ status: string; cert: string }>('POST', '/api/pos/zatca/onboard', { csr, otp }, h).catch(handle);
        // the counter and the chain go on from this till's last invoice, never from one again
        const kept = await keptChain(b.terminal.id);
        await zatcaKey.set(pk);
        zkey.current = pk;
        state = { terminalId: b.terminal.id, env: z.env, status: 'COMPLIANCE', cert: r.cert, ...chainStart(kept, z.last && { icv: z.last.icv, pih: z.last.hash }) };
        await saveZatca(state);
      }
      const docs = onboardingDocs(z.seller, { certB64: state.cert, privateKeyHex: pk }, new Date(), () => uuid());
      const c = await api<{ status: string; cert?: string; results: { number: string; ok: boolean; status: string; messages: string[] }[] }>(
        'POST', '/api/pos/zatca/checks', { invoices: docs }, h).catch(handle);
      if (c.status === 'READY' && c.cert) await saveZatca({ ...state, status: 'READY', cert: c.cert });
      void refresh().catch(() => undefined);
      return c;
    },
  };

  /** A document signed just before the till was closed goes to the outbox (the outbox keeps one copy per id). */
  async function flushPending() {
    const z = await posData.get<ZatcaTill>('zatca');
    if (z?.pending) { await putInvoice(posOutbox, z.pending); const done = { ...z, pending: null }; await saveZatca(done); return done; }
    return z;
  }

  async function saveZatca(z: ZatcaTill | null) {
    if (z) await posData.set('zatca', z); else {
      const old = await flushPending(); // unlinked: the place in the chain is kept for when this till is linked again
      if (old) await posData.set('zatcaChain', { terminalId: old.terminalId, icv: old.icv, pih: old.pih });
      await posData.remove('zatca');
    }
    setZatca(z);
  }

  /** The last invoice this iPad signed for this till, from its present link or an earlier one. */
  async function keptChain(terminalId: number) {
    const z = await flushPending();
    const old = await posData.get<{ terminalId: number; icv: number; pih: string }>('zatcaChain');
    const mine = [z, old].filter((x) => x && x.terminalId === terminalId);
    return mine.length ? chainStart(...mine) : null;
  }

  // The office can start the link again (new tax number, other ZATCA environment): then this iPad stops signing.
  // If the iPad stopped half-way after ZATCA issued its certificate, it takes the certificate from the WMS.
  async function reconcileZatca(b: PosBoot) {
    const z = await posData.get<ZatcaTill>('zatca');
    if (!z) return;
    const u = b.zatca?.unit;
    if (z.terminalId !== b.terminal.id || !u || u.status === 'NONE' || (b.zatca && b.zatca.env !== z.env)) return saveZatca(null);
    if (z.status === 'COMPLIANCE' && u.status === 'READY' && u.cert) return saveZatca({ ...z, status: 'READY', cert: u.cert });
  }

  /** Issues again the invoices ZATCA refused and the office asked for: a new invoice with a new number for the same sale,
   *  signed once each (the server stops asking when it arrives), and the kept receipt prints the new one from then on. */
  function reissue(b: PosBoot) {
    if (!b.zatca?.reissue?.length) return setReissueError(null);
    const run = signing.current.catch(() => undefined).then(async () => {
      const signed: { mark: InvoiceMark; kind: string; order: string | null; was: RegExp }[] = [];
      let why: string | null = null;
      for (const d of b.zatca!.reissue!) {
        const z = await flushPending();
        if (!signsNow(b, z) || !zkey.current || !z) break;
        try {
          if ((await posOutbox.get()).invoices?.some((x) => x.replaces === d.uuid)) continue; // signed already, waiting to be sent
          const r = signNext(b.zatca!.seller, { certB64: z.cert, privateKeyHex: zkey.current }, z, {
            kind: d.kind, number: d.number, uuid: uuid(), issuedAt: d.issuedAt, lines: d.lines.map((l) => ({ ...l, name: /[\u0621-\u064A]/.test(l.name) ? l.name : zatcaName(null, l.name) })),
            paymentCode: d.paymentCode === '48' ? '48' : '10', creditFor: d.creditFor ?? undefined, reason: d.reason ?? undefined, orderUuid: d.order_uuid, discountH: d.discountH, replaces: d.uuid,
          });
          await saveZatca({ ...r.next, pending: r.invoice });
          await putInvoice(posOutbox, r.invoice);
          await saveZatca({ ...r.next, pending: null });
          signed.push({ mark: r.mark, kind: d.kind, order: d.order_uuid, was: new RegExp(`^${d.number.replace(/-C\d*$/, '')}(-C\\d*)?$`) });
        } catch (e) { why = (e as Error)?.message || 'The invoice could not be signed'; } // the others go on; this one is tried again at the next refresh
      }
      setReissueError(why);
      if (!signed.length) return;
      const list = ((await posData.get<PosOrder[]>('recent')) ?? []).map((o) => signed.filter((s) => s.order === o.uuid).reduce((x, s) => replaceMark(x, s.was, s.mark), o));
      await posData.set('recent', list);
      setRecent(list);
      await reloadOutbox();
    }).catch(() => undefined); // tried again at the next refresh; the office sees it as waiting for the iPad
    signing.current = run;
    return run;
  }

  /** Signs a sale's invoice (or a void's credit note) when this till signs, and queues it to be sent. One at a time,
   *  so the counter and the chain never skip or repeat. Returns what the receipt prints, or null when not signing. */
  function sign(o: PosOrder, kind: 'invoice' | 'credit', number: string, extra: { creditFor?: string; reason?: string; issuedAt?: string } = {}) {
    const run = signing.current.catch(() => undefined).then(async () => {
      const z = await flushPending();
      if (o.training) return null; // a practice sale is never a tax invoice
      if (!signsNow(boot, z) || !zkey.current || !z || !boot?.zatca) return null;
      const r = signNext(boot.zatca.seller, { certB64: z.cert, privateKeyHex: zkey.current }, z, {
        kind, number, uuid: uuid(), lines: invoiceLines(o), paymentCode: paymentCodeOf(o), orderUuid: o.uuid, discountH: o.discount_h, ...extra,
        issuedAt: extra.issuedAt ?? (kind === 'invoice' ? o.created_at : (o.status_at ?? new Date().toISOString())),
      });
      // one write moves the chain on and keeps the signed document with it; then the document goes to the outbox
      await saveZatca({ ...r.next, pending: r.invoice });
      await putInvoice(posOutbox, r.invoice);
      await saveZatca({ ...r.next, pending: null });
      setZatcaError(null);
      return r.mark;
    }).catch((e: Error) => {
      // a sale is never lost for its invoice: it is saved without one and the till shows why
      setZatcaError(e?.message || 'The invoice could not be signed');
      return null;
    });
    signing.current = run;
    return run;
  }

  // the shifts this iPad opened or closed, kept after they are sent, so a shift closed here is never shown as open
  async function remember(s: PosShift) {
    const list = ((await posData.get<PosShift[]>('shifts')) ?? []).filter((x) => x.uuid !== s.uuid);
    await posData.set('shifts', [s, ...list].slice(0, 50));
  }
}

/** The sale with one of its documents (its invoice, its void or one of its refunds) printed as the one issued in its place. */
function replaceMark(o: PosOrder, was: RegExp, mark: InvoiceMark): PosOrder {
  const swap = <M extends { number: string } | undefined>(m: M) => (m && was.test(m.number) ? mark : m);
  return { ...o, ...(o.zatca ? { zatca: swap(o.zatca) } : {}), ...(o.zatca_credit ? { zatca_credit: swap(o.zatca_credit) } : {}),
    ...(o.refunds ? { refunds: o.refunds.map((r) => (r.zatca ? { ...r, zatca: swap(r.zatca) } : r)) } : {}) };
}

function signsNow(boot: PosBoot | null, z: ZatcaTill | null) {
  return !!(z && z.status === 'READY' && boot?.zatca?.ready && boot.zatca.unit.status === 'READY' && !boot.terminal.training && z.terminalId === boot.terminal.id);
}

export type PosTill = ReturnType<typeof usePosTill>;
