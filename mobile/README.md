# SpicyMeal mobile app (iOS and Android)

One Expo (React Native) app for both phones. It talks to the same server as the website
(`../spicymeal-wms`), signed in with a token from `POST /api/app/login`. The plan it follows is the
"SpicyMeal WMS mobile app plan" document.

## What is in it now (step 1)

- Sign-in, first-sign-in password change, sign-out, English and Arabic (right to left without a restart).
- Optional Face ID or fingerprint unlock when the app opens or comes back after 5 minutes.
- **Drivers:** Today (pickups with item totals, "Loaded", stops in order, "Delivered") and My Tasks
  ("Mark done" with a note). Both screens keep the last answer on the phone and show it with no signal.
  "Loaded", "Delivered" and "Mark done" made with no signal wait on the phone and are sent, in order, when
  the signal returns. If the session ends or the driver signs out first, they stay on the phone and are sent when the
  same person signs in there again.
- **Clock in and out (everyone on the staff list):** a Clock tab with one big button. It takes the phone's location
  and a live selfie from the front camera and sends them to `/api/hr/me/punch`, with the phone's key (HR approves one
  phone per person). With no signal the punch waits on the phone and is sent later. The time
  is always the server's: the phone's clock is never used, because anyone can change it. For a punch that waited, the
  phone measures how long it waited with a counter the clock does not touch (`modules/steady-clock`, a small native
  module, so it needs a new build); if the phone was restarted before sending, the server refuses it and the person asks
  for a fix.
  Employees open the app on this tab.
- **Messages & requests:** the boxes (For me to do, Asked by me…), search, conversations as chat bubbles with the
  request's steps (I'll do it, Mark done, Pass on, Open again, Cancel), replies, putting away, and new messages or
  requests with a people/job/team picker, due date and urgency. Same API as the website (`/api/inbox`, `/api/people`).
- **Calendar:** a month with coloured dots, the chosen day's entries (own, shared, and requests with a due date),
  entry details with "Are you going?", and new or changed entries with the phone's own date and time pickers,
  who can see it, repeat, reminder and colour. Same API as the website (`/api/calendar`).
- **My Day (first tab for everyone but drivers):** a greeting, the clock (with Clock in/out), unread conversations
  and requests waiting, the role's to-do (branch: deliveries to receive and today's order; warehouse manager: the
  overview tiles), today's calendar and the unread notifications, which open the conversation, entry or screen.
  Other roles get a link to their website overview. Data: `/api/notifications`, `/api/calendar`, `/api/hr/me/today`,
  `/api/branch/home`, `/api/manager/home`.
- **Permissions Tree (administrator):** tasks, sub-tasks, the feature each one opens and the people on it, as on the
  website (`/api/admin/permissions`). The screens a feature gives open on the website only; this app shows the screens of
  the person's own role.
- **Applications (administrator):** which applications the others see, as on the website. A hidden application leaves
  everyone else's Applications tab and search, and a link to it says it is not available yet. Hiding Branch POS also
  removes the branch's POS till tile. The list comes with `/api/me`, read again when the app returns after a minute.
- **Maintenance:** branch, warehouse manager and driver see their requests (Open / All) and report a problem
  (kind, description, priority, vehicle or equipment; drivers must pick their vehicle). The technician gets My Jobs
  (in progress, to do, done). The supervisor gets the overview tiles, needs attention, documents to renew and mandatory
  work, the job list with tabs and search, and new jobs with place, technician, contractor and due date. A job shows
  what happens next with its buttons (start, done, check & close, send back, reject, cancel), the facts, assign & plan,
  cost, parts from stock, notes and history. Same API as the website (`/api/maint/*`). Documents, schedules, vehicles
  and technicians registers still open the website.
- **Orders & Delivery:** the branch's Daily Order (open orders by day, Start new order), the day's order with factory and
  warehouse items in one list (steppers, search, only items I entered, quick fill from the last or usual order, save
  draft or send), My Orders, Receiving (on the way, recently received) and confirming a delivery (quantities start at
  what was sent, differences, note, up to 3 photos shrunk to 1280 px). The order page shows the steps, the cars, receiving
  differences and photos, and the items. The warehouse or factory manager gets Daily Orders (date, status and branch
  filters, branches not ordered) and reviews an order on its page (accepted quantity against stock, stock after,
  reorder, Accept & finalize, Reject with a reason, Save changes), and Drivers & Picking (sections to cars, needs a
  car, each car's load and stops, Mark loaded). Website links such as `#/orders/12` or `#/receive/12` open these
  screens with their parameters (`ordersRoute` in `src/lib/orders-core.ts`). Usual cars and routes and
  printing sheets stay on the website.
- **Inventory:** the warehouse manager's Inventory (search, category, only items to reorder), one item's stock ledger
  (every movement with its source and balance, linked orders, reorder level and unit), Stock Count (date, reason,
  today's list, steppers, review & confirm, recent counts), Expiry Dates (7 / 14 / 30 days, lots), Write-offs & Returns
  (write off, return to supplier, return from branch, last 30 days), Losses and Branch Stock (waste, usage between two
  counts, transfers), Accepted Quantities (accounts also see values at cost) and Drivers (figures per driver, add a
  driver, one driver's tasks and deliveries, give or cancel a task, edit details). The branch gets Stock & Waste:
  closing count, waste with up to 3 photos, transfers to and from other branches, and usage. Links open natively through
  `stockRoute` in `src/lib/stock-core.ts`. Finance inventory reports (stock value, item costs, food cost) come with the
  Finance step.
- **Government relations** (`/gr`, `lib/gr-core.ts`): the GR officer's overview is the expiry board of every
  government paper (employee papers from HR, licences and vehicle papers from Maintenance) with tiles for what has
  expired, open and overdue tasks and fees; the GR officer adds a licence, records a renewal and starts a task from a
  paper. **GR Tasks** (renewals, visas, exit re-entry with "back by"; edit, waiting for the government, record a fee,
  done or cancel) and **Government Fees** (accounts post a fee to the books or cancel it). The administrator and HR
  see the board and tasks; accounts and the CFO see the fees.
- **Quotation requests** (`/quotes`, `lib/quotes-core.ts`): the warehouse or factory manager asks suppliers for a price
  on WhatsApp (one message per supplier with the items they sell; opened from low stock, an item's ledger or a
  suggested order), sends it from their own phone while the company WhatsApp is not connected, enters the supplier's
  price beside the last price paid and other suppliers' prices, answers the supplier, closes the request, or turns it
  into a purchase order. **Item Suppliers** sets who sells each item and each supplier's WhatsApp number, fills
  items from past deliveries, and shares or reads the list as a sheet. The administrator sees all of it.
- **Purchasing:** Purchase Orders (open, delivered, rejected or cancelled; suggested orders from usage for the
  warehouse or factory manager), a new order or draft (supplier from the list or a new one, expected delivery, items
  with quantity and price, the approval limit, Save draft or Place order), one order (items ordered and delivered,
  deliveries, share it with the supplier, mark as sent, cancel, close, approve or reject for the administrator),
  Receive delivery against an order, and Supplier Receiving without an order (expiry date, supplier batch and, for
  the factory, weight). A possible duplicate delivery can be saved anyway with a reason. Accounts get Supplier
  Invoices (filters, totals by supplier and month), one invoice (invoice number and prices, comparison with the
  purchase order, Save & mark as checked) and the Supplier Statement Check. Links open natively through `buyRoute`
  in `src/lib/buy-core.ts`; payment requests stay on the website until the Payments step.
- **Email:** the person's mailboxes (their own first, then shared ones such as purchasing@), the folders with unread
  counts, the emails newest first (search, unread only, pull to check for new email, 40 to a page), one email (reply,
  reply all, forward, continue a draft, mark unread, flag, move, delete; attachments open in the phone's share sheet
  through `expo-sharing`), writing an email (To, Cc, Bcc, subject, plain text, files or photos up to 3 MB, Save draft,
  Send; the signature and the email being answered go under the text), and Mailbox settings (connect, change or
  disconnect a mailbox; the administrator adds shared mailboxes and chooses who can open them). The email itself is
  shown in a WebView with JavaScript off and nothing loaded from the internet. The website's formatting toolbar is
  not in the app; a signature with website formatting is kept unless it is changed in the app. Links open natively
  through `mailRoute` in `src/lib/mail-core.ts`.
- **Maintenance registers:** the supervisor's Schedules (repeating work, add / edit), Licenses & Documents (expiry,
  "Renewed", "Start renewal job", add / edit), Vehicles & Equipment (find and filter, add, move, change status, edit),
  each asset's page (spending, the books for accounts / CFO / administrator, jobs, schedules, documents, history),
  QR labels (shared to print), Technicians (add a login, switch on or off) and Costs (by type, place, contractor and
  asset). Accounts get Maintenance Bills, accounts / CFO / administrator the Asset Register, and branches, managers
  and drivers an Equipment tab. "Scan label" reads an asset's QR label with the camera (`expo-camera`) or takes a typed
  code. Website links open these screens through `maintRoute` in `src/lib/maint-reg-core.ts`.
- **Overviews (Administrator, CFO, Accounts, HR):** "Open my overview" and the home tile open a native overview for
  the person's role (`app/(app)/office/index.tsx`, figures from `/api/admin/home`, `/api/finance/home`, `/api/hr/home`).
  The same tiles as the website, red when something waits; tapping a tile opens that screen (native where it is built,
  otherwise the website). The administrator also sees the order cut-off, accounts and the CFO the top branches this
  month, the HR manager the go-live note. Tiles and their rules are in `src/lib/office-core.ts`.
- **Cash Collection:** each branch's till cash still at the branch (tick the closings, type the cash counted, a note
  when it differs, "Record cash received"), the cash held and not in the bank yet (tick, bank account, day, slip
  number, amount, "Record bank deposit"), and the lists of cash received and bank deposits with "Take back". Same API as
  the website (`/api/cash`). The cash collector opens straight into it.
- **Me (attendance, leave, payslips, advances, letters, documents):** the month's attendance totals and days, each
  day's punches with their selfies, and "Ask for a fix"; leave balances, requests and "Ask for leave" with a medical
  report or other document (photo or PDF via `expo-image-picker` / `expo-document-picker`); payslips with earnings,
  deductions and net pay; advances, letters (and the letter itself), my documents, "Ask for an advance", "Ask for a
  letter" and "Upload a renewed document"; one request with its steps and "Cancel request". Same API as the website
  (`/api/hr/*`). Forms use `components/FormSheet.tsx`.
- **HR, daily screens (HR manager, managers, accounts, the CFO, the administrator):** today's attendance board (my
  team today for a manager) with each person's status, opening their month; requests waiting for me, my team's, mine
  and all, with approve (overtime minutes can be changed) or refuse with a reason, and "Plan overtime" for a manager;
  employees with what is missing in each file, and the employee file (details, pay and "Change pay", logins with "Make
  an employee login" / "Link an existing login" / "Unlink", documents with add, accept, refuse, remove and open, the
  team, phones, "Final settlement" with its figures before it goes to the CFO, history); a person's attendance with
  "Fix a day" for HR, their leave and payslips; attendance months with "Close month" / "Reopen month"; documents
  expiring in 30 to 180 days; phones to approve; workplaces on the map with "Use where I am" (`expo-location`). The HR
  overview has the HR menu for each role. Screens are in `app/(app)/hr/`; website links open them through `hrRoute` in
  `src/lib/hr-core.ts`.
- **HR pay screens (HR manager, accounts, the CFO):** payroll by month and "New payroll"; one payroll with its totals,
  notes to look at, each person's line opening their payslip, bonuses and deductions, and the steps "Work out again",
  "Mark checked", "Send back", "Approve", "Mark paid", "Cancel payroll" and "Bank file (WPS)" (a CSV handed to the share
  sheet, `src/lib/share-html.ts`); salary advances with "Paid out" and "Pause a month"; end of service with the final
  settlements (approve, paid, cancel) and what is owed to each person; leave types, public holidays and annual leave
  balances with change, add, remove and "Opening balance"; HR reports (headcount, Saudization, staff cost); HR settings
  (read-only except for HR).
- **Payments, part 1 (accounts, the CFO, the administrator):** payment requests by state (the CFO lands on "Waiting for
  CFO", the administrator on approved ones above the limit); "New payment request" (pick a supplier, tick checked
  invoices and contractor maintenance bills, VAT, due date, note, send to the CFO); one request with who to pay, bank
  details, invoices, products, totals, sign-offs and history, and "Approve", "Approve payment" (administrator), "Return
  to accounts" (with a reason), "Mark as paid" (from one of the company bank accounts) and "Cancel request"; supplier
  accounts and one supplier's account (open invoices, requests, recurring bills, statement for chosen dates); the
  payables calendar. Screens are in `app/(app)/pay/`; website links open them through `payRoute` in `src/lib/pay-core.ts`.
- **Payments, part 2 (accounts, the CFO, the administrator):** recurring payments (list with filters, add and edit, one
  payment with its due periods, switch off / on, send to the CFO, approve, add a due payment by hand); due payments
  (list, one due period with record a payment, record or change the invoice, change the amount or date, adjust, cancel,
  restore and reverse); change requests (approve, reject, withdraw); documents (attach, open, remove); the cost-center
  split editor (`/pay/split`, by percentage or amount). Accounts' changes go to the CFO as on the website; possible
  duplicate payments or invoices ask the CFO for a reason. Links open them through `rcRoute` in `src/lib/rc-core.ts`.
- **Payments, part 3 (accounts, the CFO, the administrator):** cost centres (list, search, edit for the administrator);
  import cost centres from the company's own Excel (.xlsx) or CSV file (`/pay/cc-import`: the file is read on the phone by
  `src/lib/sheet-read.ts` with `fflate`, the person says which column is which, the server checks the rows, rows with a
  problem can be corrected or skipped, nothing is saved until confirmed) and the import history; expense categories and
  subcategories (add, rename, switch off); budgets by month (spent and on order against each area's budget; the CFO
  changes them). Links open them through `setupRoute` in `src/lib/setup-core.ts`.
- **Bank statement (accounts and the CFO):** bank lines with filters (`/bank`), type in one line, one line with its
  suggested matches and search (match to a due payment, a payment, a payment request or money from a customer; set it
  aside; undo a match; void for the CFO), import a statement from the bank's Excel or CSV file (`/bank/import`: the
  columns are remembered per account, duplicates are recognised, the CFO can keep a real duplicate with a reason), the
  import history, the month's reconciliation with close and reopen for the CFO, and the bank accounts. Links open them
  through `bankRoute` in `src/lib/bank-core.ts`. Bank Lines to Book stays with the books (step 9).
- **Payment reports (accounts and the CFO):** the payments dashboard (`/pay/dashboard`: this week and month, overdue,
  coming up, expected against actual, breakdowns), reports by week, by month and for two periods side by side
  (`/pay/reports`), the payment calendar with reminders and a calendar file to share into the phone's own calendar
  (`/pay/calendar`), and expense alerts (`/pay/alerts`). Links open them through `payRepRoute` in `src/lib/payrep-core.ts`.
- **The books (accounts, the CFO and the administrator):** the books dashboard (`/books`), Balance Sheet with a second
  date to compare, Profit & Loss (one column, month by month, branch by branch, against the period before or last year),
  Cash Flow, Trial Balance, one account's statement (`/books/account`), the General Journal and one entry with a link to
  the record it came from (`/books/entry/[id]`). Each statement can be shared as a CSV that Excel opens. Credits are in
  brackets. Links open them through `booksRoute` in `src/lib/books-core.ts`.
- **Bookkeeping (Finance part 2):** manual journals (`/books/journals`, a new journal at `/books/jv-new` with the totals
  and whether they balance, one journal at `/books/jv/[id]` where the CFO posts, returns or reverses it and accounts
  withdraw their own), the Chart of Accounts with new and changed accounts (`/books/chart`), Books Settings
  (`/books/settings`: financial year, "Paid from" accounts, category accounts, cost center branches), Bank Lines to Book
  with rules (`/books/bank-book`) and the Books Check before closing a month (`/books/check`), whose points the app words
  itself so they read in Arabic too.
- **Money Received (accounts, the CFO and the administrator):** the website's month page (`/money-received`): a card for
  each way customers pay, from the tills to the bank, the bank lines whose money still has to be said, the transfers sent,
  the words that place a line and ANB's fee. Same API as the website (`/api/money-received`); links open it through
  `moneyInRoute` in `src/lib/moneyin-core.ts`.
- **Results and balances (Finance part 3):** Branch Results (`/books/branch-results`: each branch's costs from the books,
  sales, result, food cost), the Profit Plan (`/books/profit-plan`: budget against actual by account and month for a year,
  company or branch; the CFO sets an account's twelve monthly budgets), Supplier & Customer Balances with each one's
  account (`/books/parties`, `/books/party`), and the VAT Return (`/books/vat`: the boxes, the documents behind them, the
  returns recorded; the CFO records a return as filed or paid, cancels it, or switches monthly and quarterly).
- **Petty cash and fixed assets (Finance part 4):** Petty Cash (`/books/petty`: the head office cash boxes and every
  top-up, spending, count and money taken back; accounts record and post them, add receipt photos from the phone, set
  up boxes, return or cancel with a reason; the CFO cancels a posted one) and Fixed Assets (`/books/fixed-assets`,
  `/books/asset/[id]`: book value by kind, each asset's depreciation month by month; accounts add, change or record an
  asset as sold or written off, the CFO cancels one entered by mistake).
- **Customers (Finance part 5):** Customers (`/books/customers`: customers with what they owe, invoices and credit
  notes, money received and aging; accounts add customers and record money received, the CFO cancels a receipt), a
  customer's statement of account (`/books/customer/[id]`), each invoice or credit note (`/books/cust-invoice/[id]`,
  shared as a printable page; accounts write a credit note, the CFO cancels) and a new invoice
  (`/books/cust-invoice-new`, accounts).
- **Till sales and Month-End (Finance part 6):** Till Sales from LazyWait (`/books/lazywait`: branch report, menu
  items, sales by day, till closings and cashiers for the CFO and the administrator; accounts see the till closings,
  review each one as fine or send it to HR, and the cashiers). Month-End (`/books/periods`: each month open or closed with what is still open in it; accounts close and
  reopen a month with a reason).
- **Stock at cost and till setup (Finance part 7):** All Branches (`/books/stock-summary`: what each branch was sent
  at cost), a branch's statement for a month (`/books/statement`), Stock Value (`/books/stock-value`), Item Costs
  (`/books/costs`: accounts set new cost prices from a start date; average cost on or off), Transfer Prices & Food Cost
  (`/books/food-cost`: accounts and the CFO set transfer prices). Bringing in a LazyWait file
  (`/books/lazywait-import`, checked before anything is saved) and the till setup (`/books/lazywait-setup`: branches,
  payment types, report groups, booking, the daily push key) for the CFO and the administrator.
- **Production (the factory):** the factory manager records a batch (`/prod`: raw material used and products made,
  optional kg and use-by date, with what the recipes expect shown while typing), the plan for a day (`/prod/plan`),
  recipes (`/prod/recipes`, edited at `/prod/recipe/[id]`, each save kept as a version) and a batch's 60 × 40 mm labels
  with barcodes (`/prod/labels/[id]`, shared or printed). Yield Check (`/prod/yield-check`) is also open to accounts,
  the CFO and the administrator; Factory Yield (`/prod/yield`) is for accounts and the CFO.
- **Reports (part 1):** the Dashboard (`/reports`, administrator and CFO: this month against the same days last month,
  what is waiting, the last 14 days issued, top branches, budgets), the Branch Scorecard (`/reports/scorecard`, also
  for accounts) and Delivery Drivers from LazyWait (`/reports/drivers`, CFO and administrator: one day, hour by hour,
  drivers by exact name, branches over any range, data quality, the hourly collection and bringing in a file).
- **Sales Intelligence** (`/si`, CFO and administrator; `lib/si-core.ts`, `components/Si*.tsx`): the website's eleven tabs
  (overview, sales, branches, products, discounts, delivery, customers, orders, payments, alerts, data quality) with the
  same period, comparison, grouping and branch filters, kept in the link. Wide tables become one line per row on the
  phone and go out whole as CSV ("Share (Excel)"); missing figures show as —, never as zero; names keep their spaces
  (␣ ⎵). A day opens that branch's orders (`/si/day`), a driver opens their days (`/si/driver`), and an alert opens
  its facts and follow-up (`/si/alert`). The administrator can change a branch's business-day cut-off and read LazyWait
  again from Data quality.
- **AI (Claude)** (`/ai`, `lib/ai-core.ts`): the Daily Brief (`/ai`, CFO and administrator: the day and the language in
  the link, "Write it now" for the administrator), Ask the ERP (`/ai/ask`, CFO and administrator: the conversation stays on
  the phone until the app closes or "New conversation"; Claude can only read) and AI Settings (`/ai/settings`, administrator
  only: the switches, model, monthly cap, this month's cost and the last calls; the API key is a server setting, never typed here).
- **Customers & Campaigns** (`/crm`, administrator, marketing and CFO; marketing's home; `lib/crm-core.ts`,
  `components/CrmTabs.tsx`): overview of customer profiles, WhatsApp campaigns and their levels (`/crm/campaign/[id]`:
  choose the WhatsApp template, test it, send a level, pause, continue or stop it; or release and download its Excel file to the share
  sheet and mark it as sent; measure, decide), finding one customer by
  number (sent in the request body, never in a link), opt-outs and data health. Only the administrator and marketing get
  files, full numbers (logged) and opt-outs; the CFO sees masked numbers. The administrator switches sending from the ERP on or off here too.
  The come-back messages (`components/CrmBack.tsx`) are written, tested, switched on (administrator) and off here as well.
- **Customer Inbox** (`/social`, administrator and marketing): the conversations from Instagram, Google Maps and WhatsApp, answering them,
  the AI's prepared answers, the facts it may use and (administrator) its mode. Accounts are connected on the website.
- **Marketing** (`/mkt`, administrator and marketing; `lib/mkt-core.ts`, `components/MktTabs*.tsx`, `components/MktRatings.tsx`): the website's ten
  tabs (overview, post plan, comments, all complaints, ratings, weekly check, branches post, offer check, links, phone orders).
  Captions and replies go to Instagram through the phone's share sheet (no copy-paste module needed); nothing is posted
  from the app. Offers are recorded on `/mkt/offer`, short links on `/mkt/link` (their QR code is shared as a picture).
- **Menu Screens** (`/msc`, administrator and marketing; `lib/msc-core.ts`, `lib/msc-upload.ts`, `components/Msc*.tsx`):
  the branch TV screens (add screens with their logins shown once, edit, new password, time slots on `/msc/times`),
  one playlist for many screens, a time slot or closed hours (`/msc/assign`), playlists in order (`/msc/playlist`), and
  pictures and videos uploaded from the phone in the server's 3 MB parts. **Link a TV** takes the 8 digits the TV shows;
  a linked TV has its details and the remote control on `/msc/tv` (while a request is open the page looks again every 6
  seconds). An **urgent message** is sent from `/msc/urgent` and shows above the screens until it ends or is stopped.
  Campaigns and groups are tabs (`components/MscPlan.tsx`) with their pages `/msc/campaign` and `/msc/group`; the **play
  log** is a tab too (`components/MscPlays.tsx`), and a line opens to where or what was shown. Only on the website: the
  Excel file of the play log, text slides, PDF pages and the **Look** preview. The TVs run this app in TV mode (`/tv`).
  Each screen shows how it is doing (online, needs a look with the reason, offline with when it was last seen, in sync
  or update pending) and the tiles count them, with why it plays what it plays now (an urgent message, a campaign, a time
  slot, the default playlist; `msNow()`), its campaigns and its closed hours. A branch account opens `/msc/mine` instead: its own screens, to look at
  only. The TV mode sends its health with each report (`TvEngine.health()` in `lib/tv-core.ts`).
- **Spicy Meal App** (`/sma`, administrator only; `lib/sma-core.ts`, `components/SmaTabs*.tsx`): the customer ordering
  app's console in eight tabs (overview, orders, menu, branches, sales report, promo codes, comped customers, banners) and
  one order on `/sma/order/[id]`. Moving or cancelling an order, closing an item or size at a branch for a while, pausing
  a branch's delivery and comping a customer are the app's own actions, made by the server as the app's ERP account.
- **Staff** (`/staff`, administrator only; `lib/staff-core.ts`, `components/StaffUi.tsx`): the staff list with search and
  filters, one person (`/staff/[id]`: details, scheduling facts, schedules, history, mark as left or working again), add
  and edit (`/staff/edit`), scheduling facts (`/staff/facts`), the facts check, and importing the owner's .json staff file
  (`/staff/import`, checked first, branches chosen for unknown workplaces) with its history. Workplaces (`/staff/places`,
  `/staff/place?ref=`: shifts, own shift times, opening hours, busy days, people needed), the scheduling rules and the
  owner's open questions (`/staff/rules`), and the staffing facts import (`/staff/facts-import`: the sheet's .json files
  chosen together, since a phone cannot choose a folder; `sortFacts` sorts them like the website).
- **Schedules** (`/staff/schedules`, administrator only; `lib/sched-core.ts`, `components/SchedUi.tsx`): the list, one
  schedule (`/staff/schedule/[id]`: by day for each person, by branch, one person, to look at, change log with put back,
  how a draft was built; start using, name, put away, bring back, add or take off a person, support priorities),
  changing one person's day (`/staff/schedule/day`) and printing (`/staff/schedule/print`: `printHtml` builds the sheet,
  `expo-print` prints it or makes a PDF to share), loading a schedule file (`/staff/schedule/import`: checked first,
  workplaces and first names matched) and the schedule builder (`/staff/schedule/build`: a checked draft with what the
  builder found, saved only as a draft).
- **Administration** (administrator only; `lib/admin-core.ts`, `components/AdminUi.tsx`, screens in `app/(app)/admin/`):
  users (`/admin/users`: search, add with a role and branch or warehouse, edit name or switch off, reset a password or an
  authenticator; a new or reset password is shown once with a button to share it), branches (`/admin/branches`: add,
  rename, open or close), items (`/admin/items`: warehouse or factory, search, add and edit) and settings
  (`/admin/settings`: the LazyWait connection, whose sign-in opens in the browser, the order cut-off, purchase orders,
  payments to suppliers and recurring payments, each box saved on its own). Website links open them through `adminRoute`.
- **Teams, WhatsApp, Change Log, Company & Suppliers** (`lib/admin2-core.ts`): for the administrator, teams
  (`/admin/teams`, `/admin/team`: name, what they do, people, in use) and WhatsApp (`/admin/whatsapp`: which server keys
  are there, settings, a test message, the setup steps, who switched it on and the last messages); for accounts and the
  CFO, the change log (`/office/audit`: period, action, person and words, shared as a list) and Company & Suppliers
  (`/office/company`: company details, bank accounts and suppliers; the CFO only reads). Links open them through
  `admin2Route`.
- **Cashier custody** (`components/HrCustody.tsx`, `/hr/custody`): the change money each cashier carries. HR, accounts,
  the CFO and the administrator see who holds it (people who left first) and the cashiers with nothing recorded; HR
  records custody given and returned and cancels a mistaken record. The person's file and "Advances, letters and
  documents" show it, and a settlement for someone still holding it warns before paying.
- **Branch POS, office side** (`lib/posoffice-core.ts`, `components/PosOfficeUi.tsx`, screens in `app/(app)/posoffice/`):
  for the administrator, the CFO and accounts, what the POS iPads sold (`/posoffice`: period, branch, training tills,
  totals and orders), each receipt (`/posoffice/order`: lines, add-ons, payments, voids and refunds), the reports
  (`/posoffice/report`: by business day, payment, order type, cashier, top items and shift cash, shared as one CSV for
  Excel) and the shifts (`/posoffice/shifts`: cash expected against cash counted). Part 2 (`lib/posoffice2-core.ts`,
  `components/PosOffice2Ui.tsx`): tills (`/posoffice/tills`: add, linking code shown once, switch off), cashiers
  (`/posoffice/cashiers`: add, PIN shown once), add-on groups (`/posoffice/addons`, `/posoffice/addon`), discounts
  (`/posoffice/discounts`, `/posoffice/discount`), both fillable from LazyWait, and ZATCA (`/posoffice/zatca`, administrator
  and CFO: tax details, each till's link, invoices with send again and the XML to share). Accounts only see. Links open
  them through `posOfficeRoute`. The till itself is `/pos`.
- Two looks (`src/lib/theme.ts`): the First Taste company look (maroon, the "1" mark) only on sign-in, unlock and the
  opening (`components/BrandIntro.tsx`, which fades into the app); every screen inside uses the brand look, Spicy Meal ERP
  (the website's colours and logo). A future brand gets its own entry in `BRANDS`.
- **TV mode** (`app/tv.tsx`, `lib/tv-core.ts`, `lib/tv-net.ts`, `lib/tv-files.ts`, `lib/tv-mode.ts`): on a branch TV the
  app is a menu screen, with nobody signed in. It shows a code, marketing links it in the website's Menu Screens, and it
  then plays that screen's pictures and videos from its own disk, also with no internet. A TV opens this way by itself;
  a tablet or phone does after **Use this device as a menu screen** on the sign-in. `tv-core.ts` holds every rule (what
  is due when, when to fetch, what a refusal means) with the network, the files and the clock handed in, so
  `test/tv.test.ts` runs it in node; `tv.tsx` only draws.
  Requests from Menu Screens (`TvEngine.run()`): the number in the version file tells the TV to report at once; the
  answer carries the requests (read the content again, clear the files, start the player again, a picture of the screen
  taken with `react-native-view-shot` in `tv.tsx`), and the TV answers each on `POST /api/tv/commands/:id`.
  The feed's entries carry a rank (`TvSlot.rank`): a campaign plays ahead of a time slot and a higher priority ahead of
  a lower one (`duePlaylist()`); in the screen's closed hours (`TvFeed.closed`, `closedNow()`) the TV shows black, keeps
  its files and goes on reporting.
  An urgent message (`TvFeed.urgent`, `urgentNow()`) goes ahead of all of that until its end time, by the TV's own
  clock: a picture or a playlist plays as usual, a text is drawn by `Notice` in `tv.tsx` (`noticeSize()` picks the size).
- **The TV app updates itself from the ERP** (`lib/tv-update.ts`): the answer to each report names the newest version the
  administrator uploaded in Menu Screens > TV app. `TvUpdater` decides when to download and install, `tvAppFiles` in
  `lib/tv-files.ts` fetches the parts and goes on where it stopped, and `modules/tv-boot` (`AppUpdate.kt`) hands the
  file to Android. Only the `preview` build (`TV_APK=1` in `eas.json`) holds the permissions for it.
- **The Android build installs on Android TVs** ([TV.md](TV.md)): `plugins/with-tv.js` adds the TV home entry, the
  banner (`assets/tv-banner.png`) and marks the hardware a TV lacks as optional; `modules/tv-boot` opens the app when
  a linked screen's device starts, where Android allows it. `.eas/workflows/android-tv-apk.yml` (a release tagged
  `tvapk-…`) builds the install file for a TV that cannot use the Play Store yet. TV.md has the Play Console steps,
  how to install and link a TV, and what a smart TV does not allow.
- Every screen is native; the app has no website view (see "Every feature of the website" below).

## Run it

```bash
npm install
npm test          # logic tests (queue, Arabic, dates), no phone needed
npm run typecheck
npx expo start    # then open in a development build on a phone
```

The app uses native modules (secure storage, Face ID, SQLite), so it runs in a development build, not Expo Go:
`npx eas-cli@latest build --profile development --platform ios` (or `android`).

The server address is `extra.apiUrl` in `app.json` (the live site, `https://portal.spicymeal.com.sa`, by default).

## Build and publish

Builds run on Expo's servers, so no Mac is needed:

```bash
npx eas-cli@latest login
npx eas-cli@latest build --profile production --platform all
npx eas-cli@latest submit --platform all
```

The first build asks for the Apple and Google accounts (First Taste Company) and creates the signing keys.
Bundle id and package name: `com.firsttaste.spicymeal`.

### iPhone to TestFlight without the command line

`.eas/workflows/ios-testflight.yml` builds the iOS app and submits it to TestFlight on Expo's servers.
Start it from the browser: on GitHub open Releases, choose "Draft a new release", create a new tag that
starts with `ios-` (for example `ios-1.0.0-1`) on `main`, and publish. Follow the run on expo.dev under Workflows.

### Android to Google Play without the command line

`.eas/workflows/android-play.yml` builds the Android app bundle and uploads it to Google Play (internal testing track,
as a **draft**: nobody gets it until someone presses "Start rollout" in Play Console). Start it like the iPhone one,
with a new tag that starts with `android-` (for example `android-1.0.0-1`) on `main`. It needs, once: the app made in
Play Console, and a Google service account key added on expo.dev under Credentials > Android (never in this repo).

Android permissions are listed in `app.json`. "Nearby devices" (Bluetooth) is there because the Epson printer library
asks for it before any printer search on Android 12 and newer, even on the network; without it "Find printers" fails.
"Run at startup" and "display over other apps" are there for menu screens only (`modules/tv-boot`): the start-up receiver
is switched off in the manifest and the app switches it on when a device is linked as a menu screen. Android 10 and newer
only let it open the app when "display over other apps" was allowed on the device, which only the menu screen asks for.
The app never draws over another app.

## Every feature of the website

Every role gets an **Applications** tab that lists the same applications and screens as the website's launcher
(`src/lib/apps.json`, copied from the website with `npm run gen:apps`; a test fails when the copy is out of date).
Every screen is native: `nativeRoute` in `src/lib/route-core.ts` matches a website link (a menu entry or a
notification's link) to its app screen, and `test/route.test.ts` fails if any role's screen has none. The app has no
website view: a link with no screen opens a plain "Not in the app" page. Email bodies and HTML previews still use
`react-native-webview`, with JavaScript off and outside links opened in the phone's browser. When the website gets a
new screen, build it natively and add its link to the part's route function.
