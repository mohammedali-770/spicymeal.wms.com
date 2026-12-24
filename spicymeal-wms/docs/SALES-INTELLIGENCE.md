# Sales Intelligence (LazyWait)

Sales, branches, products, discounts, losses (voids, refunds and free orders), delivery, customers, orders, payments,
nightly alerts and data quality, from LazyWait.
Screen: **Sales Intelligence** (`#/sales-intel`), for the **CFO** and the **administrator** only. It replaces the standalone
"SpicyMeal AI Intelligence Center"; the old dashboard's defects listed in its handover (DASHBOARD_SPEC §7) are fixed, not copied.

## Where the numbers come from

| Step | When | What |
|---|---|---|
| Archive | once, `npm run si-import` | 2,182,529 orders, 11 Sep 2023 – 30 Nov 2026, checked against `MANIFEST.json` (sha256, rows, totals, row hash) |
| Back-fill | each hour until done | LazyWait order list from `SI_SYNC_FROM` (default 2026-10-01) to yesterday, a week per hour |
| Hourly | :05 every hour | LazyWait order list for yesterday and today, every branch |
| Night | from 05:30 Riyadh | order detail (menu lines, payments, user), check of the last 3 days against `get_sales_summary`, void reasons and discount cost per day (`get_cancellation_reasons`, `get_discount_usage`), menu, then alerts |

All of it goes into one shared store (`lw_orders`, `lw_order_payments`, `lw_order_items`, daily summary `si_daily`). Delivery
Drivers and Customer insights read the same rows; nothing is fetched twice. LazyWait is called only with read tools
(`src/lwsource.js` refuses any other).

## Rules kept

- **Business day** 04:00 to 04:00 Asia/Riyadh, stored per branch (Data quality › Branches, administrator). Changing it recalculates
  the branch's business days and every figure.
- **Never estimated:** a day with no data is missing (—), not zero. Presets end on the last complete business day, or earlier if
  LazyWait data stops sooner, and the screen says so.
- **Exact names:** driver names, order types, payment names and user names are shown as recorded; spaces at the ends are marked ␣
  and doubled spaces ⎵. Names that differ only by spaces are counted, not merged.
- **Customers:** only a key, `HMAC-SHA256(CUSTOMER_KEY_SECRET, 9-digit mobile)` (first 12 hex here). No name or phone is stored.
  One dummy number sent by a delivery app (key `0be70b200813`) is left out of customer figures.
- **Staff names** (users at the till, drivers) are visible because only the CFO and administrator open this screen.
- **Alerts** state facts and labelled possible explanations; they never name a cashier. Each alert keeps one key per rule, branch
  and subject, so its follow-up stays from night to night. A resolved alert that fires again after a quiet night opens again;
  every change is kept in `si_alert_log`.

## Losses

Cancelled orders, refund records and free orders (paid, total zero; valued at the discount with VAT, rounded per order) come
from the shared order store, per business day, branch and user. The reasons typed at the till, who processed a void or refund
and what each discount cost come from LazyWait's own daily totals (`lw_loss_days`, `lw_void_reasons`, `lw_void_people`,
`lw_discount_days`): one calendar day per request, all branches together, at most 12 days a night (the last three days
again, then days of the last 35 not read yet). A run of 7 or more digits in a typed reason is replaced by "…".
A user is marked when they have 5 or more of these orders, at least a quarter of the branch's, and a share of them at least
twice their share of the branch's orders. Alerts: `free_orders` (3 or more, SAR 100 or more, against the same weekday of 8
weeks), `loss_user` (one user has 5 or more and 60% of the branch's, at twice their share of its orders; the user is not
named) and `discount_code` (SAR 200 or more in a day and three times the daily average of the days read in the previous 28,
or not used in them; needs 7 read days).

## Server settings (environment, never in code)

| Variable | Use |
|---|---|
| `LW_MCP_URL`, `LW_MCP_TOKEN` | LazyWait address and the ERP's read-only key (shared with Delivery Drivers) |
| `CUSTOMER_KEY_SECRET` | the customer-key secret (the old dashboard's session secret, so archive keys line up); check: `500000000` → `0be70b200813` |
| `SI_SYNC_FROM` | first day of the LazyWait back-fill (default 2026-10-01) |
| `SI_DETAIL_FROM` | first day whose orders get their detail read at night (default: `SI_SYNC_FROM`); CRM sets 2026-01-01 for its history |
| `SI_DETAIL_PER_NIGHT` | most order details read per night (default 20000) |

## Bringing in the archive

```
npm run si-import -- /srv/spicymeal-intelligence/history/orders \
  --branches /srv/spicymeal-intelligence/data/branches.json \
  --golden /srv/spicymeal-intelligence/docs/erp-handover/golden_checks.json
```

About 3 minutes. Running it again changes nothing. The archive folder holds staff names: keep it on the server only.
The full control-figure test (every month, branch, channel and status at the archive's own cut-offs, and the 29 Nov 2026 alerts)
runs with `SI_ARCHIVE_DIR`, `SI_GOLDEN` and `SI_REF_ALERTS` set: see `test/salesintel-store.test.js`.

## Not available

Discount names per order and void reasons per branch (LazyWait gives both only as daily totals), cost and profit per product, kitchen preparation and delivery times, an AI
assistant (not wanted for now). Products figures start when the night pass begins reading menu lines (the archive has none).
