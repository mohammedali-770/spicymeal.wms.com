// The branch POS till on this iPad: its link to a till, the menu and cashiers it last received, the cashier signed in,
// their shift, and the sales waiting to be sent. Selling never waits for the server: a sale is saved on the iPad first
// and sent with the next sync (every 30 seconds while the till is open, and right after each sale).
import NetInfo from '@react-native-community/netinfo';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';
import {
  buildOrder, emptyOutbox, openShiftFor, pinMatches, putOrder, putShift, syncOutbox, updateOutbox, uuid,
  type BasketLine, type OrderType, type Outbox, type PosBoot, type PosCashier, type PosOrder, type PosPayment, type PosShift, type SyncAnswer,
} from './pos-core';
import { useSession } from './session';
import { posData, posOutbox, tillKey } from './storage';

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
  const [recent, setRecent] = useState<PosOrder[]>([]);
  const [lastSync, setLastSync] = useState<{ at: string; ok: boolean; message?: string } | null>(null);
  const key = useRef<string | null>(null);
  const syncing = useRef(false);
  const refreshedAt = useRef(0);
  const menuEmpty = useRef(true);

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
      setRecent((await posData.get<PosOrder[]>('recent')) ?? []);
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

  return {
    phase, boot, outbox, cashier, shift, recent, lastSync,
    waiting: outbox.shifts.length + outbox.orders.length,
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
        if (box.shifts.length || box.orders.length) throw new Error(OTHER_TILL_WAITING);
        await updateOutbox(posOutbox, () => emptyOutbox());
        await Promise.all(['recent', 'shifts', 'seq'].map((k) => posData.remove(k)));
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
      setShift(openShiftFor(c.id, local, boot?.open_shifts ?? [], new Set(box.shifts.map((x) => x.uuid))));
      return true;
    },
    signOut() { setCashier(null); setShift(null); },

    async openShift(openingCashH: number) {
      if (!cashier) return;
      const s: PosShift = { uuid: uuid(), cashier_id: cashier.id, opened_at: new Date().toISOString(), opening_cash_h: openingCashH };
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
    async sell(a: { basket: BasketLine[]; orderType: OrderType; payments: PosPayment[]; customerName?: string; customerPhone?: string; note?: string }) {
      if (!cashier || !shift) throw new Error('Open a shift first');
      const seq = ((await posData.get<number>('seq')) ?? boot?.last_seq ?? 0) + 1;
      const order = buildOrder({ basket: a.basket, seq, cashierId: cashier.id, shiftUuid: shift.uuid, orderType: a.orderType, payments: a.payments,
        customerName: a.customerName, customerPhone: a.customerPhone, note: a.note });
      await posData.set('seq', seq);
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
      const v: PosOrder = { ...order, status: 'VOIDED', status_cashier_id: cashier.id, status_reason: reason, status_at: new Date().toISOString() };
      await putOrder(posOutbox, v);
      const list = recent.map((x) => (x.uuid === v.uuid ? v : x));
      await posData.set('recent', list);
      setRecent(list);
      await reloadOutbox();
      void sync();
    },

    receiptNo: (o: PosOrder) => `${boot?.terminal.letter ?? ''}${o.seq}`,
  };

  // the shifts this iPad opened or closed, kept after they are sent, so a shift closed here is never shown as open
  async function remember(s: PosShift) {
    const list = ((await posData.get<PosShift[]>('shifts')) ?? []).filter((x) => x.uuid !== s.uuid);
    await posData.set('shifts', [s, ...list].slice(0, 50));
  }
}

export type PosTill = ReturnType<typeof usePosTill>;
