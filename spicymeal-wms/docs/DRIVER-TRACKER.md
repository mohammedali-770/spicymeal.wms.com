# Delivery Drivers (LazyWait)

Orders per branch and per delivery driver, hour by hour, with daily and monthly reports. Screen: **Delivery Drivers (LazyWait)**
(`#/delivery-drivers`), for the CFO and the administrator. "Driver" here is a restaurant delivery driver named in LazyWait, not a
warehouse truck driver (the DRIVER login). Ported from the stand-alone SpicyMeal Driver Tracker (`spicymeal-closing/driver-tracker`).

## How it runs

- **Hourly collection.** When the server has `LW_MCP_URL` (the address LazyWait gives for the ERP) and `LW_MCP_TOKEN` (the ERP's
  read-only key) in its environment, it collects at 13:00, 14:00 … 23:00, 00:00 and 01:00 Riyadh time, from one minute past the hour.
  00:00 and 01:00 belong to the day before. Without those two settings nothing is collected and the Collection tab says so.
- **One run** reads every branch's orders for the day (`list_orders`, page by page), the order detail for the few generic deliveries
  that need it (`get_order`: payments and "staff on the order: yes/no"), LazyWait dispatch per branch (`get_delivery_kpis`) and, at
  01:00, LazyWait's channel totals for the check (`get_channel_sales`). Customer names, phones, cashier names and notes are dropped
  the moment they arrive. Then it classifies, stores the order's current state, adds change events, writes the hour's snapshot, and
  rebuilds as **Recovered** every earlier hour of the day that has no snapshot. If yesterday still has gaps, one more read of
  yesterday rebuilds them.
- **Shared LazyWait orders store.** Once the shared store (`lw_orders`, filled by `src/lwsync.js` from the Sales Intelligence work) is
  installed, a scheduled or manual hour first waits up to 15 minutes for the store's hourly pass (it starts at minute 5 and also reads
  the detail of the generic deliveries this module needs). If that pass finished, the hour's orders come from the store, and only
  dispatch (and the 01:00 channel totals) are read from LazyWait. Branches the pass could not read (its `failed_branches`) are
  shown as missing for that hour. If the pass failed, was late or partial without naming its failed branches, or the day holds
  archive rows, LazyWait is read directly as above. History rebuilds and yesterday's recovery use the store only for a
  day it holds whole (`storeDay`: a complete pass that started after 01:00 the next day, no archive rows, every needed detail read);
  otherwise they read LazyWait directly. The store
  also keeps the cashier's name for other screens; this module names its columns one by one and never reads that column (tested).
  An order the pass no longer returned (its `last_listed_at` is older than the pass) is left out, so it is marked "gone" as before.
- **Read only.** `src/lwsource.js` refuses every LazyWait tool that is not on its list (`list_branches`, `list_orders`, `get_order`,
  `get_channel_sales`, `get_delivery_kpis`, `get_driver_roster_summary`, `get_driver_rating_summary`). Other modules may add tools
  to that list; the driver collector wraps the source so it can only call list_branches, list_orders, get_order, get_channel_sales
  and get_delivery_kpis (tested).
- **Code:** rules `src/dtrules.js`, storage and reports `src/drivertrack.js`, collector `src/dtcollect.js`, LazyWait client
  `src/lwmcp.js`, screens `public/drivertrack.js`, tests `test/dtrules.test.js`, `test/drivertrack.test.js`, `test/dtcollect.test.js`.

## Re-running a day

- **One hour:** Collection runs are append-only, so running an hour again adds a second snapshot (`…/1500_r2`); the screens pick one
  (success before partial, then on time, late, manual, recovered, then the latest). From the API: `POST /api/drivers/run {date, slot}`.
- **Whole days (history):** administrator, Collection tab, "Rebuild history from LazyWait". It suggests the last 45 days, not before 1 Dec 2026 (what the reports need, per Ahmed); older days can be added the same way. Days that already have a
  final 01:00 snapshot are skipped. Rebuilt hours come from the orders' creation times and are marked Recovered.
  The request is kept in the database (`app_meta`, `dt.rebuild`) and the every-minute job works through it, one day every second
  minute, so it also finishes on Vercel. Each day has the same time limit as the orders sync (`LW_BUDGET_MS`); past it, nothing of that try is kept. A day that fails or is cut off is tried three times, then listed as failed on the Collection tab;
  asking again reads only the missing days. At most 120 days at a time, and the last day must be over.
- **Old tracker:** "Bring in a file" also takes the stand-alone tracker's day files (or a bundle `spicymeal.lwdrivers.legacy.v1`
  with `days`). Their snapshots keep their own kind, so the real live hourly figures win over a later rebuild; a day is brought in once.
- **From a file:** "Bring in a file" takes `spicymeal.lwdrivers.v1` (`{format, retrievals: [{op_date, slot, trigger, started_at,
  retrieved_at, expected_branches, branches: [{id, name_en, name_ar, ok, orders: [list_orders rows]}], dispatch?, channel_sales?}]}`).

## What each number means

- **Operational day:** 00:00 to 24:00 Riyadh, by when the order was created. (Till Sales use LazyWait's business day, 04:00 to 04:00,
  so the two screens can differ by the orders made after midnight.)
- **Class** (rules version `2026-12-erp-v1`, one per order): **DRV** a driver's name typed as the order type; **LWA** LazyWait app;
  **LOC** Locate app; **UNK** delivery with no driver name (most call-centre deliveries since 17 Dec); **OTH** other (not a name,
  conflicting signs, or a phone-like value, which is hidden with `#`); **PCK** pickup / in store.
- **Status:** P paid, O open (unpaid), V void, R refunded.
- **Driver-assigned orders** = DRV paid + open. **Paid driver orders** = DRV paid. LazyWait orders have no "delivered" state, so paid
  is never called delivered.
- **Delivery total** = DRV + LWA + LOC + UNK + OTH, paid + open; pickups are shown apart.
- **Driver-name coverage** = DRV ÷ (DRV + UNK), paid + open: the share of our own deliveries that carry a driver name.
- **LazyWait dispatch** (from 17 Dec): deliveries, delivered and canceled per branch and LazyWait driver id, as LazyWait reports them
  at the moment of the collection. They cannot be rebuilt for past hours, so a Recovered hour shows "—". Dispatch coverage =
  (deliveries − canceled) ÷ (DRV + UNK). The hourly and range dispatch totals leave canceled ones out too.
- **Daily figure** = the day's latest snapshot, never a sum of hours. **New this hour** = this hour minus the hour before, over the
  same branches; negative numbers are real (a void, or a driver changed).
- **Complete day** = it has the final 01:00 snapshot with every branch. Incomplete and missing days are labelled and left out of
  averages; nothing is ever filled in.
- **Driver names** are exact: only the spaces at both ends are removed. `محمد إبراهيم` and `محمد ابراهيم` are two drivers, and the same
  name at two branches is two drivers. Similar names are listed under Data quality for a person to look at, never merged.

## Not done yet

- D3 (Ahmed, 19 Dec 2026): history starts on 1 Dec 2026. The old tracker's hourly figures for 1–16 Dec are brought in with
  "Bring in a file" (file `old-tracker-2026-12-01-to-16.json` in the project files, snapshots only, no order rows); the LazyWait
  rebuild runs for the same days, and Data quality lists where the two differ. The old tracker's 17–18 Dec figures are refused (its
  old LazyWait connection saw almost no orders those days).
- The acceptance figures for November and December (brief section 8, tests 2 to 4) need the history rebuild, which needs LazyWait's
  address and key. The 29 names and 674 paid orders of 5 Nov are already checked against LazyWait's channel totals in the tests.
