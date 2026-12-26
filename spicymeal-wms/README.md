# SpicyMeal ERP

A lean warehouse system for SpicyMeal: branches submit their daily orders, the
warehouse accepts them, assigns drivers and dispatches, branches confirm what
they received, and accountants look up accepted quantities. Stock is always
calculated from a transaction ledger.

A plain list of everything the system does is in [`FEATURES.md`](FEATURES.md).

The design document is in [`docs/DESIGN.md`](docs/DESIGN.md). It covers the
architecture, schema, permissions, workflow, screens, inventory logic, status
flow, sample data, open assumptions, and recommendations that were not built.

## Requirements

* Node.js **22.13 or newer**. No other software and no `npm install` are needed,
  because the app uses Node's built-in HTTP server and SQLite.

## Run

**On Windows:** double-click **`Start SpicyMeal (Windows).bat`** in this folder. It installs Node.js the first time if needed, starts the system and opens http://localhost:3000. Keep its window open while you use the system.

**To look around with sample data (Windows):** double-click **`Start SpicyMeal DEMO (Windows).bat`**. It keeps
its own database in `data\demo` (your real data in `data\wms.db` is never touched), loads made-up TEST data into
every part of the system the first time, and opens http://127.0.0.1:3001. The window shows one password that works
for every account (also saved in `data\demo\demo-logins.txt`), so you can sign in as admin, cfo, accounts,
warehouse, factory, maintenance, tech1, driver1 or any branch and see what each person sees. To start the demo
again from scratch, close the window, delete the `data\demo` folder and double-click the file again. The real
system and the demo can run at the same time.

**On a Mac:** double-click **`Start SpicyMeal (Mac).command`** for the system (http://localhost:3000), or
**`Start SpicyMeal DEMO (Mac).command`** for the sample data (http://127.0.0.1:3001, kept in `data/demo` and
answering on that Mac only). Node.js must be installed first: the LTS version from https://nodejs.org. The first
time, macOS may ask whether to open the file: choose **Open**, or right-click the file and choose **Open**. Keep its
window open while you use the system; closing it stops the system.

**Other computers:**

```bash
npm start                  # http://localhost:3000
```

The database file `data/wms.db` is created on first start. It comes loaded with
the official item list — 87 warehouse items (W0001–W0088) and 33 factory items
(F0001–F0036) plus raw whole chicken (FR001) — 17 branches, 3 drivers and the
user accounts. The item list lives in `src/seed-data.js`; when it changes, every
database is updated on the next start (matched by code; removed codes are
switched off, never deleted).

**Your data is not in Git.** The whole `data/` folder (database, backups and
password lists) stays on the computer that runs the system. A fresh download
from GitHub starts with an empty database. To move the system to another
computer, copy the `data` folder across.

**Upgrading from an earlier version:** copy your old `data` folder into the new
project and run `npm start`. The database is upgraded automatically and all
existing orders and stock are kept.

To see a working example, load the demo data **into a new database** before
the first start:

```bash
npm run demo               # 10 days of history + the Section 24 "complete day" + sample data in every module
npm start
```

Besides orders, stock and production, the demo fills purchase orders, branch counts and transfers, recipes,
payment requests, recurring payments (one waiting for the CFO), bank statements (matched, set aside and still to
match), budgets, messages, teams, the calendar, maintenance, and staff with schedules and two builder drafts.
Everything is marked TEST and made up. To use the demo without touching real data, give it its own database:

```bash
DB_FILE=data/demo/wms.db DEMO_LOGIN=1 npm run demo    # DEMO_LOGIN=1: one shared password, see data/demo/demo-logins.txt
DB_FILE=data/demo/wms.db PORT=3001 npm start
```

Settings (environment variables): `PORT` (default 3000), `HOST` (default all
addresses; `127.0.0.1` behind a reverse proxy), `DB_FILE` (default `data/wms.db`),
`BACKUP_DIR` (default `data/backups`), `COOKIE_SECURE=1` when served over HTTPS,
and `TRUST_PROXY=1` behind a reverse proxy so sign-in limits see each visitor's address (the system then uses the
last address in the `X-Forwarded-For` header, the one the proxy adds). The proxy must pass on the address people
type (the `Host` header): Caddy does this by itself; with nginx add `proxy_set_header Host $host;`. Otherwise saving
anything is refused as a request from another website.

## Backups

The system saves a complete copy of the database by itself: once when it
starts and then once a day, as `data/backups/wms-YYYY-MM-DD.db`. The newest 30
copies are kept. Backups do not keep anyone's sign-in, so after a restore
everyone signs in again.

* **Keep a copy off this computer.** Set `BACKUP_DIR` to a OneDrive, Google
  Drive or USB folder, or copy the `backups` folder there now and then. A backup
  on the same computer does not help if the computer is lost.
* **Back up now:** `npm run backup`.
* **Restore:** stop the system, replace `data/wms.db` with the backup file
  (renamed to `wms.db`), and start it again.

## Logins

There are no shared passwords. The first time the system starts, every account
gets its **own temporary password**, written to **`data/new-passwords.txt`**
(the window also shows where). Give each person their line. When they sign in
they must choose their own password (at least 8 characters) before they can do
anything else. Easy passwords are refused: common ones such as `12345678`,
`password1` or `qwerty123`, the word SpicyMeal (with or without numbers), and
the person's own username. Delete the file once everyone has signed in.

Wrong passwords:

* After 10 wrong passwords from the same address, that username is blocked from that address for 15 minutes.
* After 20 wrong passwords for a username from any addresses within 15 minutes, the username is blocked everywhere
  for 15 minutes, even with the right password. Anyone can cause this by guessing, so the administrator can unlock it
  at once by resetting the person's password (in the app, or with `npm run reset-password` below).

| Role | Username |
|---|---|
| Administrator (users, branches, items, settings) | `admin` |
| Warehouse Manager | `warehouse` |
| Factory Manager | `factory` |
| Accountant | `accounts` |
| CFO (approves and pays supplier payment requests) | `cfo` |
| Maintenance Supervisor | `maintenance` |
| Technicians | `tech1`, `tech2` (the supervisor adds more under Technicians) |
| Drivers | `driver1`, `driver2`, `driver3` (the warehouse manager adds drivers, with a login, from Drivers → Add driver; switching a driver off also switches off their login and signs them out) |
| Branch (one per branch) | `<branch>`, e.g. `jish`, `awjam`, `dhahiyah`, `citymall` |

**Day to day, the administrator does this in the app** (sign in as `admin`): add and switch off users,
reset passwords, add or close branches, add and edit items, and set the order cut-off time.
The commands below do the same from the server and are only needed if the administrator is locked out.

Forgotten passwords and new users (command line):

```bash
npm run reset-password -- jish                     # new temporary password for one person
npm run reset-password -- --all                    # everyone
npm run add-user -- --name "Ali" --email ali --role WAREHOUSE_MANAGER
npm run add-user -- --name "Jish 2" --email jish2 --role BRANCH --branch Jish
```

Both show the temporary password and add it to `data/new-passwords.txt`.

## Purchasing

* **Purchase orders** (managers → Purchase Orders): order from a supplier with quantities and prices. Orders above the
  approval limit (SAR 5,000 by default; administrator → Settings) wait for the administrator; smaller ones are approved
  automatically. The limit counts every order placed with the same supplier the same day that is still on order, so
  splitting an order does not avoid it. Print or share the order, then **Receive delivery** against it when the goods arrive.
* **Suggested orders:** what to order and how much, from the last 28 days of usage, current stock, what is already on
  order and each item's reorder level, grouped by the supplier it last came from.
* **Order / delivery / invoice check:** for a delivery made against a purchase order, accounts see what was ordered, what
  arrived and what is being charged. A higher price or extra quantity must be explained before the invoice can be checked.
* **Write-offs & Returns:** stock written off (expired, damaged, lost), returned to a supplier, or returned by a branch.
  The **Losses** report values write-offs at cost, by reason and by item.

## Branch stock, waste and expiry dates

* **Stock & Waste** (branches): a stock count at closing time, a waste log with a reason and an optional photo, and
  transfers to another branch (the other branch confirms). After two counts the system shows what the branch **used**:
  opening + received + transfers in − transfers out − waste − closing. Branches see quantities only, never costs.
* **Branch Stock** (managers, accounts, CFO, administrator): waste valued at cost by branch, reason and item with the
  photos; usage per branch between two counts; all transfers.
* **Photos:** a branch can attach up to 3 photos when a delivery arrives damaged or short, and to a waste entry. They are
  shrunk in the browser and stored in `data/uploads/`. The daily backup copies new photos into `data/backups/uploads/`.
* **Expiry dates:** optional when receiving goods and recording production. **Expiry Dates** lists what has expired or
  will soon. Quantities are an estimate that assumes the oldest stock leaves first.
* **Daily count list:** on Stock Count, *Today's list* shows the 10 items that have gone longest without a count.

## Factory: recipes, yield and labels

- **Recipes** — for each product, what ONE unit should take (for example 0.25 of a whole chicken). Set by the factory manager or administrator.
- **Production** — besides units, the kg used and produced can be entered. The screen warns live when a batch uses more than the recipe expects.
- **Yield Check** — every batch against its recipes; batches more than 5% over are flagged. Visible to factory, accounts, CFO and admin.
- **Production Plan** — what to produce tomorrow (orders and the usual quantity for that weekday, less stock) and the raw material it needs.
- **Labels** — 60 × 40 mm labels per batch with product, batch number, dates and a Code 39 barcode.

Stock is still kept in units; kg is recorded alongside for the yield figures.

## Finance planning

- **Payables Calendar** — everything owed to suppliers and contractors, grouped by when it falls due (overdue, next 7 days, the week after, later). Due date = delivery date + the supplier's payment terms.
- **Budgets** — the CFO sets a monthly budget for warehouse purchases, factory purchases and maintenance. The screen shows spent, on order, left, and flags anything over. A budget carries forward until changed.
- **Second approval** — in Settings the administrator can set an amount above which a payment needs the administrator's approval after the CFO's, before it can be marked as paid. Off by default. The amount is compared with everything requested for the same supplier in the last 7 days (waiting, approved or paid), so splitting a payment does not avoid it; the request's history says why.
- **Bank details on a payment request** — the supplier's name, bank and IBAN are saved on the request when accounts send it. The CFO approves and pays to those. While a request is waiting or approved, the supplier's bank and IBAN cannot be changed; the change log keeps the old and new values.
- **Statement Check** — paste the lines of a supplier's statement (invoice number, amount); the system compares them with its own records and lists what agrees, what differs and what is missing on either side. Nothing is stored.

## Dashboard, scorecard, phone app and barcodes

- **Dashboard** (administrator and CFO) — the month so far against the same days last month: issued to branches, bought, written off, branch waste, maintenance, stock value, what is owed, budgets, and what is waiting for someone.
- **Branch Scorecard** (administrator, CFO, accountant) — every branch starts at 100 and loses points for waste above 2%, deliveries with differences, not counting stock, and rejected orders. Best first; exports to Excel.
- **Phone app** — on the secure (https) address the system can be installed on a phone's home screen (Password screen → "Phone app"). It still needs the internet: only the screens are kept on the phone, never the data.
- **Refresh when there is something new** — the waiting screens (home pages, order lists, drivers and picking, branch receiving, payment requests, change requests, maintenance jobs, driver tasks) check every 20 seconds whether anything changed and reload quietly only if it did. They never reload while a pop-up is open, something is typed or picked, the cursor is in a box, a save is in progress, or the person touched the screen in the last 5 seconds. Every screen shows "Updated 10:42" with a Refresh button; on a form with unsaved typing it asks first.
- **Barcode scanning** — on phones and tablets a scan button sits beside every item box. It reads the barcode saved on an item (Items → Edit → Barcode), an item code, or one of our own batch labels. It uses the browser's built-in reader (Chrome on Android); elsewhere the same window lets you type the code. A handheld USB/Bluetooth scanner works everywhere without any setup.

## Staff (stages 1 to 3 of 4)

The list of everyone who works for the company. **Only the administrator can open it**; no other login sees the menu, the screens, the data or the staff entries in the change log. No pay information is stored.

- **Staff list** — number, name, job, department and workplace (one of the branches, or another place such as the head office or call center), with search, filters, counts by workplace and job, Excel and print.
- **Import from a file** — reads a `.json` staff list in the browser and shows a preview first: new people, what would change, and rows that cannot be imported and why. Workplace names that do not match a branch are asked about once and remembered. An import never removes anyone, never changes who has left, and an empty cell never wipes what is recorded.
- **Leavers are kept** — "Mark as left" records the last day and reason; the person stays in the records. There is no delete.
- **History** — every change to a person, with who and when.
- **Nothing is invented** — whatever the file or the administrator does not give stays empty.
- **Real staff files are never put in the repository.** They are imported through the screen into the database, which is not in git. The automated tests use made-up people marked TEST.

**Staffing facts and rules (stage 2)**

- **Scheduling facts for each person** (on the person's page): on the schedule or not, jobs they can do, shifts allowed, daily hours, day off (a weekday or rotating), days they cannot work, whether they cover others, preferred branches in order, branches they can cover, a note, and a "confirmed" tick. Anything not filled in stays "not recorded".
- **Workplaces** — for each branch and other workplace: day-and-evening or evening only, its own shift times, opening hours per day, people needed per job and shift, busy rank per day, and support-services priority.
- **Rules** — days off per week, days nobody takes off, rest between shifts, most days in a row, day shift before a day off, fair sharing of the day shift, two shifts in one day, kitchen workers as cashier, usual shift times, cover order, Ramadan and other rules.
- **Waiting for the owner** — a list of open questions; each is closed by recording the decision, and can be reopened.
- **Facts check** — how many people have facts, and what does not fit together (a day off on a day the rules block, a day shift at an evening-only branch, support staff with no branch list, missing facts, branches without hours). It only points; it never changes anything.
- **Import staffing facts** — reads the staffing facts sheet folder (people, branches, rules, added people) and, optionally, a schedule file for which branches have a day shift. Preview first; only what a file contains is applied; a leaver without a date is not changed.

Not planned yet: leave, pay and labor cost, a separate HR login.

**Schedules (stage 3).** Staff → Schedules (address `#/staff/schedules`; the maintenance supervisor's own Schedules screen is separate). A schedule is loaded from the owner's own plan file (the cashier and support-services plan, or the call-center plan) **exactly as it is**, or made as a draft by the schedule builder (stage 4, below). A loaded file is taken as it is: nothing is worked out, filled in or corrected, and a file that does not fit is refused whole with the reasons. The file's version number and change log come with it.

- **See it** by person (a grid of days), by branch (day cashier, evening cashier, support), or one person at a time.
- **Change it** one person's day at a time. Every change raises the version and is written to the change log with what it was before, who changed it and why. "Put back" restores a day as one more change; nothing is erased.
- **To look at**: shifts with no cashier, nights with no support at the branches that should have it every night, nights a kitchen worker is the cashier with no support, and shifts for people marked as left. It only points.
- **Print** in English or Arabic: one page per person, one page per branch, or everyone week by week. Times and notes can be left off, and chosen people's days off can be left blank.
- A schedule is **never deleted**. It can be put away (kept whole, closed to changes) and brought back.
- Call-center files carry first names only, so the administrator matches each name to a person; the system suggests one only when exactly one person fits.

**Schedule builder (stage 4).** Staff → Schedules → **Build the next schedule** (address `#/staff/schedules/build`, administrator only) makes a **draft** for the next period, for the cashiers and support services or for the call center.

- It starts from the last schedule (or from nothing), the scheduling facts and the rules. **Nothing is guessed**: a fact that is not recorded is taken from the last schedule and listed; where neither says anything the shift is left open and listed.
- **Branches:** regular cashiers keep their own shifts, with the recorded day off; reliefs (and kitchen workers, when the rules allow them as cashier) cover days off and open shifts, first at the branches they prefer, then at the branches they can cover (any branch when that list is not recorded); support services are planned night by night in the branches' support priority; on chosen days a relief who is only on standby works as support services.
- **Call center:** one day off a week (or what the rules say) on the days allowed, more days off on the quiet days, the day shift shared fairly with no day shift the day before a day off where the rules say so, and at least the number of day shifts asked for each agent (to carry on from who had fewer last time).
- **Check the draft** shows what it would make, what it found (people left out and why, facts taken from the last schedule, rules not recorded, notes to read by hand) and what still needs a look. Nothing is saved until **Save as a draft**.
- A draft can be changed day by day like any schedule. It is **not in use** until someone presses **Start using it**; only one schedule for the same days can be in use. The draft keeps a "How it was built" page.
- The builder never changes the facts, the rules or another schedule, and gives the same draft for the same facts every time.

Not built yet: leave, pay, attendance, a separate HR login.

## Recurring payments and cost centers

Rent, salaries, electricity, government fees and every other payment that repeats. Accounts and the CFO work here; the administrator imports cost centers, manages categories and can read everything.

- **Cost Centers** — imported only from your own Excel (.xlsx) or CSV file (administrator → Cost Centers → Import from Excel): choose the sheet, confirm which column is which, check every row, then import. Codes are kept exactly as written, zeros at the start included. Importing again updates and never duplicates; nothing is ever deleted; every import is kept in the import history. Until a file is imported the screen says setup is pending — no cost centers are invented.
- **Expense Categories** — five default categories with their subcategories (English and Arabic). The administrator can add, rename and switch off.
- **Recurring Payments** — the register: name, category, who is paid (a supplier on file or a typed name), fixed or variable, how often (weekly, every 2 weeks, monthly, every 3 or 6 months, yearly, or custom), amount, first and last date, cost center, payment method. Switching one off keeps all its history. A new recurring payment added by accounts waits for the CFO's approval (see Change Requests): until then it shows "Waiting for CFO approval", is not counted, and no due payment is created. The CFO's own new payments start straight away.
- **Due Payments** — every due period is its own record, created automatically 60 days ahead (the administrator can change this in Settings). For a variable payment the amount is only an estimate until that period's bill is entered. Payments are recorded against a period — in part or in full, never more than is owed — and a period is "Paid" only when the money recorded equals the amount. A wrong entry is reversed by the CFO with a reason; it is never deleted.
- **Payables Calendar** — recurring payments that are overdue or fall due in the next 30 days appear there with everything else that is owed.

- **Invoices** — on a due payment, accounts record that period's invoice: number, date, amount and notes. The invoice amount becomes the amount to pay. If the same invoice number is already recorded for the same payee (here or in supplier receipts) the system stops and warns; only the CFO can save it anyway, and must write why.
- **Duplicate payment warning** — the same amount on the same date for the same period, or a payment reference that is already used, is stopped in the same way.
- **Adjustments** — a credit note, discount, penalty or extra charge changes the amount to pay without touching the invoice. Each adjustment is kept with its reason and who approved it.
- **Change Requests** — accounts cannot adjust an amount, reverse a payment or cancel a due payment on their own, and cannot change a recurring payment itself (its details, switching it off or on again, or its standing cost-center split): they ask, with a reason, and the CFO approves or rejects (a rejection needs a reason; nobody decides their own request). The CFO can also make these changes directly. Nothing changes until a request is approved, and approving checks everything again — if the payment was changed in the meantime, or a cost center or category in the request was switched off, the request can only be rejected. The request shows each field as it is now → as asked. The CFO gets a notification for every new request, and the person who asked gets one with the answer; notifications name only the payment's reference, never an amount or a reason. Adding a new recurring payment is a request too: accounts write why it is needed and send it; the CFO sees its type, how often, the amount and the first due date, and its due periods are created only when the CFO approves. If it is rejected or withdrawn it stays on record as "Not approved": accounts can change it and send it again, and the CFO can still approve it later. Adding a due payment by hand, invoices, payments and documents stay with accounts directly.
- **Documents** — contracts on a recurring payment; invoices, payment proofs and other papers on a due payment. PDF, JPEG or PNG, up to 5 MB each. Only accounts, the CFO and the administrator can open them. A removed document stays on record as removed.

- **Bank Statement** — the system never connects to a bank. Accounts import the Excel or CSV statement the bank provides, and the system only records what the bank already did.
  - *Bank accounts* are added by the CFO: a name, the bank, and the last 4 digits only — never the full account number or IBAN.
  - *Import*: choose the file, confirm which column is which (date, description, money out, money in, reference, balance), check every row, then import. Lines that are already here are recognised and left out, so the same or an overlapping statement can be imported safely. Rows with a problem are never imported. If the file has a balance column, the system checks it against the amounts.
  - *Matching*: each line of money going out shows suggested matches, scored on amount, date, reference and name. A suggestion is only a suggestion — nothing is matched until someone presses Match. Matching to a payment already recorded only links it; matching to a due payment records the payment, dated as the bank says. One bank line can cover several payments.
  - *Set aside*: money that is not one of the recurring payments (bank charges, supplier purchases, transfers) is set aside with a reason. A line typed or imported by mistake is voided by the CFO. Nothing is ever deleted.
  - *Reconciliation*: for each month — money out on the statement, matched, set aside, still to match, and payments recorded here that are not on any statement. When every line is matched or set aside the CFO closes the month, which locks it; only the CFO can reopen it, with a reason.

**Splitting, reports and reminders (stage 4)**

- **Split across cost centers.** A recurring payment can carry a standing split (for example 40% kitchen, 60% branches), and any single due period can be given its own split by percentage or by amount. Percentages must total exactly 100% and amounts must equal the amount to pay; anything else is refused with a message saying how much is over or missing. If an amount later changes so an amount split no longer fits, the period is flagged and the reports show the difference as "Not allocated" — it is never silently over-allocated.
- **Payments Dashboard** (`Payments Dashboard` in the menu): due and paid this week and this month, overdue, invoices still to pay, bank lines waiting to be matched, monthly commitments, what is coming in 7 / 15 / 30 days, expected against actual, and breakdowns by category, cost center, who is paid, fixed/variable, month and week. Every breakdown ends in the same total, because each expense is counted once and shared out. Filters by date, category, cost center and payee; Excel and print/PDF.
- **Payment Reports**: a weekly report, a monthly report (compared with the month before) and a side-by-side comparison of any two periods.
- **Payment Calendar** with a month view, the overdue list and a calendar file (.ics) that opens in Outlook, Google Calendar or a phone.
- **Reminders** 7, 3 and 1 day before, on the due date and when overdue. They appear inside the system (calendar page and home page) until the payment is made or marked as seen. **Nothing is sent by e-mail, SMS or WhatsApp** — no such service is connected.
- **Expense Alerts**: "From the records" (late, invoice missing, invoice number repeated, invoice differs from the fixed amount) is kept separate from "Worth a look" (an amount well above its own average). Unusual does not mean wrong; the page says so.
- The administrator sets the first day of the week and which reminders are shown under Settings.
- A General Manager login (role `GENERAL_MANAGER`, made by the administrator under Users) opens these screens and every other head-office screen, but can change nothing.

## The books (general ledger) and bookkeeping

The books keep themselves: every delivery, branch order, count, payment, bank line, petty cash record, customer invoice and fixed asset is booked automatically (checked every hour, and at once with *Bring the books up to date*). Closed months never change — a later change is booked as a correction in the first open month.

- **Statements, ready any time** (accounts, CFO; the administrator reads): Books Dashboard, Balance Sheet, Profit & Loss (by month or branch, compared with the previous period or last year), Cash Flow, Trial Balance, account statements, General Journal (Excel export of every line for the auditor), Supplier & Customer Balances, Branch Results, Profit Plan (budget by account against actual).
- **Bookkeeping:** Manual Journals (accounts write, the CFO posts; reversed, never deleted), Petty Cash (head office only; accounts record spending, counts and top-ups), Customers (invoices with VAT, credit notes, money received, aging, statements), Fixed Assets (monthly depreciation by itself), VAT Return (worked out from the books; the CFO records it as filed and paid), Bank Lines to Book (with rules), Books Check (before closing a month), Chart of Accounts and Books Settings.
- **Not yet:** restaurant sales and tills from LazyWait (the statements say so until the link is set up), payroll, sending e-invoices to ZATCA, petty cash receipt photos.

## Ordering rules for branches

* **Cut-off** (administrator → Settings): e.g. 22:00 the day before delivery. After it, branches cannot send
  or change an order for that day; the warehouse can still adjust accepted quantities. Off by default.
* **Quick fill** on the order screen: *Same as last order*, or *Usual for this weekday* (the branch's average
  for that weekday over the last 8 weeks, from at least two earlier orders).

## Messages, requests and the shared calendar

* **Messages** (menu) — write to one person, several people, a team or everyone in a job (for example
  "all branch users"). A **request** is a message with a due date that someone must do: the first person
  to press **I'll do it** owns it, can pass it on, and marks it **Done**; the person who asked can reopen it.
  The **+** at the top (on a computer) or **New request** in **Go to…** starts one from any screen.
* **The bell** shows new messages, requests, calendar invitations and reminders — and anything waiting for your
  approval, plus the answer to anything you sent: payment requests, purchase orders above the limit, maintenance
  jobs, contractor bills ready to check, transfers between branches and the answer to a branch order. Payment and
  purchase notifications show only the reference number, never an amount. **Notifications**
  (menu footer, or the menu under your name on a phone) is where each person chooses what they are told about.
* **Calendar** — month, week and list views. Each entry is private, shared with chosen people or teams,
  or shared with everyone; invited people answer Yes / Maybe / No. Requests with a due date show on the
  calendar of the people they are for. Teams are set up by the administrator under **Teams**.

## WhatsApp (off until the owner connects it)

WhatsApp reminders and replies go through Meta's official **WhatsApp Business Cloud API**. Nothing is sent
until all of this is done — it needs the owner's approval and a WhatsApp Business account:

1. In Meta Business Manager: a WhatsApp Business account, a phone number for it, and an approved message
   template named `spicymeal_notice` (or another name, typed on the **WhatsApp** screen) with **one** text slot.
2. On the server only (never in the code or the database), set the environment values
   `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET` and `WHATSAPP_VERIFY_TOKEN`.
3. In Meta, point the webhook at `https://<your address>/api/whatsapp/webhook` with the same verify token.
   Replies and delivery reports are only accepted when signed with the app secret. Behind nginx, keep
   `proxy_set_header Host $host;` so the server sees its real address.
4. Administrator → **WhatsApp**: switch it on and press **Send me a test message**. The screen shows what is still missing.
5. Each person types their own number and switches WhatsApp on under **Notifications**. Nobody gets a
   WhatsApp message without doing that. A reply on WhatsApp is added to the conversation it answers.

## How-to manual (Help on every screen)

* The **?** button at the top of every screen (or the **?** key / F1 on a keyboard) opens the steps for that
  screen, written for the person's role, in English or Arabic. **Show me** scrolls to the button or box a step
  talks about and makes it glow. **Ask someone about this screen** starts a request with a link to the screen.
* **User manual** (in the menu under your name) lists every screen of your role with
  its steps, with a search box and **Print** — useful for training new staff.
* The text is written in `help-src/` (one file per group of screens, English and Arabic side by side).
  After changing it, run `npm run build:help`; it writes one file per role into `public/help/` and reports
  any guide with missing Arabic or a "Show me" pointer to something the screen never draws.

## Look and feel

* **Applications, no side menu** — after signing in you land on **Home**: the logo, a search box, your
  favourites and recent screens, and one card for each application you may open (My Day, Orders & Delivery,
  Inventory, Purchasing, Production, Finance & Accounting, Payments, Maintenance, Reports, Staff Scheduling,
  Administration — only the ones your role allows). Inside an application its screens are a row of tabs under
  the top bar; what does not fit is under **More**, and Finance has a button to change section. The name of
  the open application in the top bar is a menu of all applications; the logo brings you back to Home. The
  same three parts are used on a computer, a tablet and a phone. There is no side menu and no drawer.
* **Light colours only, with depth** — one light look in the brand's colours: a warm ivory page, satin-white
  cards with a line of gold light on their top edge, a black top bar, and deep red "lacquer" for the one main
  button of a screen, the open tab and the Home stage. Gold is drawn as metal (a lit edge, a ring, a figure),
  never as a flat yellow block. There is no dark mode and no switch.
* **A colour for every application** — each application has its own jewel (a small raised icon tile). You see
  the same jewel on Home, in the top bar, in the applications menu and beside every page title.
* **Home has depth** — with a mouse, the application cards lean toward the pointer, their icon lifts and a gold
  light follows the edge; the logo medal on the red stage shifts a little as you move. The first number tile of
  a dashboard is black with its figure in gold. On a phone or tablet nothing tilts and nothing depends on
  hovering. The first time you sign in, a short red curtain with the logo lifts (about a second, once).
* **Buttons answer you** — a button shows a moving band of light while it saves, a gold ring when the save
  worked and a short shake when it was refused. Charts draw themselves once, when you scroll to them.
* **Go to…** (Ctrl K / ⌘ K) — type a few letters to jump to any screen of your menu, start a request, change
  the language, or open Help.
* **Smooth changes** — screens glide into each other: forward when you open something (a list → one item),
  back when you return, a soft cross-fade when the same screen is drawn again (after saving, another month).
  The top bar and the row of screens stay still. A screen that is ready quickly arrives finished, with no grey
  placeholders; a slower one shows them and fills them in. Pop-ups fade away when closed (on a phone they
  are sheets from the bottom), and a number on a tile that changes while
  you look (the screens that refresh themselves) moves to its new value and glows for a moment. The big
  numbers on summary tiles count up when a screen opens. People who switched off animations on their device
  get none of this; browsers without the gliding feature simply change screens as before.
* **Tables, on every screen** — tap a column heading to sort by it (again for the other way, a third time for
  the first order); hold Shift and tap a second heading to sort by both. Long tables have a **Find in this
  table** box and are shown in pages (25, 50, 100 or all). **Columns** hides or shows columns, **Select**
  ticks rows to copy or export just those, and **Export** saves what is on screen as an Excel file.
  **Add up** (or Ctrl+click a number) picks numbers or a whole column and shows how many, the total and the
  average at the bottom. Reference codes copy with a click, and **/** jumps to the find box. On a phone each
  row is shown as a small card with the column names beside the values. Nothing here changes saved data.
* **Charts you can point at** — the Books Dashboard (last 12 months), Profit & Loss month by month or branch
  by branch, Branch Results and the Dashboard. Point at (or tap) a month for its numbers; click it to open it.
  The same numbers are always in the table under the chart.
* **Favourites and recent screens** — the star next to a screen's name in the top bar keeps it under
  **Favourites** on Home; Home and Go to… also list the screens you opened recently. Kept on that device only.
* **Keyboard shortcuts** — listed in the account menu and in Go to….

## Arabic / English

Every screen is available in Arabic (right-to-left) and English. Each user picks a language with the
**العربية / English** button (sign-in page, the top bar, or the menu under your name on a phone). The choice is saved
for that user, so it follows them to any device. The translations are in `public/i18n.js`; item,
branch and people names are shown as entered.

## Tests

```bash
npm test
```

The tests replay the Section 24 day (stock 100 → 40, Awjam report = 15, not
14). They also check Rule 6 (changing 20 → 15 brings stock back to 85), that
drafts and requests never move stock, the stock guard, supplier receipts,
stock-count variance, the append-only ledger, status guards, and HTTP role
permissions. Finance tests cover costs, valued reports, invoices, payment
requests (accounts → CFO), factory yield, month-end lock and the change log.
The books tests (`test/books.test.js`) check that statements agree (balance sheet balances, cash flow
adds up), that closed months are frozen and corrected in the next open month, manual journals, petty
cash, customers, the VAT return, the profit plan and who may open what.

## Project layout

```
src/server.js     HTTP server, routes and role permissions
src/services.js   business rules (orders, ledger, picking, receiving, counts, report)
src/finance.js    accounts & CFO: costs, valued reports, invoices, payment requests, month-end, change log
src/maintenance.js  maintenance: requests, mandatory schedules, licenses & documents, technicians, contractor bills
src/db.js         schema and master-data seed
src/admin.js      administrator: users, branches, items, settings; order suggestions
src/branchstock.js branch counts, waste, transfers, usage report, photos
src/factory.js     recipes, yield check, production plan, batch labels
src/payables.js    payables calendar, budgets, second approval limit, supplier statement check
src/dashboard.js   owner dashboard, branch scorecard, barcode lookup
src/recurring.js   recurring payments: cost centers (file import), expense categories, register, due periods, payments
src/purchasing.js purchase orders, receiving against them, invoice comparison, reorder suggestions, write-offs & returns
src/accounts.js   temporary passwords and the first-sign-in rule
src/ledger.js     the books: chart of accounts, automatic entries from every record, manual journals, bank booking rules
src/glreports.js  balance sheet, profit & loss, cash flow, trial balance, ledgers, branch results, profit plan, books check, reminders
src/pettycash.js  petty cash boxes and records
src/receivables.js customers, invoices, credit notes, money received, aging, statements
src/fixedassets.js fixed assets and depreciation
src/vat.js        VAT return from the books, filed and paid
src/backup.js     daily backup copies
src/seed-data.js  items, branches and drivers from the SpicyMeal order sheet
public/           web app (plain HTML/CSS/JS, no build step; finance.js = accounts screens, ledger.js + bookkeeping.js = the books, tables.js = sort / find / add up in every table, charts.js = charts, xlsx.js = Excel export, xlsxread.js = Excel/CSV import)
scripts/          demo data, users, password reset, backup now
test/             automated scenario and permission tests
docs/DESIGN.md    design document
```

## Production notes

**To put the system online, follow [`deploy/GO-LIVE.md`](deploy/GO-LIVE.md).** `deploy/setup-server.sh` sets up an Ubuntu server
(Node.js, HTTPS with Caddy, background service, firewall); `deploy/update.sh` installs new versions.


* Put the app behind a reverse proxy (nginx or Caddy) with HTTPS, and set `COOKIE_SECURE=1`.
* Keep it running with systemd or pm2 (`node --disable-warning=ExperimentalWarning src/server.js`).
* Daily backups are automatic (see Backups); point `BACKUP_DIR` at storage outside the server.
