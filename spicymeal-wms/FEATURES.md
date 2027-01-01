# SpicyMeal ERP — Features

Everything the system does today, in plain words. It is grouped the same way as the applications on the Home
page. What is planned but not built yet is listed at the end.

For how to install and run it, see [`README.md`](README.md). For how it is built, see
[`docs/DESIGN.md`](docs/DESIGN.md).

## Who uses it

Each person has their own login and sees only the applications and screens their job needs.

| Who | What they do in the system |
|---|---|
| Branch (one login per branch) | Sends the daily order, confirms what arrived, counts stock, logs waste, reports maintenance problems |
| Warehouse Manager | Accepts branch orders, chooses the cars for warehouse and factory orders, buys from suppliers, keeps the stock |
| Factory Manager | Accepts the factory's orders, buys and keeps the factory's stock, plus production, recipes and labels |
| Driver | Sees today's loads and stops on a phone, marks them loaded and delivered, does tasks |
| Accountant | Checks invoices, prepares payments, keeps the books, reviews till closings, reads till sales and Sales Intelligence |
| Cash Collector (part time) | Receives the cash from each branch, counts it against the till closings, deposits it in the bank |
| CFO | Approves and pays, sets budgets, closes the months |
| Maintenance Supervisor | Runs maintenance jobs, schedules, licenses, and the register of vehicles and equipment with QR labels |
| Technician | Sees and finishes their own jobs |
| GR Officer (government relations) | Watches every government paper that expires (employees' Iqamas and passports, branch licences, vehicle papers), works the GR to-do list and records government fees |
| Marketing | Builds WhatsApp campaign lists, sends one level at a time (from the ERP or as a file), enters opt-outs, records sends and decides the next level; plans Instagram posts, answers customers in the Customer Inbox and records the weekly Instagram check; controls what the branch menu screens (TVs) play |
| Call centre | Sees who is calling and what they ordered before, takes orders on the phone for the branches, rings back missed calls |
| Administrator | Users, branches, items, settings, staff and schedules |
| General Manager (looks only) | Opens every head-office screen the administrator and the CFO see (reports, books, payments, HR files, maintenance, the app console) but can change nothing; the server refuses every change from this login. Signs in with an authenticator like the CFO. The screens with keys and passwords (users, settings, WhatsApp, AI, app payment) and the payroll bank file stay closed. E-mail opens only for a mailbox shared with it by name or role. Website only: the phone app shows it no menu |
| HR Manager | Employee files and pay, attendance, leave, approvals, payroll, advances, end of service, letters |
| Menu screen (one login per TV, made by marketing) | Only plays the menu pictures and videos marketing chose for it; reaches nothing else |
| Employee (any person with a staff file) | Clocks in and out on their phone, sees their attendance, leave, payslips and requests |

- **Sample data in Arabic.** The demo starter asks whether to write the made-up names, messages and notes in
  English or Arabic (`DEMO_LANG=ar` for `npm run demo`). Item codes, branch names and bank statement lines stay
  as they are in both.

## Home and getting around

- **Home page of applications.** After signing in you see one card for each application you may open: My Day,
  Orders & Delivery, Inventory, Purchasing, Production, Finance & Accounting, Payments, Maintenance, Reports,
  Staff Scheduling and Administration.
- **No side menu.** Inside an application its screens are a row of tabs under the top bar. The same layout is
  used on a computer, a tablet and a phone. A long application is split into pages: Finance & Accounting
  (Statements; Bookkeeping; Closing) and Payments (Payments; Bank & budgets). Buttons at the start of the row
  switch the page, and the row shows the tabs of the open page. There is no drop-down menu.
  used on a computer, a tablet and a phone.
- **A tighter fit (Dec 2026).** The same look, with less air: lower page heads, denser tables and tiles, a shorter
  Home page, and one red button per screen (the main action); the other buttons on a screen are white with a red
  outline. On a phone the page head drops its subtitle so the list starts higher.
- **The packaging words in the background (Dec 2026).** The words printed on the boxes (Spicy, Fresh, Crispy,
  Delicious, Chicken, Meal) lie faintly under every page in deep red, in white under the dark top bar, on the red
  sign-in screen and on the greeting card of the Home page, as they do on the packaging. They are a texture only:
  one to three per cent of opacity, so tables and numbers read as before. Not printed.
- **Search for any screen.** Type a few letters on Home or press Ctrl K to jump to a screen, start a request,
  change the language or open Help.
- **Empty lists say what to do next.** A list with nothing in it shows a small tray mark and one sentence: why it
  is empty and what comes next (for example, the branch's receiving page says orders appear once the warehouse
  sends the car). Where the reader can take that step, a button opens the screen: new purchase order, ask for a
  quotation, new payment request, report a problem, branch orders.
- **The lead number.** On a screen with a row of big numbers, the dark tile with the gold figure is the number
  that matters most right now: the first one that needs attention (late, short, waiting) and is not at zero.
  When nothing needs attention it is the first number, as before.
- **Pull to refresh on a phone or tablet.** At the top of any screen, drag down past the mark and let go: the
  screen is read again, like its Refresh button. A small pill under the top bar shows how far to pull. It does
  nothing while a form is half filled in, so nothing typed is lost.
- **Favourites and recent screens.** Star a screen to keep it on Home. The screens you opened last are listed too.
- **English and Arabic.** Every screen works in both, with Arabic shown right to left. Each person's choice is
  saved and follows them to any device.
  The word after a number follows Arabic grammar (3 أصناف, 30 صنفًا), an English word with two meanings gets the right
  Arabic on each screen, and the website, the phone app and the help guides use one name for each thing.
  On the Arabic website every stock line (orders, inventory, counts, transfers, receipts, batches, recipes, parts)
  shows the item's Arabic name first and its English name small after it, so it still matches the cartons and
  codes; an item with no Arabic name shows its English name. In English the Arabic name follows small, as before.
- **Works as a phone app.** On the secure address it can be installed on a phone's home screen. It still needs
  the internet: only the screens are kept on the phone, never the data.
- **Privacy and support pages.** `/privacy` and `/support` open without signing in, in Arabic and English. The App Store
  listing and the phone app's sign-in and Account screens link to them.
  The privacy page also covers HR setting a workplace on the map, and the customer and supplier details staff handle.
- **Clear permission messages on iPhone.** When the app asks for the camera, photos, location or printers, the message says
  exactly what it is for, in Arabic on an Arabic phone and in English otherwise.
- **Android app ready for Google Play.** The build is uploaded to Google Play from a GitHub release (tag `android-*`) and waits
  there as a draft. The app asks to display over other apps only on a menu screen (to open by itself after a power cut), and asks for "Nearby devices" only when a till looks for its
  printer.
- **Screens refresh themselves.** Waiting screens check every 20 seconds and reload quietly only when something
  changed, and never while you are typing.

## Orders & Delivery

**Branches**

- **Daily Order.** One list for the day with the warehouse and the factory items together, by category. Save a
  draft or send it: the warehouse part goes to the warehouse manager and the factory part to the factory manager.
  Each part can be changed until its manager accepts it. One order per day per source: tomorrow's order can be sent
  while today's is still waiting for the manager (assumption from the 28 Dec 2026 audit; before, a waiting order blocked the next day).
- **Quick fill.** "Same as last order" or "Usual for this weekday" fills the order in one press.
- **One open order per source.** While a source's order is still waiting for its manager, a new day's order can only go to
  the other source; the page says so ("Factory only") instead of refusing the lines afterwards. On the branch's screens a
  car that was chosen shows as "Car chosen" and a loaded one as "On its way".
- **Order cut-off.** The administrator can set a time after which branches cannot send or change an order for
  that day. It is off by default.
- **Receiving.** The branch confirms what actually arrived. Differences are recorded, and up to 3 photos can be
  attached when a delivery is damaged or short.
- **My Orders.** The history of every order with what was asked for, accepted and received.

**Warehouse and factory managers**

- **Daily Orders.** Review each branch order, change the accepted quantities while seeing the stock available,
  then accept or reject. Accepting takes the stock out. The department that rejects an order is responsible for it: the
  order shows who rejected it, the branch cannot order again for that day, and the department can still accept it (with
  lower quantities if needed) until the day has passed. An order nobody decided on by the end of its day can be taken back
  by the branch the next day: it shows as "Cancelled by the branch" and counts against nobody on the Branch Scorecard.
- **Drivers & Picking, by section.** Cars are loaded by section (item category), not by whole order: for example
  frozen items and chicken in one car, dry items and drinks in another. The warehouse manager chooses the car for
  each section, for warehouse and factory orders alike, can move one branch's section to another car, sets the
  usual car per section and the stop order, and prints a sheet per car. The factory manager sees what each car
  takes from the factory and marks it loaded. An order is on its way once all its sections are loaded.
  Usual cars whose driver was switched off are not used. When an item moves to another category, orders not loaded
  yet follow it, in the car the item was already planned for. The change is refused while an order has only one of the
  two sections loaded.
- **Drivers.** Add drivers with their own login, give them tasks, and see how each one is doing: stops,
  deliveries, differences on arrival and tasks done or overdue.

**Drivers (on a phone)**

- **Today.** What to load at the warehouse and at the factory, with a total per item, and one stop per branch
  with every section the car carries there. "Loaded" and "Delivered" record the
  time of each.
- **My Tasks.** Tasks from the warehouse manager with due dates, marked done with an optional note.

## Inventory

- **Stock from a ledger.** Stock is never typed in as a number. It is always worked out from every movement in
  and out, and each item shows its full history with a running balance.
- **Reorder alerts.** A reorder level per item. Items at or below it are flagged on the manager's home page and
  in the inventory list.
- **Correcting a mistake.** Until a delivery is in a payment request, accounts or the CFO can correct a quantity or
  cancel the whole delivery, with a reason. The factory manager can cancel a production batch, and a branch can cancel
  its own waste record for 7 days (accounts and the CFO at any time). Nothing is deleted: the entry stays on file as
  cancelled, its stock moves back, and the purchase order, the reports and the books leave it out. If the item was
  counted since, the count is kept. A closed month cannot be changed.
- **Typing slips are caught.** The same goods from the same supplier on the same day, sent twice without an invoice
  number, are questioned before saving. A branch that confirms far more than was sent, or records waste of an item it
  never received, has to write a note.
- **Stock Count.** Enter the physical count, see the difference straight away, give a reason and confirm.
  "Today's list" suggests the 10 items that have gone longest without a count. A count dated an earlier day is compared
  with the stock as it was at the end of that day (goods accepted for a branch but not loaded yet included), so deliveries
  that arrived later are not booked as a difference; the adjustment itself is dated the day it is confirmed.
- **Expiry Dates and lots.** Optional when goods arrive or are produced, with the supplier's batch number. Each
  delivery or batch is a lot. The screen lists what has expired or will soon, lot by lot.
- **First expiry, first out.** The picking sheet says which lots to pick from, the ones expiring first. When an
  order is accepted while expired stock is still on the shelf, the manager is warned to write it off rather
  than send it. The bell warns the manager 3 days before a lot expires, and again when it has.
- **Write-offs & Returns.** Stock written off (expired, damaged, lost), returned to a supplier or returned by a
  branch.
- **Losses.** Write-offs valued at the same cost as in the books, by reason and by item.
- **Branch stock, waste and transfers.**
  - Branches count their stock at closing time and log waste with a reason and an optional photo.
  - After two counts the system shows what each branch used, beside what its sales should have taken: portions sold on
    the branch's till between the two counts (paid, not refunded) × the menu recipes in force that day. The difference is
    shown in quantity and, for head office, in riyals. A note says how many portions sold have no recipe yet.
  - When a branch used 10% or more (and SAR 300 or more) above what its sales explain, or one item 25% or more, the
    morning alerts in Sales Intelligence say so, with the items. Nothing is judged until at least 90% of the portions
    sold have a recipe.
  - Branches see quantities only, never costs.
- **Stock requests between branches (management approves every move).** On the branch's Stock & Waste > Transfers tab
  (website and phone app) a branch asks to move stock: either to a named branch, or "For my branch" when it needs stock
  and does not know who has it. The administrator and the CFO see the request on Branch Stock > Transfers (and a tile on
  their home page), approve or refuse it, pick the sending branch for a general ask (beside each branch: the most it can
  have, by its counts and deliveries) and can approve less than was asked. The sending branch then presses Sent, which
  makes the transfer, or sends the request back to management with a reason.
  - If a branch asks to send more than it can have, it gets a warning and may still send.
  - The receiving branch types what arrived (filled in with what was sent). When less arrived, the sending branch says how
    much came back to it; the rest counts as lost, management is told, and the loss is booked to the sending branch
    (Stock lost between branches, account 5230) at cost on the day it was settled. Usage and costing use what actually
    arrived.
  - Reminders: from the next morning, whoever must act (receive, say what happened to the rest, send an approved request,
    or approve a waiting one) is reminded each day at 08:00; after two days management is told once.
  - Database: tables `stock_requests` and `stock_request_items`; `branch_transfer_items` gains `received_quantity` and
    `lost_quantity`; `branch_transfers` gains `settled_by`, `settled_at`, `settle_note`, `reminded_on`, `told_on`.
- **Reports for head office.** Accepted quantities by branch and dates, an all-branches summary, a printable
  monthly branch statement, stock value on any date, and item costs with their history.
- **Barcode scanning.** On phones and tablets a scan button sits beside every item box. A handheld scanner also
  works without any setup.

## Purchasing

- **Purchase Orders.** Order from a supplier with quantities and prices, then print or share the order.
- **Approval limit.** Orders above a set amount (SAR 5,000 by default) wait for the CFO (the administrator can also
  approve them; assumption from the 28 Dec 2026 audit, since every other spend is the CFO's). Splitting an
  order across the same day and supplier does not get around the limit.
- **Suggested orders.** What to order and how much, worked out from the last 28 days of usage, current stock,
  what is already on order and each item's reorder level.
- **Item suppliers.** Each item has its suppliers, with a WhatsApp number and a contact person. The first one is the usual
  supplier and is used for suggested orders. A supplier with no WhatsApp number is asked on the Saudi mobile (05…) that
  Accounts saved for it, until a different number is entered; landlines and foreign numbers are not assumed to be on WhatsApp. Filled in by the managers or the administrator, one by one, from past
  deliveries, or from an Excel file.
- **Quotation requests on WhatsApp.** From a low item, the suggested orders or an empty form, the warehouse or factory
  manager picks items and presses Send; every chosen supplier gets one message with only the items they sell. Nothing goes
  out on its own. Answers (text, photos, PDFs) come back into the request, the manager can answer within 24 hours, saves the
  price, compares it with the last price paid and other suppliers, and turns it into a purchase order.
  - The company WhatsApp number sends for both, or the warehouse and the factory each have their own. It needs a WhatsApp
    Business account and an approved template, and has its own switch on the WhatsApp screen. Until then the manager sends
    the same text from their own phone, and enters the price from there.
- **Supplier score.** Every supplier gets a score out of 100 from what is already recorded; nobody types anything for it.
  It starts at 100 and loses up to 40 points for purchase orders whose first delivery came after the expected date (or
  has not come once that date has passed; an order due today is not judged until the day is over), up to 25 for order lines not delivered in full, up to 20 for delivered lines charged above the agreed
  price (the quotation's price when the order came from a quotation, otherwise the order's price), and up to 15 for goods
  returned (all 15 at 5% of the units received). It covers the last 180 days and appears once there are at least three
  orders and deliveries to judge. Shown in **Item Suppliers → Supplier scores** (with a Details pop-up listing the orders,
  price differences and returns behind it), beside the supplier when asking for a quotation and comparing prices, and in
  **Supplier Accounts**. A warehouse or factory manager sees the score from their own department's orders only; accounts,
  the CFO and the administrator see all of them.
- **Receive delivery.** Goods are received against the order, at the order price unless the delivery shows
  another. A repeated invoice number for the same supplier is stopped unless a reason is given. The same invoice number
  under another supplier that shares the VAT number (one company with two bank accounts) is pointed out the same way:
  the accountant can continue with a reason.
- **Receiving without a purchase order.** Allowed, but the receiver must say why there is no order (for example an urgent
  same-day purchase). The reason stays on the invoice and the CFO is told each time. Also on the phone app.
- **Order, delivery and invoice check.** Accounts see what was ordered, what arrived and what is being charged.
  A higher price or extra quantity must be explained before the invoice can be checked.
- **Supplier Invoices.** Each delivery's invoice moves through: needs details, to check, checked, in a payment
  request, paid. Its VAT enters the books on the invoice date, as soon as the invoice is entered with its prices (not
  when the payment request is made), so the VAT return shows the month the supplier invoiced. A request made without
  VAT takes the VAT off the invoices in that request only; the supplier's other invoices keep theirs. For invoices already in a paid request the request books only what the invoice did not, so no VAT is counted
  twice.
- **Supplier bank details.** When an accountant changes a supplier's bank or IBAN, the CFO is told at once, and every payment
  request made for that supplier in the next 30 days says "Bank details changed on … by …" beside the bank details. A request
  cannot be made for a supplier that is switched off. Suppliers that share one VAT number count as one for the second-approval limit.
- **Statement Check.** Paste a supplier's statement and the system lists what agrees with its records, what
  differs and what is missing on either side.
- **Branch supplier invoices by photo** (bread, buns and drinks delivered straight to a branch with a daily invoice; about 90 a month
  per branch). Instead of typing each into the VAT schedule:
  - **Rules** (accountant or CFO, Branch Invoices → Suppliers & rules): which supplier delivers to every branch or to one branch, how
    many invoices a delivery day brings, and the delivery weekdays. A branch's own row wins over the general one (0 = not served).
    With no rules nothing is expected and no order is held up.
  - **The branch** (Invoice Photos, also under Orders & Delivery): one card per supplier expected that day. For each invoice: a photo,
    the total as printed (VAT included) and, if readable, the invoice number. **No delivery today** when nothing came. An invoice from a
    supplier that was not expected can still be added. Photos can be added or cancelled (with a reason) up to 7 days back; a cancelled
    invoice that is already on a supplier statement is the accountant's to settle first.
  - **The order gate.** The daily order to the warehouse and factory cannot be *sent* (drafts are fine) while an expected supplier of the
    day has neither a photo nor a "No delivery" mark. From 15:00 Riyadh the day checked is today; before that it is yesterday, so an
    early order is not stopped by bread that has not arrived yet, and a branch that skipped yesterday cannot order this morning either.
    The branch home page, the order screen and the refusal itself name the suppliers and link to the photos. Also on the phone app
    (same server rule).
  - **Statements** (accountant or CFO): choose the supplier and period, upload the statement as Excel or CSV or paste its lines, check
    which column is the date, branch, invoice number and amount, then import. Each line is matched to a photo by invoice number, else by
    the same amount in the same branch on the same day (one day off allowed). Results: Agrees, Amount differs (over SAR 0.10), No photo,
    Listed twice (in this statement or an earlier one), Credit note (money back from the supplier, nothing to look at); our photos the statement lacks are listed too. The statement tells the branch's photo its number when the branch left
    it empty. Results are saved; HR and the other accountants are told how many lines need a look. A wrong import can be removed whole;
    the same statement is not taken twice. Accounts can cancel a wrong photo that is on a statement: its line shows No photo again.
  - **Problems** (accountant, CFO, HR manager; the administrator and General Manager read): every morning at 9 Riyadh the day before is
    judged for every branch; fewer or more photos than expected (without a "No delivery" mark) become an alert, the branch is told to add
    the missing photo, and accounts and HR get one summary. Alerts and statement lines are settled with a note.
  - **Month board**: expected against uploaded invoices per branch, days with nothing, fewer, more and "No delivery".
  - **Invoices** (all head-office readers): filter by dates, branch, supplier and state; the accountant opens the photo to confirm or
    correct the number and total; Excel gives the list for the VAT schedule. Nothing is posted to the books or to payables from here.
  - Assumptions made while the supplier examples were awaited (Ahmed, 29 Dec 2026): one photo per supplier opens the gate (the full
    count is only reported); the 15:00 switch; 7 days back; HR manager works the problems with accounts; statements as Excel/CSV/paste
    with free column order; no QR or OCR reading of the invoice.

## Production (the factory)

- **Stock below zero is reported.** A batch that uses more raw material than the factory has is still recorded, but the
  manager is told which items went below zero, as the warehouse manager is when accepting an order.

- **Recipes.** For each product, what one unit should take (for example a quarter of a whole chicken).
- **Recipe versions.** Every change to a recipe is kept as a new version. A batch is always checked against the
  version that was in force on its day, so changing a recipe never changes past yield checks.
- **Menu recipes.** A second tab in Recipes, "Menu items": for every menu item and size on the till's menu, the
  stock items one portion takes and how much (in the stock item's own unit, up to 4 decimals). The
  administrator and the CFO type them; the factory manager and the accountants can read them. Every save is kept
  as a version, and a recipe stays with its size when the till adds or removes another size. Expected stock use per branch and the cost of a menu item are worked out from these recipes.
- **Production.** Record a batch: what was used and what was produced, in units and optionally in kg. The
  screen warns straight away when a batch uses more than the recipe expects.
- **Yield Check.** Every batch against its recipe. Batches more than 5% over are flagged.
- **Production Plan.** What to produce tomorrow, from the branches' orders and the usual quantity for that
  weekday, less the stock on hand, plus the raw material it needs.
- **Labels.** Printable 60 × 40 mm labels per batch with the product, batch number, dates and a barcode.

## Finance & Accounting

**Day-to-day accounts**

- **Item costs.** A cost price per item with a start date. A new price never changes earlier figures.
- **Average cost (optional, off at the start).** When switched on, each priced supplier delivery, and each batch
  that makes one product, sets the item's cost price to the average of what was on the shelf and what came in.
- **Transfer Prices & Food Cost.** What branches are charged for each item, from a date, with its history and
  margin. Food cost % for each factory product: its recipe at today's cost prices against its transfer price.
- **Payment Requests.** Accounts combine a supplier's checked invoices into one numbered request with VAT, due
  date and bank details. It prints as a document with signature blocks.
  - Goods returned to the supplier come off the next request, before VAT, at the last price the supplier charged. Accounts
    can change the amount to match the supplier's credit note, or leave a return for a later request.
  - Equipment bought on credit (Fixed Assets) is paid through a request too. Its amount already has its VAT. One that was
    paid another way is recorded as already paid, so it is not offered again.
  - An invoice number that is also recorded in another section for the same supplier (delivery, maintenance bill, recurring
    bill or equipment) is pointed out to accounts and the CFO. It is a warning: it never stops a payment.
- **CFO approval.** The CFO approves and marks a request as paid (which bank account, date and reference), or
  returns it with a reason.
- **Second approval.** Optionally, payments above an amount also need the administrator's approval.
- **Month-End.** Once a month is closed, nothing dated in it can be added or changed. Reopening takes two people: the
  accountant asks with a reason and the CFO approves (which reopens the month) or refuses with a reason; both are told, and
  it is refused while a VAT return covering the month is recorded as filed.
  A branch can still confirm receiving an order that was on the road when its month closed; any difference is booked in
  the open month.
- **Change Log.** A permanent record of who did what and when, searchable by date, action, user and text. Staff records, performance reviews
  and written warnings are kept but not shown there.

**The books (general ledger)**

- **The books keep themselves.** Every delivery, branch order, count, payment, bank line, petty cash record,
  customer invoice and fixed asset is booked automatically. Closed months never change; a later change is
  booked as a correction in the first open month.
- **Statements, ready any time.** Books Dashboard, Balance Sheet, Profit & Loss (by month or by branch, compared
  with the previous period or last year), Cash Flow, Trial Balance, account statements, General Journal,
  Supplier & Customer Balances, Branch Results and Profit Plan (budget against actual).
- **Manual Journals.** Accounts write them and the CFO posts them. A posted journal is reversed, never deleted.
- **Petty Cash.** Head office boxes only (branches keep no petty cash). Accounts top up, record spending with the
  receipt (up to 3 photos of it), count the box and take money back.
  Spending or money taken back above the second-eye amount (SAR 500 unless the CFO changes it on the Petty Cash page) waits for
  another accountant or the CFO to post it; the person who recorded it cannot (a rule chosen in the 28 December audit).
  Spending more than the box held is refused. A receipt entered after a cash count but dated before it reduces the
  shortage that count found; for the day of the count itself, accounts say if it was before or after.
- **Customers.** Invoices with VAT, credit notes, money received, aging and a printable statement of account. An invoice
  (typed in, or from a direct sale) that takes the customer over their credit limit is issued only by the CFO: accounts are
  stopped with the amounts, and the CFO is told (a rule chosen in the 28 December audit). An empty limit means no check.
  A paid invoice can be credited too: the money goes to the customer's other open invoices, and the CFO records
  what is paid back (website). A credit note can't be dated in the future.
- **Direct Sales and Selling Prices.** Goods sold from the warehouse or factory straight to a customer. The warehouse
  or factory manager records the customer, the items and the quantities (never more than the stock less other waiting
  sales). Prices come from the list the CFO sets; any other price, or an item without one, needs a reason and the CFO's
  approval. Accounts issue the invoice, and in that moment the stock goes down, the cost is booked against the sale and
  the customer owes the amount. The manager is told to hand over the goods. The manager sees no cost, margin or customer
  balance; accounts and the CFO see them, with a warning when the customer goes over the credit limit. **Return goods**
  on the invoice makes a credit note and puts the goods back in stock; cancelling the invoice does the same for all of
  them. The tax invoice is sent to ZATCA as below, or made in the other e-invoicing system with its number kept here.
- **Tax invoices to companies, accepted by ZATCA** (`src/einvoice.js`, `src/zatcaxml.js`). ZATCA must accept the full tax
  invoice of a business before the customer gets it. The ERP is an invoicing unit of its own for this, beside the tills:
  the administrator or the CFO links it with a one-time code from the Fatoora portal in Branch POS, ZATCA.
  - **By itself.** Every new customer invoice and credit note (Customers, Direct Sales, Company Sales) is numbered in one
    chain, signed and sent at once, and again every minute until ZATCA answers. The page shows where it stands; the
    print and PDF are ZATCA's stamped tax invoice, in Arabic and English with its QR code, and wait for its answer.
  - **The customer's details.** Arabic name, VAT number (or another ID) and national address are kept with the customer.
    What is missing is said before the invoice is saved, and can be added there without losing the lines.
  - **Refused by ZATCA:** accounts get a notification, put right what ZATCA names and press **Send again**. A signed
    document is never changed or deleted. An accepted invoice is never cancelled, only credited, and a credit note waits
    until ZATCA has its invoice. Refused ones, and those waiting over an hour, are in **Fix First**.
  - **Rules checked on saving:** 15% VAT on every line, worked out on the sum; no date in the future; a warning once
    15 days after the end of the month of the supply have passed.
  - **Not linked:** accounts type the number of the invoice made in the other e-invoicing system, as before. **Linked to
    ZATCA's test system:** the same, and the invoice is also sent as a test, with a preview of the tax invoice.
- **Fixed Assets.** Cost, useful life and monthly depreciation, booked by itself. Sale or write-off books the
  gain or loss. A fixed asset linked to its maintenance record opens that record's page.
- **Asset Register (accounts, CFO, administrator).** Every vehicle and piece of equipment with where it is, its
  state, what it was bought for, depreciation so far, book value, what maintenance has spent on it and the cost of
  owning it so far, with Excel export. It points out equipment that is not in Fixed Assets, equipment retired by
  maintenance but still depreciating in the books, equipment sold in the books but still in use, and Fixed Assets
  with no maintenance record. The totals leave out what was sold or written off, so cost less depreciation is the book value.
- **VAT Return.** Worked out from the books, with every document behind each box. The CFO records it as filed
  once every month of the period is closed, and then as paid, or as refunded when ZATCA owes us.
- **Till Sales (LazyWait), CFO, administrator and accountants.** Accountants read every tab since 27 Dec 2026 (the sales,
  branch report and menu items too); bringing in a file, the setup (branch and payment-type matching, push keys) and switching
  booking on stay with the CFO and the administrator. Each branch's daily sales (net, VAT, gross, orders)
  and every till closing (cash expected and counted, cards, other payments, the shortage or extra and the
  cashier's reason) come in by themselves once LazyWait is connected in Settings: every morning from 05:30 for the day
  before, starting from the first day of the month, and each day is read once more the next morning for corrections. The
  "Bring in a file" tab shows how that is going. A LazyWait file, or a push with a key, still works for a missing day.
  Loading the same day again replaces it, never counts it twice. LazyWait branches are matched to ours and each
  payment type (Geidea, Locate, Mada…) is given the account it is paid into. Once the CFO switches booking on,
  the sales, VAT, till cash, payments awaiting the bank and cash shortages go into the books by themselves, and
  the Profit & Loss, Branch Results and VAT Return include them.
- **Branch sales report (CFO and administrator).** Any date range, each branch and all branches together:
  orders, net, VAT, gross, refunds and voids, split by how it was paid (cash, Geidea, Locate, online card,
  coupons), where the order came from (till, call centre, Locate app, online) and order type (pickup, delivery,
  dine in, delivery by our own drivers), with a day-by-day table. The CFO can change the groups in Setup.
- **Locate Invoices (accounts, CFO, administrator).** Upload the monthly invoices of the Locate delivery app, one PDF
  per branch, many at once. The server reads the figures from the PDF (one that can't be read is typed in) and shows
  each charge as a share of sales before VAT: sales commission, commission on paid orders, delivery offers, other
  charges, and all of them together, by branch and month by month, with Excel export. It marks as overcharged what the
  invoice or the agreed deal proves (a rate above the deal, a commission worked out wrongly or on too large an amount,
  delivery offers above the agreed limit). It lists what to ask Locate: a rate that went up or is lower at another
  branch, other or new charges, delivery offers taking a bigger share, VAT or a balance that doesn't add up, and (CFO
  and administrator only) more orders than our tills recorded. The CFO or administrator saves the agreed deal by month.
  Nothing is booked to the books. The phone app has the same screens, with the PDFs chosen from the phone.
- **Menu items (CFO and administrator).** Best and weakest items for a date range and branch: units, net
  sales, share of sales, how many items make 80% of sales, average price, and the change against the period
  before. Each branch's top three items side by side.
- **Till closings review (CFO, administrator, accountants).** Accountants mark each closing as fine or send it
  to HR with a note. A Cashiers view shows each cashier's closings, shortages and a flag when shortages repeat.
  HR records its action (for example a warning) on the closing; once it does, the review can't be changed.
  When LazyWait later changes the money on a closing marked fine, it waits for a review again.
- **Card machines (CFO, administrator, accountants), a tab of Till Sales.** Bring in the bank's card machine report
  (ReconciliationDetails, Excel): what each machine settled. Each branch and business day then shows the bank's amount
  against the card sales the cashiers entered at closing, with the difference, the machines and the times they settled.
  It points out days missing from the bank's file, machines whose total the bank did not agree with, and machines not
  placed at a branch. The machine list says which branch each machine is at, and since when, so a machine can move.
  Files may overlap without counting twice. Nothing is booked from it.
  Hala's statement (Excel) comes in at the same place. It lists payments after Hala's fee, so the fee (0.92% on Mada) is
  added back before comparing, transfers to the bank are left out, and card digits are not kept. A branch with machines of
  both ANB and Hala is compared only for days both files cover; other days show "A file is missing".
  The suggested machine list is Ahmed's of 28 December 2026; Hala's machines at Safwa are an assumption, and the one at
  the closed Alsaif branch is suggested as not in use. The machine list can move any of them.
  - **Bank statement view.** The bank pays each machine once a day: the settlements of the business day before (04:00 to
    04:00) as one statement line ("POS MD_…"), and takes the fee (0.80% on Mada) and the VAT on the fee as two lines of their
    own. The view puts the three lines of each machine day together, checks them (a fee with no settlement, a settlement
    with no fee or VAT line, a fee above 1.2%, a repeated line that was let in) and sets each against the bank's machine
    report: not in the report, another amount in the report, and settlements in the report whose money is not on the
    statement. The fees of the period are summed by machine.
  - **The bank's fee invoice.** ANB issues one tax invoice a month for its fees, with one line per day for the card
    machines and its other charges. For a month, the invoice (PDF) is read in the browser and kept, or its totals are typed
    in; each day is then compared with the fee and VAT lines taken from the account: taken but not invoiced, invoiced but
    not taken, or different. An invoice without the buyer's VAT number is pointed out, because the VAT on it may not be
    claimable. The invoice seen (December 2026) is the bank's, not Geidea's.
- **App payments (CFO, administrator, accountants), a tab of Till Sales.** Customers of the LazyWait app pay online through
  Moyasar, a payment gateway (not a sales channel). For each transfer Moyasar makes, bring in its list of payments (CSV) and its
  fee invoice (PDF, read by the server). The screen goes from what customers paid to what reached us: the service amount added to each order,
  refunds, Moyasar's fees and VAT, by branch and by card. It checks the invoice against the list, the fee rates, payments that
  come twice, whether the invoice carries our VAT number, and whether the money is in the bank statements brought in.
  The CFO and administrator also see the payments against the app's orders in LazyWait: payments without an order, orders
  marked as paid online that Moyasar has not paid out, and cancelled orders whose money was not given back. Customer names,
  phones and emails in Moyasar's list are never sent or kept. Nothing is booked from it.
- **Money Received (accounts, CFO, administrator).** One page for a month that follows each way customers pay from the sale
  to the bank: ANB card machines, Hala, the LazyWait app (Moyasar), Locate and cash. For each: what the tills say, what the
  provider says customers paid, the fees, what should arrive, what reached the bank and what is still to arrive, with where
  it is waiting (at a branch, with the cash collector, in our Hala account, transferred but not seen at the bank). The
  transfers of Hala, Moyasar and Locate and the cash deposits are found on the bank statement by their amount. ANB does not
  list its transfers, but it writes every card machine settlement, its fee and the VAT on the fee as lines of its own on
  the statement ("POS MD_…"), which are placed by themselves; other lines are placed by a person, once by hand or from
  then on by words that are always in them. The fee is taken from those lines, or the CFO or administrator can set a rate. Excel export. Nothing is booked from it.
  A transfer is marked "Not seen at the bank" only when the statements of all our active accounts have gone past its day.
  The same page is in the phone app.
- **Cash collection.** A Cash Collector login sees only the cash waiting at each branch (from the till
  closings), records the cash received with the counted amount (a note is required when it differs), and
  records each bank deposit with its slip number. The float each cashier keeps is not part of this cash. Accounts, the CFO and the administrator see the same screen.
  When booking is on, received cash moves from the branch till to "Branch cash with the cash collector", any
  difference goes to cash differences, and a deposit moves to "Cash deposited, not yet on the bank statement"
  until the bank line arrives. A deposit whose bank line is booked can't be taken back until that line is released.
  If LazyWait changes a closing after its cash was collected, the page shows the old and new figures until accounts,
  the CFO or the administrator use the new one; the difference then shows as short or over.
- **Bank Lines to Book.** Bank lines that are not a regular payment are booked to an account, with rules that
  book similar lines by themselves next time. When only part of a line was matched, what is left is booked here.
- **Books Check.** A list of what is still open before closing a month, government fees
  waiting to be posted included. A fee can still be posted after its month was closed: it is booked in the open month.
  An automatic entry that cannot be booked (a record that does not balance) is set aside and listed here, so one bad
  record never stops the other books screens.
- **Daily reminders.** Every morning the CFO is reminded of payment requests waiting for more than two days, approved
  requests past their due date, requests to reopen a month and change requests on recurring payments; the administrator
  of requests waiting for the second approval; accounts of overdue customer invoices, low petty cash boxes, the month
  not yet closed and the VAT return. Each reminder names reference numbers only.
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
  (.xlsx) with the phone column as text (9665XXXXXXXX) and the message variables, to be sent from LazyWait. It stays
  possible next to sending from the ERP.
- **Sending from the ERP.** The administrator switches it on in the Campaigns tab after confirming that the customers agreed to receive
  offers, and sets the most messages in 24 hours and the sending hours (12:00 to 21:00 at first). Each campaign has its approved
  WhatsApp template (name, language, words), and nothing can be sent before the person sent themselves a test. Then marketing
  or the administrator presses **Send** on a level: the people are checked again as for the file, and the messages go out
  minute by minute inside the hours and the limit, each person once. A level can be paused, continued or stopped; people not reached
  when it is stopped can be in another campaign later. When WhatsApp refuses everybody (template, payment, number blocked or key), the level
  pauses by itself and the screen says what to do. After a refused template the campaign can get another one (same language), which is tested again
  before the level continues. An answer that never came counts as not sent and is not tried again, so nobody gets it twice.
- **What happened to each send.** In line, sent, delivered, read, answered and not sent, with the reasons (no WhatsApp on the number, held
  back by WhatsApp, offers switched off, and so on). Counts only; the CFO sees the same. A customer who writes only "stop" (Arabic or English), or
  switches offers off in WhatsApp, is opted out for good. Code `src/crmsend.js`; tables `crm_messages`, `crm_level_sends`, `crm_sends`.
- **Come-back messages.** Three messages that go out by themselves, a few people a day (30 at first): *Second visit* (came once for pickup, 21 to 180 days ago),
  *Third visit* (came twice, mostly for pickup, then less than usual) and *We miss you* (came 3 times or more, then stayed away). Marketing writes the template
  and sends itself a test; only the administrator can switch a message on, and marketing or the administrator can switch it off. They use the
  same hours, limit, opt-outs and stop reasons as campaigns, and nothing goes out while sending from the ERP is off. A message cannot be
  changed while it is on. Nobody gets two offers within 60 days (campaigns built later leave these people out too), people in a running campaign or who mostly use the delivery apps are left out, and no one new is
  chosen when the LazyWait data of the last days is not complete. One customer in ten is left out at random: after 14 days the table compares how many came
  back with and without the message. Code `src/crmauto.js`; tables `crm_auto`, `crm_auto_picks`.
- **Results after 14 days.** Who came back among the people messaged, against the same campaign's people not
  messaged yet, with the difference and its range, spend incl. VAT and revenue before VAT. Then: run the next level,
  change one thing, or stop. When a level took several days to send, the 14 days are counted for the last person too. Levels go out in order: the next one opens after the decision on the one before. If the LazyWait campaign is named with the level's code (SM-C3-L02), its send day and
  delivery counts are filled in by themselves, for the version of the campaign that was live on that day.
- **Change the code.** When the discount code made in LazyWait is different from the ready-made one, it can be changed on
  the campaign; files made from then on carry the new code.
- **Opt-outs.** Pasted numbers are stored as a keyed code and never go in a file again.

## Company Sales (marketing, warehouse and factory managers, CFO and administrator; accounts for the customer and the invoice)

- **Companies we are trying to sell to**, from the first contact to the invoice (website and phone app). Each one has who follows
  up, what the company needs, an expected value, a stage (New, Talking, Quote given, Won, Lost) and a next day to follow
  up. The person who follows up gets a message on that day; the list shows what is due today or late, the value of the
  open ones, what was won this month and the share won in the last 90 days. Excel export.
- **History.** Every call, visit, message and note, with each step of the quote, who did it and when.
- **Quotes** of cooked meals or of goods. Meals come from the menu with its prices, and anything else (delivery,
  waiters) can be typed. Goods come from the selling prices of the warehouse or factory. A price that is not the list
  price needs a reason and the CFO's approval before the quote can be given to the company. A new quote takes the place
  of the last one; the earlier ones stay to be read. The quote prints, or is shared from the phone as a PDF, in the language in use.
- **After the company accepts**, accounts choose the customer or add a new one. For meals they issue the customer
  invoice with the lines and prices of the quote; no warehouse stock moves. For goods the manager records a Direct Sale
  from the quote at the agreed prices, and accounts invoice it there, which takes the goods out of stock.
- An answer recorded by mistake can be taken back until the order is invoiced or recorded as a sale.
- A manager sees the companies they added or follow up and those with a quote for goods from their warehouse or factory.
- A lost company keeps its reason and can be opened again. Quotes waiting for a price and accepted quotes waiting for
  accounts show on the finance home. The administrator sees everything but does not approve prices or issue invoices.

## Marketing: Instagram, complaints, offers, links, phone orders (administrator and marketing)

The menu item is called **Marketing**.

The plan for the @spicymeal Instagram account. A post that is given its files and a time is published by the ERP. Any other
post is put on Instagram by hand, and what happened is recorded here. Comments and chats are answered in the Customer Inbox.

- **Overview.** Day of the last post and how many days ago, the next planned posts, planned posts past their day,
  comments waiting for a reply by subject, complaints waiting, and posts this week done against planned.
- **Ready-made plan.** One button loads four weeks of posts from the next day (three a week, at least one Reel a
  week: offers, quizzes, product and brand Reels, the meat-sources story), each with an Arabic and English caption,
  hashtags and what to shoot, plus the open comments from the 20 December 2026 review with a drafted reply each,
  and the branch opening hours from the account's "أوقات العمل" highlight (only where a branch has no details yet).
  Offer prices are left as [..] to fill in. It loads only once.
- **Post plan.** Add or edit a post (day, type, theme, captions, what to shoot). Copy the caption with one press.
  After posting, mark it Posted with its Instagram link, likes, comments and views. Or mark it Skipped.
- **Publish from here** (on a planned post, website only). Add the picture or video, choose a day and time (Riyadh) or Now, and the ERP
  publishes it: a photo, a carousel of 2 to 10, a Reel (MP4 or MOV up to 50 MB) or a story. Pictures are turned into JPEG by the browser;
  the feed takes 4:5 to 1.91:1. The Arabic caption and hashtags go with it, and the English caption if ticked. The files are handed to
  Instagram up to an hour before the time, so a file it refuses is known early. Then the post is marked Posted with its link, and
  Marketing is told in the bell; if it fails they are told why. A scheduled post cannot be changed until it is taken off the schedule.
  An answer from Instagram that gets lost is looked up before anything is tried again, so a post does not go out twice, and a post more than
  3 hours late waits for a person. Needs the Instagram connection with the publishing permission, and the file storage. Filters, music from
  Instagram's library, stickers and shopping tags cannot be added this way.
- **Comments.** Record a question or complaint (subject, branch if named, link) with our reply. Copy the reply, answer
  on Instagram, then mark it Replied, Moved to private message, Hidden or No reply needed. Who did it and when is kept.
- **Weekly check.** The week (Sunday to Saturday) in numbers: posts made and their likes, comments by subject, and
  comments and complaints per branch, for this week or an earlier one. Marketing records the followers, a summary and anything urgent; earlier weeks stay.
- **Branches post.** Arabic name, area, opening hours, delivery apps and map link per branch, filled in once. The
  Arabic and English text of the pinned "all our branches" post is built from it, and can be added to the post plan.
- **All complaints.** One list for complaints from Instagram, Google Maps, delivery apps, phone calls and WhatsApp, with
  the branch on each (subjects: delivery, food, slow or late order, could not reach us by phone, staff). The last 30 days
  per branch and channel, how many are still waiting, and by subject. Recorded by hand; nothing is read from Google or the apps.
- **Complaint follow-up.** Each complaint has a person responsible (the administrator or a marketing user) and a deadline, three days
  after the complaint unless another day is set. **Follow up** records the order number, the customer's phone, what the
  customer was given (money back, meal replaced, free item, voucher, something else) with its cost, whether the branch was
  at fault, and what was done; then the complaint is settled (it can be re-opened). **To settle** lists the open ones. A
  card shows the last 30 days per branch: still to settle, past the deadline, branch at fault, compensated and
  the cost. That person is told when a complaint is given to them, the day before the deadline, on the day, and once it has
  passed (then the administrators too). Settling, re-opening and compensation are in the change log.
- **Ratings.** The day after an order the ERP asks some customers, by one WhatsApp message with a link, how it was. The customer taps 1 to 5
  stars, without signing in; they can tap another star for 30 minutes, choose what went wrong and write a comment. **3 stars or less opens a
  complaint by itself**, with the order number and the branch: marketing, the administrator and the branch are told, and it is followed up like
  any other complaint. The customers are picked at random from yesterday's paid orders of every branch (50 a day at first; the same customer
  again after 30 days at the earliest). Left out: orders of the delivery apps, people who opted out, shared numbers and anyone who just got
  an offer. Marketing writes the message and sends itself a test, only the administrator switches it on, either can switch it off; it uses the hours,
  the limit and the stop reasons of campaigns. The tab shows the average by branch for 7, 30 or 90 days, what customers said, and the number of a
  customer on a press (logged). **Branch Scorecard** shows the average rating; it takes no points by itself. The ERP does not send happy customers to
  Google Maps, because Google does not allow asking only happy customers for a review. Code `src/ratings.js`; table `crm_ratings`; the customer's page is `/rate/<code>`,
  at the address of the ERP or of `LINKS_URL`, and works for 14 days.
- **The branch's own complaints** (branch login, **Complaints**). The branch sees the complaints that name it, without the
  customer's phone: the deadline, the person responsible, the order, what was given and what was done. It writes its own answer, which
  the person responsible is told about, until the complaint is settled. Settled complaints stay for 90 days.
- **Branch Scorecard.** A branch loses 2 points for each complaint of the period it was at fault for, 10 at most. The
  scorecard shows the column once a complaint names a branch in the period.
- **Offer check.** Marketing records an offer (name, first and last day, code, branches or every branch). The check reads
  the LazyWait sales already in the ERP: orders and sales a day per branch during the offer against the same number of days
  before it, average order, share of discounted orders, the change in the branches without the offer, the difference the
  offer made, and once those days are in, sales after the offer. While an offer is still running, only its days so far are compared, with as many days
  before it. At most 92 days. This is the first screen that shows
  Marketing sales figures (orders and sales per branch); no customer or staff data.
- **Links.** (Marketing > Links, administrator and marketing.) Short links that the ERP itself redirects:
  `/go/<short name>` opens any https address or one of the public information pages. Each link has a QR code (PNG for
  printing here, SVG for a print shop), an optional end date (Works until) and an optional offer. The short name never changes and a
  link is never deleted, because it may be printed: the address behind it can be changed at any time, and a link that has
  ended or is switched off opens the link page instead. The **link page** (`/links`, no sign-in, Arabic and English) lists
  the links marked "Show it on the link page". Visits are counted per link and day, with visits from the QR code counted separately;
  link previews of chat apps and search engines are not counted, and nothing about the visitor is kept. The Offer check
  shows the visits of the offer's links on its days. Tables `mkt_links`, `mkt_link_days`; code `src/links.js`.
  The **public website** (www.spicymeal.com.sa/links) shows the same links: it reads `GET /api/public/links` (no sign-in, titles and
  addresses only) and keeps the answer for a minute. Social accounts become round icons there, the rest buttons. A link can also be a phone
  number; it is dialled straight from the page, so those taps are not counted. "Load the usual links" fills an empty page with the app, menu,
  branches, phone, website and social links. `LINKS_PAGE_URL` (optional) changes the website address that the Links tab opens and copies.
  `LINKS_URL` (optional) sets a shorter web address for the links; without it they use the ERP's own address.
- **Phone orders.** Call-centre orders (LazyWait channel "Call center") in the last 28 business days: average per weekday and
  hour, per branch against the 28 days before, and their share of sales. LazyWait's call-centre module records no calls
  for SpicyMeal yet, so missed calls appear only once the 920031495 line is connected to it in LazyWait.

## Call Centre (call centre and administrator; the CFO sees the results only)

The ERP's own call centre. LazyWait is not involved, except that the menu and the customer's earlier orders come from
the data the ERP already keeps.

- **Now.** Each call shows while it rings, with the caller's name, the note from last time, their last orders and
  addresses. Without a phone system, type the number and press Find the caller.
- **Take an order.** The customer, pickup or delivery, the branch, a time if it is for later, and the items with their
  sizes and add-ons from the menu. Prices include VAT. "Same again" starts from an earlier order and names anything no
  longer sold; the add-ons and notes of an order made on the till are not copied. The server works the prices out again, so a price cannot be changed on the way.
- **The branch types it into its till.** It sees the order under **Phone Orders** at once (and by notification); while the
  customer keys are not set on the server the page says so instead of showing an empty list. Then
  presses "It is in the till", or "We cannot make it" with a reason. After 5 minutes without an answer the branch and
  the call centre are reminded once. A phone order is never counted as a sale: the till counts it.
- **Send to another branch, or cancel** with a reason. If a colleague did so first, the screen says so and nothing moves twice. A branch that already typed it in is told to take it out. An order
  a branch refused can also be sent to it again. Each refusal is kept and counted for the branch that made it.
- **Missed calls.** One line per caller, oldest first. A caller leaves the list when somebody speaks to them, when it is
  marked Rung back, or when somebody writes why not.
  When the customer rang again themselves it says "Spoken to since", which is not counted as a ring-back.
- **All calls** and **Write down a call** for a call the phone system did not report. For a call it did report, "Write down
  this call" adds what it was about to that call, so it is counted once.
- **Results** (administrator and CFO). Calls answered and missed, the time to ring back, orders and their value by person
  and by branch, calls by hour, with an Excel file. No customer names or numbers.
- **Settings** (administrator). The delivery fee, one extension per phone (a person or a branch), and the address for the
  phone system. It reads a **Yeastar P-Series** phone system; the steps are on the page. Recordings are not kept.
- **Privacy.** Numbers are kept encrypted and are never put in a web address. A branch stops seeing the number and the
  address after the day of the order, or after the day it is wanted. A number many people share (staff, a delivery company) does not show old orders.
- **New role: Call centre.** Added in Administration, Users.
## Loyalty Cards (branches, marketing and administrator)

The ERP's own stamp card, for customers who come to a branch and do not use the Spicy Meal app. It is separate from the app's points.

- **The customer's card.** A customer scans the counter sheet at the branch (or the cashier opens the card), types the mobile number and
  gets a card as a page on the phone, in Arabic or English. No app and no password. The page shows the stamps, the rewards that are
  ready with their last day, and a code for the cashier. The customer can delete the card there, and the name and number are erased.
- **At the branch.** Scan the card or type the number, then type the number on the receipt: one receipt gives one stamp, at most so
  many a day. A full card becomes a reward, which the branch gives once. A mistake can be taken back for 10 minutes. A lost card is
  replaced: the old page and its code stop working. A card that was opened without a cashier, found by its number before that number is
  confirmed, carries a warning: the cashier asks to see it, because anyone can open a card with any number. A number that already
  has a card gets a quiet "done" page from the public form, never "this number already has a card", so an outsider cannot use the
  form to find out whether a number is a customer; the cashier opens the card for its real owner.
- **Stamps from the till.** Once a stamped receipt has shown that the number really is the card holder's, later till orders with that
  number give their stamp by themselves (marketing can switch this off). An order refunded later takes its stamp back.
- **Checked against the till.** Every hour the receipt numbers typed at the branches are compared with the till's orders the ERP
  already has. A receipt that does not exist, or an order that was too small, is listed for marketing by branch and by person.
- **Rules and results (marketing and administrator).** The name, the reward in both languages, stamps needed, smallest order, stamps a
  day, days to use a reward and what one reward costs. The results show new cards, stamps, rewards given, their cost and the rewards
  still waiting, for 7, 30 or 90 days. Marketing can find a card, correct its stamps with a reason, or delete it.
- **Apple Wallet and Google Wallet.** The card can also be kept in the phone's wallet, where it updates by itself. Each button appears
  only when that wallet's keys are on the server (`deploy/VERCEL-SUPABASE.md`). The two are told about changes separately: when one of
  them fails, its changes wait and are sent again, and the other goes on.
- **Privacy.** Mobile numbers are stored encrypted, shown as the last three digits only, and need the two customer keys on the server.
- Switched off until marketing saves the rules and presses **Switch on**. Also in the phone app, with the camera as scanner.

## Customer Inbox (administrator and marketing)

What customers write on Instagram (private chats and comments), Google Maps (reviews), WhatsApp and the website's contact form,
in one list, answered from the ERP or the phone app (contact form: by phone or e-mail). It starts empty; the accounts are
connected by the administrator, the contact form needs no connection.

- **One list.** Waiting, Needs a person, AI answers, Answered, Closed, All. Search, and filter by platform. Each conversation
  shows the platform, the kind (chat, comment, review with its stars), the branch and who answered. Customers' WhatsApp numbers are masked.
- **Answering.** Reply to a chat, publicly to a comment or a review, or once privately to a comment within 7 days. Hide an
  Instagram comment. The platforms allow a chat reply only within 24 hours of the customer's last message; after that the
  reply box closes and says why. A reply whose sending could not be confirmed is marked, never sent twice by itself.
- **The website's contact form.** A message sent at `www.spicymeal.com.sa/contact` arrives as its own conversation (Website,
  Contact form) with the visitor's name, phone number, e-mail if given, what it is about and the branch. Marketing is told at
  once, calls or e-mails with one press and then presses Answered. Nothing is sent to the visitor from the ERP and the AI never
  reads or answers these. A customer complaint also goes into Marketing, All complaints, with its subject and branch
  (where it came from shows there as Other). Only the
  website's own pages can send the form from a browser (`POST /api/public/contact`); at most 10 messages an hour from one network, 5 a
  day from one phone number and 200 an hour in all.
- **Changed reviews.** When a customer rewrites a Google review or changes its stars, it waits for a reply again, because our
  answer was to the old one. A review with four or five stars and no words does not wait.
- **Complaints.** A comment or review marked with a complaint subject also appears in Marketing, All complaints, with its branch.
- **Public information pages.** On the AI knowledge page Marketing (or the administrator) also writes the pages customers can open
  without signing in, one for every Instagram highlight: offers, branches, working hours, how to order, the menu and where the meat
  comes from, each in Arabic and English. Every page has its own link, `/info/offers`, `/info/branches`, `/info/hours`, `/info/order`,
  `/info/menu` and `/info/sources` (`/info` lists them), to put behind a highlight, a QR code or a message. **Add the page** makes
  one more for any other highlight (its link comes from the English title) and only those can be removed. **Fill the empty pages
  and show them** writes the agreed text into the pages nobody has written yet. A page is hidden until "Show this page to
  customers" is switched on. The offers, branches, hours and menu pages can also show the list the ERP already keeps (running
  offers, the branches with area, hours and map, the menu with prices). The AI is given the same text as the customer reads, with
  the page's link, so the two never disagree. Every change is logged with the text as it was before. The AI gives the link only
  when `PUBLIC_URL` is set on the server.
- **Branches and opening hours from the ordering app.** The pages and the AI take the branches, their areas, hours and map places
  from the ordering app, read every ten minutes with the key any visitor of the app has (`SMA_SUPABASE_URL`, `SMA_PUBLIC_KEY`;
  `src/socialbranches.js`). Hours are changed in the app only, and the public website reads the same. If the app does not answer,
  the last copy stays. Without those settings the details Marketing wrote for the branches post are used.
- **AI knowledge.** A page where Marketing writes the questions customers ask and our answers, by subject (ordering, delivery,
  payment, loyalty, branches, catering, jobs, suppliers, other). Each entry can be switched off, changed, marked "still correct"
  (the date it was last checked shows) or removed; every change, with the earlier answer, is in the activity log. The free
  "Other notes" box stays for short facts. The AI answers only from these, the branches, the menu and the running offers.
- **AI look-ups (WhatsApp only).** A switch for the administrator under Connections, off until switched on. When a customer
  asks on WhatsApp where their own order is or how many loyalty points they have, the ERP reads the Spicy Meal app by the
  number the customer writes from: the orders of the last 48 hours (number, state, pickup or delivery, branch, time) and the
  points. It only reads. Claude is given that result and nothing else about the customer: no name, phone number, address,
  items or amount. Never on Instagram or Google, where the number is not proven. If two app accounts share the number, the
  app cannot be read, or the order is cancelled or looks late, a person answers. Needs the Spicy Meal app connection on the
  server (`SMA_SUPABASE_URL`, `SMA_SERVICE_ROLE_KEY`).
- **AI complaint intake.** In a private chat (Instagram or WhatsApp), when a customer complains about food, service, delivery,
  waiting or staff, the AI apologises and asks for what is missing: which branch, when, and what went wrong. It asks twice at
  most, then a person takes the complaint with what the customer told shown above the reply box, and decides. The complaint
  is in Marketing's complaints list with its subject and branch from the first message. The AI never offers compensation, a
  refund or a call, and never asks under a public comment or a review. Allergy, illness, refunds and angry customers go to a
  person at once. In the trial the question waits for a person's Send. If the customer does not answer within 30 minutes,
  Marketing is told. A switch for the administrator under Connections (on unless switched off).
- **Answering hours.** The administrator sets the hours a colleague answers (Connections). Outside them, a customer the AI
  passes to a person is told the hours (English or Arabic) instead of "as soon as possible".
- **AI results.** For the last 7, 28 or 90 days: conversations the AI looked at, the share it answered alone, the share handed to
  a person and why, in the trial the share of its answers sent as written, changed first or not used, the time to the AI's and
  to a person's answer, the AI cost of these conversations and the month's AI use against the cap; the same per platform and
  week by week (the week starts on Sunday). Two lists to work through: answers a person changed before sending (what the AI
  wrote beside what was sent) and questions the AI could not answer, each with "Reviewed" once read.
- **AI answers.** Uses the Claude connection, its switch and its monthly cap (AI Settings, Customer Inbox). Three modes under
  Connections: switched off, trial (the AI writes, a person presses Send) and automatic. It answers only from the branches and
  their hours, the menu with prices, the running offers and the facts Marketing writes. It hands over to a person: complaints,
  ratings of 3 stars or fewer, refunds, order problems, allergy or health, an angry customer, a customer who asks for a
  person, photos and voice messages, an answer with a number or link that is not in our facts, and anything it is unsure of.
  At most 8 automatic answers a day in one conversation. Names and numbers of customers are not sent to it. Once a person
  answers a chat the AI stays out of it until the chat is closed or handed back.
- **Google reviews: a draft, then Marketing approves.** The AI writes a draft answer to every Google review waiting for a reply
  (those of the last 30 days when Google is first connected). Nothing is published until Marketing presses Reply in public, also
  when the AI answers chats automatically. It works with the chat answers switched off too; the administrator can switch it off
  under Connections. Each morning Marketing is told how many reviews wait and how many answers are ready. Needs AI switched on.
- **Notices.** Marketing gets a notice when a customer needs a person, and at once for a low rating. The administrator is told
  when an account must be connected again.
- **Connections** (administrator). Connect Instagram (Meta's Unified login) and Google with a sign-in, link each Google place to a branch, switch
  WhatsApp chats on, and choose the AI mode. Staff and suppliers on WhatsApp keep working as before; only unknown numbers
  come to the inbox. Setup: `deploy/VERCEL-SUPABASE.md`.
- Not included yet: publishing posts, TikTok and Snapchat.

## Price Check (administrator and marketing)

Marketing → Price Check (`#/price-check`), and the same on the phone. One table of every item and size on the till, with
its price in the Spicy Meal App and in each delivery app beside it. All prices include VAT.

- **The till is the base.** Its prices come with the till's menu the ERP already reads every night. Items the till no longer
  has are left out; those without a price are left out too, and counted.
- **The Spicy Meal App** is compared by itself when it is connected. If it is not, or cannot be read, the page says so and
  still compares the rest.
- **Delivery apps** are added by name in English and Arabic, with the markup their prices should have above the till and a
  difference that is allowed. Their prices come from an Excel or CSV file (the delivery app's own menu file, or the till's
  menu downloaded from the page and filled in), or are typed one by one in Details. A file is checked and shown first: new,
  changed, gone, without a price (not sold there) and rows that cannot be read. Nothing is saved until it is confirmed.
- **What differs** is on top: another price than it should be, not sold there (or hidden there), and sold there but not
  found on the till.
- **On purpose.** One or many differences can be marked as meant, with a reason, who and when. A price difference comes back
  when either price changes; "not sold there" comes back when the item appears there with another price; an item sold only
  there stays marked until somebody ends the mark. A price that changed since the page was opened is not marked.
- **Matching.** Items are matched by the app's own link to the till, then by the same name and size. What was not matched
  gets a suggestion; a person's choice is remembered for every later list, and a wrong match can be taken apart.
- Nothing here changes a price on the till or in an app. Every mark, match, list and typed price is in the change log.
- Excel download of what is shown. On the phone: see, match, mark and type one item's price at a time; delivery apps,
  files and marking many at once are on the website.

## Menu Screens (administrator and marketing; a branch looks at its own)

The TV screens in each branch (usually two) that show the menu, instead of a USB stick playing the same file all day.
Marketing → Menu Screens.

- **Screens.** Add screens for one or all branches at once (screen 1 and 2, up to 9). Each screen gets its own login
  (`screen-<branch>-<n>`) and a password that is shown once, to print or write down. A screen does not have to change its
  password and stays signed in for a year. The list shows what every screen plays now, its usual playlist, its time slots,
  and how it is doing: online, needs a look, or offline with when it was last seen. Edit a screen to give it a name, its usual
  playlist, how the TV is mounted (turned for a standing-up screen) or to switch it off. **New password** signs the TV out at
  once. **Look** opens the screen as the TV shows it.
- **One playlist for many screens.** For example every screen 1 in every branch plays the main menu, every screen 2 the offers.
- **Time slots.** Between two times on chosen days, and optionally between two dates, a screen plays another playlist
  (breakfast in the morning, an offer at the weekend, Ramadan hours). A slot can pass midnight; its dates count the
  evenings, so an offer from 22:00 to 02:00 whose last day is the 10th plays until 02:00 on the 11th. When two slots meet, the
  one added last wins; outside every slot the usual playlist plays. Riyadh time.
- **Playlists.** Pictures and videos in order, played again and again. Each picture shows for 3 to 3600 seconds; a video
  plays to its end. A playlist that screens use cannot be switched off.
- **Pictures & videos.** Upload JPEG, PNG or WebP pictures (up to 15 MB) and MP4 or WebM videos (up to 60 MB). Files are sent
  and kept in parts of 3 MB, so large videos work on Vercel. A file no playlist uses can be removed to free the space.
- **Where the files are kept.** When the server has a file storage (`MS_STORAGE_URL` and `MS_STORAGE_KEY`, see
  `deploy/VERCEL-SUPABASE.md`), the parts go to a private Supabase Storage bucket (`src/msstore.js`) instead of the
  database, and the SHA-256 of every part is recorded so a player can tell a damaged download. Without it, parts stay in
  `file_store` on Postgres as before. Each file remembers where its parts are, so files from before and after both play.
- **Linking a TV by a code** (`src/mstv.js`). A TV that runs the First Taste Co app in TV mode is not signed in as a
  person. It shows a code of 8 digits (valid for 15 minutes); marketing presses **Link a TV** on the screen's row and types
  it. The TV then gets a key of its own, once, and only the key's hash is kept on the server. One TV per screen: linking
  another unlinks the first. **Unlink TV** stops the key at once; the TV goes back to showing a code. The row shows the
  linked TV's model and app version. A linked TV reports every 5 minutes, so it counts as connected until two reports are
  missed (12 minutes).
- **How a linked TV gets its content.** With a file storage, what each linked screen plays is also kept there as a small
  file, with a second file that holds only its version. They are written again after every change (and by the minute
  job when the storage was away). The TV reads the version every minute straight from the storage and downloads the
  pictures and videos from there through links that work for 6 hours, so the ERP is called only every 5 minutes per TV.
  The files get a new name at every link, so an unlinked TV's addresses stop working. Without a file storage the TV
  reads everything from the ERP (`/api/tv/feed`, `/api/tv/media/...`). A TV can download only the files its own screen plays.
- **TV mode in the First Taste Co app** (`mobile/src/app/tv.tsx`, `mobile/src/lib/tv-core.ts`). On a TV the app opens as
  a menu screen by itself; on a tablet or phone, **Use this device as a menu screen** on the sign-in does the same.
  Nobody signs in. The TV shows its code until marketing links it, then downloads every picture and video of its screen
  (each part checked against its fingerprint) and plays them in order, pictures for their seconds and videos to their
  end, without sound, turned for a standing-up screen. A change is played only once all its files are on the TV, and
  files no longer played are deleted. With no internet the TV goes on playing what it has, and time slots still start
  and end on time, from the server's clock as the TV last heard it. A file that cannot be shown is fetched once more and
  otherwise left out. A screen that is switched off shows that; an unlinked TV forgets its key and files and shows a new
  code. The remote's Back button (a long press on a tablet) shows which screen it is, what plays, and **Unlink this TV**.
  A linked screen stays awake; the code screen lets the TV start its screen saver. Pressing Back a second time closes
  the app, and on the code screen Back closes it at once. **Show a sample** on the code screen plays three sample
  pictures, to try a TV before it is linked. The older way, the TV's browser on the screen page with a login, still works.
- **The app on Android TVs** (`mobile/TV.md`, `mobile/plugins/with-tv.js`, `mobile/modules/tv-boot`). The Android build
  shows in a TV's home row with its own banner and can be installed from the Play Store on the TV once Google has
  reviewed it for Android TV; `mobile/TV.md` lists the Play Console steps, with the banner, TV screenshots and texts
  ready. Until then a release tagged `tvapk-…` builds an install file. The TV gets it from the short
  address `/tv` (a page with one download button, no sign-in; `/tv.apk` is the file itself) or from a USB stick. A linked
  screen opens the app by itself when its device starts. Android 10 and newer want that allowed once on each TV: the code
  screen, and the small menu behind the remote's Back button, show **Open by itself after a power cut** as their first button, already
  chosen, until it is allowed, open the TV's own setting for it, and then answer that it is done. A TCL TV also shows the step in TCL's own Safety Guard app, which holds the start back until First Taste Co is allowed there; `/tv` says it too. A phone is never asked. If drawing ever fails, the screen starts again after 5 seconds.
- **Updates of the TV app, from the ERP itself** (`src/msapp.js`, table `ms_apps`; tab **TV app**; `mobile/src/lib/tv-update.ts`).
  The administrator uploads a new install file (`.apk`) once. The page reads its version in the browser
  (`public/apkinfo.js`) and refuses a file of another app, one that cannot update itself, or one that is not newer. The
  file is kept in the file storage in 3 MB parts, and only the newest version is kept. Every report of a TV answers with
  the newest version; a TV that is behind downloads it between 4 and 6 in the morning or in the closed hours of its
  screen (after a day at any hour, for a TV that is off at night), checks each part, installs it and opens again.
  Android accepts only a file signed with the same key. Android 12 and newer need nobody at the TV, once "Open by itself
  after a power cut" was allowed; an older one needs one OK. Behind the remote's Back button there is **Search for
  updates**, then **Update now**. The tab lists every linked TV with its version and how it updates, and so do the TV's
  **Details**; marketing sees the tab, only the administrator uploads or takes a version back. The build for Google Play does
  not hold these permissions and is updated by Google Play. Routes: `GET`/`POST /api/menu-screens/app`,
  `POST …/app/:id/parts/:n`, `POST …/app/:id/withdraw`, and `GET /api/tv/app` for the TV.
- **Watching the screens** (`src/mswatch.js`). A screen in a browser is offline after 3 silent minutes, a linked TV after
  two missed reports (12 minutes). With each report the TV app also says how it is doing: free room, how many files of
  its content it has, what last went wrong with a file (no room, damaged, missing, could not be downloaded, cannot be
  shown) and since when the app is running. The list shows **In sync** when the TV plays the latest content and
  **Update pending** when a change has not arrived; a change still missing after 15 minutes, a file problem, or less
  than 300 MB of free room turn the screen to **Needs a look**, with the reason under it. **Details** on a linked
  screen's row shows the TV's last report. The tiles count the screens that are online, offline and need a look.
- **Offline alert.** The minute job tells, in the bell, when a screen has been silent for 20 minutes: marketing and the
  administrators (several screens in one notification) and the branch accounts of the screen's own branch. Each outage
  is told once; the next alert comes only after the screen was back. A screen that is switched off, never used, or
  whose TV was unlinked is not alerted. A TV that staff switch off looks the same as one that lost its internet.
- **Remote control of a TV** (`src/msremote.js`, table `ms_commands`). **Details** on a linked screen's row has four
  buttons for marketing and the administrators: **Read the content again** (the TV checks its files and fetches what is
  missing), **Take a picture of the screen**, **Start the player again** and **Clear the files on the TV** (it deletes
  and downloads everything again; the last two ask first). A request waits for the TV: the number beside the version
  in the screen's small version file moves, the TV reads that file every minute and then reports at once, so a request
  is usually carried out within a minute or two, with no extra calls to the server while nothing is asked. The table
  under the buttons shows the last eight requests, who asked and how each ended. A request the TV did not pick up in
  30 minutes, or did not answer in 10, ends as failed; the same request is not queued twice, and unlinking the TV ends
  the open ones. One picture is kept per screen (the newest, at most 600 KB, in the file storage with the media) and
  goes when the TV is unlinked. A picture shows what the app draws; some TVs give a black picture while a video plays.
  "Start the player again" starts the player inside the app, not the TV. A screen that is switched off takes no
  requests. Routes: `GET /api/menu-screens/screens/:id/remote`, `POST …/commands`, `GET …/shot`, and the TV's answer
  `POST /api/tv/commands/:id`.
- **Campaigns** (`src/msplan.js`, tables `ms_campaigns`, `ms_campaign_targets`; tab **Campaigns**). A campaign plays
  one playlist on the screens it reaches (every screen, chosen groups, chosen single screens) between its first and
  last day, on its days of the week, all day or between two times. It plays ahead of a screen's own time slots and
  usual playlist. Of two campaigns at the same moment the higher priority plays (low, normal, high), and of two alike
  the one made last. The list shows each campaign as running, waiting, ended or switched off, with where and when; a
  campaign can be switched off and on without opening it. The minute job marks a campaign as ended the day after its
  last day, so the TVs stop keeping its files. At most 60 campaigns that have not ended. The Screens tab says why a
  screen plays what it plays now (the campaign's name, a time slot, or the default playlist).
- **Groups of screens** (tables `ms_groups`, `ms_group_screens`; tab **Groups**). A named set of screens ("Riyadh",
  "Drive-through screens"), to aim a campaign at and to tick many screens at once wherever screens are chosen. A screen
  can be in several groups; at most 50 groups. A group that is the only place a campaign plays cannot be deleted before
  the campaign is changed.
- **The default playlist.** One playlist can be made the default (**Use as default** on the Playlists tab): a screen
  with no usual playlist plays it when no campaign and no time slot applies, so a new screen is never empty.
- **Closed hours** (`src/mstime.js`). Between two times, every day (past midnight too, for example 01:00 to 06:00), a
  screen shows black: nothing plays, the files stay on the TV and the TV keeps reporting. Set on one screen (Edit) or
  on many at once (**Closed hours** on the Screens tab). In its closed hours a silent screen counts as **Closed hours**,
  not offline, and no offline alert is sent; a screen that is still silent 20 minutes after its hours end is told then.
  The TV stays switched on: the screen is black, not off.
- **Urgent message** (`src/msurgent.js`, tables `ms_urgent`, `ms_urgent_screens`). **Urgent message** on the Screens tab shows
  a text (a title and a few lines, in any language), a picture or a playlist on every screen or on chosen screens for
  15 minutes to 24 hours. It goes ahead of campaigns, time slots and the usual playlist, reaches a screen within about a
  minute, and goes away by itself at its end time, also when the TV has no internet. Of two on one screen the one sent last
  shows; a screen in its closed hours stays black. The Screens tab lists what shows now, with **Stop now**. While a message
  uses a picture or a playlist, that picture cannot be removed and that playlist cannot be switched off. Sending and
  stopping are written to the audit log.
- **Text slides and PDF pages** (`public/menuslides.js`, column `ms_media.slide`), on the Pictures & videos tab. **New text
  slide** makes a slide from a title and a text in any language, in four colours, lying or standing, with or without the
  logo, with a look at the result while typing. **Edit** on a slide changes it in every playlist that has it. A PDF picked
  under **Upload pictures, videos or a PDF** opens its pages: the ticked ones are added, and a playlist of them too if
  asked (50 pages at most, no password). Both are drawn as pictures in the office's browser, so every TV shows them, with
  no internet too. The PDF reader is Mozilla's pdf.js, kept in `public/vendor/pdfjs` and loaded only when a PDF is picked.
- **Play log** (`src/msplays.js`, table `ms_plays`), a tab of its own. Every TV and every website player counts what it
  shows and for how long, and sends the day's totals about every 15 minutes; without internet it keeps counting and sends
  the rest later. The page shows it by picture or video, by campaign or urgent message, by screen or by day, for at most 92
  days at a time, with **Details** (on which screens, or which files) and **Excel** (a line per day, screen and file). It
  is what the player says it showed: it cannot know whether the TV's own panel was off. Kept for 13 months.
- **A branch's own screens.** A branch account has **Menu Screens** too, to look at only: its own screens, what each
  plays now and how it is doing, with what to check when one is offline. It sees no logins and can change nothing.
- **In the phone app** (Menu Screens, for marketing and the administrator): everything above but three things. A TV is
  linked by its code from the phone, standing in front of it; its details and the remote control, closed hours, urgent
  messages, campaigns, groups and the play log are there too. Only on the website: text slides and PDF pages, the Excel
  file of the play log, and **Look**.
- **Help.** The **?** on the page explains it step by step, one guide for marketing and one for the branch (what to check
  when a TV is offline); the training guides in `docs/onboarding` have it too.
- **On a TV without the app** (`/screen.html`). Open the ERP website on the TV's browser (or an Android TV box), sign in with the screen's
  login, and it plays full screen (press a remote button once). It keeps every file on the TV and plays a new set only once all
  of it has arrived, so it never goes black; when the internet is down it goes on playing and still switches playlists on time.
  Sound is off. It reloads itself once a night at 04:00 to pick up a newer player.
- **Setup sheet and rollout.** The logins dialog prints as a setup sheet for the branch, with the website address and the
  steps in English and Arabic. The plan for putting screens in every branch (pilot one branch, then all, what to check,
  what goes wrong) is in `deploy/MENU-SCREENS-ROLLOUT.md`.

## Payments

- **Payables Calendar.** Everything owed to suppliers and contractors, grouped by when it falls due.
- **Budgets.** The CFO sets a monthly budget for warehouse purchases, factory purchases and maintenance. The
  screen shows spent, on order and left, and flags anything over.
- **Recurring Payments.** A register of rent, electricity, government fees and every other payment that
  repeats: who is paid, how often, fixed or variable, amount and cost center. A payment typed in by an accountant waits for
  the CFO: the books post it only when the CFO confirms it on the due payment, or when a line of an imported bank
  statement is matched to it; a bank line typed in by hand proves nothing (a rule chosen in the 28 December audit). When
  accounts undo the match that proved a payment, it waits for the CFO again. A payment recorded from the bank statement, or by the CFO, is in the books at once.
- **Upload recurring payments from Excel.** Accounts upload rents and other repeating payments from one file, with Arabic
  or English headings. Every row is checked and shown before anything is saved, and a payment that is already here (same
  name) is not added twice. A row can be split across cost centers and can repeat by the Hijri year (every 354 days).
  Uploaded by the accountant, each payment waits for the CFO as usual.
- **Rent spread over its months.** A payment that covers more than one month can be spread: the bill enters the books as a
  prepaid expense and each month's profit carries its own share, booked at the month's end. New payments of this kind start
  ticked; payments that were already here stay as they were. What was already paid when the books started is entered on the
  payment, with the date it is paid up to, and becomes a cost the same way.
- **VAT inside rents and bills.** A recurring payment can be marked as including VAT. The full amount stays a cost until
  the tax invoice is recorded on the due payment (its number, date, VAT and the seller's VAT number). The VAT then goes to
  the VAT return as a purchase, and only the amount without VAT is a cost.
- **Staff Purchases** (purchases paid by head-office staff from their own pocket). Everyone who signs in at head office
  (accounts, CFO, administrator, HR, marketing, GR, call centre, maintenance supervisor and employee logins) has **My
  Purchases**: they record what they paid for the company with their own money, with the receipt (photo or PDF, required),
  the date, the amount with VAT, **what was bought, why it was needed and for which branch** (or head office), the expense
  type, the cost centre if known, the shop and the receipt number. With AI switched on, **Fill the form from the receipt**
  reads the photo. A role login (accounts, marketing, HR…) names the person from the head-office staff list; an employee
  login is its own person, linked by HR. The owner can correct or withdraw a purchase until accounts accept it, and sees
  what is owed, waiting and paid back.
  Accounts check each purchase under **Payments → Staff Purchases**: accept (correcting the expense type, cost centre,
  branch or VAT), return it with what to fix, or cancel. The screen warns when the same receipt number is already on
  record (another purchase, a petty cash spending, a supplier invoice or a maintenance bill) or the same person claimed the
  same amount on the same day; accepting one of those needs a reason. VAT is counted only when the receipt is a tax invoice
  in the company's name with the seller's 15-digit VAT number; otherwise the whole amount is the cost. Accounts then **make
  the settlement**: all of a person's accepted purchases, with the bank name and IBAN taken from the HR file (a warning
  when there is none, or when it changed since). The CFO approves or returns it, and either records the transfer (our
  account, date, reference) or **pays from the bank statement** by picking the bank line of exactly that amount, which
  marks it paid with the bank's date and reference; a paid settlement is tied to its bank line the same way; that line is freed
  only by undoing the match on the settlement, and a transfer between our own accounts is never offered. Books: on the
  purchase date each accepted purchase in an approved settlement is a cost of its branch or cost centre (less VAT on a tax
  invoice, which goes to the VAT return) against **2170 Owed to staff for purchases they paid**; the payment clears that
  against the bank account. **Nobody checks their own purchase**: one an accountant recorded or paid for is accepted by
  another accountant or the CFO (who gets the notice), and after it is accepted its owner cannot change it; a settlement
  with the CFO's own purchases is approved or returned by the administrator, and the CFO then records the payment. A purchase whose
  recorder and buyer leave nobody to approve it is refused when it is recorded. "Own"
  means recorded from that login or paid by the person HR linked to it. Everyone involved is notified at each step; each record has a History box. Also in the phone
  app (Me → My Purchases; Payments → Staff Purchases).
- **Due Payments.** Each period is created automatically 60 days ahead. Payments are recorded in part or in
  full, never more than is owed.
- **Invoices and duplicate warnings.** A repeated invoice number or a repeated payment is stopped. Only the CFO
  can save it anyway, with a written reason.
- **Adjustments.** Credit notes, discounts, penalties and extra charges change the amount to pay, each kept with
  its reason.
- **Change Requests.** Accounts cannot change amounts, reverse payments or add a new recurring payment on their
  own. They ask with a reason and the CFO approves or rejects.
- **Documents.** Contracts, invoices and payment proofs (PDF or picture) attached to a payment, up to 4 MB each. Photos are
  made smaller in the browser before they are sent, so a phone photo of an invoice goes through on the hosted site.
- **Cost Centers.** Imported from your own Excel or CSV file. A payment can be split across cost centers by
  percentage or by amount.
- **Expense Categories.** Default categories in English and Arabic, which the administrator can change.
  Many can be added at once from an Excel file, each with its books account: that of its main category, one of its own,
  or an account already in the chart of accounts.
- **Bank Statement.** ANB's Excel export is recognised as it comes (Arabic headings, a merged date column, up to 8,000
  rows, so a month of the card machine account fits in one file; rows the export repeated are left out as duplicates).
  - Import the Excel or CSV statement the bank provides. The system never connects to a bank.
  - The columns chosen for each bank account are kept, so the next file from that bank is set up by itself.
  - Each line shows suggested matches; nothing is matched until someone presses Match.
  - Money going out can be matched to an approved supplier payment request of exactly the same amount. Matching marks
    the request paid with the bank's date and reference, and its invoices show as paid. A request waiting for the
    administrator's approval cannot be matched.
  - Money coming in can be matched to customer invoices. Matching records the money received, against the chosen
    invoice first and then the oldest. Money received that was typed in by hand can be tied to its line instead.
  - Money that is not a regular payment is set aside with a reason. A line booked in Bank Lines to Book counts as set
    aside, and cannot be matched to a payment as well. There too, a payment request is tied only to a line of the same amount.
  - When every money-out line of a month is matched or set aside, and every money-in line is booked to an account or
    matched to a customer, the CFO closes the month. The reconciliation page lists the money-in lines not yet in the books.
  - **Between our accounts.** A transfer from one of our bank accounts to another (card machine account to main account,
    main account to the government fees account…) is paired by itself when both statements are in: ANB writes the same
    reference (TBC…) on both sides; failing that, two lines of the same amount within three days are paired when the bank
    calls both a transfer and only one fits. The pairing runs after every import and from the "Find transfers" button; the
    other side is also suggested on the line, to pair by hand. A pair is one entry in the books (from the one bank account
    to the other) and both lines are finished: they cannot be matched, set aside or booked, Money Received does not offer
    the credit as sales money, and they count as done when the month closes. A pairing is undone with a reason, never deleted.
  - **Government fees.** A money-out line of the same amount as a fee GR recorded (SADAD) suggests it, with the SADAD
    number when the line carries it. Accounts match them: the fee is posted as paid from that bank account and the line is
    finished. Taken back out of the books, the fee waits to be posted again. On the phone too.
  - **ANB card machine rules.** In Bank Lines to Book, one click adds the three rules for ANB's card machine lines: the
    settlement to the card money the tills booked, the fee to bank charges, the VAT on the fee to input VAT.
- **Upload suppliers from Excel.** From Company & Suppliers, the accountant uploads a file (name, VAT and CR numbers,
  contact, mobile, email, address, bank, IBAN, payment terms) with Arabic or English headings. Every row is checked and
  shown before anything is saved. A supplier that looks like one already here (similar name, or the same VAT number, CR
  number or IBAN) is never added until the accountant says which one it is. Empty cells never erase what is saved.
- **Payment terms.** A supplier is paid a number of days after the delivery, or on a day of the next month (the 20th, or
  the start of the month). Due dates in the Payables Calendar and in new payment requests follow it.
- **Supplier Opening Balances.** The unpaid invoices from before the books started, typed in or uploaded from Excel, as
  at one date. They enter the books as money owed against Opening balances, without VAT, and are paid through payment
  requests like any other invoice. The same debt cannot also come from an opening journal or a recorded delivery with
  the same invoice number. An old invoice can be paid in parts: on the website the accountant types the amount to pay
  now and the rest stays open for a later request (the phone app requests the whole remaining amount). The accountant
  keeps the list; the CFO sees it. Also on the phone app, except the upload.
- **Supplier Accounts.** One page per supplier for accounts: what we owe them in the books, invoices still to check
  or to request, payment requests and the bank line that paid each one, recurring bills, and a statement with a
  running balance that prints or exports to Excel. The paid figures include recurring bills paid to the supplier.
- **Payments Dashboard.** Due and paid this week and month, overdue, what is coming in 7, 15 and 30 days, and
  breakdowns by category, cost center and who is paid.
- **Payment Reports.** Weekly, monthly, and a side-by-side comparison of any two periods.
- **Payment Calendar.** A month view, the overdue list and a calendar file that opens in Outlook, Google
  Calendar or a phone.
- **Reminders and alerts.** Reminders appear inside the system 7, 3 and 1 day before, on the due date and when
  overdue. Expense alerts point out late payments, missing invoices and amounts well above their usual level.
- **Three-step reminders when a payment stays unpaid.** A due payment that is not paid, or a payment request the CFO has
  not answered, is shown in the system at once (to the accountants and the CFO, or the CFO alone), e-mailed after
  24 hours if nothing happened, and after 48 hours in all sent up to the administrator and the General Manager, in the
  system and by e-mail. The hours and the shared mailbox that sends are set by the administrator under Settings →
  Recurring payments; each person enters their own e-mail address under My notifications. Each step goes out once per
  payment (`pay_reminder_log`), from the hourly job. When several steps fall due in one run (the first run, or a job that
  was down for days) only the latest goes out; nothing is sent for items already older than two weeks.

## Maintenance

- **Report a problem.** Branches, managers and drivers report a problem and follow it until it is done.
- **Photos and videos.** Whoever reports a problem can add up to 8 photos and 3 videos (60 MB each, about half a
  minute) with the report, from the form or from the page a scanned label opens. The branch, the technician and the
  supervisor can add more on the job until it is closed, for example of the finished repair. Everyone who can open the
  job sees them; the person who added one, or the supervisor, can remove it, and the job's history keeps a line of it.
- **Jobs.** The supervisor assigns a technician or an outside contractor, sets a priority and due date, and
  closes the job after checking the work. Technicians see only their own jobs. The place that reported the problem is told
  when the technician marks the work done ("the supervisor checks the work and closes the request") and again when it is closed.
- **Schedules.** Repeating work (oil service, fire extinguisher checks, freezer service) creates its job
  automatically before each due date. A schedule of a retired vehicle or piece of equipment makes no jobs.
- **Licenses & Documents.** A register of licenses, certificates and insurance with expiry dates, marked valid,
  expiring soon or expired, with a renewal job in one press. The GR officer keeps the same list (see GR below).
- **Vehicles & Equipment (equipment register).** Every vehicle and piece of equipment gets an asset code (EQ-0001,
  VH-0001), a type (fryer, oven, freezer, air conditioner, van…), brand, model, plate or serial number, when and from
  whom it was bought, a warranty end date and a status: working, out of order, under repair or retired. A vehicle can
  be linked to its driver. Moves between branches, the warehouse, the factory and head office, and every status
  change, are kept as its history, which can never be changed or deleted. Find by code, name, serial or brand;
  filter by type, place and status; export to Excel.
- **Jobs keep the status up to date.** Reporting a problem with "It has stopped working" ticked marks the asset out
  of order; starting the work marks it under repair; closing the last open job on it marks it working again, and so
  does rejecting or cancelling the report before any work began. The
  supervisor can also set the status by hand (retiring needs a reason).
- **Each asset's page.** Where it is, its details, its jobs, schedules, documents, history, and what maintenance has
  spent on it, in total and year by year (costs only for the supervisor, accounts, the CFO and the administrator).
  This full page is for the supervisor, technicians, accounts, the CFO and the administrator.
- **QR labels.** The supervisor prints a sheet of labels. Scanning one with a phone camera, or with "Scan label" in
  the system, opens the asset's page. Branches see their own equipment under Maintenance → Equipment.
- **Report a problem from the label (everyone else).** A branch, a driver, the warehouse or factory manager, an
  employee's own login and the other office logins (HR, cash collection, marketing, GR) get a simple page instead:
  what it is, where it belongs, whether it works, the problems already reported on it, and a short form (what is
  wrong, details, "It has stopped working"). No costs, supplier, purchase, warranty or history. The label proves the
  person is next to it, so a label scanned at another place still opens and the request is made where the register
  keeps the asset. The supervisor gets the request like any other; the person who reported it is told when it is
  done or rejected (an employee's notification opens the equipment page, where their reports of the last 30 days show).
- **Voice notes instead of typing.** On that page and on the ordinary "Report a problem" form, a person can tap
  "Record a voice note" and say the problem in any language (up to 2 minutes) instead of typing it, for staff who
  cannot type Arabic or English. Nothing needs to be typed then: the request is called "Voice note". The supervisor,
  the technician and the place that reported it play it on the job page. It is kept as a sound file (WebM, Ogg or, from
  an iPhone, MP4) in the file store; it is not written out as text.
- **The same in the phone app.** Lower roles get the simple page there too (on "Scan label", from an equipment list or
  from a notification), with voice recording and playback on the job. The Clock In & Out screen has a "Scan label"
  button so an employee can report a broken piece of equipment from the app. The app asks for the microphone only
  when Record is tapped (needs a new app build: `expo-audio`, microphone permission on iPhone and Android).
- **Warranties and breakdowns on the supervisor's home page.** What is not working, and warranties that end in the
  next 30 days.
- **Costs and contractor bills.** Contractor bills go to accounts, who check them and pay them through a normal
  payment request. Costs are hidden from branches, drivers, managers and technicians.
- **Our own staff's costs.** On a job with no contractor, accounts say how the cost was paid (website): from petty
  cash (they choose the receipts, which are then booked once, as maintenance of the job's place), no money paid
  (nothing is booked), or not paid yet or from the bank (it stays under Accrued expenses until the bank line is booked there).
- **Spare parts from stock.** The supervisor takes parts for a job from the warehouse or factory stock. They
  leave stock at cost price and count as a maintenance cost of the job's place, in the books too.
- **Maintenance Costs report.** By type, place, contractor and vehicle or equipment, including parts from stock,
  with Excel export.

## GR — Government Relations (GR officer; the administrator and HR read it; accounts and the CFO see the fees)

- **Expiry board.** One list of every government paper with an expiry date, soonest first: employees' Iqama, ID,
  passport, health certificate and driving licence (kept in the employee's HR file) and the licences, certificates
  and vehicle papers of Maintenance (Balady, Civil Defence, CR, Chamber, Istimara, insurance, Fahas, and new types:
  signboard licence, Zakat certificate, VAT registration certificate, Qiwa establishment file, Muqeem subscription).
  Marked expired, expiring soon or valid; filters by status and by employees or licences; Excel export. The GR
  officer adds, edits and renews licences here. Contracts and qualifications stay in HR only. GOSI is left out.
- **GR tasks.** Iqama renewal, work permit, exit re-entry visa (with the day the person must be back), final exit,
  passport, health certificate, driving licence, licence renewal, vehicle papers and other work, each with a due date,
  the government transaction number and notes. Started from a paper on the board in one press (one open task per
  paper) or by hand. Open, waiting for the government, done or cancelled with a reason, with its history. Finishing
  a licence task with the new expiry date renews the licence; finishing an employee task tells HR to add the new copy
  to the file.
- **Government fees.** The GR officer records each fee paid (Qiwa, Muqeem, Balady, commercial licences, government
  fees, other) with the SADAD or receipt number, branch and task. Accounts are told and post it to the books by
  choosing the bank or cash account it was paid from (a government expense, by branch); a fee recorded by mistake is
  cancelled with a reason before it is posted. Totals by type and Excel export.
- **Reminders.** The GR officer is told once at each step before a paper expires (60, 30 and 7 days and on the day for
  employee papers, as in HR settings; the paper's own warning days, 7 days and the day for licences), unless a GR task
  is already open for it, and when a task is due in 3 days, due today or overdue. A step missed (the system was off that day)
  is caught up, and an expired paper is told once, up to 7 days after. For an exit re-entry visa, also on the day the person
  must be back.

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
- **Driver pay (tab, by month):** what the restaurants' own drivers earn for each delivery. A delivery is a paid order in the ERP's
  order store that carries a driver's name, by business day. An order from Deliverect or Locate is delivered by their own driver and
  never counts. The CFO says once who each till name is (a new driver, a second name of a
  driver already there, or not paid here), sets the rate for each delivery and may link the driver to an employee; an amount can be added
  or taken off a month with a reason. Names not set up and days without orders are shown, never guessed.
- **Approving driver pay** (CFO, after the month is over) keeps the sheet as it stood and pays nothing by itself: employees' part becomes
  an addition in the next draft payroll (HR checks it, the CFO approves the payroll as always), everyone else's part becomes one due
  payment for the accountant. It can be opened again, with a reason, while nothing is paid and the payroll has not left HR. The
  administrator sees it; every step is in the audit log. There are no rates until the CFO types them.
- **Privacy and safety:** no customer or staff details are stored; LazyWait is read only (a fixed list of read tools); history tables
  cannot be changed or deleted. See `docs/DRIVER-TRACKER.md`.

## Sales Intelligence (LazyWait), CFO, administrator and accountants

- **Who opens it:** the CFO, the administrator and, since 27 Dec 2026, the accountants (read, triage of alerts, the morning
  "serious alerts" notice and the home-page alert). Changing a branch's business day and starting a sync stay with the administrator.
  Customers appear only as a one-way key, never by name or phone; staff names at the till and driver names are shown to all three roles.

- **One shared store of LazyWait orders** (`lw_orders`, with payments and menu lines) feeds Sales Intelligence, Delivery Drivers
  and Customer insights. The archive (11 Sep 2023 to 30 Nov 2026, 2,182,529 orders) is brought in once with `npm run si-import`
  and checked file by file against its manifest; it reproduces the old dashboard's control figures exactly.
- **Sync from LazyWait, read only:** every hour the order list for yesterday and today; every night each new order's detail,
  a check of the last 3 days against LazyWait's own daily totals, a second read of any branch-day that no longer matches them
  (a refund or void recorded days after the sale), the menu, then the alerts.
  On Vercel each minute's call works for up to 40 seconds and the next minute goes on where it stopped, so the first history
  (from 1 Oct 2026) and each night's detail are read over many minutes. Data quality lists each run with its status.
- **Connect LazyWait (Settings, administrator).** LazyWait gives no fixed key, so the administrator signs the WMS in to LazyWait once
  with **Connect LazyWait**. The WMS asks only for read access, keeps the sign-in encrypted in the database and renews it by itself.
  Settings shows whether it is connected, since when and by whom, and any problem; **Disconnect** ends the sign-in at LazyWait too.
  If LazyWait ends the sign-in, the administrator gets a notice at once, the screens say so, and the administrator connects again. If
  LazyWait stays connected but two hourly readings fail one after the other, the administrator is told once. A fixed key (LW_MCP_URL and LW_MCP_TOKEN)
  still works if LazyWait ever gives one.
- **Screens:** Overview, Sales, Branches, Products, Menu profit, Discounts, Losses, Delivery, Customers, Orders, Payments, Alerts, Data quality.
  Period presets end on the last complete business day (04:00 to 04:00, set per branch by the administrator; a day the sync
  stopped in the middle of is not complete); comparison with
  the period before or the same days last year; branch filter; CSV on every table; Print / A4 of the section on screen; English
  and Arabic.
- **Spicy Meal App is a channel of its own.** Orders LazyWait lists under the source "Spicy Meal App" show under that name in the
  channel tables, inside the group "LazyWait API (other)" they were in before, so that group's totals stay comparable. Delivery
  Drivers and App payments read them by the same rules as LazyWait's own app (LWAPI). Older orders keep LWAPI.
- **Alerts** each night with facts and labelled possible explanations, never naming a cashier. A follow-up (investigating,
  resolved, dismissed) stays with the alert from night to night.
- **Serious alerts every morning.** The High alerts of the day before go to the administrator and the CFO in the bell, at the
  hour of the morning summary (07:00 unless changed in the WhatsApp settings), or as soon as the night's alerts are ready. People who switched on the morning
  summary on WhatsApp get them there too. Resolved and dismissed alerts are left out; without a serious alert nothing is sent.
- **Losses** (voids, refunds and free orders): cancelled orders, refund records and zero-total orders (paid with a total of
  zero after discounts, so given free; valued at the menu value with VAT) per branch and per till or call-center user, with the list of every
  zero-total order. A user is marked when their share of the branch's cancelled, refunded and zero-total orders is at least twice their
  share of its orders; the screen says a mark is a reason to look, not evidence of misuse. Everything on the screen is worked
  out by the ERP from the orders it already keeps; nothing more is read from LazyWait for it. Two alerts: more zero-total
  orders than usual at a branch, and most of a branch's cancelled, refunded and zero-total orders on one user (the alert
  does not name the user).
- **Menu profit:** what each menu item and size leaves after its ingredients (menu recipe × cost prices, as on the period's last
  day, or the first one entered after it) and Locate's commission (the share its saved invoices took, or the agreed deal; only on Locate's own orders). A map puts the
  items in four groups with what to do about each: popular and profitable, profitable but sells little, popular with low profit, and
  neither. An item is compared with its own category, or with the whole menu when fewer than 3 items of its category have a result;
  popular is at least 70% of the average number of portions, profitable at least the average profit per portion and
  not a loss. Menu items without
  a recipe or with a stock item without a cost price are listed apart, best sellers first. Salaries, rent, the ingredients of
  add-ons, Locate's other charges and other delivery apps' commission are not taken off.
- **Privacy:** customer names and phones never enter these tables; a customer is a one-way key. Staff (cashier) names are
  shown to the CFO and administrator only. See `docs/SALES-INTELLIGENCE.md`.

## Scheduled Reports, CFO and administrator

- **Reports the ERP emails by itself**, as an Excel file, every day, week or month at a chosen hour (Riyadh time) to a list
  of ERP users. Ten reports: Branch Scorecard, sales by branch, voids, refunds and free orders, profit and loss, branch results,
  write-offs and returns, branch waste, payments of the week, attendance and branch checklists. Each of their pages has a **Schedule by
  email** button that opens a new schedule for that report.
- **A report never reaches somebody who may not open it.** Who may get a report is read from the server's own list of who may
  open its page, when the schedule is saved and again just before every email. The Excel file is built as the person who gets
  it, by the same function as the page. Each person gets a separate email. No report holds a customer's number, and nothing can
  be scheduled or sent while the administrator views the ERP as another user.
- **The administrator sets it up once:** the shared mailbox (from Email) the reports are sent from, and an address for
  anybody without a mailbox of their own in Email. Both changes are in the audit log.
- **Sent** lists the newest 200 scheduled emails with their time, person and result, and the reason when it did not go. A failed email is tried
  twice more, 15 minutes apart, then the administrator and whoever made the schedule are told. A sales report waits up to
  6 hours for the last day of sales. A pause does not send later what was due in between.
- **Send it to me now** sends the same email to the person who pressed it only; it is in the audit log, not in Sent.
- **Somebody already on a schedule stays on it** when it is edited and its report stays the same, even while they have no address: the email skips them and
  Sent says why, until somebody takes them off.
- Runs in the existing every-minute job (`/api/cron/minute`), a few emails at a time; two servers at the same minute send one
  email each. Tables: `report_schedules`, `report_people`, `report_addresses`, `report_sends`. Code: `src/reportmail.js`
  (schedules and sending), `src/reportsheets.js` (the reports as sheets).
## Fix First, CFO and administrator

- **One ranked list at the top of the home page**, and at the top of My Day in the phone app: what needs action today, with
  how many, how much money, who or which branch it is about, and since when. Each line opens the screen where the work is
  done, and goes away by itself when it is done there; yesterday's missed checklists stay until the next day, and a till
  closing nobody reviewed is listed for 14 days. The first five show; the rest open with a press.
- **The order is always the same.** *Act now*: tills and licences that need action, branch orders the warehouse has
  not accepted in time (a past day, or today once the ordering time is over), recurring payments and supplier bills past their
  due date, branch cash not collected for more than 3 days, till closings of the last 14 days whose cash is SAR 100 or more
  short or over and that nobody has reviewed, complaints past their deadline, expired documents, and late requests to the reader. *Waiting for you*: payments, purchase orders, quote prices and payment changes the reader has to approve (a payment already past its due date moves up to
  *Act now*), handbook pages to publish, closings that changed after collection, high sales alerts, and yesterday's missed checklists and the problems
  they found that have no maintenance job. *Coming up*: documents
  that expire within 7 days and have no GR task yet, other tills and licences to look at, and supplier bills and recurring payments due
  within 7 days.
- **Nothing is counted twice**: a payment that waits for the reader's approval is not also in the supplier bills.
- **Each role sees its own.** Documents, complaints, handbook pages and payments above the limit are the administrator's;
  payment requests, purchase orders, quote prices and changes to recurring payments are the CFO's (purchase orders also the administrator's). A branch that uses far more stock than its sales explain is in the
  sales alerts already, so it has no line of its own. An application the administrator has hidden takes its lines with it.
- **It keeps nothing of its own**: every line is counted from the ERP's own screens at that moment. If one of them cannot be
  read, the list names it and still shows the others. A new feature joins with one entry in `SOURCES` in `src/fixfirst.js`.

## Tills & Licences, CFO and administrator

- **A daily look at the ERP's own tills**, so that what needs attention is seen before it stops a branch. Everything on it
  is the ERP's own data: the tills of Branch POS, the e-invoices they send to ZATCA, and a licence list the administrator
  types. Nothing is read from another system for it.
- **To look at** lists what is wrong now, urgent first: a branch where every till that sold in the last 30 days has not
  reached the ERP for 2 days, a single such till that has not for 3 days, e-invoices ZATCA rejected or that failed after
  every retry, e-invoices still not reported 24 hours after the sale (ZATCA's limit), e-invoices a till signed that never
  arrived or that do not follow on from the one before, sales of a linked till with no e-invoice, and a till's ZATCA
  certificate or a licence ending within 30 days (urgent at 7). A line goes away by itself once it is no longer true. Training tills, tills with no iPad linked and tills
  that have not sold lately are never listed.
- **Told once.** The administrator and the CFO get one notification for each new line, and again when a warning becomes
  urgent. The check runs every hour and after every change to the licence list.
- **Tills** by branch: last time the till reached the ERP, last real sale, its link to ZATCA, and its
  state (in use, quiet, not in use, no iPad linked, training). Tills are added, linked and switched off in Branch POS.
- **E-invoices** per branch for the last seven days (reported, reported with warnings, waiting, waiting over 24 hours,
  refused, not sent: the same words as Branch POS), and the list of invoices that need somebody with ZATCA's own message. Sending or issuing one again is done in
  Branch POS, on the ZATCA tab.
- **Licences and subscriptions are typed by the administrator**: name, last day and a note on what stops when it ends. A
  licence taken off the list stays in the database. Every change is in the audit log.
- Tables: `sys_licences`, `sys_watch_issues`. Other screens can read the open lines with `openIssues()` in
  `src/tillwatch.js`.

## Branch POS (test system), administrator, CFO and accountants

A POS for the branch iPads, built step by step as a test system. LazyWait stays the branches' POS; nothing here touches it
or real sales. Stage 1 is the server side and the office screen; the iPad selling screens come in the phone app next.

- **Tills.** The administrator or the CFO adds a till (one iPad) for a branch with its till letter, and gets a one-time
  linking code (8 characters, works once, 24 hours). On the iPad, the branch login types the code once and the iPad gets its
  own key, sent with every request; only its hash is kept. A new code links a replacement iPad (the old one stops working);
  switching a till off unlinks its iPad at once. A till can be a **training till**: its sales are kept apart and never counted.
- **Selling offline.** The iPad keeps its shifts and orders and sends them in batches. Each has the id the iPad gave it, so
  a batch sent twice is stored once, and a receipt number (till letter + number) is never used twice. Every order is checked:
  lines add up, VAT is 15/115 of the VAT-inclusive total, payments (cash, card, other, split) add up to the total. A wrong
  order is refused on its own and the rest of the batch is kept. A discount is checked the way the till checks it: never more
  than its rule gives on the order, the minimum spend reached, valid on the sale's day and open to the branch. An order can
  only move from Paid to Voided or Refunded, with a reason, and only on the sale's business day (04:00 to 04:00) as the till
  recorded it; an older sale is undone by the office. Sales are never deleted.
- **Cashiers.** The administrator or the CFO adds each cashier of a branch; the server makes a 4-digit PIN (never a weak
  one like 1234 or 5555, and never the same as another active cashier of that branch) and shows it once. On the iPad the
  cashier taps their name and types the PIN; the iPad checks it itself, so it works offline. Every order, void and shift
  names its cashier, who must be a cashier of the till's branch. A new PIN replaces a lost one; switching a cashier off
  takes them off the iPads, and switching them back on gives a new PIN.
- **Shifts** belong to the cashier, not the iPad: one shift covers every till the cashier uses in the branch, and is closed
  with a blind count. The office screen shows the cash expected (opening cash + cash on paid orders) against the count.
- **Menu.** While LazyWait is the branches' POS, the tills sell from the menu and prices read from LazyWait every night.
- **ZATCA e-invoices** (`src/poszatca.js`, checked against ZATCA's rules as published in December 2026). Each iPad is its
  own invoicing unit: it makes its own key, signs a simplified tax invoice for every sale and a credit note for every void
  or refund while offline, and prints the QR and the seller's address on the receipt. The server reports each one within
  the 24 hours ZATCA allows.
  - **Company tax details** are written in Arabic, as ZATCA asks (another language may be added). An item with no Arabic
    name is listed on the tab, and is written as the Arabic word for item with its English name until it has one.
  - **One unbroken chain.** A till's counter never restarts: linking it again, or replacing its iPad, goes on from its last
    invoice in the ERP. Every invoice is checked on arrival (its hash, and that it follows the one before), and the tab
    lists invoices that were signed and never arrived.
  - **Never changed, never deleted.** The database refuses any change to an issued invoice. When ZATCA refuses one, the
    office corrects the cause and presses **Issue again**: the till makes a new invoice with a new number for the same sale,
    and the refused one is kept beside it. **Send again** is only for an invoice that could not be sent.
  - **When a company buys at a till** (`src/tilltax.js`). ZATCA wants a full tax invoice when the buyer is a company, or is
    registered for VAT, from SAR 1,000 before VAT; a person always gets the till's simplified one. On such a sale the till
    asks who is buying, and the cashier can also press **Tax invoice for a company** on a smaller one. The company's VAT
    number finds its details when we know them; else they are typed once and checked. The iPad then signs nothing itself:
    the ERP makes the full tax invoice in the chain of the invoices to companies, ZATCA accepts it, usually
    within seconds, and the cashier prints it at the till. The receipt says that it is not the tax invoice. With no signal the sale goes on, and the
    invoice is made once the signal is back. A void or refund makes the credit note the same way.
  - **Correcting it.** When ZATCA refuses one, or details are missing, the cashier (under Sales) or the office (the list
    **Tax invoices to companies from the tills** on this tab, website and phone) corrects the company's details and it goes
    again with the same number. A credit note ZATCA refused is sent again from the office (**Send again**). Those refused, or
    waiting over an hour, have their own line in **Fix First**, also when the link is gone or another environment was chosen.
    The real environment cannot be left while a real sale to a company has no finished invoice or credit note, and the VAT
    number cannot be changed while one can still be finished with the present link. The receipt's window in Branch POS shows where each one is. It needs the invoices to
    companies to be linked to ZATCA on this tab; the office downloads each as XML there.
  - **Archive.** The signed XML of any period, for every branch (with all invoices to companies) or one (with its own till sales to companies), as ZIP files under
    ZATCA's file names.
  - **Certificates.** Each till's certificate end is shown, on the tab and on the iPad; it is linked again from 60 days before.
    The iPad warns when its clock is wrong.
  - **Sandbox and simulation only, for now.** The real ZATCA system can be chosen only when the server has `ZATCA_LIVE=1`,
    and choosing it asks first. Practice sales are never sent.
- **Screen:** Branch POS, with Sales (totals by payment method, VAT, voids; each receipt's lines and payments), Reports,
  Shifts, Tills, Cashiers, Add-ons, Discounts and ZATCA. English and Arabic.

## Spicy Meal App (administrator only)

The admin console of the customer ordering app (repository `mohammedali-770/SMA`, `app.spicymeal.com.sa`), rebuilt inside
the ERP as its own application on the launcher. Owner decision 20 Dec 2026: a full copy of every screen and every edit,
built in steps.

- **Step 1, view:** App Overview (a Riyadh day's orders, sales, cancelled, the orders open right now,
  by branch, type, payment and hour), App Orders (search and filters, 50 a page, each order with its items, payment,
  discounts and POS state), App Menu (categories, items, sizes, prices), App Branches, App Sales Report (up to 92 days,
  totals with VAT and discounts, by branch, type, payment and day, printable), App Promo Codes, Comped Customers and
  App Banners. English and Arabic.
- **How it reads:** the ERP server calls the app's Supabase database over its REST interface with the app's service key,
  from the server only (`src/smaclient.js`, `src/sma.js`), reading only. It needs `SMA_SUPABASE_URL` and
  `SMA_SERVICE_ROLE_KEY` in the server's environment; until then each screen says the app is not connected.
- **Step 2, edits through the app's own rules:** move an order to its next status or cancel it (the app refunds a paid
  card order by itself), resend an order to the POS or mark it handled by hand, pause or resume delivery at a branch,
  and add, stop or restore a comped customer. Each edit
  calls the app's own function as a dedicated app administrator account "ERP" (password and authenticator code held by
  the server, `src/smaadmin.js`), so every app rule and its own change log run unchanged; the ERP audit log records
  which person made it (`src/smaedit.js`, action `sma.*`). Needs `SMA_ERP_EMAIL`, `SMA_ERP_PASSWORD` and
  `SMA_ERP_TOTP_SECRET`; without them the screens stay view only and say so.
- **24 Dec 2026, simplified rebuild:** the owner went through every console feature and chose to keep, change or drop
  each one; the agreed list is the plan for the remaining steps. Dropped: menu CSV import and export, branch bulk import,
  receipt printing, SMS settings, brand colours, the console's browser bell, the daily digest page, and closing an item
  or size at one branch for a while (LazyWait will provide that). Health, alerts and order checks become one App health
  screen.
- **Step 3, the menu:** App Menu edits the menu itself as the ERP account (`src/smamenu.js`): add, change, hide and
  delete categories, items and sizes; prices, calories, descriptions and whether an item earns points; add-on groups
  (least and most to choose) with their add-ons and prices, and which groups each item offers; the order customers see
  (the app's own ordering actions save the whole list at once); and pictures, made small in the browser, stored in the
  app's `product-images` storage under a new name, with the old file removed only when no item or banner uses it.
  "Shown" and "earns points" are only changed when the form sends them, so correcting a price never turns either back
  on. Every change is in the ERP change log with the person (`sma.category_*`, `sma.item_*`, `sma.size_*`,
  `sma.addon_*`); a price change records the old price. The app's own rules still decide (admin only, prices not below
  zero, an item in an open checkout cannot be deleted). The phone app's Menu tab shows the same menu (with sizes and
  add-on groups) to read; changes are made on the website.
- **Step 6, App health:** one screen (`#/sma-health`, `src/smahealth.js`) built from the app's own checks: the overall
  state, **Needs attention** (the app's `operations_health_summary` attention list), **Parts of the app** and
  **Scheduled jobs** (their state, last run and last success), **Order problems** (the app's open order-integrity
  incidents, with a link to the order; **I'm on it** acknowledges one through `order_integrity_acknowledge_incident`,
  logged as `sma.incident_ack`) and **Open alerts** (`operations_alerts_list`). A part the app cannot give is shown as
  missing instead of hiding the rest. The phone app shows the same read-only.
- **Step 6b, account deletions and alert emails (App health):** **Account deletions waiting for a decision** lists the
  app's deletion requests held for review (`account_deletion_requests` in `manual_review`; only the date and the reason
  are sent to the browser). **Try again** or **Close without deleting** (a reason is required) go through
  `resolve_account_deletion_request`, logged as `sma.deletion_retry` / `sma.deletion_fail`. **Alert emails** switches
  the app's alert emails on or off and sets which alerts, the language, reminder times and recovery emails, through
  `operations_alert_settings_update` (logged as `sma.alert_email`). The app sends them to every app administrator.
- **Step 7a, App settings:** `#/sma-settings` (`src/smasettings.js`). **How customers pay**: card and cash on or off,
  the one chosen first, and the card-outage flag, through the app's `set_payment_settings`; card can be switched on only
  when the app's Moyasar connection is switched on in live or test mode, and turning card on or off asks first.
  **Support contacts** (phone, WhatsApp as +9665..., email, hours and a note in both languages, each shown only when
  ticked), **order limits** (open orders and orders per hour, 1 to 100) and **VAT** (a change must be confirmed) are
  saved to the app's settings row. Each save is logged (`sma.payments`, `sma.settings`) with before and after. Brand
  colours and the admin browser bell are left out. The phone app shows the same read-only.
- **Step 7b, card payment connection:** `#/sma-payment` (`src/smapayment.js`). The app's Moyasar connection: on or
  off, test or live, the payment page time limit (5 to 60 minutes), the test and live publishable keys, and the secret
  keys and webhook tokens. Secrets are write-only: the ERP shows only whether each one is set, sends a new one only
  when typed, and never logs it. Saved through the app's `upsert_integration_settings`; going live, and changing the
  connection while customers pay by card, must be confirmed. **Test the connection** runs the app's
  `payment-test-config` check (no payment is made). Logged as `sma.payment_connection` and `sma.payment_test`.
- **Step 7c, messages:** `#/sma-messages` (`src/smamessaging.js`). The app's WhatsApp connection (Meta Cloud API,
  sign-in codes, templates, the sign-in switch) and its email server (SMTP), each with a test send through the app's
  `whatsapp-test-config` / `email-test-config` functions. Tokens and the mail password are write-only (only "set or
  not" is shown). Switching WhatsApp, WhatsApp sign-in or email on or off needs a confirm. Saved through the app's
  `upsert_integration_settings`, keeping public settings the ERP does not edit; logged `sma.whatsapp_settings`,
  `sma.email_settings`, `sma.whatsapp_test`, `sma.email_test` (no secrets). SMS is left out (Mohammed, 24 Dec).
- **Step 7d, legal pages:** `#/sma-legal` and `#/sma-legal/:id` (`src/smalegal.js`). The app's `legal_documents`:
  English and Arabic title and text (both required), version, effective date, shown in the app, customers must accept.
  Saved as the ERP account (PATCH of changed fields only, with a check that nobody saved in between). Every save is
  confirmed, and hiding a shown page is confirmed again. The app keeps no earlier text, so the ERP log
  (`sma.legal_save`) keeps the page as it was before each save; **Earlier versions** puts it back in the form.
- **Step 5, staff:** App Staff (`#/sma-staff`, `src/smastaff.js`). **Administrators and accountants** (the app's
  `admin_list_staff`, with whether each one's authenticator is confirmed): **Change role** (admin, accountant or back to
  customer, with a reason, through the app's `admin_set_user_role`, which keeps the last administrator) and **Confirm
  authenticator** (the app's `admin_pin_staff_factor`: a new admin or accountant has no authority until another
  administrator confirms it; the ERP account can be that administrator). **Give someone an office role** finds an
  existing app account (`admin_search_role_candidates`). **Branch accounts** are created (a branch
  account is tied to one branch), given a new password, or deleted through the app's own `staff-accounts` server
  function. **Role changes** shows the app's last 50. The ERP account's own role cannot be changed from the ERP, and no
  password is written to the ERP change log (`sma.staff_*`). The phone app shows the lists read-only.
- **Step 4b, delivery-close requests and reference sheets** (`src/smadesk.js`). App Branches lists the branches'
  **Requests to close delivery** (sent from the app's console) with who asked, the reason and when the request runs
  out. **Close delivery** accepts it, for the time asked or another (30 minutes to 24 hours), and **Decline** needs a
  reason; both go through the app's `resolve_branch_delivery_request`, so the pause is applied as the call centre would
  apply it. An expired request is refused with a message. The last 20 answered requests are under **Answered recently**.
  Each branch's page has its **Reference sheet** (what its cashiers look up: notes, links, phone numbers and
  passwords): add, edit, move and delete through the app's `admin_upsert_branch_reference` and
  `admin_delete_branch_reference`. Passwords stay in the app's Vault: the ERP never lists them; **Show** calls the app's
  `branch_reference_reveal` (which the app records) and hides it again after 30 seconds; editing a password means typing
  it again. The ERP change log records every change and every Show, never a password (`sma.delivery_request_*`,
  `sma.reference_*`).
- **Step 4a, branches:** a branch's own page (`#/sma-branches/<id>`, `src/smabranch.js`), opened from App Branches.
  **Details** (names, addresses, phone, email, delivery fee, minimum order, delivery minutes, latitude and longitude,
  shown, pickup, delivery; only what changed is written and logged, and a switch only when it was moved on the page, so
  a page left open does not reopen a branch its hours closed), **Opening hours** for the seven days (the app's
  `admin_upsert_branch_working_hours`; a closing time before the opening time runs past midnight; the app opens and
  closes the branch by itself at these times, and a branch closed by a person stays closed), and the **Delivery zone**
  (its size and last change, with a link to the delivery map). A branch with no orders can be deleted. Every change is
  in the change log (`sma.branch_*`, `sma.zone_*`).
- **29 Dec 2026, the seven gaps against the app's own console:**
  - **Order page:** the add-ons chosen for each item with their prices; the full delivery address (label, description,
    national short address, link to the map); and the latest card payment (state, card, payment number, why it
    failed). **Check with Moyasar** runs the app's own `payment-test-config` check for that order
    (`POST /api/sma/orders/:id/payment-check`): if Moyasar says it was paid, the app confirms the order. Shown only for
    an unpaid Moyasar order; it never charges or refunds. Logged as `sma.payment_check`.
  - **New-order sound:** a sound and a strip at the top when a new app order arrives while any Spicy Meal App screen is
    open, also when the tab is in the background (checked every 20 seconds). Switched on or off per browser in App
    Orders. Browsers play the sound only after the person has clicked somewhere on the site.
  - **App Delivery Map** (`#/sma-map`, `public/smamap.js`): every branch's delivery areas on one map. Each tap adds a
    pin, closing the shape gives an area, and the area is given to a branch; pins are dragged, added or deleted;
    **Undo**; areas of one branch that overlap are joined into one (`public/vendor/polygon-clipping`); a search box goes
    to any place Google Maps knows; **Try a customer** shows which branch gets the order (the nearest open one that covers the place); and the
    residential streets with no delivery are coloured and listed by neighbourhood. Only branches that changed are saved
    (`set_branch_delivery_zone`, `clear_branch_delivery_zone`), and a zone somebody else changed meanwhile is refused.
    It replaces the GeoJSON upload and the typed list of area names. The map and the place search
    are Google Maps (the Maps JavaScript API and Places API (New)), as in the app's own console. The browser key is the server
    setting `GOOGLE_MAPS_KEY`; without it, or when Google refuses it, the page says so and draws nothing. The site's security
    policy allows no other outside address. The street data for the coverage is `public/sma-streets.json` (OpenStreetMap and
    Overture Maps, ODbL).
    Areas are drawn on the website; the phone app's link opens its Branches tab.
  - **First-order gift:** a promo code marked so is applied by the app itself for a customer who has never ordered, once
    per phone number. One can be on at a time, and it cannot make an order free.
- **Step 3c, loyalty:** App Loyalty (`#/sma-loyalty`, `src/smaloyalty.js`) shows the programme's totals (the app's
  `admin_loyalty_stats`) and changes its rules in the app's settings row: on or off, points per riyal, value of a point,
  points needed, pickup orders only, and points expiry (month, day 1 to 28, every 1, 2, 3, 4, 6 or 12 months; turning
  expiry on must be confirmed, because every balance goes to zero on the reset date). Double points campaigns (the
  app's `loyalty_multipliers`, ×1 to ×10, for the whole menu, a category or an item, one branch or all, with dates) are
  added, changed, switched on or off and deleted. Customers are listed by balance or found by name or phone; **History**
  shows the last 100 entries with order numbers, and **Correct points** calls the app's `adjust_loyalty_points` (at most
  1000 either way, with a reason; a balance never goes below zero). Every change is in the change log
  (`sma.loyalty_*`). The phone app shows the rules and campaigns, read-only.
- **Step 3b, offer notifications:** App Notifications (`#/sma-push`, `src/smapush.js`) shows how many phones have the
  app and how many have offers switched on (the app's `customer_push_device_counts`), the last 20 sends, and sends an
  offer in English and Arabic through the app's own `push-dispatch` function (so only phones with offers on get it,
  never a customer who is deleting their account). Before sending, the number of phones is read again and shown with
  both texts; the server refuses if that number has grown since. **Send a test notification** uses the app's test
  action, which goes to phones signed in to the customer app with the app's ERP account (usually none). Every send is in
  the change log with its text. The phone app shows the numbers and the sends, read-only.
- **Step 3a, banners and promo codes:** App Banners (`src/smamarketing.js`) adds a banner with a picture (stored in
  the app's `banner-images` storage, made small in the browser), titles in English and Arabic, the dates it shows
  (Riyadh time), and what a tap opens (nothing or an item; a banner set to a category keeps it); edits, moves up and
  down, switches on and off, replaces the picture and deletes (its file is removed when no banner uses it). App Promo
  Codes adds and edits codes (percentage or fixed amount, minimum order, most off, times it can be used, dates; the same
  rules as the app's console) and switches them off; a code already used cannot be renamed (the app refuses), and codes
  are never deleted from the ERP. Each list shows what a code does now (live, not started, ended, used up). Every change
  is in the change log.
- **Step 2, orders and reports:** App Overview, App Orders and an open order refresh by themselves every 20 seconds
  when an app order is placed or changes (`GET /api/sma/live` reads the newest `orders.updated_at`; nothing is
  reloaded while a dialog is open or a field is being typed in). For the administrator with the ERP account set, App
  Overview and App Orders show **Card payments that need attention** when there is any (`GET
  /api/sma/payments-attention`, the app's read-only `list_payments_needing_attention`): failed refunds, payments made
  twice or for a different amount, paid payments whose order was not confirmed, and refunds still retrying, each with
  what to check in Moyasar first. Nothing is refunded from the ERP. App Sales Report adds **Best-selling items**: the
  top 20 by quantity over the chosen days, from the items of orders that were not cancelled; the phone app's report
  shows them too.
- **Step 3b, the POS link (LazyWait):** App POS Link (`#/sma-pos`, `src/smapos.js`) shows and changes how app
  orders reach the tills: the link on or off, the POS address, client ID, API token and webhook secret (a key left
  empty keeps the one set; the screen only learns whether a key is set, and the change log names a changed key, never
  its value; the other settings in the app's row are kept); **Get the POS menu** (the app's `lazywait-catalog` server
  function, which changes no menu); **Copy into the app menu** (the app's `import_lazywait_catalog`: names, prices,
  categories and order from the POS, new rows added, rows the POS no longer has hidden, pictures kept); and matching
  each app branch, category, item, add-on group and add-on to its POS record, with a suggestion by name (the same
  name rules as the app's console) and, for an item, the POS price it is sold at. A match is only to a record in the
  POS menu fetched last. "Ready to send orders" checks the keys, a matched shown branch and every shown item matched
  (the app's sender refuses an order with an unmatched branch or item). Logged as `sma.pos_settings`, `sma.pos_pull`,
  `sma.pos_import`, `sma.pos_match`, `sma.pos_unmatch`. The phone app's "POS link" tab shows the same, to read.
- **Next steps:** live orders refresh and payment alerts; best sellers; banners,
  promo codes, push and loyalty; branches; staff accounts; App health; settings, card payments, WhatsApp and email,
  legal pages.

## AI (Claude)

- **Daily Brief** (administrator and CFO). Every morning, after the hour set in AI Settings (07:00 Riyadh by
  default), Claude writes a short brief of yesterday's business day in English and Arabic: the headline, what went
  well, what needs attention and suggested next steps. It reads only figures the ERP already holds: Sales
  Intelligence sales (the day against the same day last week, the last 7 days, the month so far, per branch), that
  day's sales alerts, purchase orders and payment requests waiting for approval, open maintenance jobs and stock
  lots that expired or expire within 3 days. No customer or cashier names are sent. Administrator and CFO get a
  notification when it is ready; the administrator can press **Write it now** to write or rewrite a day. A failed
  day is tried again up to 3 times.
- **AI Settings** (administrator only). Switch AI on or off (it starts off), pick the model (Claude Opus 5.5 by
  default), set the monthly spend cap (USD 50 by default) and the brief's hour. Shows whether the server key is
  set, this month's spend against the cap, spend by feature and the last calls. When the cap is reached no more
  calls are made until the next month (Riyadh time) and administrators are told once.
- **Reading receipts** (accounts). In Petty Cash, **Record spending** has **Fill from a receipt photo (AI)**: Claude
  reads the photo or PDF and fills the amount, VAT, date, receipt number, the shop's VAT number, what was bought and
  the expense category; the photo is added to the record when it is saved. On a supplier invoice (Invoices → a
  receipt), **Read the supplier invoice (AI)** fills the invoice number and each unit price before VAT, and lists
  quantities that differ, items not on the invoice, invoice lines not received and a different total. Nothing is
  saved until the accountant saves.
- **Reading the branches' supplier invoice photos** (branches; switch "Read the branches' supplier invoice photos"
  on the AI screen). On Invoice Photos, as soon as the branch manager takes the photo, Claude reads the header and the
  totals box and prefills the **Invoice number** and the **Total** (VAT included); the manager checks them against the
  paper and saves. Doubts are listed under the form: an uncertain digit, a date that is not the chosen day, a supplier
  or a branch name on the paper that is not the one chosen. Only the photo is sent; reading uses the `branch_invoices`
  feature in the usage log and the monthly cap. If AI is off or the reading fails, the form simply stays empty to type.
  ASSUMPTION: the fields stay editable and nothing is saved until the manager presses Save.
- **Email helper** (everyone with a mailbox). **Summarise (AI)** on an email gives a short summary, what the sender
  asks for and whether it is urgent, in the reader's language. **Write with AI** on a reply or a new email drafts the
  text from a short instruction, in the email's language or the one chosen; unknown facts are left as [to fill].
  Nothing is sent by AI. The email is passed to Claude as data, never as instructions.
- **Ask the ERP** (administrator and CFO). A chat page: ask about sales (total, per branch, per day), best and worst
  selling items, what is waiting for approval, sales alerts and what is owed to suppliers. Claude answers only from
  what the ERP's read-only tools return and cannot change anything. The conversation stays in the browser tab.
- Each AI feature can be switched off on its own in AI Settings.
- Calls go only from the server with `ANTHROPIC_API_KEY` (`src/ai.js`); every call is logged with its tokens and
  cost (`ai_usage`). Settings changes are in the change log.
- **On the phone app.** The Daily Brief, Ask the ERP and AI Settings are native screens in the phone app too, for the
  same people as on the website.

## Reports

- **Dashboard** (administrator and CFO). The month so far against the same days last month: issued to branches,
  bought, written off, branch waste, maintenance, stock value, what is owed, budgets and what is waiting for
  someone.
- **Branch Scorecard.** Every branch starts at 100 and loses points for waste, deliveries with differences, not
  counting stock, and (up to 15) stock used more than 10% above what its sales explain. Best first, with Excel export. Rejected orders do not lower a branch's score; they are listed under the
  warehouse or factory that rejected them, with the person's name.
  Once a checklist has been written, a branch also loses up to 15 points for the checklists it did not finish.
- **Branch Checklists** (`#/checklists`; website and phone app). The ERP's own daily checklists for the branches:
  opening, closing, cleaning, food safety or any other.
  - **The administrator writes the lists** (website): name in English and Arabic, kind, the days of the week, all
    branches or chosen ones, and the lines. A line is a tick or a measured number with a lowest and highest value
    allowed, and may need a photo. A list is due from the day it is written; a line taken off a list stays on the days
    already filled; a list is switched off, never deleted. **A change counts from the day it is made**: a branch or a
    weekday added today was not missed on earlier days, and a branch, a weekday or a whole list taken off today keeps
    its earlier days in the results and in the score (table `chk_template_periods`). **A finished checklist is never
    rewritten**: changing a line that was already answered makes a new line and keeps the old one, with its question
    and its allowed range, on the days it was answered.
  - **The branch fills today's lists** (branch account, website or phone): OK, Problem or Not applicable on each
    line, or the measured value, which the server judges against the range. A problem takes a note and can open a
    maintenance request in one step (one request per line). Up to 3 photos on a line. "Finish checklist" needs every
    line answered and every needed photo, and a finished list cannot be changed. The day ends at 4:00 in the morning,
    Riyadh time.
  - **The office reads the results** (administrator, CFO, accounts): finished, missed and problems for any period up
    to 92 days, by branch, the problems with their notes, photos and maintenance request numbers, and each day's
    lists, with Excel export. Today's lists are counted only once finished.
  - Nothing here reads LazyWait. No reminders are sent yet.

## Staff Handbook

- **The company's own rules and ways of working**, in English and Arabic, for everybody who signs in, on the website and in the
  phone app: nine topics, a search in both languages, and a mark on pages that are new or changed in the last 14 days.
- **Managers write, the administrator publishes.** The CFO, HR manager, warehouse and factory managers, maintenance supervisor,
  marketing and government relations officer write pages and changes. The administrator publishes them or sends them back
  with what should change. Staff keep reading the published text until the new one is published.
- **Every published text is kept** with who wrote it, who published it and what changed. A manager can start a change from an
  earlier text. The administrator can take a page out of the handbook and put it back.
- **Ask the handbook.** Claude answers a question from the published pages only and names the pages it came from; when they do
  not answer it, it says so. Each person can ask 30 questions a day. It has its own switch in AI Settings, and its cost counts
  in the monthly cap. **Ask the ERP** reads the same pages.
- The handbook starts empty: its text is written by the company.

## Staff Scheduling (administrator and HR)

The administrator keeps the staff list (add, change, mark as left, import). HR reads the list, keeps the scheduling
facts, workplaces and rules, and makes and changes the schedules. No other login sees the staff screens, the data or
the staff entries in the change log. No pay information is stored.

- **Staff list.** Number, name, job, department and workplace, with search, filters, Excel and print.
- **Import from a file.** A preview shows new people, changes and rows that cannot be imported, before anything
  is saved. An import never removes anyone.
- **Leavers are kept.** "Mark as left" records the last day and the reason, and switches off the person's employee login. There is
  no delete. When the CFO approves (or HR pays) a final settlement, the person is marked as left on its last day by itself, once
  that day has come; someone the administrator already marked as left keeps that date, and the settlement list shows both.
- **History.** Every change to a person, with who made it and when.
- **Scheduling facts.** For each person: shifts allowed, day off, days they cannot work, branches they prefer
  and can cover, their place in the cover order (who fills a gap first) and any branch day or evening shift they
  never work. Anything not filled in stays "not recorded".
- **Workplaces and rules.** Shift times, opening hours and people needed per branch, plus the company's rules
  for days off, rest between shifts and fair sharing.
- **Facts check.** Points out what does not fit together. It never changes anything.
- **Schedules.** Loaded from your own plan file exactly as it is, and viewed by person, by branch or one person
  at a time. Each change raises the version and is logged with the reason.
- **Print.** In English or Arabic: one page per person, one page per branch, or everyone week by week.
- **Schedule builder.** Makes a draft for the next period for cashiers and support services, or for the call
  center, from the last schedule, the facts and the rules. Nothing is guessed: what it cannot decide is left
  open and listed. People on approved leave get no shifts on those days, and the report lists them. A draft is not in use until someone presses "Start using it".
- **Call center day shifts.** Shared fairly, or strictly: never the same weekday twice in a period and never two
  in a row.

## HR

What each person sees is decided by the server. Pay is shown only to HR, accounts, the CFO and the person themself;
every time someone opens a person's pay it is recorded. Nothing is deleted.

- **Employee files.** Personal details, ID or Iqama, contract, direct manager, usual working hours, bank IBAN and
  GOSI number, on top of the staff list. Pay is kept as a history (each change has a start date and a reason).
  Documents (Iqama, passport, contract, health card and others) with expiry dates and alerts at 60, 30 and 7 days. A document is a
  PDF or a picture of at most 3 MB; the website shrinks photos before sending them (the hosted site refuses larger requests).
- **Logins for employees.** HR gives a person their own self-service login, or links a manager's existing login
  to their file.
- **Workplace pins.** HR pins each branch and workplace on the Workplaces page: standing there ("Use where I am"), by
  typing the coordinates, or by pasting a Google Maps link. Many places at once: download the Excel form, fill in the
  Google Maps link (or latitude and longitude) of each place and upload it; the places appear as proposals with a map
  link and the distance from the saved pin, and HR saves each one after checking it. Nothing is saved by itself.
- **Clock in and out.** On the person's own phone, within about 100 m of their workplace's pin, with a live
  selfie. A new phone waits for HR to approve it. The time is always the
  real time from the server; changing the phone's clock has no effect. Clocking works offline and is sent when the
  phone is back on line (marked "sent late"): the phone measures how long the punch waited, and the server takes that
  off its own time. If that cannot be measured (phone restarted, or the web page closed), the punch is not saved and the
  person asks for a fix. Drivers may clock out at any site.
- **Reference photo.** HR keeps one face photo in each employee file (JPEG or PNG, up to 1.5 MB; Add, Replace,
  Remove on the file page, written in the file's history). It is shown above the clock-in selfies in the punches list,
  so the manager can check the right person clocked in. Only the people who may see the selfies see it: HR, the
  person's direct manager and the person. Admin, CFO and Accounts do not. The phone app shows it too, in the employee
  file (HR adds, replaces or removes it there) and beside the selfies in the punches list.
- **Attendance.** Each day is judged against the person's shift in the schedules (or their usual hours) with a
  grace period: on time, late, left early, extra time, absent, missing punch, on leave, holiday, day off. A live
  board shows who is in today. Two shifts in one day are judged together, as one long day. Missed punches are fixed by a request.
- **Leave.** Saudi Labor Law defaults (annual 21 days, 30 after 5 years; sick leave 30 days full, 60 at 75%, then
  unpaid; maternity, paternity, marriage, bereavement, Hajj, exam, unpaid). HR can change them. Balances build
  up daily. Public holidays are kept by HR. HR Settings say how many unused annual days a person carries into the
  next service year. Days above that stay due: the person can't ask for them, HR can grant them, and the final settlement pays them.
- **Shift swaps.** A person on a schedule in use asks a colleague with the same job on that schedule to exchange a
  coming day (tomorrow up to 30 days ahead): a shift for a shift, or a shift for a day off, and if they want a second
  day given in return. The colleague agrees or refuses. Then a manager approves: the direct manager of either person,
  HR or the administrator, never one of the two. Only on approval the schedule changes, and each change is written in
  the schedule's change log with the swap's number. Refused when both have the same on the day, when another swap is
  already waiting for that person and day, when it would put someone to work on approved leave, and at approval when
  the schedule changed since the request. Each step tells the people concerned through the bell. Page: Me, Shift Swaps
  (website and phone app).
  A swap is over on the earlier of its two days, whether that is the day asked for or the day given in return: from then
  on nobody can answer or approve it, it reads "Swap expired", and it no longer holds its other day.
- **Approvals.** Leave, attendance fixes, overtime and advances go to the direct manager, then HR (advances over
  a limit also to the CFO). Letters go straight to HR. When the manager has left or has no login, HR decides straight away.
  HR decides the requests it entered for others (staff without a phone); only a request for the HR person themself goes to the
  CFO, unless a second HR login exists. A medical report or other leave paper opens for HR, the CFO and the person; the direct
  manager sees only that one is attached.
- **Overtime.** Paid at 150% only when the manager approves it, with a monthly cap.
- **Payroll, made for one person.** The Payroll page shows the month's steps (make it, check it and send it, the CFO
  approves, pay it) and the next thing to do. One button closes the attendance and works out everyone: pro-rated pay,
  absence and unpaid leave, sick-leave tiers, a pay change in the middle of the month (each part at its own rate),
  approved overtime, one-off additions and deductions, GOSI and advance instalments. Bonuses and deductions can be
  pasted from Excel, all or none.
- **Lateness, chosen per person.** The payroll lists everyone who was late, with the days, minutes and what it would
  cost them, and HR chooses for each (or for everyone at once) whether it is taken from this month's pay. Until HR
  chooses, the starting choice in HR Settings applies (off by default). The choices are kept with the payroll and shown
  to accounts and the CFO; the checks list the late people not yet decided.
- **Pay from Excel.** HR downloads a form with everyone's pay, ID number, start date, bank and IBAN as saved, fills in
  what changed and uploads it. A check screen shows each row (will change, no change, has a problem) with old and new
  values before anything is saved. An empty cell never erases what is saved; a mistyped IBAN, a shared IBAN, a
  different name, a leaver or a pay change for an approved month are flagged. Changes are saved through the same rules as
  the file page, in one go; every form download is logged as a look at pay.
- **Bank file try-out.** Before the first real payroll, HR can make a test bank file with two or three people and SAR 1
  each, in exactly the real WPS layout, for the bank to check. It is not a payroll, is not in the books, is logged, and
  must not be uploaded to Mudad.
- **Payroll checks.** Before and after it is made, the system lists what a second person would catch: people with no
  pay, no IBAN or ID, a mistyped or shared IBAN, a bank account changed since the last payroll or after the approval,
  never clocked in, no schedule, on a schedule whose shifts have no times (those days are never counted absent; the Workplaces
  page points at such places too), a final settlement made (nothing is paid after its last day), no start date, deductions over
  half the pay, overtime over the limit. It also
  compares every person with last month and says why their pay moved. Pay below zero stops the payroll.
- **Payroll approval.** HR sends it straight to the CFO, who approves it; accounts are told, can look, and can send it
  back. Nothing is sent or approved on figures that changed after they were worked out. HR then downloads the bank file
  (WPS, a CSV; people without an IBAN can be left out, on record) and marks it paid. Payslips appear in each person's
  app. The run, the payment, advances and end-of-service provision are posted to the books automatically.
- **GOSI.** The percentages are in HR settings. Saudis first registered from 3 July 2024 (the GOSI registration date in
  the file) pay the newer scheme's higher share, which rises by half a percent every 1 July until 2028.
- **Advances.** Asked for in the app, paid back in monthly instalments, which can be paused.
- **Where HR money is paid from.** When a payroll is marked paid, an advance is paid out or a final settlement is paid,
  the person says which bank account paid it, or for cash which petty cash box it came from (rules chosen in the
  28 December audit). The books post to that account instead of the clearing account; cash paid from a box is a record of
  that box, so the box's balance and the books agree. Cashier custody given or returned goes through a box the same way.
  The choice is required once the company has a bank account (or a box); what was recorded before is unchanged.
- **Cashier custody.** The change money each cashier carries. HR records it when it is given (at signing) and when it
  is handed back (on leaving), from the person's file or the Cashier Custody page. The page shows who holds how much,
  current cashiers with nothing recorded, and people who left and still hold it. Accounts, the CFO and the administrator
  can read it; employees see their own. The final settlement warns when custody is still out, but does not deduct it. It
  is separate from sales cash. In the books it is cash held by staff (account 1112, Change money held by cashiers):
  giving it moves cash from the head office cash account there, and handing it back moves it back. A mistake is
  cancelled with a reason, never deleted.
- **End of service.** Accrued every month by the labor law rules (half a month a year for the first 5 years, a
  full month after; less on resignation), and a final settlement when someone leaves. Once a settlement is approved, no payroll
  pays the person after its last day, even if the staff list still shows them as active.
- **Letters.** Salary and employment letters in English or Arabic with a reference number.
- **Reviews and written warnings.** HR and a person's direct manager (nobody else, and never the person about
  themself) write performance reviews: a period that has ended, six lines scored 1 to 5 (attendance, quality, speed,
  teamwork, customer service, rules and hygiene), strengths, what to improve and goals. The score is the average, and
  the late, absent and leave days of the period are taken from the clock and kept with the review. The person does not
  see their reviews. A written warning (first, second or final; the page suggests the next one from the warnings of the
  last 12 months) is a letter in English or Arabic with a reference number (HRW-year-number). The person is told at
  once, reads it under My Requests and confirms reading it; the issuer is told. Only HR withdraws a warning, with a
  reason; it stays on file and no longer counts. Every opening of a review, a warning or the person's page by anyone
  but the person is recorded, and HR sees the list. Pages `#/hr/reviews`, `#/hr/reviews/:id`, `#/hr/warnings/:id` (and `#/me/warnings/:id` for the person);
  tables `hr_reviews`, `hr_warnings`, `hr_record_views`.
- **Staff awards.** The best branch and the best employee of a month (page `#/hr/awards`, HR chooses, the administrator
  reads; the last three finished months). The ERP puts the candidates in order: a branch by its Branch Scorecard score
  of that month (one stock count in the month is enough), an employee by 70 % their own attendance (100 minus 5 for a late day, 3 for leaving early, 20 for an
  absent day, 2 for a missing punch) and 30 % the score of their branch (the average of all branches when their workplace has none). With the same score, the better last review
  comes first, then more days worked; branches with the same score are in the order of the goods they received. People with fewer than 15 days at work or a written warning about that month are
  left out. Choosing somebody below the first score needs a reason, which only HR and the administrator read. Once
  chosen, everyone sees the newest award of each kind, the name and HR's words, on their first screen (`GET /api/awards`, no scores), and a winner with
  a login gets a notification. An award can be withdrawn with a reason; it stays in the list and leaves the first screens within about ten minutes. HR is reminded once a
  month. Table `hr_awards`; server `src/awards.js`.
- **Reports.** Headcount, payroll cost, attendance and leave.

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
- **Sales day tags.** The administrator and marketing can mark a calendar entry as a known kind of day: public
  holiday, Ramadan, school holiday, salary day, match or event, weather, offer or campaign, or other, for every
  branch or for one. A tagged entry is always all day and for everyone, can repeat (salary day every month) and
  can run up to 124 days. The HR public holidays count as tags without anyone entering them twice. The tag shows
  beside that day in Sales Intelligence (the table by day and the trend charts) and in the Offer check. The
  nightly sales alerts name the tag in their facts, and a sales, average-order or (for an offer) discount alert on
  a tagged day is one level less severe. Nothing is hidden: the alert still shows, with the reason.
- **WhatsApp.** Reminders and replies through WhatsApp are built but switched off. They start only after the
  owner connects a WhatsApp Business account, and each person must switch it on for themselves.

## Signatures (e-signatures), everyone who signs in

- **Upload and sign.** Anyone uploads a document (a PDF or a JPEG/PNG picture, at most 3 MB), gives it a title and
  a note, and places their signature on it. The pages of a PDF are drawn in the browser (pdf.js, kept in
  `public/vendor/pdfjs`); a picture is one page.
- **My signature.** Drawn once on the screen with a finger, a pen or the mouse (cropped to the strokes, kept as a
  PNG); after that one press places it. It can be drawn again or removed; the copies already placed on documents
  are separate and stay.
- **Placing.** The signature lands in the middle of the page on the screen; drag it where it belongs and pull the
  corner to resize (the shape stays). **Add the date** and **Add my name** place a text stamp the same way. Several
  can be placed before one **Save**. Where each sits is kept as fractions of the page, so it lands in the same place
  at any size.
- **Asking others.** The uploader names the people who should sign (when uploading, or later with **Ask someone to
  sign**). Each gets a notification with the link, signs, or **declines** with a reason. The uploader is told of each
  signature and when everyone asked has signed, then presses **Mark as finished**, which locks the document. A
  document can also be cancelled with a reason; the file and the signatures stay on record.
- **Who sees it.** The uploader and the people asked. Nobody else can open the file or the signatures, the
  administrator included: a contract or letter uploaded for signing stays between the people on it (assumption from
  the 28 Dec 2026 audit; before, the administrator saw every document). The administrator can still cancel a
  document by its link, with a reason, when someone asks.
- **The record.** Every signature keeps who, when, the page and place, the address it came from, and a SHA-256
  fingerprint of the signature picture; the document keeps the fingerprint of the original file. Signatures are
  never changed or deleted (database triggers). Each step is in the Change Log.
- **The signed copy.** The original file is never altered. **Download the signed PDF** draws every page with its
  signatures in the browser and saves a PDF made of page pictures. **Open the original** shows the file as uploaded.
- Tables `sign_docs`, `sign_parties`, `sign_marks`, `sign_saved` (`src/signschema.js`); files in the file store.
- **Who sees what.** The uploader and the people asked, and that holds for the administrator and the read-only General
  Manager login too: each sees only documents of their own or that they were asked to sign.
- **Company stamps.** The administrator keeps the company's stamps under **Company stamps** on the Signatures
  screen: a PNG picture with a see-through background, a name, and the people who may place it (the administrator
  always may; each change is in the Change Log). A person allowed presses **Add the company stamp** on a document and
  places it like a signature. The server copies the stamp picture onto the document, so the browser never sends it,
  and the record names the stamp beside who placed it, when and from where. A stamp taken out of use stays on every
  document it was placed on. Tables `sign_stamps`, `sign_stamp_users`; column `sign_marks.stamp_id`.
- **In the phone app** (My Day > Signatures): the same list, upload, "My signature" pad, placing and saving
  signatures and the company stamp, the record, asking others, decline, finish, cancel, and the signed PDF handed to the
  share sheet. The stamps themselves are kept on the website.
  The pages are drawn inside the app by the server's own copy of pdf.js (`mobile/src/lib/sign-view.ts`).

## Email

- **Email inside the system, like Outlook.** Folders on the left, the list in the middle and the email being read
  on the right (one at a time on a phone). Search a folder, show only unread, flag, mark unread, move to another
  folder, and delete (to Deleted first; from Deleted for good).
- **Writing.** New email, reply, reply all and forward (the original attachments go along). A formatting bar
  (bold, italic, lists, quote, alignment, right-to-left, links, size and colour), Cc and Bcc, files up to 3 MB in
  one email, Save draft, and Ctrl+Enter to send. Drafts open again from the Drafts folder.
- **Mailboxes.** Everyone except drivers and employees can connect their own work address (Zoho, GoDaddy,
  Hostinger, cPanel or any IMAP/SMTP host). The administrator adds shared mailboxes such as purchasing@ and
  chooses the people or jobs who may open them. Each mailbox has its own sender name, signature and the choice to
  keep a copy of sent email in Sent. The connection is checked before it is saved.
- **Privacy.** Mail stays on the mail host and is read live; nothing of it is copied into the system's database.
  The mailbox password is kept encrypted. Pictures from the internet inside an email are not loaded (pictures
  sent inside the email are shown), and nothing in an email can run.
- **Hosted system.** Needs the `MAIL_KEY` setting (see `deploy/VERCEL-SUPABASE.md`).

## Help on every screen

- **The ? button.** Opens the steps for the screen you are on, written for your role, in English or Arabic. HR managers and employees have their own guides too.
- **Show me.** Scrolls to the button or box a step talks about and makes it glow.
- **Ask someone about this screen.** Starts a request with a link to the screen.
- **User manual.** Every screen of your role with its steps, a search box and Print. Useful for training.
- **Teaching videos (head office).** Above the written steps, the Help panel and the manual show a short Arabic video for
  the screen, with captions and a pointer that follows the steps. Only head-office logins see them (administrator, CFO,
  accountants, cash collector, HR, GR, marketing, maintenance supervisor, call centre, General Manager); branches, the
  warehouse, the factory, drivers, technicians and employees get the written guide only. The administrator uploads the
  videos at **Settings → Teaching videos** (`#/help-videos`), many files at once with the `manifest.json` the recording
  kit writes; each file is named after its guide and replaces the one with the same name. Videos live in the file store
  (`file_store` on Postgres), at most 3 MB each, and are served in pieces so they start at once.
- **Onboarding guides.** One guide per login in English and Arabic, plus a trainer guide, in
  [`docs/onboarding/`](docs/onboarding/README.md). They are written from the same help text, to send to new staff.


## Administration

- **Users.** Add people, switch them off, reset passwords and reset someone's authenticator. Any role can be
  given here, including HR Manager, except drivers (added by the warehouse manager under Drivers) and employee
  self-service logins (given by HR from the person's file).
- **View as another user.** On a user's row the administrator presses View as and sees the ERP with that user's
  applications and screens, on the website or the phone app, in that one sign-in only. A bar over every screen says whom
  they view and holds Stop viewing. The server refuses every change until then, and takes back anything a screen writes
  while it opens (a message marked as read, for example). Email stays closed. Messages, notifications, the calendar and
  the staff pages stay the administrator's own, so pay and personal files an administrator may not open stay closed. Customer numbers
  in Customers & Campaigns, Marketing, the Call Centre and a branch's phone orders stay masked, and phone orders show no address. It is
  not offered for administrators and menu screens. Starting and stopping are written in the change log
  (`src/viewas.js`, `sessions.view_user_id`).
- **Demo accounts.** For an app store reviewer: under Users, open an employee's login and set Demo account to Yes. A demo
  account sees, messages and invites only other demo accounts, and real staff never see it in their lists. Its requests
  reach HR's screens but send no notification, and any phone it uses can clock in. Only employee logins can be demo accounts,
  and a demo account and real staff cannot be each other's manager in HR.
- **Branches.** Add a branch with its own login, rename it or close it.
- **Items.** Add, edit and switch off items, with barcodes. Item codes never change.
- **Item pictures.** Each item can have one picture, chosen while adding or editing it under Items. The warehouse and
  factory managers can also add or change the picture of their own items from the item's page in Inventory. It shows small
  beside the name in the daily order, order pages, receiving, picking, inventory and stock counts; a tap opens it large.
  The browser makes the picture small before sending it, and a new picture replaces the old one.
- **Teams.** Groups of people for messages and the calendar.
- **Permissions Tree.** A tree drawn from the company: tasks (for example Purchasing, Contracts), sub-tasks under
  them, and people hung on them as leaves. A task can open one feature; everyone on it, or on any sub-task below it,
  gets that feature's screens when they sign in, on top of what their own role gives. A switched-off task gives
  nothing to anyone under it; nothing is deleted, and every change is in the change log. A "Who gets what" table
  lists each person's tasks and features. Every head-office area of the ERP is a feature: purchase orders (view;
  approve or reject), payments owner approval, CFO finance sign-off, accounting and books, payments/bank/budgets,
  till sales and cash, money received (card machines, app payments, Locate), cash collection, branch POS office,
  dashboard/scorecard/scheduled reports, the daily brief and Ask the ERP, menu recipes and selling prices, branch
  checklists, sales intelligence, delivery drivers, customers and campaigns, loyalty cards, Instagram and marketing
  (with complaints and ratings), the customer inbox, company sales, price check, the call centre, menu screens,
  government relations (GR), item suppliers and supplier quotations (read), HR, staff scheduling, maintenance
  supervision, the Spicy Meal App, items and branches. So any person can be given any of them whatever their own role
  (an accountant can get marketing). A feature's screens open as its role sees them, and the server never gives more
  than that role has on those screens (administrator-only settings stay closed). Not offered: users, the permissions
  tree, teams and WhatsApp; the customer app's staff logins, keys and set-up; the CFO's approval of a payroll; and work
  tied to one branch, the warehouse, the factory or a driver. Administrator only, on the website and in the phone app.
  The screens a feature gives open on the website; the phone app still shows only the screens of the person's own role.
  A feature that acts as a role whose own logins need the authenticator code (administrator, CFO, HR, accounts: the
  same list as `MFA.ROLES`) is marked ⚠: anyone given one must use the code too, and is signed out when they first get
  one. HR (salaries and payroll) and CFO sign-off carry a further warning.
- **Nobody approves their own.** A purchase order, a payment request (first or second approval, or marking it paid),
  a manual journal, a petty cash record or a GR fee cannot be approved, posted or paid by the person who raised it.
  Two exceptions: matching a bank line to a payment request still marks it paid whoever raised it, and a CFO's own
  manual journal posts at once.
- **Named logins.** A person at head office gets the existing role closest to their main job (Users → Add user), and
  everything else through the Permissions Tree. There is no separate role for tree-only logins.
- **Applications.** The administrator chooses which applications the others see, for example to keep Branch POS out of
  sight while it is still being built. A hidden application leaves everyone else's launcher, menus, search, favourites
  and user manual, on the website and in the phone app, and an old link to it says it is not available yet.
  Administrators keep it, marked "Hidden". My Day and Administration are always shown. This changes what people see,
  not what their role may do on the server. Each change is in the change log.
- **Settings.** Order cut-off, purchase approval limit, second payment approval, reminders and the first day of
  the week.

## On every screen

- **A link to a screen you do not have.** A tile, a journal line or a bell link that points at a screen another role has is drawn
  as plain text, and an address typed or followed to such a screen says "This screen is not available for your login" and opens
  the home page, instead of jumping there without a word.
- **Big files.** On the hosted site a request can carry at most 4 MB. The screens that send a whole file in one go (Till Sales
  import, delivery-driver file) check first and say so, instead of a hosting error page.

- **Tables.** Sort by one column or several, find text, show or hide columns, tick rows, add up numbers and
  export to Excel. On a phone each row becomes a small card.
- **Open an item beside its list.** On a wide screen an order or invoice opens next to the list, with arrows to
  step to the next one, so you keep your place.
- **Charts you can point at.** Point at or tap a month to see its numbers, and click it to open it. The same
  numbers are always in the table under the chart.
- **Excel and print.** Reports and documents export to Excel and print or save as PDF.
- **History of every record.** At the foot of a record's page (an order, purchase order, supplier receipt, payment
  request, recurring and due payment, bank line, direct sale, customer invoice, customer, fixed asset, equipment,
  maintenance job, item, quotation, journal, supplier, driver) a History box lists who created it, who changed what
  (with the old and new values where they were written down), who cancelled it, and when: "Ahmed created it, Fahad
  changed two quantities, Saad cancelled it". The lines are the record's lines in the Change Log, plus the steps the
  record itself remembers (an order sent, loaded on the car, delivered). Whoever may open the record may read its
  history; nobody can edit or delete a line. Orders now write their sending, each change by the branch after sending
  (with the quantities before and after), loading and delivery into the Change Log as well, and every Change Log line
  of a record with a page links to it.
- **The look.** Light colours only, in the brand's red, white, black and gold. Buttons show a band of light
  while they save and a gold ring when the save worked. People who switched off animations on their device get
  none of the motion.

## Safety and records

- **Own passwords.** Every account starts with its own temporary password and must choose a new one at first
  sign-in. Easy passwords are refused.
- **Authenticator for administrators, finance and HR.** Administrators, the CFO, the HR manager and accountants sign
  in with their password and the 6-digit code from an authenticator app (Google or Microsoft Authenticator). The first
  time, the ERP shows a QR code to scan, and nothing else opens until it is set up. Each code works once, and a wrong
  code counts like a wrong password. An administrator can reset it, but not their own, under Users (a lost phone).
  `ADMIN_MFA=off` on the server turns it off for everyone, only to get back in after a lock-out (`src/mfa.js`).
- **Wrong-password lock.** Repeated wrong passwords block the username for 15 minutes. The administrator can
  unlock it at once. 30 wrong passwords from one network, for any usernames, block that network for 15 minutes.
  Wrong tries of the current password under Change password count the same way.
- **System health.** Settings shows the administrator whether the hourly and every-minute jobs are running, and what went
  wrong in the last 7 days: failed jobs, requests the server could not finish and screens that stopped, on the website
  and in the phone app. Administrators are told in the bell, once a day for each problem. No names, numbers or e-mails
  are kept in the list. `/api/health` answers yes or no for an outside uptime monitor (`src/problems.js`).
  The every-minute job shares one deadline (50 seconds on Vercel, `MINUTE_BUDGET_MS`): reminders, the call centre, the alerts,
  WhatsApp and LazyWait go first, a job that finds no time left waits for the next minute, and the run's end is written down
  whatever happened. A LazyWait sync, delivery-driver collection or wallet update that fails shows here too.
- **Faster opening.** A browser that already has the current website files is not sent them again.
- **A lost connection never saves twice.** When a save gets no answer, the website and the phone app say so, and pressing
  again sends the same save. If the first one did go through, the ERP answers that it was already saved. If the first
  try was cut off in the middle, it asks the person to wait a minute and check first (`src/repeats.js`). Pressing a third time
  on the same open form does not save it again either.
- **Private files are not kept by the browser.** Documents and pictures from employee files are read again each time,
  so they do not stay behind on a shared computer.
- **Mailbox passwords.** Changing a mailbox's server, port, user name or encryption needs its password typed again, and
  a mail server inside a private network is refused.
- **Exported tables.** Text that starts like a spreadsheet formula is saved as text.
- **Database certificate.** The server checks the database's certificate against Supabase's own authority. `DATABASE_SSL=verify`
  makes the check strict (`deploy/VERCEL-SUPABASE.md`).
- **Checked parts.** Every change on GitHub is also checked for known problems in the software parts the server uses.
- **Permissions are checked on the server.** Hiding a screen is not the protection: the server refuses anything
  a role may not see or do.
- **Nothing is deleted.** Orders, payments, journals, staff and schedules are kept. Mistakes are reversed or
  cancelled with a reason, and the original stays on record. The database itself refuses to change or delete
  stock counts, deliveries, write-offs, production, cost prices and receipt photos. It also refuses to delete payment
  requests, purchase orders, supplier deliveries, bank and month closings, payrolls that were sent on, staff requests,
  advances and final settlements.
- **Two people at the same moment.** If two people act on the same record in the same second, the first one counts and
  the second is told what changed: one settlement, one advance, one decision on a request.
- **A stopped server never blocks the others.** If one server stops in the middle of saving, the database undoes that save
  after 30 seconds and everyone else can save again. If the database does not answer within 15 seconds, the person is told.
- **An older phone app keeps working.** A test checks that every address the app people have now asks for still exists on
  the server. Something taken away on purpose tells the person to update the app.
- **For people who hear the screen.** Every field has a name a screen reader can say: its own words, or its row and column
  in a table. Wide tables can be moved with the keyboard.
- **Secret scan.** Every change sent to GitHub is checked for passwords and keys.
- **All or nothing.** If the connection to the database drops in the middle of saving, nothing of that action is saved and
  the person is told to try again.
- **Closed months are locked.** Nothing dated in a closed month can change.
- **Automatic backups.** A full copy of the database is saved every day, and the newest 30 are kept.
- **Where the data lives.** The live system runs on the company's own Vercel account, and its database and
  uploaded photos are in the company's own Supabase database in Frankfurt, which keeps daily backups. Run on a
  single computer instead, the database, backups and photos stay on that computer. None of it is in the code
  repository.

## Not built yet

- Customers & Campaigns: a screen to review likely duplicate customers, the other playbooks of the old design
  (VIP recognition, cross-sell, own-channel migration, phone capture), counting discount-code use, and recounting
  the two levels sent in November from the owner's own files.
- Till Sales, Delivery drivers, Sales Intelligence and Customer insights: the automatic sync waits until the administrator connects LazyWait in Settings.
- Sales Intelligence: discount names and void reasons (not in the order data the ERP keeps), kitchen and delivery times.
- Sending payroll to Mudad directly (the bank file is made, but uploaded by hand).
- The real ZATCA system is switched on by the owner (`ZATCA_LIVE=1`).
- Payment reminders by SMS or WhatsApp (they go inside the system and by e-mail).
