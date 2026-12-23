# SpicyMeal ERP — Design Document

Version 2.0 · 15 Sep 2026 — adds the Factory as a second supply source

This document covers the eight design items requested before build:
architecture, database schema, roles & permissions, workflow, screens,
inventory logic, order state transitions, and sample data. A final section
lists decisions made where the brief was silent, and recommendations that
were deliberately **not** built.

---

## 1. System architecture

```
 Browser (branch tablet / warehouse desktop / accountant PC)
        │  HTTPS (JSON API + static files)
        ▼
 ┌──────────────────────────────────────────────┐
 │ Node.js server (single process, no deps)     │
 │  src/server.js   HTTP, routes, login, roles   │
 │  src/services.js business rules + ledger      │
 │  src/db.js       schema + master data seed    │
 └──────────────────────────────────────────────┘
        │  node:sqlite (synchronous, transactional)
        ▼
 data/wms.db  (SQLite file — one file to back up)
```

* **Runtime:** Node.js ≥ 22.13. No npm packages — the built-in `node:http`
  server and `node:sqlite` are used. Nothing to install; nothing to patch.
* **Frontend:** a single-page app in plain HTML/CSS/JS (`public/`). No build
  step. Branch screens are touch-first (tablet/phone); warehouse screens are
  desktop-first with dense tables.
* **Database:** SQLite. Right-sized for one warehouse and ~20 branches (tens
  of thousands of transactions per year). Every write that touches inventory
  runs inside a single DB transaction, so a failure never leaves half an order
  posted. The schema is plain SQL and ports to PostgreSQL unchanged if the
  business outgrows SQLite.
* **Auth:** email + password (scrypt hash), server-side sessions in the DB,
  `HttpOnly; SameSite=Strict` cookie. Every API route declares its allowed
  roles; branch routes are additionally scoped to the user's `branch_id`
  server-side (never trusted from the client).
* **Time zone:** business dates are computed in Asia/Riyadh.

## 2. Database schema

Full DDL lives in `src/db.js`. Summary:

| Table | Key columns | Notes |
|---|---|---|
| `warehouses` | id, name | One row today ("Central Warehouse"); ready for more. |
| `branches` | id, branch_code, branch_name, default_driver_id, default_sequence, active | Default driver/sequence = the usual route; used to pre-fill assignment. |
| `drivers` | id, name, phone, active | |
| `users` | id, name, email (holds the username), password_hash, role, branch_id, active, warehouse_id, driver_id | role ∈ BRANCH, WAREHOUSE_MANAGER, ACCOUNTANT, DRIVER, CFO, MAINT_SUPERVISOR, TECHNICIAN (see §10–16). branch_id required for BRANCH. |
| `sessions` | token, user_id, expires_at | |
| `items` | id, item_code (unique), item_name, item_name_ar, category, unit, sort_order, active, warehouse_id, orderable, reorder_level | Seeded from the official item list (§13). |
| `suppliers` | id, supplier_name (unique), active | Minimal. Created on first use. |
| `orders` | id, branch_id, order_date, status, submitted_at, created_by, accepted_by, accepted_at, dispatched_at, reject_reason | Unique (branch_id, order_date). |
| `order_items` | id, order_id, item_id, requested_quantity, accepted_quantity | `requested_quantity` is never changed after submission. |
| `driver_assignments` | id, order_id (unique), driver_id, sequence, assigned_by, assigned_at | Order status is the single source of truth for the lifecycle. |
| `receivings` | id, order_id (unique), branch_id, received_by, received_at, notes | |
| `receiving_items` | id, receiving_id, item_id, accepted_quantity, received_quantity | Accepted is snapshotted; discrepancy = accepted − received. |
| `supplier_receipts` | id, supplier_id, received_date, received_by, created_at, notes | |
| `supplier_receipt_items` | id, receipt_id, item_id, quantity | |
| `stock_counts` | id, count_date, item_id, system_quantity, physical_quantity, variance, reason, created_by, status, created_at, awaiting_dispatch | Rows written on confirmation (status CONFIRMED). system_quantity is the expected shelf figure (ledger + awaiting_dispatch). |
| `inventory_transactions` | id, item_id, transaction_type, quantity, direction, reference_type, reference_id, warehouse_id, branch_id, note, created_by, created_at | **Append-only ledger.** `quantity` > 0, `direction` ∈ {+1, −1}. |

Indexes: ledger on (item_id), (reference_type, reference_id); orders on
(order_date), (status); order_items on (order_id).

## 3. Roles & permissions

| Capability | Branch | Warehouse Manager | Accountant |
|---|:-:|:-:|:-:|
| Create / submit own daily order | ✔ (own branch) | – | – |
| See own order status & accepted qty | ✔ | ✔ (all) | – |
| Confirm receiving | ✔ (own, DISPATCHED only) | – | – |
| Review, edit accepted qty, accept, reject | – | ✔ | – |
| Driver assignment, picking, dispatch | – | ✔ | – |
| Supplier receiving | – | ✔ | – |
| Inventory view & item ledger | – | ✔ | – |
| Stock count & adjustment | – | ✔ | – |
| Accepted-quantity search (branch + dates) | – | ✔ | ✔ |
| Order drill-down (read-only history) | – | ✔ | ✔ |

Branch users never see stock levels, other branches, suppliers or reports.
Accountants have no write endpoint at all.

## 4. Complete workflow

```
BRANCH                       WAREHOUSE MANAGER                     ACCOUNTANT
──────                       ─────────────────                     ──────────
Daily Order: enter qty
Save draft (optional)
Submit ───────────────────▶  Daily Orders: open order
                             Edit accepted qty (default = requested)
                             Accept ──▶ ledger: −accepted per item
                             (or Reject whole order)
                             Drivers & Picking:
                               assign order → driver (+ sequence)
                               print picking sheet per driver
                               Dispatch driver's orders
Receiving: enter received ◀─
Confirm ───────────────────▶ Discrepancy visible on order + home
                                                                   Search: branch + dates
                                                                   → accepted qty per item
Anytime: Supplier Receiving (+ledger), Stock Count (± ledger), Inventory view
```

## 5. Screens

**Branch** (tablet-first)
1. *Home* — today's order & status, last accepted order, pending receiving.
2. *Daily Order* — items grouped by category, EN + AR names, big numeric
   inputs, search box, "only items with quantity" toggle, Save / Submit.
3. *My Orders* — history with requested / accepted / received per item.
4. *Receiving* — accepted qty pre-filled into received; adjust; confirm.

**Warehouse Manager** (desktop-first)
1. *Home* — counters: submitted, waiting approval, accepted-unassigned,
   waiting dispatch, waiting receiving, discrepancies; stock alerts.
2. *Daily Orders* — date + branch + status filters; open order → edit
   accepted qty with live available-stock column → Accept / Reject.
3. *Drivers & Picking* — accepted warehouse **and factory** orders for a date, loaded by section
   (item category): Section → car → branch → items. Choose a car per section (all branches at once) or
   per branch section; usual car per section, falling back to the branch's usual driver; stop numbers;
   per-car sheet with load lists per source; Mark loaded. See "Delivery by section" below.
4. *Supplier Receiving* — supplier name, date, item lines → Confirm.
5. *Inventory* — current stock per item (search, category filter);
   click item → full ledger with running balance.
6. *Stock Count* — enter physical counts, see variance live, reason,
   Confirm → adjustments posted.
7. *Accepted Report* — same screen the accountant uses.

**Accountant**
1. *Accepted Quantities* — Branch dropdown, From, To → table (code, item,
   accepted qty) with total, plus the list of orders in range (drill-down).

## 6. Inventory calculation logic

```
Current stock(item) = Σ (direction × quantity) over inventory_transactions
```

| Event | Transaction type | Direction | Quantity |
|---|---|:-:|---|
| Opening balance / count adjustment | STOCK_ADJUSTMENT | ± | abs(variance) |
| Supplier receipt confirmed | SUPPLIER_RECEIPT | +1 | received |
| Branch order accepted | BRANCH_ORDER_ACCEPTED | −1 | accepted |
| Accepted qty changed later | BRANCH_ORDER_REVISION | ± | abs(new − old) |

Rules implemented:

* Requested qty and drafts/edits before acceptance create **no** ledger rows (Rules 1, 5).
* Acceptance posts one −accepted row per item, referencing the order (Rules 1, 8).
* Changing an accepted order (allowed while ACCEPTED or ASSIGNED — before
  dispatch) posts only the **delta**: 20 → 15 posts +5, so 80 → 85 (Rule 6).
  The original row is never edited (Rule 9).
* Dispatch and branch receiving post **nothing** (Rule 4). Received qty is
  stored separately; accepted is never changed by receiving (Rule 2).
* Stock count posts an adjustment only on confirm, with system qty
  re-computed server-side at that moment (Rule 7). The expected shelf figure is
  system stock + accepted quantity of orders still ACCEPTED/ASSIGNED (taken from
  stock but not yet dispatched); that part is stored in `stock_counts.awaiting_dispatch`.
* Stock **may go negative** (confirmed 15/09/2026). The review screen warns
  which lines will go below zero; the next supplier receipt or stock count
  brings it back. Negative items appear in the manager's stock alerts.
* Accountant report = Σ `order_items.accepted_quantity` for orders in
  ACCEPTED, ASSIGNED, DISPATCHED, RECEIVED status, filtered by branch and
  `order_date` (Rule 10).

## 7. Order state transitions

```
DRAFT ──submit──▶ SUBMITTED ──accept──▶ ACCEPTED ──assign──▶ ASSIGNED ──dispatch──▶ DISPATCHED ──confirm receipt──▶ RECEIVED
                      │                    ▲   │                 │
                      └──reject──▶ REJECTED│   └── edit qty ─────┘ (delta posted)
                                           └──unassign── ASSIGNED
```

| From | Action | By | To | Ledger |
|---|---|---|---|---|
| — / DRAFT | save | Branch | DRAFT | none |
| DRAFT | submit | Branch | SUBMITTED | none |
| SUBMITTED | accept | Manager | ACCEPTED | −accepted |
| SUBMITTED | reject | Manager | REJECTED | none |
| REJECTED | accept (until the order date has passed) | Same department's manager | ACCEPTED | −accepted |
| ACCEPTED / ASSIGNED | edit accepted | Manager | unchanged | ±delta |
| ACCEPTED | assign driver | Manager | ASSIGNED | none |
| ASSIGNED | unassign | Manager | ACCEPTED | none |
| ASSIGNED | dispatch | Manager | DISPATCHED | none |
| DISPATCHED | confirm receiving | Branch | RECEIVED | none |

An accepted order where every accepted qty is 0 cannot be accepted — reject it instead.

## 8. Sample data

* **83 items** W0001–W0083 exactly as on the first SpicyMeal order sheet (now 87 warehouse + 34 factory items, see §13), with
  English and Arabic names and the sheet's nine categories.
* **17 branches:** Safwa, Awamiyah, Qudaih, Nasserah, Shubailiy, Murooj,
  Taroot, CityMall, Majediyah, Jaroodiyah, Awjam, Qurtuba, Zuhoor, Malath,
  Dhahiyah, Jish, Alsaif (codes B01–B17).
* **3 drivers** with placeholder default routes (edit in *Drivers & Picking*).
* **Users:** one manager, one accountant, one login per branch.
* **Suppliers:** ABC Food (sample).
* Optional demo (`npm run demo`) replays the Section 24 day: 100 French fries
  opening stock, Jish/Awjam/Dahyah orders, accept 20/15/25, assign, dispatch,
  receive 20/14/25.

## 9. Decisions (confirmed 15/09/2026)

1. **Report date = order date.** In practice this is the same day the order is accepted.
2. **Opening stock is entered with a Stock Count** (system 0 → physical N),
   so there is no separate "opening balance" feature.
3. **Order date:** branches can order for today or up to 7 days ahead; never for a past date. Branches can edit a submitted order until it is accepted (see §11). If a change is needed, the
   warehouse adjusts the accepted quantity.
4. **One order per branch per day.**
5. **Accepted qty can still be edited until dispatch**, with delta posting.
6. **Units** are not on the order sheet; every item defaults to "unit". The
   manager can change it from the item's page in Inventory.
7. **Item names** were kept as on the sheet, with light spacing/spelling
   clean-up in English (e.g. "Jalapenosticks" → "Jalapeno sticks",
   "Chooclate" → "Chocolate"). Codes are unchanged.
8. **Driver routes** are placeholders, editable in Drivers & Picking; the real routes will be set after demo testing.

## 10. Factory (second supply source) — added v2.0

* **Sources** are rows in `warehouses`: 1 = Central Warehouse (WH), 2 = Factory (FAC).
  Every item, order, supplier receipt, production batch and ledger row belongs to one source.
  No item exists in both.
* **Items:** 36 factory items F0001–F0036 (codes assigned in the order given; English names are
  translations to review) plus **FR001 Whole chicken (raw)**, which is internal stock and cannot be
  ordered by branches (`items.orderable = 0`).
* **Branches** pick Warehouse or Factory on Daily Order and see only that source's items.
  One order per branch per day **per source** (unique branch + date + source).
* **Managers:** `users.warehouse_id` ties each manager to one source. Every manager query and
  action is filtered by it; another source's orders and items return "not found".
  Factory manager: `factory`.
* **Factory stock in:** *Purchases* (supplier receipt of raw chicken, etc.) and *Production*
  (used items go out as `PRODUCTION_INPUT`, cut/produced items come in as `PRODUCTION_OUTPUT`, in one
  confirmed step, stored in `production_batches` / `production_lines`). Stock count works as before.
* **Drivers** are shared. The warehouse manager chooses the cars for both sources (see "Delivery by
  section"); the factory manager can only mark the factory's part of a car loaded.

### Delivery by section (2026-12)

* **One order for the day.** The branch fills one list with both sources' items
  (`GET/PUT /api/branch/day-order`). Saving splits it by `items.warehouse_id` into the ordinary per-source
  orders, so each manager still accepts or rejects their own part. A part already accepted cannot change; an
  empty draft part is deleted; an empty submitted part is refused.
* **Sections.** A section is an item category. Accepting an order creates one `order_sections` row per category
  with an accepted quantity (kept in step when quantities are revised). Each row has its car (`driver_id`), stop
  `sequence`, `loaded_at` and `delivered_at`. `section_drivers` holds the usual car per section.
* **Order status follows its sections:** ACCEPTED while a section has no car, ASSIGNED when all have one,
  DISPATCHED when all are loaded; `delivered_at` is set when all are delivered. The branch still confirms
  receiving once per order. A loaded section's quantities are locked.
* **Drivers** see one stop per branch and day (all their sections there, from both sources) and one pickup per
  source. Differences on receiving count against the driver whose section held the item.
* **Upgrade:** older orders get one section row per category with the whole order's driver and times
  (`app_meta` `orders.sections`). `driver_assignments` is no longer written.
* **Accountant** report gains a Source filter (both / warehouse / factory) with subtotals per source.
* **Upgrade:** an existing v1 database is migrated automatically on start (`PRAGMA user_version = 2`);
  orders are rebuilt with the new unique key, the ledger is rebuilt to allow the new types, all rows kept.

## 11. Branch Daily Order flow — v2.1

* **Daily Order** lists the branch's *open* orders (Draft or Submitted) with an Edit button, plus one **Start new order** button.
* **Start new order** → pop-up: Warehouse or Factory. If one source already has an open order, the branch goes straight to the other.
  If both have open orders, a message says no new order is possible.
* **Submitted orders can be edited until the manager accepts them.** After acceptance they are locked (move to My Orders).
* **One open order per source** (enforced on the server). The order date defaults to the first free date (today, else tomorrow…, up to 7 days).
* If a branch changes an order while the manager is reviewing it, the manager's accept is refused with "reload the page".
  `getOrder` returns a `version` (hash of item + requested quantity); the review screen sends it back on accept. A client
  that sends no version must send each line's `requested_quantity` as shown, and the item set must match.

## 12. Drivers — v3.0

* **Driver login** (`users.role = 'DRIVER'`, `users.driver_id`). Phone-first screens:
  * *Today* — pickups to load (per source and date, with a total per item) and stops in order.
    **Loaded** turns his ASSIGNED orders at that source into DISPATCHED (`dispatched_at`, `dispatched_by`).
    **Delivered** records `delivered_at` / `delivered_by` on the stop; the order stays DISPATCHED until the branch confirms quantities.
  * *My Tasks* — open tasks with due date (overdue highlighted); **Mark done** with an optional note.
* Drivers see only their own stops and tasks. Driver actions post no stock transactions.
  The managers' Dispatch button remains as a fallback (records who dispatched).
* **Tasks** (`driver_tasks`: OPEN → DONE / CANCELLED) are created and cancelled by the **warehouse manager only**.
* **Tracking** (warehouse manager → *Drivers*): per driver and date range — stops, delivered, orders with receiving
  differences (and % of received), units short (sent − received), tasks done / assigned, open, overdue, average hours to finish.
  Driver profile: task list, assign task, edit name/phone/active, and every delivery with load/deliver times and differences.
* **Upgrade:** v2 → v3 migration rebuilds `users` (new role + driver link, ids kept), adds the tracking columns to `orders`,
  creates `driver_tasks`, and creates a login for each existing driver.

## 13. Item master — v3.1 (official list of 15/09/2026)

* 87 warehouse items (W0001–W0088, no W0016) and 33 factory items (F0001–F0036, no F0022–F0024) + FR001 raw chicken.
* Cheese slices (W0086), liquid/creamy cheese (W0085) and mayonnaise (W0087) are now **warehouse** items.
* Several codes changed meaning compared with the first sheet (e.g. F0001 is now Spicy Dinner Bag; W0056 is now French fries packets).
* `syncItems` applies the list by code whenever `ITEMS_VERSION` changes: names, category, source and order are updated,
  manager-set units are kept, and codes that are no longer listed are deactivated (their history stays).
* Groups shown to branches — Warehouse: Frozen · Dry Items & Cheese · Beverages · Bags · Paper · Packaging · Cleaning · Plastics & Gloves · Misc.
  Factory: Chicken · Burgers, Seafood & Prepared · Dips & Salads · Flour · Staff Meals · Vegetables.

## 14. Reorder alerts — v3.2

* `items.reorder_level` (optional, whole number ≥ 0), set per item by that source's manager — inline in *Inventory*
  ("Reorder at" column) or on the item page. Empty = no alert. Not touched by the item-list sync.
* An item **needs reordering when current stock ≤ its reorder level**. Stock ≤ 0 shows as *Out of stock*.
* Shown on the manager's home (tile "Items to reorder" + *Stock alerts* table with stock, level and waiting requests),
  as a gold count on the *Inventory* menu item, as highlighted rows with an "Only items to reorder" filter in Inventory,
  and as a *Reorder* tag in the order review when accepting would bring stock to or below the level.
* Warehouse and factory alerts are separate (each manager sees his own).

## 15. Accounts & CFO — v4.0

Money is stored as whole halalas (1 SAR = 100). All values use the **standard cost** of the item on the relevant date.

* **Item costs** (`item_costs`): the accountant enters a cost price per item with a start date. The history is kept, and
  a new price never changes figures dated before it. The screen also shows the last purchase price and flags a gap over 5%.
* **Valued reports**: the Accepted Quantities report shows value columns for Accounts and the CFO only. There is also an
  **All Branches** summary (warehouse and factory), a printable **monthly Branch Statement** (company header, each order
  with accepted and received quantities, unit cost and value, plus receiving differences), and **Stock Value** at the end
  of any date (ledger quantity × cost, by source and category).
* **Supplier invoices**: the manager records the invoice number and unit prices on Supplier Receiving; both are optional.
  Accounts completes any missing details and marks the invoice **Checked**. States: Needs details → To check → Checked
  → In payment request → Paid. There are totals by supplier and month.
* **Payment requests** (`payment_requests`): Accounts combines one supplier's checked invoices into a request
  numbered PR-YYYY-NNNN. VAT is optional and uses the company rate, and the due date follows the supplier's payment
  terms. The request is a printable document with company and supplier details (CR, VAT, bank, IBAN), every product with
  its received quantity, unit price and amount, the subtotal, VAT and total, and signature blocks.
  **CFO** (`cfo`): Approve → Mark as paid (**paid from** which company bank account — picked from the accounts saved under Company & Suppliers — plus payment date and transfer reference), or Return with a reason,
  which frees the invoices. Accounts can cancel a request while the CFO has not acted on it.
  An invoice can only be in one active request.
* **Factory yield**: raw chicken used versus portions produced (per raw unit), per batch and in total, with values.
* **Month-end lock** (`periods`): once Accounts closes a month, nothing dated in it can be added or changed (orders,
  acceptance, receiving, supplier receipts, counts, production, invoice prices, costs). Reopening needs a reason.
  The screen lists what is still open before closing.
* **Change log** (`audit_log`, append-only through triggers): order acceptance and revisions, rejections, receiving
  differences, receipts, counts, production, reorder levels, units, drivers, tasks, costs, invoices, payment requests,
  and month closing/reopening. It can be filtered by date, action, user and text.
* **Excel and PDF**: real .xlsx files are built in the browser (no library), and Print / PDF is available on the reports
  and documents.
* The CFO can see everything in Accounts but only acts on payment requests.
* **Not built, by decision:** a losses/waste report (#8). **Next week (owner's add-on):** costing and consumption.

## 16. Maintenance — v5.0

**Who**
* **Anyone in the field** (branches, the warehouse and factory managers, drivers) can *Report a problem* and follow it
  under **Maintenance**. A branch always reports for its own branch, a manager for the warehouse or factory (or a
  vehicle), and a driver for a vehicle.
* The **Maintenance Supervisor** (`maintenance`, new role) sees everything, assigns work, creates
  **mandatory** jobs, closes finished work, and manages schedules, documents, vehicles and equipment, and technicians.
* **Technicians** (`tech1@`, `tech2@`, new role) see only their own jobs. They can start a job, add notes and mark it done
  with a description of the work.
* **Outside contractors** are kept in the same list as suppliers, so their bank details and payments go through accounts.

**Types:** Cars & vehicles, Hardware & equipment, Software & systems, Lights, Switches & sockets, Electricity, Plumbing,
Government requirements, Other. **Priority:** Urgent, High, Normal, Low. The supervisor can set a due date and see overdue jobs.

**Job life cycle:** New → Assigned (a technician and/or contractor is set) → In progress → Done → **Closed** (the supervisor
checks the work).
* The supervisor can *send a job back* (Done → In progress), *reject* a new or assigned job (with a reason), or
  *cancel* it. A job whose contractor bill accounts have checked, or that is in a payment request or paid, can be
  neither sent back nor cancelled.
* A requester can cancel their own request while it is still New.
* Every step is recorded in the job's notes and history and in the change log.

**Mandatory work**
* **Schedules** repeat every N days, weeks or months (for example van oil service, fire extinguisher checks, freezer
  service). A job is created automatically *lead days* before each due date, and the due date then moves to the next
  period (on or after today, so a schedule that fell behind does not produce a run of overdue jobs). Monthly schedules
  keep their day of the month (`anchor_day`: 31 Jan → 28 Feb → 31 Mar). Only one open job exists per schedule. The check runs when the server starts, every hour, and whenever the
  supervisor opens a page.
* **Licenses & Documents register** holds Baladiya, Civil Defense, CR, health certificates, Istimara, insurance, Fahas and
  similar, each with a reference number and expiry date.
  * Status is *Valid*, *Expiring soon* (within the reminder days, 30 by default) or *Expired*.
  * *Start renewal job* opens a Government job linked to the document. Closing that job with a new expiry date renews
    the document.
  * *Renewed* updates a document directly.
* **Vehicles & Equipment** can be chosen on jobs, schedules and documents (a vehicle can be linked to its driver), with
  job count and cost per item.

**Costs**
* The supervisor enters a cost (SAR, excluding VAT) on a job, plus the contractor's invoice number for outside work.
* Contractor bills appear under **Accounts → Maintenance Bills**. The accountant checks them and adds them to a
  **payment request** for that contractor, next to or instead of goods invoices. The CFO then approves and pays as usual.
* A bill cannot be changed once it is checked or requested. The month-end lock also blocks cost changes.
* Costs, invoice numbers, bill checks and payment request links are sent only to the supervisor, accounts, CFO and
  administrator. Branches, drivers, managers and technicians get their jobs without them (and without the cost lines
  in the job history).
* **Maintenance Costs** report (supervisor, accounts, CFO): by type, place, contractor and vehicle/equipment, with an
  Excel export.

## 17. Administration, cut-off and quick fill — v6.0

* **Administrator** (`users.role = 'ADMIN'`, login `admin`): manages users (add, switch off, reset password), branches
  (add with its own login, rename, close), items (add, edit, switch off; codes never change) and settings from the app.
  Every action is in the change log. Once items are edited in the app, `syncItems` no longer overrides them
  (`app_meta items.managed_in_app`).
* **Passwords:** no shared defaults. Accounts get random temporary passwords (`src/accounts.js`) and must choose
  their own at first sign-in (`users.must_change_password`).
* **Order cut-off** (`app_meta orders.cutoff_time`, `orders.cutoff_days`): a branch can send or change an order for
  date D until that time on day D − days (Riyadh). Enforced in `saveBranchOrder`; closed days are skipped when
  starting a new order; a draft that missed its deadline no longer blocks the next order. Managers are not affected.
* **Quick fill** (`GET /api/branch/suggest`): the last order, or the average requested quantity per item for the same
  weekday over the last 8 weeks (needs two or more earlier orders).
* **Upgrade:** v5 → v6 rebuilds `users` to allow the new role (ids kept) and creates the `admin` account.

## 18. Purchasing — v7.0

* **Purchase orders** (`purchase_orders`, `purchase_order_items`, numbered PO-YYYY-NNNN): DRAFT → placed →
  PENDING_APPROVAL (total above `app_meta po.approval_limit_h`, default SAR 5,000; the administrator approves or rejects
  with a reason) or APPROVED straight away → PARTIALLY_RECEIVED → RECEIVED. A manager can cancel before any delivery, or
  close a partly delivered order with a reason. Managers see only their own source; accounts and the CFO read; drafts are
  private to the manager.
* **Receiving against an order** (`supplier_receipts.po_id`): a normal supplier receipt (stock +, invoice for accounts)
  limited to the order's items, priced at the order price unless the delivery shows another, and booked to the order's
  own supplier (by id, never by name). Any supplier receipt whose invoice number (trimmed, any capitals) is already
  recorded for that supplier is refused (409, `duplicate`) unless a reason is given; the reason goes to the change log
  (`DUPLICATE_OVERRIDDEN`).
* **Comparison for accounts** (`poMatch`): per line, ordered vs delivered so far vs order price vs invoice price. Issues:
  PRICE_HIGHER, MORE_THAN_ORDERED, NOT_ORDERED. An invoice with issues needs a note before it can be marked checked.
* **Reorder suggestions:** daily usage = stock issued to branches and production over the last 28 days. An item is
  suggested when stock + on order ≤ max(reorder level, usage × (delivery days + 3 safety days)); the quantity brings it to
  usage × (delivery days + days of stock to keep). Delivery and keep days are administrator settings (3 and 7).
* **Write-offs and returns** (`stock_adjustments`): WRITE_OFF and SUPPLIER_RETURN take stock out, BRANCH_RETURN puts it
  back. Posted to the ledger as STOCK_ADJUSTMENT with the kind as reference type; the item's cost on that date is kept.
  The Losses report (managers, accounts, CFO, administrator) values write-offs by reason and by item.

## 19. Branch stock, photos and expiry dates — v8.0

* **Branch counts** (`branch_counts`, `branch_count_items`): one per branch per day (saving again replaces it); only the
  items entered are counted. **Waste** (`branch_waste`): item, quantity, reason, note, cost on that date.
  **Transfers** (`branch_transfers`): SENT → RECEIVED / REJECTED by the receiving branch, or CANCELLED by the sender.
* **Usage** between two counts, for items in both: opening + received (branch receiving) + transfers in − transfers out
  − waste − returned to the warehouse/factory (BRANCH_RETURN) − closing. Returns are also credited on the branch
  statement and the all-branches summary, at cost on the day returned. A negative figure means a count or receipt is wrong. Costs are added for head office only.
  This is the branch-side figure a later link to POS sales would be compared with.
* **Photos** (`attachments`, files in `uploads/` next to the database): JPEG/PNG only (checked by file signature), at most
  1.5 MB and 3 per record, added only by the owning branch; readable by that branch, managers, accounts, the CFO and the
  administrator. Served through `/api/photos/:id` to signed-in users.
* **Expiry dates** (`stock_lots`): optional on supplier receipts (including against a purchase order) and production
  output. Stock is not tracked lot by lot: what is on the shelf is estimated by assuming the oldest stock leaves first,
  so current stock is made up of the lots that expire last. `expiringStock` lists lots expired or expiring within N days.
* **Daily count list** (`countSuggestions`): items with movements that have gone longest without a stock count.

## 20. Factory: recipes, yield, plan and labels — v9.0

- `recipes(output_item_id, input_item_id, quantity REAL)`: what one unit of a product takes. Edited by the factory manager / admin; read by accounts and CFO.
- Weights: optional `weight_g` on `supplier_receipt_items` and `production_lines`. Stock stays in integer units; kg only feeds the yield figures.
- Yield check (`src/factory.js` `analyse`): expected input = Σ output quantity × recipe quantity. A batch is flagged when any input is more than 5% over. Yield by weight = kg produced ÷ kg used, when both were entered.
- Production plan: demand per product = ordered for earlier days and not yet accepted + max(ordered for the day and not yet accepted, usual quantity for that weekday − already accepted); to produce = demand − stock; raw need = Σ to produce × recipe, compared with raw stock.
- Labels: one per output line (copies chosen on screen), Code 39 barcode `ITEMCODE-BATCH`, drawn as inline SVG; printing uses `body.print-labels` and a 60 × 40 mm label size.

## 21. Finance planning — v10.0

- Payables calendar (`src/payables.js` `payables`): open payment requests (their own due date), supplier deliveries not yet in a request and finished contractor jobs (date + `suppliers.payment_terms_days`). Items not yet in a request carry VAT at the company rate as an estimate. Read-only, accountant and CFO.
- Budgets: `budgets(month, area, amount_h)`, areas WAREHOUSE / FACTORY / MAINTENANCE; a month without a row uses the latest earlier one. Spent = priced receipts in the month (before VAT) and maintenance jobs finished in it; "on order" (current month) = undelivered part of approved purchase orders. Only the CFO sets budgets.
- Second approval: setting `pay.owner_approval_above_h` (empty = off). When the CFO approves a request above it, `needs_owner=1`; it cannot be marked paid until the administrator approves (`owner_approved_by/at`). The administrator can also return it to accounts.
- Statement check: stateless comparison by normalised invoice number (case, spaces, dashes and leading zeros ignored), tolerance SAR 0.10.

## 22. Dashboard, scorecard, phone app and barcodes — v11.0

- `src/dashboard.js` only reads. The owner dashboard reuses the finance reports (month to date against the same day range last month) for ADMIN and CFO.
- Scorecard: score = 100 − waste (5 points per % above 2%, max 30) − deliveries with a difference (share × 30) − no stock count in every 30 days (20). Rejected orders are counted per warehouse/factory (`departments`), not against the branch. Branches with no activity are not scored.
- Phone app: `manifest.webmanifest` + `sw.js`. The service worker is network-first for the screens and never touches `/api/`, so no business data is stored on a device and nothing works offline by design.
- Barcodes: optional unique `items.barcode`. `/api/scan` resolves a supplier barcode, an item code, or a batch label `ITEMCODE-BATCH`. The camera scanner (`public/scan.js`) uses the browser `BarcodeDetector`; without it the dialog accepts a typed code. CSP gained `media-src`, `worker-src`, `manifest-src`.

## 23. Recurring payments and cost centers — v12.0 (stage 1 of 4)

The features of the separate "Repay" application are being rebuilt inside the system (formerly called the WMS) as a finance module, reusing its users, roles, suppliers, audit log, backups and Arabic layer. Stage 1 is the foundation.

- Tables: `expense_categories` (two levels, seeded once), `cost_centers` + `cost_center_imports` + `cost_center_import_rows`, `recurring_payments`, `payment_occurrences`, `occurrence_payments`. Money is integer halalas.
- Roles: ACCOUNTANT and CFO manage the register, due periods and payments; only the CFO reverses a payment; ADMIN imports cost centers, manages categories and the planning horizon, and reads everything. All checks are on the server (`src/recurring.js`).
- Cost centers exist only through import. The file is read in the browser (`public/xlsxread.js`: zip + inflate via `DecompressionStream`, shared strings, a `0000` number format is honoured so codes keep leading zeros; CSV with delimiter detection). The server validates every row (`evaluateImport`) and saves only on `confirm: true`: created / updated / unchanged / skipped / rejected. Codes are unique case-insensitively and immutable; a column missing from the file leaves the stored value alone; rows missing from a later file are untouched.
- Schedule: every date is computed from the start date (31 Jan → 28 Feb → 31 Mar, no drift). `generateAll` runs at start and hourly and is idempotent (`UNIQUE(recurring_payment_id, scheduled_date)`), creating periods up to `recurring.horizon_days` (default 60). Past periods are created only when asked for (`backfill`).
- Definition vs. period: editing a definition updates only future periods nobody has touched (no payment, no bill amount, not edited, not cancelled). Once a payment or bill amount exists, the start date and frequency are frozen. Switching off removes untouched future periods and keeps the rest.
- Amounts: payable = the period's bill amount if entered, else the expected amount; a variable period without a bill amount is an estimate and cannot be paid. Status is derived, never stored: Upcoming, Due (within 7 days), Partly paid, Paid (paid ≥ payable), Overdue, Cancelled. Payments cannot exceed what is outstanding or be dated in the future; they are reversed, never deleted (trigger).
- `payables()` adds open periods that are overdue or due within 30 days as kind `RECURRING`.
- Stage 4 (allocation across several cost centers, reports, reminders, calendar file) is described in §26.

## 24. Invoices, approvals, adjustments and documents — v13.0 (stage 2 of 4)

- Tables: `occurrence_adjustments` (signed halalas, no delete), `change_requests` (ADJUSTMENT / PAYMENT_REVERSAL / CANCEL; PENDING → APPROVED / REJECTED / WITHDRAWN), `finance_files` (belongs to a recurring payment or a due period; soft remove). Invoice fields live on `payment_occurrences`; `occurrence_payments` gained a normalised reference and the accepted-duplicate note.
- Amounts: payable = (invoice amount, else expected) + sum of adjustments. A variable period cannot be paid before its invoice. The adjusted amount can never fall below what is already paid; an invoice with payments or adjustments cannot be removed.
- Duplicates: invoice numbers and payment references are compared after normalising (upper case, letters and digits only). An invoice number is checked against the same recurring payment, supplier or payee name and against `supplier_receipts`; a payment against the same period + amount + date and against every reference. A hit returns 409 with `{duplicate, duplicates[], can_override}` and saves nothing. Only the CFO may resend with `override_reason` (5+ characters); the reason and the user are stored and audited.
- Separation of duties: ACCOUNTANT records invoices, payments and documents and raises change requests; CFO adjusts, reverses, cancels and decides requests (never their own; rejection needs a note). A decision re-validates against the current state and performs the change in the same transaction. ADMIN reads only.
- Changes to a whole recurring payment by ACCOUNTANT are change requests too (`RECURRING_EDIT`, `RECURRING_OFF`, `RECURRING_ON`, `RECURRING_SPLIT`, with `recurring_payment_id` and no `occurrence_id`). `details` keeps only the changed fields, before and after (or the split before and after). The request is checked when it is made (same checks as a direct edit, including the dates-fit check) and again on approval: every changed field must still hold its `before` value, and the merged definition is run through the same validation, so a stale or no-longer-valid request can only be rejected. One pending request per type per recurring payment. Ticking "use this split for the coming periods" on a due period saves that period's split at once and raises a `RECURRING_SPLIT` request. CFO changes apply directly. A new recurring payment by ACCOUNTANT is a `RECURRING_NEW` request: the payment is stored with `active=0` and `approval='PENDING'`, with no occurrences; while pending, accounts cannot edit, switch, split or add a due payment by hand. Approval re-validates the definition and the 3-year back limit, sets `active=1, approval=NULL` and generates periods from the stored `generate_from`. Rejection or withdrawal sets `approval='NOT_APPROVED'`: the record stays, accounts edit it directly and resubmit (`POST /api/recurring/:id/submit`), and the CFO can approve it by switching it on. Not-approved payments are left out of the register counts (`summary.waiting`, `summary.not_approved`). Upgrade: `widenChangeRequests` rebuilds the table (wider type check, nullable `occurrence_id`, new columns), copying every row and filling `recurring_payment_id` from the due period; it checks the row count and foreign keys. It runs again whenever the stored table lacks the newest type, keeping `details` and `recurring_payment_id`. New requests notify active CFO users (kind REQUEST) and decisions notify the requester (REQUEST_UPDATE); the text carries the reference only.
- Files: PDF / JPEG / PNG recognised by their first bytes (not by name), at most 5 MB each and 20 per record, stored outside the web folder under a random name with a SHA-256. Served only to ACCOUNTANT, CFO and ADMIN, with `Content-Disposition` and a `sandbox` content-security policy.
- `S.AppError` can carry extra data, which the server merges into the error reply and the browser exposes as `err.data`.

## 25. Bank statement, matching and reconciliation — v14.0 (stage 3 of 4)

- No bank connection of any kind. `src/bank.js` records what a statement says; `public/bank.js` reads the file in the browser (`SheetReader`) and sends only the mapped cells as text.
- Tables: `bank_accounts` (name, bank, last 4 digits — never a full number), `bank_imports` + `bank_import_rows` (every row and its outcome is kept), `bank_lines` (never deleted: matched, set aside or voided), `bank_matches` (undone, never deleted; one active match per payment), `bank_closings` (a month signed off by the CFO).
- Parsing on the server: amounts in the forms banks write them (`1,234.50`, `(1,234.50)`, `1.234,50`, Arabic digits, `DR`), at most 2 decimals; dates as ISO, `31/01/2026`, `01-Feb-2026`, `Feb 1, 2026`; day-first or month-first is worked out from the whole file unless chosen. Three amount layouts: separate debit/credit columns, one signed column, one column plus a debit/credit word.
- Duplicates: fingerprint = account + date + direction + amount + (normalised reference, else normalised description). A row matching an existing line or an earlier row of the same file is left out unless the user ticks "Import anyway". A typed line that matches is stopped with the stage 2 duplicate warning (CFO override with a reason).
- Balance check: when the file has a running balance, each balance must equal the previous one plus the movement (either file order); a break is reported, not blocked.
- Line status is derived: To match, Partly matched, Matched, Set aside, Money in, Voided. A debit is finished when all of it is matched or the rest is set aside.
- Suggestions (`suggest`): unlinked recorded payments and open due periods, scored on amount (exact 50), date, reference / invoice number (30) and distinctive words of the payee or payment name (generic words such as "company" ignored); shown at 30 points or more, or by search. A variable period without an invoice is shown but cannot be matched.
- Matching to a due period calls the same `payInto` as a manual payment (same limits and duplicate warning), dated with the bank date and carrying the bank reference. Undoing a match only removes the link. Reversing a matched payment undoes its match.
- Closing: only the CFO, only after the month has ended, only when no debit of the month is open. A closed month rejects imports, typed lines, matching, undoing, setting aside, voiding and the reversal of a payment matched in it, until the CFO reopens it with a reason.
- Roles: ACCOUNTANT and CFO import, type lines, match, undo and set aside; CFO alone manages accounts, voids lines, closes and reopens months; ADMIN reads only. All checks are on the server.

## 26. Cost center split, dashboard, reports and reminders — v15.0 (stage 4 of 4)

- **Tables:** `recurring_allocations` (standing split, percent in basis points), `occurrence_allocations` (per-period split, percent and/or amount), `reminder_reads`. `payment_occurrences` gains `alloc_mode`, `alloc_by`, `alloc_at`.
- **Resolution order** (`src/allocation.js` `resolve`): the period's own split → the recurring payment's standing split → its single cost center → none. Amounts are shared by largest remainder so the slices always add up to the payable amount to the halala. A by-amount split that no longer matches is reported as a problem; the shortfall becomes a "Not allocated" slice and an excess is scaled down for reporting, so no report can count more than the expense.
- **Rules:** percent must total exactly 100%; amounts must equal the payable amount; estimates can only be split by percent. Only accounts and the CFO can change a split; every change is audited.
- **Reports** (`src/payreports.js`): one `facts()` pass produces expense slices and payment slices; all breakdowns (category, cost center, payee, type, month, week) are sums of the same slices, so they reconcile by construction — the automated test checks this. Nothing is stored; every figure is computed from the records on each request.
- **Reminders** are derived on request from due dates and the enabled thresholds (7/3/1 days, due date, overdue); there is no background job and no outbound message. `reminder_reads` only remembers who has seen what.
- **Alerts** are labelled FACT (not settled, missing invoice, repeated invoice number, differs from fixed amount) or POSSIBLE (≥25% and ≥SAR 100 above the average of earlier invoiced periods; cost center ≥50% and ≥SAR 500 above its three-month average). The screen never calls a POSSIBLE alert an error.
- **Calendar file** is built in the browser from the same data the page shows.
- **Not built:** e-mail/SMS delivery; WhatsApp came later (§31) and stays off until the owner connects a WhatsApp Business account; a General Manager role (would need a rebuild of the users table; the administrator login reads these screens).

## 27. Staff list — v16.0 (staff stage 1 of 4)

The workforce-planning work done in a separate application (Python / React / PostgreSQL) is being rebuilt inside this system in four stages: 1 staff list, 2 staffing facts and rules, 3 schedules, 4 schedule builder.

- **Tables:** `staff` (staff_no unique, name, name_en, job_title, department, branch_id **or** workplace text — never both, status ACTIVE/LEFT, left_on, left_reason, note) and `staff_imports`. No pay columns.
- **Access:** every function in `src/staff.js` checks for the administrator, and the routes are administrator-only. Audit entries for staff carry the staff number only (names are in the details, read through the staff page), and the accountant / CFO change log excludes the `staff` entities.
- **No delete:** the module has no delete function; leaving is a status with a date.
- **Import** (`evaluate` → preview → confirm): matched by staff number (case-insensitive). Outcomes CREATED / UPDATED / UNCHANGED / REJECTED. Workplace names are matched to branches by name ignoring case, spaces and punctuation; the rest are chosen by the administrator and remembered in `app_meta` `staff.place_map`, so no branch name is written in code. People not in the file are untouched.
- **Privacy:** real staff files are imported at run time and live only in the database (`data/`, not in git). Tests and docs use made-up people.

## 28. Staffing facts and rules — v17.0 (staff stage 2 of 4)

- **Tables:** `staff_facts` (one row per person; every fact nullable), `staff_places` (ordered PREF and unordered COVER lists; a branch or a named workplace), `place_facts` (per branch or named workplace: shift pattern, own shift times, opening hours / needs / busy ranks as JSON, support priority), `staff_open_items`. Global rules live in `app_meta` `staff.rules`.
- **Nothing is derived.** `src/stafffacts.js` stores what is entered or imported. `factsCheck` compares facts with rules and lists mismatches as pointers (kinds MISSING, OFF_ON_BLOCKED_DAY, OFF_ALSO_CANNOT, DAY_AT_EVENING_BRANCH, SUPPORT_NO_BRANCHES, RELIEF_NO_BRANCHES, PLACE_MISSING, SAME_RANK) and never writes.
- **Import** (`importFacts`): the browser sorts the sheet's files into people / workplaces / rules / added people (by folder, else by content). Per person only the keys present in the file are applied on top of what is stored. `home` moves the person's workplace (shown in the preview). `left` needs a date, otherwise it is reported and skipped. Place names go through the same resolver and remembered choices as stage 1. Re-importing the same files changes nothing.
- **Access and privacy** as stage 1: administrator only; audit entities start with `staff` and are excluded from the accounts change log; summaries carry numbers, not names.

## 29. Schedules — v18.0 (staff stage 3 of 4)

- **Tables:** `schedules` (kind BRANCH or CALLCENTER, days, version, status ACTIVE/ARCHIVED), `schedule_places` (branches of the plan, one or two shifts, support priority), `schedule_people` (job CASHIER/SUPPORT/AGENT, order, label from the file, hide-days-off flag for printing), `schedule_shifts` (person, day, sequence, kind D/N/DN/SB/SP, place, times, note), `schedule_changes` (version, who, when, text, before/after). No row of a schedule is ever removed except the shift rows of the one day being changed, whose previous state is kept in `schedule_changes`.
- **Loading (`src/schedules.js`):** preview then confirm, all or nothing. Staff numbers must be in the staff list; branch names are matched like the staff import (unknown names are chosen once and remembered); days must be consecutive; kinds and times must be understood. Two schedules of the same kind cannot be in use for overlapping days. The file is sent as text (`plan_text`) because it is nested deeper than the server's general form check allows.
- **Exactness:** `exportCells` rebuilds the file's cells from the tables; the automated test and a private run on the owner's real files compare every cell (814 of 814 and 336 of 336 identical).
- **Changing:** `saveDay` replaces one person's day (at most two shifts), raises the version, writes `schedule_changes` and the audit log (entity `staff_schedule`, staff numbers only, hidden from finance roles). Warnings (left person, day shift at an evening-only branch, a second cashier on the same shift) never block.
- **To look at** is computed from what is stored each time: cashier gaps (evening always; day where the plan says two shifts), open support nights at places with a support priority, kitchen-worker cashier nights with no support (kitchen = the person's recorded jobs include Kitchen), shifts after a leaving date.
- **Printing** is a browser print of a sheet rendered in the chosen language, independent of the screen language.
- **Limits:** one day at a time (no swap or bulk edit); notes and the file's own change-log text stay in the language they were written in; the server messages listing problems in a file are English only apart from the common ones.

## 31. Messages, calendar, WhatsApp, the how-to manual and the new look — v19.0

- **Messages and requests** (`src/inbox.js`, `public/comms.js`): conversations between people, teams or everyone in a job.
  A request has a due date and one owner (the first to press *I'll do it*); only the owner, the asker or — while nobody
  has taken it — a member can mark it done. Every change is a line in the conversation, so the history stays.
- **Calendar** (`src/calendar.js`): private, shared-with-people/teams, or everyone. Invitations with Yes / Maybe / No,
  repeats, reminders through the bell. Requests with a due date appear on the calendar of the people they are for.
- **WhatsApp** (`src/whatsapp.js`): Meta's official Cloud API only, off by default. Keys live in the server's environment,
  never in the code or the database. People opt in with their own number. Company-started messages use one approved
  template; replies are matched to the conversation they answer, and only signed webhook calls are accepted.
- **How-to manual** (`public/help.js`, `help-src/`, `public/help/<role>.js`): a guide per screen and role in English and
  Arabic, written from what the code does. `npm run build:help` checks the shape, the Arabic, and that each
  *Show me* pointer exists in the screen's code. Each role downloads only its own file, and only when Help is opened.
- **Look** (`public/ui.js`, `public/css/`; one `styles.css` until v26): colour tokens with a dark set (`html[data-theme]`), following the
  device setting until someone picks; print is always light. *Go to…* (Ctrl K), fade-in screens, loading
  placeholders, numbers counting up on summary tiles; all motion is switched off for people who ask their device
  for reduced motion. On phones, the name at the top opens a menu with Password, Notifications, User manual,
  Go to…, colours and Sign out (before, phones had no link to these screens).
- **Approval notifications** (`notify.roleUsers` + a `tell…` helper in each module, written inside the same transaction
  as the change): whoever must act is told, and whoever asked hears the answer. Payment requests (CFO; the administrator
  for a second approval; accounts for approved / returned / paid), purchase orders above the limit (administrator;
  the manager hears the decision), maintenance (supervisor for new requests and finished work, the technician when a
  job is assigned or sent back, the requester when it is done or rejected, accounts once a contractor bill has its cost
  and invoice number), transfers between branches, and the warehouse's answer to a branch order. Payment and purchase
  notifications carry only the reference number — never the supplier, an amount or a reason — because they can also go
  out on WhatsApp. Nobody is told about their own action, and inactive users are skipped.

## 32. Schedule builder — v20.0 (staff stage 4 of 4)

- **Where:** `src/schedbuild.js` (`buildOptions`, `buildSchedule`), routes `GET /api/schedules/build/options`, `POST /api/schedules/build` (check; with `confirm: true` it saves) and `POST /api/schedules/:id/start`; screen `ScheduleBuild` in `public/schedules.js`. Administrator only.
- **Drafts:** `schedules.draft` = 1. A draft is a normal schedule (same tables, same day-by-day editing and change log) that is left out of the overlap check until `startUsing` clears the flag, which then refuses if another schedule of the same kind is in use for any of its days. The build options, summary and full report are kept in `schedules.extra.build` for the "How it was built" page. The change log's first line says the builder made it and from which schedule.
- **Inputs, in order of trust:** the recorded facts and rules; where a fact is missing, what the last schedule shows for that person (listed under "Taken from the last schedule"); otherwise nothing (the shift is left open and listed). Written rules (cover order, Ramadan, other) and notes are never read; the report lists them to check by hand. No branch or person is named in the code.
- **Branches:** (1) regular cashiers keep their own shifts from the last schedule (a shift with a note there is treated as a cover and worked out again), with the recorded day off moved in if it changed; regular cashiers new to the schedule are placed from complete facts only. (2) Open shifts and days off are covered by reliefs, and by kitchen workers when the rules allow them as cashier, first at their preferred branches, then at the branches they can cover (any branch when no such list is recorded), sharing covers out fairly. Preferred branches not recorded are taken from where the last schedule had them. (3) Support services night by night with `matchNight`: the branches in support priority, then branches where a kitchen worker is the cashier when the rules say that branch then needs support; each person only at branches on their list. (4) On the chosen standby days a relief with nothing to cover works as support services at the highest-priority branch that has none. (5) The rules are checked against the result (days off per week, days in a row) and only pointed at.
- **Call center:** the agents chosen (ticked by default: the last schedule's agents who have not left), days off spread over the allowed weekdays by largest remainder (more on quiet days when busy days are recorded), many arrangements of the rotating days off tried with a fixed-seed random number generator and the one with the shortest working stretch kept, then the day shift shared out under the rules (no day shift the day before a day off, fair sharing, at least each agent's minimum). Every rule is checked against the result and shown per agent.
- **Same result every time:** the random choices use a fixed seed, so the same facts, rules and options always give the same draft.
- **Tests:** two scenario tests (call center, branches) with made-up TEST people check every rule, every shift and note, the report, saving, starting and the overlap refusal; the audit log carries staff numbers only.
- **Arabic:** all screen text, the server's messages for the builder and the lines the system writes in a schedule's change log are translated; the file's own change-log lines and notes stay as written.
- **Limits:** a draft is only as good as the facts; nothing about leave, pay or attendance is used; one day at a time is still the only way to change a draft.

## 33. The 2026 look — v21.0

A visual refresh only: no screen, rule, permission or saved data changed.

- **Fonts served by the system itself** (`public/fonts`, SIL Open Font Licence): Inter for English and numbers, Cairo for Arabic (since v26: Plus Jakarta Sans for titles and IBM Plex Sans Arabic for Arabic, see §38; since v27: IBM Plex Sans and IBM Plex Sans Arabic only, see §39). No outside sites are contacted, so the security headers stay as they are.
- **Side bar**: a smaller logo with the bell, new request, help and light/dark buttons in one row; the open screen is a white pill with a gold marker; the long menus (administrator, accounts, CFO) have group headings (Payments, Stock and purchasing, Factory, Closing and records; for the administrator: Purchasing and payments, Stock and factory, People and setup); the menu scrolls to the open screen; the account box shows the person's initials.
- **Screens**: a red-to-gold mark over every page title, softer cards with depth, number tiles in a red gradient (tiles that need attention are tinted gold), tables with a hover marker, buttons with depth, rounded fields with a soft focus ring, status badges with a coloured dot, a blurred background behind pop-ups.
- **Phone**: the bottom menu is frosted glass with a pill behind the open screen's icon.
- **Sign-in page**: a lit, patterned red panel with a gently floating logo and the five areas of the system; the form sits on a card.
- Kept: every id and class the guides point at, right-to-left Arabic, dark colours, printing (always plain and light), and reduced motion for people who turn animations off.

## 34. The control panel — v22.0

The side bar and the phone's bottom menu are gone. No rule, permission or saved data changed; every screen and address is the same.

- **Control panel** (`#/panel`, `public/deck.js`): the first screen after signing in, for every role. At the top: a greeting with the person's name, the time in Riyadh on a dial whose ring fills once a minute, today's Gregorian and Hijri dates, and the main buttons of their Overview screen. Under it, up to 8 of the Overview screen's numbers (the ones that need attention first), read from the same place as Overview every time and refreshed by themselves like Overview. Then every screen the person may open, as a card, in coloured areas: the areas of the long menus (`NAV_GROUPS` in app.js — now also for the warehouse and factory managers: Orders and delivery, Production, Purchasing, Stock), and "Your day" / "Your work" for the rest. Each card's one-line description is the first sentence of that screen's help guide (no second copy of the text to keep up to date).
- **Motion**: the panel's parts arrive one after another; cards lean toward the mouse, light up under it and get a turning coloured edge; opening a card grows it over the window in its colours, the screen is drawn under it, and it fades away; coming back, the card you came from glows once. The background drifts slowly. People whose device asks for less motion get none of this.
- **Top bar** on every screen: logo (back to the control panel), **Control panel**, where you are (area › screen), **Go to…** (Ctrl K), the bell, new request, help, light/dark, language and a round button with your initials that opens the account menu (control panel, password, notifications, manual, Go to…, language, colours, sign out). A thin moving line under the bar while a screen loads.
- **Row of screens** under the bar: the screens of the area you are in (all screens for the short menus: branch, driver, technician, maintenance supervisor); the marker slides to the screen you open.
- **Overview**: the old "Home" screen keeps its address (`#/home`) and content, and is now called Overview; the help guides say so.
- **Help** opens as a floating card under the top bar instead of a full-height panel on the side.
- **Phone**: the top bar shows the four-squares button (back to the control panel), the screen's name, search, bell, help and your initials; the cards are two to a row.
- Kept: every id the guides point at except the old side-bar ones (none were used), right-to-left Arabic, dark colours, printing, and the quiet self-refresh of waiting screens.

## 35. The books: general ledger, statements and bookkeeping — v24.0

**The books keep themselves.** Nobody types the day-to-day entries: `src/ledger.js` works out the entries from the records that already exist and stores them (`gl_entries`, `gl_lines`), checking every hour and whenever someone presses *Bring the books up to date*. Each source record has one key (e.g. `SR:12` a supplier delivery, `PRP:7` a supplier payment, `CI:3` a customer invoice); an entry is rewritten only when its record changed (compared by a hash).

- **Closed months are frozen.** Database triggers refuse any change to entries and lines dated in a closed month. If a record in a closed month changes later, the difference is booked as a *Correction* on the first open day; nothing in the closed month moves. A record dated in a closed month that was not in the books yet (for example a supplier payment recorded late) is booked on the first open day in the same way, its memo giving its own date. Such an entry stays on the open day it was first booked on; it does not move to a later day when the books are rebuilt. Closing a month brings the books up to date first, so what is closed is exactly what the month holds.
- **Where entries come from:** supplier deliveries (stock against what we owe, at the invoice price), receiving differences, warehouse acceptance of branch orders (cost of food sent), stock counts and opening counts, write-offs and returns, factory production, cost price changes, branch waste, transfers and month-end shelf stock, VAT added on payment requests, supplier payments, maintenance bills, recurring bills (the estimate until the real bill is entered) and their payments and reversals, bank lines booked by hand or by rule, petty cash, customer invoices, credit notes and money received, fixed assets (purchase, monthly depreciation, sale or write-off), and VAT returns filed and paid.
- **Dimensions on every line:** branch, warehouse, cost center, supplier/customer and VAT box (sales/purchases with the amount before VAT), so every statement can be cut by branch and the VAT return is read straight from the books.
- **Chart of accounts** (`#/chart`): a standard chart is created on first start; the system adds a bank account per bank statement account, a petty cash account per box, a stock account per warehouse and an expense account per expense category. Accounts can add their own; accounts used by automatic entries cannot be switched off or change type; accounts with entries are never deleted.
- **Books Settings** (`#/gl-mappings`): which account each expense category uses, which branch each cost center belongs to (read from the branch written on the cost center, correctable), which bank each "Paid from" text means (read from the last 4 digits of the IBAN, correctable), and the first month of the financial year. A change is applied to every open month.
- **Statements**, ready at any moment for accounts, the CFO and (read only) the administrator: Books Dashboard, Balance Sheet (any date, compare two dates), Profit & Loss (one column, by month, by branch; compare with the previous period or last year; one branch or head office), Cash Flow (direct method from the bank and cash accounts, grouped operating / investing / financing, checked against the change in cash), Trial Balance, account statements, the General Journal with an "export all lines" Excel file for the auditor, each entry with a link to its record, Supplier & Customer Balances with each party's account, and Branch Results (the cost of each branch from the books). There is no year-end closing entry: income and expense accounts restart each financial year and earlier years show as one line in equity.
- **Manual journals** (`#/journals`): accruals, prepayments, zakat, opening balances, corrections. Accounts write and send; the CFO posts or returns with a reason (the CFO's own journals post at once). A posted journal is never changed or deleted: it is reversed by a new journal on a date the CFO chooses.
- **Bank lines to book** (`#/bank-book`): bank lines that are not a recurring payment are booked to an account or to a paid payment request, or left out with a reason. A rule ("description contains …") books future lines by itself; lines in closed months are left for a person.
- **Petty cash** (`#/petty`): head office boxes only (branches keep no petty cash and have no access) with a usual amount and a reminder level. Accounts top up, take money back, record spending with the receipt and count the box; a count books any shortage or extra by itself. Records are never deleted (database trigger); mistakes are cancelled with a reason (posted ones only by the CFO).
- **Customers** (`#/receivables`): customers with VAT number, days to pay and credit limit; invoices with VAT per line and the e-invoice number from the e-invoicing system; credit notes; money received set against the oldest open invoices; aging; a printable statement of account. Only the CFO cancels an invoice (only when nothing was paid or credited on it) or a receipt. **Nothing is sent to ZATCA from here.**
- **Fixed assets** (`#/fixed-assets`): cost, VAT, value at the end and useful life are always entered — nothing is assumed. Straight-line depreciation is booked at the end of each month from the month the asset went into use; sale or write-off books the gain or loss. An asset can be linked to a maintenance vehicle or equipment record.
- **VAT return** (`#/vat`): the boxes (standard-rated and zero-rated sales, adjustments, purchases, net) and every document behind them, for the next period to file (monthly or quarterly). On a customer invoice or credit note that mixes lines with VAT and lines at 0%, the 0% lines are counted as zero-rated sales, not as standard-rated. The CFO records it as filed (VAT moves to "VAT due to ZATCA") and as paid (from the bank chosen).
- **Profit plan** (`#/profit-plan`): the CFO sets a budget by account and month (for the company or a branch); everyone with the books sees actual against budget. It is separate from the spending *Budgets* by area.
- **Books check** (`#/books-check`): before closing a month — journals and petty cash waiting, bank lines not booked, payments not tied to a bank, deliveries without prices, items without a cost price, supplier invoices not checked, branches without a month-end count, recurring bills still at the estimate, cost centers without a branch, stock in the books against the Stock Value report, opening balances not cleared, and the VAT return.
- **Reminders** (inside the system, once a day, reference codes only): VAT return due in 10 days or late (CFO and accounts), overdue customer invoices (on the first day, then weekly), petty cash boxes below their level, last month not closed (3rd to 10th), journals waiting more than 2 days (CFO).
- **Who sees what:** the books show totals by account — salaries appear only as the expense totals accounts and the CFO already pay; no employee-level data is in the books. Branches have no access to the books or petty cash. The warehouse, drivers and maintenance have no access.
- **Not built yet (planned):** restaurant sales and till closings from LazyWait (every statement says so until the link is set up; food cost % appears then), payroll, a read-only General Manager login, sending e-invoices to ZATCA, and photos of petty cash receipts.

## 36. Interactive screens — v25.0

Nothing on the server changed: these work on what each screen already shows, and never change saved data.

- **Tables on every screen (`public/tables.js`).** A watcher sets up every `table.t` when it appears (also after a screen redraws its rows or refreshes itself), so no screen needed changing.
  - *Sort:* click (or Enter on) a column heading. Amounts (right-aligned columns) and dates sort biggest / newest first; words and codes A–Z first; a third click brings the first order back. Numbers read as 1,234.50, (1,234.50), 12%, SAR 40; dates as dd/mm/yyyy, yyyy-mm-dd or a month name; empty cells always go last. Rows marked as totals stay at the bottom. The order is kept when the screen refreshes itself and forgotten on another screen.
  - *Find in this table:* on tables of 8 rows or more that have no search box of their own. It matches every word typed (Arabic without vowel marks, any form of alef), shows "12 of 240", and hides total rows while searching (they would include the hidden rows). Esc clears it; **/** jumps to it.
  - *Add up:* the button over the table (or Ctrl/⌘+click a number) picks numbers; a column heading picks every visible number of that column, without total or subtotal rows. A bar at the bottom shows how many, the total and the average, and copies the total. Codes are never picked. Esc or × stops it.
  - Left as they are: tables whose order means something (statement sections, category rows, cells across several columns), tables with boxes to type in, and tables marked `data-nosort`.
  - A reference code that is not a link copies itself with a click.
- **Charts (`public/charts.js`).** Columns over time with an optional line (`vizColumns`), and ranked bars (`vizRanked`). Used on the Books Dashboard (income and costs as columns, the result as a line, last 12 months), Profit & Loss month by month or branch by branch (income, costs, net profit), Branch Results (total cost per branch, biggest first, what each is made of on pointing) and the Dashboard (issued to branches per day).
  - One y-axis from zero (negatives below), hairline grid, axis numbers short from 10,000 (10K, 1.2M), the latest value of the line written at its end.
  - Point at a month, tap it on a phone, or Tab to it: one card lists every value of that month; click, tap again or Enter opens it. Arrow keys move between months.
  - Three colours (blue, orange, aqua) checked for colour-blind readers in light and dark; the same numbers are always in the table beside the chart. Columns grow once when the chart appears (not for people who reduce motion); charts are not printed with statements.
- **Pinned and recent screens.** The star beside a screen's name in the top bar pins it; pinned screens are the first area of the control panel (gold) and come first in Go to…, followed by the screens opened lately. Stored in the browser for that person on that device (screen addresses only, no records); if the browser blocks storage they last for the visit.
- **Keyboard shortcuts** are listed in the account menu and in Go to… (Ctrl K, /, sort, Ctrl+click, Esc, Ctrl+Enter, ? or F1 for help).

## 37. Smooth changes — v25.1

Nothing on the server changed, and no screen needed changing: it is all in the router (`public/app.js`), the pop-up (`public/ui.js`) and the stylesheet (now `public/css/motion.css`).

- **Between screens** the browser's View Transitions feature keeps a picture of the screen you were on, draws the next one and glides between the two. The way it moves follows where you go: deeper (more parts in the address: a list → one item, the control panel → a screen) slides forward; back slides back; a screen at the same level rises in; the same screen drawn again (after saving, another month or filter) cross-fades, so what did not change stays put. In Arabic the forward and back slides are mirrored.
  - The top bar, the row of screens under it (when it is in view), the messages in the corner and the help panel are kept apart, so they stay still while the screen glides under them.
  - The next screen gets up to 220 ms to be ready. Ready in time: it glides in finished, with no grey placeholders and no second animation. Later: the placeholders glide in, the loading line runs under the top bar, and the screen fills them with its usual rise-in.
  - Clicking somewhere else during a glide cuts it short and goes there. The quiet refresh of the waiting screens never glides (it already swaps in place).
  - No glide for people whose device asks for less motion, on the first screen after signing in, during the zoom from a control panel card (it has its own), or in browsers without the feature: there the screen changes as before.
- **Pop-ups** fade and sink away when closed (about 0.2 s). The closing pop-up stops counting as open at once: it loses its ids, takes no clicks or keys, and is ignored by everything that checks for an open pop-up, so a second pop-up opened right after works normally.
- **Light ↔ dark** spreads the new colours in a circle from the button pressed (the moon / sun in the top bar, or the account button when chosen from its menu). Without the feature, or with less motion, the colours blend over as before.
- **Live numbers.** When a waiting screen refreshes itself, a number on a summary tile that changed moves from the old value to the new one and glows gold for a moment; unchanged numbers stay still. Tiles are matched by their label, so a tile that appears or disappears is not confused with another. On opening a screen the numbers count up as before (now timed from the first frame drawn, so they never run past either end).

## 38. The new look — v26.0

The whole look was written again from scratch, and the busiest screens were rearranged. Every screen, address, rule and saved record stayed the same; nothing on the server changed.

- **Style: warm brand, refined.** SpicyMeal red and gold stay, but calmer: an off-white page and warm greys, red only for the main action and the open screen, gold only for what needs attention. Light and dark are both finished. Titles use Plus Jakarta Sans, text and numbers Inter, Arabic IBM Plex Sans Arabic; all three are served by the system itself (SIL Open Font Licence, `public/fonts`), so no outside site is contacted and the security headers stay as they are. Cairo was removed.
- **One stylesheet became seven** in `public/css/`, loaded in this order by `index.html` and kept by the phone app (cache `wms-shell-v22`):
  - `tokens.css`: the palette (red, gold, warm stone), type, spacing, corners, shadows and motion scales; what each colour is for (`--bg`, `--panel`, `--ink`, `--accent`, `--ok` …); sizes of the parts. Dark mode changes only what each colour is for. The names the screens' own code uses inline (`--line`, `--gold`, `--warn`, `--ink`, `--ink-3`, `--s1…--s3`) are kept.
  - `base.css` (page, text, small helpers), `components.css` (titles, cards, the number strip, buttons, fields, badges, tables, pop-ups, messages), `shell.css` (top bar, row of screens, menus, Go to…, help panel, the panel beside a list), `screens.css` (control panel, sign-in, branch orders, driver board, messages, calendar, payment calendar, schedules, labels, scanner, charts), `motion.css` (every animation, the screen glide, less motion) and `print.css`.
  - Every class the old stylesheet styled is styled again (checked by a script that compares the two).
- **Screen layouts.**
  - *Page title*: the area the screen belongs to sits above the title (for example ORDERS AND DELIVERY); "Updated hh:mm · Refresh" now sits with the screen's own buttons instead of on a line of its own.
  - *Number strip*: the summary boxes at the top of a screen are one band with thin lines between them; the label is above the number; a gold top edge and dot mark the boxes that need attention.
  - *Filters and table*: a filter bar directly above a table joins it into one panel.
  - *One item beside its list* (wide screens, 1100 px and up): a row opened from daily orders, payment requests, invoices, purchase orders, maintenance jobs, recurring and due payments, bank lines, staff, drivers, items, journals, the general journal, customers and their invoices, fixed assets, messages or recipes opens in a panel beside the list. The list keeps its rows, scroll, sort and search; the row stays marked; ‹ › step to the row above or below (without adding Back steps); ⤢ opens the item on its own; ×, Esc or Back return to the list, which is read again only if something changed meanwhile (it keeps its sort and search). The address is always the item's own, so a link sent to someone, Back, Refresh and the help guide work exactly as before. Buttons in the item that lead back to the list are hidden there (× does it). Phones and narrow windows open the item on its own as before; making the window narrow turns an open panel into the full screen. Printing with the panel open prints the item. Built in the router (`public/app.js`, `peekShow`): the panel's content is the screen's normal page drawn into the panel, so no screen needed changing.
- **Frame.** The top bar is quieter (frosted, a hairline under it); the row of screens is a row of tabs with a red underline that slides to the open one; the control panel lost its moving floor grid and its cards are plain until pointed at; the sign-in page is a red brand card beside a plain form.
- **Checked** with the 21st design rules (code only, no data): no errors or warnings; the five suggestions (fixed colours in a few animations and badges) were fixed.
- **Tour video.** `scripts/tour-video` records the five-minute tour (English, a driver on a phone, then Arabic) on a copy of the demo database only; the demo password is passed in, never written down. Re-recorded for v28 (4 min 39 s): it now shows the home page of applications, the application menu, tabs and sections, and the new table tools; title cards and captions use the brand's white, black, red and gold.

## 39. A work tool, not a showcase — v27.0

The owner's verdict on v26 was that it "still looks AI generated". A restaurant company's back-office system (the kind of tool Foodics, Toast, MarketMan or Restaurant365 sell) is a plain work tool: the first screen says what needs doing today, the data sits in tables, there is one brand colour and one typeface family, and nothing is there to decorate. v27 applies that to the whole look. Every screen, address, rule and saved record stayed the same; nothing on the server changed.

- **One typeface family.** IBM Plex Sans for English and numbers, IBM Plex Sans Arabic for Arabic — drawn as one family, so both languages look alike. Inter and Plus Jakarta Sans were removed (font files, preloads, phone-app cache). Plex Sans is served by the system itself (`public/fonts/plex-sans-latin-wght.woff2`, SIL Open Font Licence in `OFL-IBMPlexSans.txt`); no outside site is contacted. Titles are 22 px, weight 600 (was 28 px, 750).
- **Plain colours.** Warm greys (page `#f4f4f2`, white panels, thin `#e4e2df` lines), SpicyMeal red `#c8102e` for the main button, the open tab and the open row only, amber only for numbers that need attention. No gradients (`--brand-grad` and `--warm-grad` are now the plain red, kept as names), no frosted glass (`--glass` is the plain panel), no glows. Corners are 4–8 px (were 10–24 px); cards have no shadow, only a border; only things that float (menus, pop-ups, the panel beside a list, the help panel) have one. Buttons and fields are 34 px high (were 38), table rows are denser, table headings are in normal case (were small capitals).
- **Page titles** no longer have the coloured area label above them (the area is already in the top bar). Section headings (`h2.sec`), calendar day names, chat dates and category rows are in normal case too.
- **Number strip.** A box that needs attention shows its number in amber with a small amber square before its label (was a gold top edge, a warm tint and a glowing dot).
- **Top bar.** Solid white with a line under it (was frosted). The logo is smaller; "Control panel" is a plain button that turns dark while you are on the panel. Your initials are in a plain grey circle. The help panel and the panel beside a list are attached to the edge of the window under the top bar (were floating cards).
- **Control panel** (`public/deck.js`), now laid out like the home page of a back-office system:
  - a title line: name, branch, today's Gregorian and Hijri dates, and the first two main buttons of the person's Overview (the first red, the second plain) beside **Go to…**;
  - **Needs your attention**: the Overview numbers marked as needing attention, as a list you can click; when there are none it says "Nothing needs your attention right now.";
  - **Today**: the other Overview numbers (up to 8) in one band;
  - **All screens**: one box per area with a plain list of its screens (icon, name, count badge); **Pinned** is the first box. Pointing at a name shows the first sentence of that screen's help guide.
  - Removed: the greeting in coloured letters, the Riyadh clock dial, the background glow, the coloured area cards that leaned toward the mouse and the zoom from a card into a screen (`deckPortalDone` is kept as an empty step that app.js still calls).
- **Sign-in page.** The logo and the name above one plain form on the grey page (was a red brand card with feature chips beside the form). The first-password and "can't reach the server" pages share it.
- **Motion.** Short and plain: screens slide 12–18 px in about a fifth of a second (were 26–40 px, a third of a second), a screen arrives with a 4 px rise and no blur, the panel's boxes fade in one after another in a quarter of a second, a number that changed is shaded blue for a moment. Removed: the background drift, the clock's orbit, the coloured-letters flow, the card tilt and zoom, the gold pulse, the logo's turn on hover.
- **Help guide** for the control panel rewritten to match; "Inventory card" became "next to Inventory". Arabic added for the two new lines.

## 40. Premium redesign: applications, no sidebar, light only — v28.0

The brief: an Apple-inspired premium enterprise look in SpicyMeal's own identity (red, white, black, metallic gold), with **no sidebar of any kind**, **light mode only**, English and Arabic, and no change to what the system does. Only the screens changed: no server route, table, calculation, permission or integration was touched, and the 77 server tests pass unchanged.

**Decisions**

- **Applications, not one long menu.** The 70 screens are sorted into applications in one catalogue, `APPS` in `public/launcher.js`: My Day, Orders & Delivery, Inventory, Purchasing, Production, Finance & Accounting (three sections: Statements, Bookkeeping, Closing), Payments, Maintenance, Reports, Staff Scheduling, Administration. The catalogue only *arranges* the list of screens the server already allows for the role (`NAV` / `navFor` in app.js, enforced again on every request), so an application or a screen a person may not open never appears. An application with one allowed screen takes that screen's name; a screen missing from the catalogue falls into "More", so nothing can be lost by a later change.
- **Navigation without a sidebar** (desktop, tablet and phone use the same three parts; there is no drawer):
  1. **Launcher** (`#/panel`, the first screen after signing in): the logo, a greeting with the Gregorian and Hijri date, a search box over applications and screens, **Favourites** (the star in the top bar), **Recent**, and one card per application. It shows no numbers or charts on purpose; each person's numbers are on **Overview** in My Day.
  2. **Top bar**: logo (back to the launcher), the open application as a menu of all applications, the screen name with its favourite star, search (Ctrl K), notifications, new request, help, language, account.
  3. **Tab row**: the screens of the open application on one line. Tabs that do not fit move under **More** (`railFit` measures the row; nothing scrolls sideways). Finance shows a section button first.
- **Light only.** The dark colour set, the switch and the stored choice were removed (`<meta name="color-scheme" content="light only">`); there is no `[data-theme]` rule left.
- **Brand colours as tokens** (`public/css/tokens.css`). Red is the red measured from the logo (`#e71937`) and is used for the one main action on a screen, the open tab and alerts — not for decoration. Black `#1d1d1f` carries text and the main chart columns. Metallic gold `#b08733` (dark enough to pass the 3:1 rule for icons on white) appears sparingly: the favourite star, the ring round your initials, the second set of chart columns. A chart's single line is the brand red. Greys and blue (focus ring, links) are neutral system colours. The logo file is used unchanged.
- **Type.** Inter (variable, with optical sizes) for English and numbers, IBM Plex Sans Arabic for Arabic, both served by the system itself (SIL Open Font Licence, `public/fonts`). IBM Plex Sans Latin was removed.
- **Components** (`components.css`): 34 px controls (40–44 px on phones), one red primary button per screen, pill badges with a dot, hairline cards without shadows, shadows only on things that float (menus, pop-ups, toasts). Required fields get a red asterisk automatically (`markRequired` in ui.js reads the `required` attribute, so no form had to be rewritten) and turn red after a wrong entry (`:user-invalid`). Pop-ups become bottom sheets on phones.
- **Tables** (`tables.js`, `css/tables.css`): every table keeps find, sort and add-up, and gains sorting by several columns (Shift+click), a column chooser, pages (25 / 50 / 100 / all) on long lists, a select mode with copy and export of the chosen rows, export to Excel, and on phones each row becomes a small card with the column names beside the values.
- **Motion.** 120–260 ms, one spring curve; menus and sheets grow from where they open, the tab underline slides, launcher cards rise once. Nothing bounces or spins, and `prefers-reduced-motion` turns it all off.
- **Arabic.** Layout uses logical properties throughout, so the bar, menus, tab row and launcher mirror. New words were added to `i18n.js`; existing terms were kept. A lookup-order fault that left the second half of some "A — B" sentences in English was fixed.

**What does not exist and was not invented:** a Sales screen (sales will come from LazyWait once that link is built — the books only carry a note saying so), Attendance, Payroll.

**Checked:** every screen of every role (209 screen loads) in English, Arabic and at phone width with no error and no sideways scroll; picture sets at 1440, 820 and 390 px in both languages; pop-ups, forms, search, help and menus on desktop and phone; the new styles against 21st's design rules (no errors or warnings). The tour video on file still shows the earlier look; its script (`scripts/tour-video`) follows the new screens.

## 41. Crimson lacquer and champagne gold: depth, light and motion — v29.0

The brief: the v28 look was judged too plain ("an ordinary admin dashboard"). This pass keeps everything v28 decided about *structure* (applications, no sidebar, light only, the launcher as the first screen, English and Arabic) and replaces the *surface*: materials, light, depth and motion. Again only the screens changed. No server route, table, calculation, permission or integration was touched; the 77 server tests pass unchanged; no figure on any screen is invented.

**Art direction.** A warm ivory room lit from above, with three materials that each have one job:

| Material | Where | Why |
| --- | --- | --- |
| **Satin white** (white card, inset top highlight, a line of gold light on the top edge, a soft warm shadow, a 3 px "lip") | cards, number tiles, forms, menus, tables | the working surface; text stays black on white for reading |
| **Onyx** (near-black, lit from above, gold hairline) | the top bar, toasts, chart tooltips, the pressed state of a toggle, the lead number tile of a dashboard | selected dark accents on a light application (there is still no dark mode and no switch) |
| **Crimson lacquer** (deep red gradient with a gloss and an inner highlight) | the one main action of a screen, the open tab, the launcher stage, the sign-in stage, the opening, count badges | the brand's red, used where the eye should go |
| **Gold as metal** (multi-stop gradients: champagne → gold → antique gold → champagne; never one flat yellow) | edge light on cards and the top bar, the ring round the logo and your initials, the favourite star, focus rings, the lead figure on a dashboard, a chart's line, the best row of a ranking | a thin, lit edge; it is never a filled rectangle |
| **Glass** (frosted, blurred) | only things that float over content: the favourites dock, the action bar, the add-up pill, the scrim behind a pop-up | so it reads as "above"; it is *not* used for ordinary cards |

The page itself carries a fixed ambient light layer (`body::before` in `base.css`): crimson from the top start corner, champagne from the top end corner, gold from the foot, mirrored in Arabic.

**Tokens** (`public/css/tokens.css`). Red scale from the brief (`#c8102e` main, `#e31837` bright, `#a50f25` deep, `#7e1022` darkest); gold scale (`#f3e5ab`, `#d4af37`, `#c9a227`, `#aa8236`, `#8c6b2f`) plus the metal gradients `--gold-metal`, `--gold-edge`, `--gold-text` (for figures on onyx) and `--gold-text-lit` (for words on crimson); warm neutrals (`--bg #f7f3ed`); materials `--lacquer`, `--lacquer-stage`, `--onyx`, `--satin`, `--glass`; the motion scale below. The logo file is used unchanged, on a white plate with a gold ring.

**Every application has a tone.** `TONE` in `public/launcher.js` gives each application a jewel colour (wine, onyx, gold, bronze, champagne, ruby, graphite, ivory, sand, steel). The same jewel (`.gem`, a small dimensional icon tile) appears on the launcher tile, in the top bar, in the application menu and beside every page title (`pageJewel`), so a screen always says which application it belongs to. Tones are a look only; names, order and permissions still come from `APPS` and the server's menu.

**Depth and 3D — CSS only.** The decision asked for in the brief: CSS 3D transforms were tried first and were enough, so **no WebGL and no 3D library** was added (a WebGL scene would cost GPU, battery and a large download for an effect a tilted card does not need).

- **Launcher tiles** (`.app-card`) stand in perspective and lean up to 8° toward the pointer; the icon jewel lifts off the tile (`translateZ`), a gold ring lights the edge nearest the pointer, a soft light follows it, and each tile throws a shadow in its own tone.
- **The launcher stage** (`.lx-hero`): a crimson lacquer panel with engraved rings and a lamp; the logo medal and the rings shift slightly with the pointer (parallax).
- **Number tiles** lean up to 3.5° and carry a pointer light. The first tile of a dashboard's first row is the onyx "lead" tile with its figure in gold.
- **Pop-ups** tip into place in perspective; on phones they are still bottom sheets.

One small file drives all of this, `public/fx.js` (no dependency): a single passive `pointermove` listener, throttled to one paint per frame, writes six CSS variables (`--mx --my --rx --ry --px --py`) on the one element under the pointer; CSS does the rest. Only `transform` and `opacity` are animated. It is switched off for touch (tiles do not tilt under a finger), for `prefers-reduced-motion`, and it marks weak devices (`html.fx-lite`: 2 cores or 2 GB, or a touch device with ≤ 4 cores / ≤ 3 GB), where background blur is dropped.

**Motion system** (`public/css/motion.css` documents it at the top).

- **Library choice.** Framer Motion and React Spring need React; this application is plain JavaScript, so they do not apply. GSAP would have to be copied into the project (the security policy allows no outside script) and nothing here needs a timeline engine. The architecture is therefore: CSS keyframes and transitions, the browser's View Transitions for screen changes (already in use), CSS variables set by `fx.js` for pointer effects. No dependency was added.
- **Time scale.** `--dur-0` 90 ms (press), `--dur-1` 140, `--dur-2` 220 (hover, focus), `--dur-3` 340 (menus, cards), `--dur-4` 520 (pop-ups, entrances), `--dur-5` 800 (the launcher stage, chart drawing).
- **Curves.** `--ease-out` (arrive), `--ease-in` (leave; leaving is always quicker than arriving), `--ease-io`, `--ease-spring` (pop-ups, toasts), `--ease-bounce` (a tile lifting).
- **A. Opening.** Once per sign-in session a crimson curtain with the logo medal and "SpicyMeal ERP" lifts off the launcher (about a second; it never blocks a click and is skipped with reduced motion or a hidden tab). The launcher then builds: stage, greeting, medal, dock, tiles one after another.
- **B. Between screens.** Opening an application or a tab: the old screen sinks and fades, the new one rises (View Transitions); back mirrors it. The top bar and tab row stay still. The page jewel settles beside the title.
- **C. Cards.** Number tiles rise in a short stagger; hover lifts and lights.
- **D. Buttons.** The main button has a sheen that crosses it on hover and sinks on press. While a save is running the button shows a moving light band instead of a spinner (`.is-busy`, set in one place: `busy()` in app.js and the pop-up forms in ui.js). When the answer arrives the button that was pressed answers too: a gold ring opens outward on success, a short shake on a refusal (`fx.js` listens to the existing `toast()` — no form was rewritten). A save usually draws the screen again, so the ring moves to the same button on the new screen (same id, or the only button with the same words).
- **E. Pop-ups.** Scrim blurs in; the panel tips forward into place and leaves faster than it came.
- **F. Charts.** Columns grow from the baseline in sequence, the line draws itself, dots pop, ranked bars extend — once, when the chart comes on screen (`vizSeen` in charts.js waits for it, so a chart further down the page does not draw unseen; printing shows it complete either way), never in a loop. Columns are crimson and onyx with a top highlight, the line is antique gold with a soft glow, the tooltip is an onyx plate with a gold edge, and the column under the pointer gets a champagne band.
- **G. Waiting.** Skeleton blocks with a champagne shimmer and the button light band; there is no spinning circle.
- **Reduced motion.** With the device setting on: no opening, no tilt, no parallax, no stagger; states still change, instantly.

**Tables and forms** keep every function from v28 (find, sort, several sort columns, columns, pages, select, export, add-up, phone cards). New surface only: ivory header with a gold hairline, row hover with a gold start bar, selected rows in champagne, a satin tool bar, an onyx pressed toggle, crimson sort marks; fields get a gold focus ring and an inset; notes are ivory with a gold bar (warnings and errors keep their own colours).

**Phones and tablets.** Same three parts, no sidebar and no drawer. On a phone the launcher stage becomes one column with the medal in the corner, tiles become rows, hover effects are off (`@media (hover: hover)` guards them) and tilt is off. Nothing scrolls sideways.

**Sources actually used.** UI UX Pro Max: its design-system generator and the style, colour, UX and chart searches (guidance taken: one dominant accent, elevation by layered shadow, 150–300 ms micro-interactions, motion only on `transform`/`opacity`, reduced-motion support, charts animate once). 21st.dev: searched for tilt cards, metallic buttons, launchers and dashboards; two components were read and re-made in plain CSS/JS in this system's own colours — **Tilt Card** (21st.dev/@tom_ui/components/tilt-card) for the pointer-driven lean and light, and **Metallic Button** (21st.dev/@starc007/components/button-metallic) for the multi-stop metal gradient with an inner highlight. No code was copied as a dependency, and nothing was published to 21st.

**Not done on purpose:** no dark mode, no sidebar, no new command palette (the existing Ctrl K "Go to…" box is unchanged), no new module (still no Sales, Attendance or Payroll), no sample figures.

**Checked:** the 77 server tests; every screen of every role (209 screen loads) in English, in Arabic (no English left) and at phone width — no error, no sideways scroll; 189 of 190 table checks (the one difference is a row count that depends on today's date in the sample data, not on the look); picture sets at 1440, 820 and 390 px in both languages, plus states (menus, search, pop-ups with wrong entries, toasts, help, bell) and effects (opening frames, tile tilt, pointer light, chart drawing, tooltips); the new motion code against 21st's design rules (no errors or warnings). **Not checked:** real phones and tablets (only a simulated browser), and how the blur and tilt feel on an old device — `fx-lite` is the safety net. 

**Found and fixed while recording the tour:** every request that changes data must be sent as JSON (the server's guard against other websites), but the screens sent no content type when a request had nothing to say, so three buttons were refused in the browser: **Bring the books up to date**, **Withdraw** on a manual journal and **Unbook** on a bank line. `api()` in app.js now always sends an empty JSON object for such requests. The server was not changed.

**Tour video.** Re-recorded for v29 with `scripts/tour-video` (title cards, captions and the phone backdrop restyled to the same materials; new scenes for the opening, the leaning cards, the gold lead tile, the button's light band and gold ring, and charts drawing as they come on screen). It runs 6 minutes: 3 min 50 s in English, 17 s on the phone, 1 min 53 s in Arabic. While recording, the reminder pop-ups are hidden (in the recording's own overlay styles only), because one landed under the pointer mid-click and the scene opened Messages instead of the side panel. Demo data only, as before.

## 30. Recommendations — NOT built (flagged per brief)

* Cutting yields (expected cuts per chicken) and decimal/kg quantities for the factory — to discuss.
* HTTPS termination (put behind nginx/Caddy in production). Login rate limiting is built in since Dec 2026: 10 wrong passwords lock that username for 15 minutes from that address, and 20 wrong passwords from any addresses within 15 minutes lock the username everywhere for 15 minutes (an administrator's password reset unlocks it). Sessions are stored as SHA-256 hashes of the cookie token and are not kept in backups.
* Automated nightly backup of `data/wms.db`.
* Maintenance: photos on requests, an *Air conditioning & refrigeration* category (very common in restaurants), spare-parts stock, and email/WhatsApp alerts for urgent jobs and expiring documents.
