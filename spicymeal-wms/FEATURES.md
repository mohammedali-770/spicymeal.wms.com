# SpicyMeal ERP — Features

Everything the system does today, in plain words. It is grouped the same way as the applications on the Home
page. What is planned but not built yet is listed at the end.

For how to install and run it, see [`README.md`](README.md). For how it is built, see
[`docs/DESIGN.md`](docs/DESIGN.md).

## Who uses it

Each person has their own login and sees only the applications and screens their job needs.

| Who | What they do in the system |
|---|---|
| Branch (one login per branch) | Sends the daily order, confirms what arrived, counts stock, logs waste, records petty cash, reports maintenance problems |
| Warehouse Manager | Accepts branch orders, assigns drivers, buys from suppliers, keeps the stock |
| Factory Manager | The same for the factory, plus production, recipes and labels |
| Driver | Sees today's loads and stops on a phone, marks them loaded and delivered, does tasks |
| Accountant | Checks invoices, prepares payments, keeps the books, reviews till closings |
| Cash Collector (part time) | Receives the cash from each branch, counts it against the till closings, deposits it in the bank |
| CFO | Approves and pays, sets budgets, closes the months |
| Maintenance Supervisor | Runs maintenance jobs, schedules, licenses, vehicles and equipment |
| Technician | Sees and finishes their own jobs |
| Marketing | Builds WhatsApp campaign lists, downloads one level's contact file at a time, enters opt-outs, records sends and decides the next level |
| Administrator | Users, branches, items, settings, staff and schedules |

## Home and getting around

- **Home page of applications.** After signing in you see one card for each application you may open: My Day,
  Orders & Delivery, Inventory, Purchasing, Production, Finance & Accounting, Payments, Maintenance, Reports,
  Staff Scheduling and Administration.
- **No side menu.** Inside an application its screens are a row of tabs under the top bar. The same layout is
  used on a computer, a tablet and a phone.
- **Search for any screen.** Type a few letters on Home or press Ctrl K to jump to a screen, start a request,
  change the language or open Help.
- **Favourites and recent screens.** Star a screen to keep it on Home. The screens you opened last are listed too.
- **English and Arabic.** Every screen works in both, with Arabic shown right to left. Each person's choice is
  saved and follows them to any device.
- **Works as a phone app.** On the secure address it can be installed on a phone's home screen. It still needs
  the internet: only the screens are kept on the phone, never the data.
- **Screens refresh themselves.** Waiting screens check every 20 seconds and reload quietly only when something
  changed, and never while you are typing.

## Orders & Delivery

**Branches**

- **Daily Order.** Choose the warehouse or the factory, enter quantities by category, save a draft or send it.
  An order can be changed until the manager accepts it.
- **Quick fill.** "Same as last order" or "Usual for this weekday" fills the order in one press.
- **Order cut-off.** The administrator can set a time after which branches cannot send or change an order for
  that day. It is off by default.
- **Receiving.** The branch confirms what actually arrived. Differences are recorded, and up to 3 photos can be
  attached when a delivery is damaged or short.
- **My Orders.** The history of every order with what was asked for, accepted and received.

**Warehouse and factory managers**

- **Daily Orders.** Review each branch order, change the accepted quantities while seeing the stock available,
  then accept or reject. Accepting takes the stock out.
- **Drivers & Picking.** Assign accepted orders to drivers in delivery order, apply the usual routes, print a
  picking sheet per driver and dispatch.
- **Drivers.** Add drivers with their own login, give them tasks, and see how each one is doing: stops,
  deliveries, differences on arrival and tasks done or overdue.

**Drivers (on a phone)**

- **Today.** What to load, with a total per item, and the stops in order. "Loaded" and "Delivered" record the
  time of each.
- **My Tasks.** Tasks from the warehouse manager with due dates, marked done with an optional note.

## Inventory

- **Stock from a ledger.** Stock is never typed in as a number. It is always worked out from every movement in
  and out, and each item shows its full history with a running balance.
- **Reorder alerts.** A reorder level per item. Items at or below it are flagged on the manager's home page and
  in the inventory list.
- **Stock Count.** Enter the physical count, see the difference straight away, give a reason and confirm.
  "Today's list" suggests the 10 items that have gone longest without a count.
- **Expiry Dates.** Optional when goods arrive or are produced. The screen lists what has expired or will soon.
- **Write-offs & Returns.** Stock written off (expired, damaged, lost), returned to a supplier or returned by a
  branch.
- **Losses.** Write-offs valued at cost, by reason and by item.
- **Branch stock, waste and transfers.**
  - Branches count their stock at closing time, log waste with a reason and an optional photo, and send stock
    to another branch, which confirms it.
  - After two counts the system shows what each branch used.
  - Branches see quantities only, never costs.
- **Reports for head office.** Accepted quantities by branch and dates, an all-branches summary, a printable
  monthly branch statement, stock value on any date, and item costs with their history.
- **Barcode scanning.** On phones and tablets a scan button sits beside every item box. A handheld scanner also
  works without any setup.

## Purchasing

- **Purchase Orders.** Order from a supplier with quantities and prices, then print or share the order.
- **Approval limit.** Orders above a set amount (SAR 5,000 by default) wait for the administrator. Splitting an
  order across the same day and supplier does not get around the limit.
- **Suggested orders.** What to order and how much, worked out from the last 28 days of usage, current stock,
  what is already on order and each item's reorder level.
- **Receive delivery.** Goods are received against the order, at the order price unless the delivery shows
  another. A repeated invoice number for the same supplier is stopped unless a reason is given.
- **Order, delivery and invoice check.** Accounts see what was ordered, what arrived and what is being charged.
  A higher price or extra quantity must be explained before the invoice can be checked.
- **Supplier Invoices.** Each delivery's invoice moves through: needs details, to check, checked, in a payment
  request, paid.
- **Statement Check.** Paste a supplier's statement and the system lists what agrees with its records, what
  differs and what is missing on either side.

## Production (the factory)

- **Recipes.** For each product, what one unit should take (for example a quarter of a whole chicken).
- **Production.** Record a batch: what was used and what was produced, in units and optionally in kg. The
  screen warns straight away when a batch uses more than the recipe expects.
- **Yield Check.** Every batch against its recipe. Batches more than 5% over are flagged.
- **Production Plan.** What to produce tomorrow, from the branches' orders and the usual quantity for that
  weekday, less the stock on hand, plus the raw material it needs.
- **Labels.** Printable 60 × 40 mm labels per batch with the product, batch number, dates and a barcode.

## Finance & Accounting

**Day-to-day accounts**

- **Item costs.** A cost price per item with a start date. A new price never changes earlier figures.
- **Payment Requests.** Accounts combine a supplier's checked invoices into one numbered request with VAT, due
  date and bank details. It prints as a document with signature blocks.
- **CFO approval.** The CFO approves and marks a request as paid (which bank account, date and reference), or
  returns it with a reason.
- **Second approval.** Optionally, payments above an amount also need the administrator's approval.
- **Month-End.** Once a month is closed, nothing dated in it can be added or changed. Reopening needs a reason.
- **Change Log.** A permanent record of who did what and when, searchable by date, action, user and text.

**The books (general ledger)**

- **The books keep themselves.** Every delivery, branch order, count, payment, bank line, petty cash record,
  customer invoice and fixed asset is booked automatically. Closed months never change; a later change is
  booked as a correction in the first open month.
- **Statements, ready any time.** Books Dashboard, Balance Sheet, Profit & Loss (by month or by branch, compared
  with the previous period or last year), Cash Flow, Trial Balance, account statements, General Journal,
  Supplier & Customer Balances, Branch Results and Profit Plan (budget against actual).
- **Manual Journals.** Accounts write them and the CFO posts them. A posted journal is reversed, never deleted.
- **Petty Cash.** A box per branch or office. Branches record spending and count the box; accounts post, top up
  and take money back.
- **Customers.** Invoices with VAT, credit notes, money received, aging and a printable statement of account.
- **Fixed Assets.** Cost, useful life and monthly depreciation, booked by itself. Sale or write-off books the
  gain or loss.
- **VAT Return.** Worked out from the books, with every document behind each box. The CFO records it as filed
  and paid.
- **Till Sales (LazyWait), CFO and administrator only.** Each branch's daily sales (net, VAT, gross, orders)
  and every till closing (cash expected and counted, cards, other payments, the shortage or extra and the
  cashier's reason) are brought in from a LazyWait file, or sent each day by an automatic push with a key.
  Loading the same day again replaces it, never counts it twice. LazyWait branches are matched to ours and each
  payment type (Geidea, Locate, Mada…) is given the account it is paid into. Once the CFO switches booking on,
  the sales, VAT, till cash, payments awaiting the bank and cash shortages go into the books by themselves, and
  the Profit & Loss, Branch Results and VAT Return include them.
- **Branch sales report (CFO and administrator).** Any date range, each branch and all branches together:
  orders, net, VAT, gross, refunds and voids, split by how it was paid (cash, Geidea, Locate, online card,
  coupons), where the order came from (till, call centre, Locate app, online) and order type (pickup, delivery,
  dine in, delivery by our own drivers), with a day-by-day table. The CFO can change the groups in Setup.
- **Menu items (CFO and administrator).** Best and weakest items for a date range and branch: units, net
  sales, share of sales, how many items make 80% of sales, average price, and the change against the period
  before. Each branch's top three items side by side.
- **Till closings review (CFO, administrator, accountants).** Accountants mark each closing as fine or send it
  to HR with a note. A Cashiers view shows each cashier's closings, shortages and a flag when shortages repeat.
  HR records its action (for example a warning) on the closing; once it does, the review can't be changed.
- **Cash collection.** A Cash Collector login sees only the cash waiting at each branch (from the till
  closings), records the cash received with the counted amount (a note is required when it differs), and
  records each bank deposit with its slip number. Accounts, the CFO and the administrator see the same screen.
  When booking is on, received cash moves from the branch till to "Branch cash with the cash collector", any
  difference goes to cash differences, and a deposit moves to "Cash deposited, not yet on the bank statement"
  until the bank line arrives.
- **Bank Lines to Book.** Bank lines that are not a regular payment are booked to an account, with rules that
  book similar lines by themselves next time.
- **Books Check.** A list of what is still open before closing a month.
- **Chart of Accounts and Books Settings.** A standard chart is created at the start; accounts can add to it.
- **For the auditor.** Every line of the journal exports to Excel, and each entry links back to its record.

## Customers & Campaigns (administrator and marketing; the CFO sees it with numbers masked)

- **Customer profiles from LazyWait orders.** Built from the shared LazyWait orders store (the one sync that Sales
  Intelligence and Delivery drivers also use), where each order carries a customer key. One customer is one valid
  Saudi mobile number. Staff, branch and delivery-relay phones (very many orders) are left out. History from
  1 January 2026, read a few weeks at a time at night.
- **Numbers are protected.** A number is stored only encrypted, and matched by a keyed code. Screens show it masked
  (+966 5•• ••• 567). Only the administrator and marketing can show a full number (logged, at most 60 an hour) or
  download a contact file (logged). Customer names, cashier and driver names are not stored.
- **Complete days only.** Each branch's day is checked against LazyWait's own totals (settled orders and gross).
  Campaign lists and results use only days where every branch matches. The Data health tab shows the rest.
- **Profile per customer.** First and last visit, visit days, revenue before VAT (since the history start and the
  last 365 days), usual gap, stage (new, active, came back, reduced activity, at risk, lapsed), usual way of ordering,
  favourite meal, home branch, high spender / frequent / loyal tags, RFM scores.
- **Campaigns cut into levels.** The five campaigns prepared so far are ready to build (Second visit, Third visit,
  We miss you, Valuable lapsed, Al-Zuhur win-back). A list is frozen on the newest complete day and split at random
  into 10 equal levels (Campaign 4: 500 and the rest; Al-Zuhur: one list). Building again makes a new version.
- **One level at a time.** Getting a level's file checks it again: people who ordered since, opted out, are in
  another released file or are shared numbers are left out; a number twice stops the release. The file is Excel
  (.xlsx) with the phone column as text (9665XXXXXXXX) and the message variables. Nothing is sent by the system:
  the owner sends the file from LazyWait.
- **Results after 14 days.** Who came back among the people messaged, against the same campaign's people not
  messaged yet, with the difference and its range, spend incl. VAT and revenue before VAT. Then: run the next level,
  change one thing, or stop. If the LazyWait campaign is named with the level's code (SM-C3-L02), its send day and
  delivery counts are filled in by themselves.
- **Opt-outs.** Pasted numbers are stored as a keyed code and never go in a file again.

## Payments

- **Payables Calendar.** Everything owed to suppliers and contractors, grouped by when it falls due.
- **Budgets.** The CFO sets a monthly budget for warehouse purchases, factory purchases and maintenance. The
  screen shows spent, on order and left, and flags anything over.
- **Recurring Payments.** A register of rent, electricity, government fees and every other payment that
  repeats: who is paid, how often, fixed or variable, amount and cost center.
- **Due Payments.** Each period is created automatically 60 days ahead. Payments are recorded in part or in
  full, never more than is owed.
- **Invoices and duplicate warnings.** A repeated invoice number or a repeated payment is stopped. Only the CFO
  can save it anyway, with a written reason.
- **Adjustments.** Credit notes, discounts, penalties and extra charges change the amount to pay, each kept with
  its reason.
- **Change Requests.** Accounts cannot change amounts, reverse payments or add a new recurring payment on their
  own. They ask with a reason and the CFO approves or rejects.
- **Documents.** Contracts, invoices and payment proofs (PDF or picture) attached to a payment.
- **Cost Centers.** Imported from your own Excel or CSV file. A payment can be split across cost centers by
  percentage or by amount.
- **Expense Categories.** Default categories in English and Arabic, which the administrator can change.
- **Bank Statement.**
  - Import the Excel or CSV statement the bank provides. The system never connects to a bank.
  - Each line shows suggested matches; nothing is matched until someone presses Match.
  - Money that is not a regular payment is set aside with a reason.
  - When every line of a month is matched or set aside, the CFO closes the month.
- **Payments Dashboard.** Due and paid this week and month, overdue, what is coming in 7, 15 and 30 days, and
  breakdowns by category, cost center and who is paid.
- **Payment Reports.** Weekly, monthly, and a side-by-side comparison of any two periods.
- **Payment Calendar.** A month view, the overdue list and a calendar file that opens in Outlook, Google
  Calendar or a phone.
- **Reminders and alerts.** Reminders appear inside the system 7, 3 and 1 day before, on the due date and when
  overdue. Expense alerts point out late payments, missing invoices and amounts well above their usual level.

## Maintenance

- **Report a problem.** Branches, managers and drivers report a problem and follow it until it is done.
- **Jobs.** The supervisor assigns a technician or an outside contractor, sets a priority and due date, and
  closes the job after checking the work. Technicians see only their own jobs.
- **Schedules.** Repeating work (oil service, fire extinguisher checks, freezer service) creates its job
  automatically before each due date.
- **Licenses & Documents.** A register of licenses, certificates and insurance with expiry dates, marked valid,
  expiring soon or expired, with a renewal job in one press.
- **Vehicles & Equipment.** Each with its jobs and costs. A vehicle can be linked to its driver.
- **Costs and contractor bills.** Contractor bills go to accounts, who check them and pay them through a normal
  payment request. Costs are hidden from branches, drivers, managers and technicians.
- **Maintenance Costs report.** By type, place, contractor and vehicle or equipment, with Excel export.

## Delivery Drivers (LazyWait), CFO and administrator

- **Restaurant delivery drivers, not the warehouse truck drivers.** Orders per branch and per driver, hour by hour, from LazyWait.
  A driver is the exact order-type text typed in LazyWait (only the spaces at both ends are removed): similar names are never merged,
  and the same name at two branches is two drivers. From 17 Dec 2026, deliveries dispatched through LazyWait's driver module are shown
  by driver id as well.
- **13 collections a day** (13:00 to 01:00 Riyadh), each a fixed snapshot; missing hours show as missing and are rebuilt later as
  "Recovered"; a branch that does not answer makes the hour "Partial" and is left out, never counted as zero.
- **Screens:** daily overview, hourly tracking, driver performance, branches and months, data quality (flags, similar names to look at,
  check against LazyWait's channel totals), collection monitoring, bring in a file. Daily company, daily branch, monthly / any range
  reports print to A4 (Print / PDF).
- **Privacy and safety:** no customer or staff details are stored; LazyWait is read only (a fixed list of read tools); history tables
  cannot be changed or deleted. See `docs/DRIVER-TRACKER.md`.

## Sales Intelligence (LazyWait), CFO and administrator

- **One shared store of LazyWait orders** (`lw_orders`, with payments and menu lines) feeds Sales Intelligence, Delivery Drivers
  and Customer insights. The archive (11 Sep 2023 to 30 Nov 2026, 2,182,529 orders) is brought in once with `npm run si-import`
  and checked file by file against its manifest; it reproduces the old dashboard's control figures exactly.
- **Sync from LazyWait, read only:** every hour the order list for yesterday and today; every night each new order's detail,
  a check of the last 3 days against LazyWait's own daily totals, the menu, then the alerts.
- **Screens:** Overview, Sales, Branches, Products, Discounts, Delivery, Customers, Orders, Payments, Alerts, Data quality.
  Period presets end on the last complete business day (04:00 to 04:00, set per branch by the administrator); comparison with
  the period before or the same days last year; branch filter; CSV on every table; Print / A4 of the section on screen; English
  and Arabic.
- **Alerts** each night with facts and labelled possible explanations, never naming a cashier. A follow-up (investigating,
  resolved, dismissed) stays with the alert from night to night.
- **Privacy:** customer names and phones never enter these tables; a customer is a one-way key. Staff (cashier) names are
  shown to the CFO and administrator only. See `docs/SALES-INTELLIGENCE.md`.

## Reports

- **Dashboard** (administrator and CFO). The month so far against the same days last month: issued to branches,
  bought, written off, branch waste, maintenance, stock value, what is owed, budgets and what is waiting for
  someone.
- **Branch Scorecard.** Every branch starts at 100 and loses points for waste, deliveries with differences, not
  counting stock and rejected orders. Best first, with Excel export.

## Staff Scheduling (administrator only)

No other login sees the staff screens, the data or the staff entries in the change log. No pay information is
stored.

- **Staff list.** Number, name, job, department and workplace, with search, filters, Excel and print.
- **Import from a file.** A preview shows new people, changes and rows that cannot be imported, before anything
  is saved. An import never removes anyone.
- **Leavers are kept.** "Mark as left" records the last day and the reason. There is no delete.
- **History.** Every change to a person, with who made it and when.
- **Scheduling facts.** For each person: shifts allowed, day off, days they cannot work, branches they prefer
  and can cover. Anything not filled in stays "not recorded".
- **Workplaces and rules.** Shift times, opening hours and people needed per branch, plus the company's rules
  for days off, rest between shifts and fair sharing.
- **Facts check.** Points out what does not fit together. It never changes anything.
- **Schedules.** Loaded from your own plan file exactly as it is, and viewed by person, by branch or one person
  at a time. Each change raises the version and is logged with the reason.
- **Print.** In English or Arabic: one page per person, one page per branch, or everyone week by week.
- **Schedule builder.** Makes a draft for the next period for cashiers and support services, or for the call
  center, from the last schedule, the facts and the rules. Nothing is guessed: what it cannot decide is left
  open and listed. A draft is not in use until someone presses "Start using it".

## Messages, requests and the calendar

- **Messages.** Write to one person, several people, a team or everyone in a job.
- **Requests.** A message with a due date that someone must do. The first person to take it owns it, can pass
  it on and marks it done.
- **The bell.** New messages, requests, invitations and reminders, plus anything waiting for your approval and
  the answer to anything you sent. Payment and purchase notifications show the reference number only, never an
  amount.
- **Notification choices.** Each person chooses what they are told about.
- **Calendar.** Month, week and list views. An entry is private, shared with chosen people or teams, or shared
  with everyone, and invited people answer Yes, Maybe or No.
- **WhatsApp.** Reminders and replies through WhatsApp are built but switched off. They start only after the
  owner connects a WhatsApp Business account, and each person must switch it on for themselves.

## Help on every screen

- **The ? button.** Opens the steps for the screen you are on, written for your role, in English or Arabic.
- **Show me.** Scrolls to the button or box a step talks about and makes it glow.
- **Ask someone about this screen.** Starts a request with a link to the screen.
- **User manual.** Every screen of your role with its steps, a search box and Print. Useful for training.

## Administration

- **Users.** Add people, switch them off and reset passwords.
- **Branches.** Add a branch with its own login, rename it or close it.
- **Items.** Add, edit and switch off items, with barcodes. Item codes never change.
- **Teams.** Groups of people for messages and the calendar.
- **Settings.** Order cut-off, purchase approval limit, second payment approval, reminders and the first day of
  the week.

## On every screen

- **Tables.** Sort by one column or several, find text, show or hide columns, tick rows, add up numbers and
  export to Excel. On a phone each row becomes a small card.
- **Open an item beside its list.** On a wide screen an order or invoice opens next to the list, with arrows to
  step to the next one, so you keep your place.
- **Charts you can point at.** Point at or tap a month to see its numbers, and click it to open it. The same
  numbers are always in the table under the chart.
- **Excel and print.** Reports and documents export to Excel and print or save as PDF.
- **The look.** Light colours only, in the brand's red, white, black and gold. Buttons show a band of light
  while they save and a gold ring when the save worked. People who switched off animations on their device get
  none of the motion.

## Safety and records

- **Own passwords.** Every account starts with its own temporary password and must choose a new one at first
  sign-in. Easy passwords are refused.
- **Wrong-password lock.** Repeated wrong passwords block the username for 15 minutes. The administrator can
  unlock it at once.
- **Permissions are checked on the server.** Hiding a screen is not the protection: the server refuses anything
  a role may not see or do.
- **Nothing is deleted.** Orders, payments, journals, staff and schedules are kept. Mistakes are reversed or
  cancelled with a reason, and the original stays on record.
- **Closed months are locked.** Nothing dated in a closed month can change.
- **Automatic backups.** A full copy of the database is saved every day, and the newest 30 are kept.
- **Your data stays with you.** The database, backups and uploaded photos live on the computer that runs the
  system. They are not in the code repository.

## Not built yet

- Pulling LazyWait sales directly from LazyWait's own servers (today a file is brought in, or a scheduled job pushes it).
- Customers & Campaigns: a screen to review likely duplicate customers, the other playbooks of the old design
  (VIP recognition, cross-sell, own-channel migration, phone capture), counting discount-code use, and recounting
  the two levels sent in November from the owner's own files.
- Delivery drivers and Sales Intelligence: the automatic sync waits for LazyWait's address and read-only key for the ERP (LW_MCP_URL, LW_MCP_TOKEN).
- Sales Intelligence: an AI assistant (not wanted for now), discount names (not in LazyWait's order data), kitchen and delivery times.
- Payroll, leave and attendance.
- A separate HR login and a read-only General Manager login.
- Sending e-invoices to ZATCA.
- Photos of petty cash receipts and photos on maintenance requests.
- Spare-parts stock for maintenance.
- Payment reminders by e-mail or SMS. Reminders appear inside the system only.
