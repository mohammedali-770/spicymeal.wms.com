# Trainer guide: walking each role through SpicyMeal ERP

For Ahmed. Based on the `main` branch on 24 December 2026. The staff guides in this folder are built from the same
help text the system shows when someone presses **?**, so they match the screens; regenerate them when screens change.

## 1. Before you start

| What | Why it matters | What to do |
|---|---|---|
| **The address of the system** | Every guide has a blank for it. | Fill in the live address once, in every guide, before you send them. |
| **The data accounts need** | Payment requests, bank matching and the books only work once suppliers, bank accounts and opening balances are in. | Do section 4 before the first accountant session. |
| **Employee logins are per person** | All other logins are per job and place. The Employee login is personal and needs the person's own phone, approved once by HR. | Decide whether to start employee self-service with HR, or later. |
| **Menu screens** | Each branch TV runs the First Taste Co app in TV mode and is linked to its screen with a code. A TV without the app can sign in with its screen's login (`screen-<branch>-<n>`) in the browser. | No training needed. Marketing sets them up from Menu Screens. |

## 2. Who creates which login

| Login | Created by | Where |
|---|---|---|
| Branch, Warehouse Manager, Factory Manager, Accountant, CFO, Maintenance Supervisor, Technician, Cash Collector, Marketing, GR Officer, HR Manager, Administrator | Administrator | **Administration → Users → Add**. The temporary password is shown once, right after saving. |
| Driver | Warehouse Manager | **Drivers → Add driver** (with a login). Switching a driver off also switches off their login. |
| Technician (more of them) | Maintenance Supervisor | **Technicians** |
| Employee (self-service) | HR Manager | From the person's file in **Employees** |
| Menu screen (TV) | Marketing | **Menu Screens → Add screens**, then **Link a TV** |
| Forgotten or locked password | Administrator | **Users → reset password**. A reset also unlocks a blocked login. |

Every new login must choose its own password at the first sign-in. Hand temporary passwords over in person, never in a group chat.

## 3. Train in this order

Each role depends on the one before it:

1. **Administrator** (you, or whoever keeps users, branches and items): everything else needs the users and items to be right. Also hide applications that are not ready yet, under **Applications**.
2. **Accountant, then CFO**: load the data in section 4 first, then invoices, payment requests, approval and payment. Much of their work does not depend on the branches, and it is a small group to learn from.
3. **Warehouse Manager and Factory Manager**: they accept the branch orders and add the drivers.
4. **Branches and Drivers**: orders, loading and delivery. Run a full day together.
5. **Cash Collector**: once the daily LazyWait files are being uploaded, so there are till closings to count against.
6. **Maintenance Supervisor, then Technicians**.
7. **GR Officer**: after the maintenance supervisor has the licences in, and HR has the employee documents in.
8. **Marketing**.
9. **HR Manager, then Employees**.

## 4. Data to load before the accountants start

In this order. Everything typed can also be changed later; nothing with history is deleted.

| # | What | Who | Screen | From Excel? |
|---|---|---|---|---|
| 1 | Expense categories and cost centers | Administrator | Payments → Expense Categories, Cost Centers | Cost centers yes; categories typed |
| 2 | Bank accounts that statements are imported into (name, bank, last 4 digits) | CFO only | Bank Accounts | Typed |
| 3 | Company name, VAT rate and our bank accounts used as "Paid from" | Accountant | Company & Suppliers | Typed |
| 4 | Suppliers: name, VAT and CR numbers, contact, phone, email, address, bank, IBAN, payment terms | Accountant | Upload Suppliers (Excel or CSV, Arabic or English headings), or Company & Suppliers one by one | Yes. Lookalikes (same VAT, CR or IBAN, similar name) are held until the accountant decides |
| 5 | Unpaid supplier invoices from before the books started | Accountant | Supplier Opening Balances | Yes, or typed. Paid later through Payment Requests like any invoice |
| 6 | Financial year start month, and the account of each expense category | Accountant or CFO | Books Settings | Picked on screen |
| 7 | Item costs | Accountant | Item Costs | Typed, or "Fill blanks with last purchase price" |
| 8 | Opening stock | Warehouse and factory managers | Stock Count, reason "Opening balance" | Counted on screen |
| 9 | Other opening balances (bank, capital) | Accountant writes, CFO posts | Manual Journals → kind "Opening" | Typed |
| 10 | Recurring payments (rent, electricity, government fees…) | Accountant; the CFO approves each | Recurring Payments | Typed |

Warehouse and factory managers also create suppliers by name when they buy, so the accountant edits those rather than adding duplicates. A supplier's bank details are locked while one of its payment requests is waiting or approved.

## 5. Practise on the demo copy first

The repository has a demo with sample data: **Start SpicyMeal DEMO (Mac).command** (or the Windows `.bat`) opens it at http://127.0.0.1:3001, with sample logins listed in `data/demo/demo-logins.txt`. Use it for the hands-on exercises so nobody creates real orders, payments or stock movements while learning. Sample entries start with "TEST".

## 6. The first 10 minutes, for every role

Do this with every person, on their own phone or computer:

1. Open the address, sign in with the temporary password, and choose their own password.
2. Switch the language (round button with their initials) and show that the choice is kept.
3. On a phone, put SpicyMeal on the home screen (round button → **Change password** shows how).
4. **Home**: one card per application. Open one; its screens are the tabs under the top bar; **More** holds the rest.
5. **Search** (or Ctrl K) finds any screen. The **star** keeps a screen under Favourites.
6. The **?** button on every screen explains it step by step; the full manual is in the round button menu.
7. **Messages**: a request stays open until marked done, a message just tells. The bell shows notifications. **Calendar** shows dates.
8. **Email** (everyone except drivers and employees): their work mailbox inside the system, once they connect it under its settings.
9. Tables: tap a heading to sort, **Export** saves to Excel.

## 7. One session per role

| Role | Time | Show them | Hands-on exercise | Ready when they can |
|---|---|---|---|---|
| **Administrator** | 60 min | Overview, Purchase Orders and Payment Approvals above the limit, Dashboard, Users, Applications, Branches, Items, Settings, Staff, Schedules, AI Settings, the read-only GR and Spicy Meal App screens | Add a user and reset a password. Hide an application. Approve a purchase order. Switch an item off. | Keep users and items right and clear approvals daily. |
| **Accountant** | 3 × 60 min | Session 1: Company & Suppliers, Upload Suppliers, Supplier Opening Balances, Item Costs (section 4). Session 2: Supplier Invoices, Payment Requests, Due Payments, Recurring, Bank Statement, Supplier Accounts. Session 3: Till closings, Card machines, Money Received, Locate Invoices, Government Fees, Asset Register, Direct Sales invoices, Statement Check, Books Check, Month-End | Upload a supplier file and resolve one lookalike. Check an invoice and send a payment request. Import a bank file and match lines. Post a government fee. | Do the weekly cycle alone and know the month-end steps. |
| **CFO** | 60 min | Overview, Payment Requests, Change Requests, Dashboard, Branch Scorecard, Budgets, Bank Accounts, Reconciliation, Books Dashboard, VAT, Selling Prices, Money Received, the Daily Brief | Add a bank account. Approve one request, return one to accounts, mark one paid with a transfer reference. Decide a change request. Set a selling price. | Clear "Waiting for your approval" every day. |
| **Warehouse Manager** | 75 min | Daily Orders, Drivers & Picking, Drivers, Purchase Orders, Quotation Requests, Item Suppliers, Supplier Receiving, Direct Sales, Stock Count, Expiry Dates, Write-offs & Returns, Losses | Change an accepted quantity and accept an order. Put each section in a car and print the sheets. Ask a supplier for a quotation on WhatsApp. Make a purchase order and receive it. Record a direct sale. Add a driver and give them a task. | Run the morning: accept orders, plan the cars, receive a supplier. |
| **Factory Manager** | 60 min | Production Plan, Production, Labels, Recipes, Yield Check, Daily Orders, Drivers & Picking, Quotation Requests | Read tomorrow's plan, record a batch and print its labels. Accept a factory order. Mark a car loaded. | Record production every day and send the factory part of the orders. |
| **Branch** | 30 min | Overview, Daily Order, Receiving, My Orders, Stock & Waste, Maintenance | Make a daily order with "Same as last order" and submit it. Receive a delivery with one short item and a photo. Record waste. Do a stock count. Report a problem with a voice note. | Submit the order before the cut-off, confirm a delivery with differences, count stock at closing. |
| **Driver** | 15 min, on their phone | Today, My Tasks, Maintenance | Press **Loaded** at a pickup and **Delivered** at a stop. Mark a task done. | Follow the stops in order and press the buttons at each one. |
| **Cash Collector** | 20 min | Cash Collection | Tick the closings a cash bag covers and record the cash received. Record a bank deposit with the slip number. | Collect from a branch and deposit without help. |
| **Maintenance Supervisor** | 45 min | Overview, Jobs, Schedules, Licenses & Documents, Vehicles & Equipment, Asset labels, Technicians, Costs | Assign a new job with a due date. Check & close one, send one back. Enter a cost and invoice number. Print a sheet of QR labels and scan one with a phone. | Empty the "new" tile each morning and close finished jobs. |
| **Technician** | 15 min, on their phone | My Jobs | Start a job, add a note (or a voice note), mark it done with what was done. | Work through their list and report each job. |
| **GR Officer** | 30 min | Government Relations (the expiry board), GR Tasks, Government Fees | Start a task from an expiring paper, mark it waiting for the government, record a fee with its SADAD number, finish a licence task with the new expiry date. | Keep the board free of red and record every fee. |
| **Marketing** | 45 min | Customers & Campaigns → Campaigns, Marketing (Instagram plan), Customer Inbox, Menu Screens | Download the file of the level marked **Up next** and record the send. Answer one customer in the inbox. Add a screen for a branch, set its playlist and link its TV with the code. | Run one campaign level and keep the inbox empty. Knows contact files are private and must be deleted after sending. |
| **HR Manager** | 90 min | HR Overview, Attendance today, Requests, Employees, Clock-in Phones, Attendance Months, Payroll, Employee Documents, Workplaces | Approve a phone, approve a leave request, open a file and add a document, give one person an employee login. Walk through the payroll steps on the demo. | Clear requests and phones daily and know the month-end payroll steps. |
| **Employee** | 10 min each, on their phone at the workplace | Clock In & Out, My Attendance, My Leave, My Payslips, My Requests | Clock in with the selfie (after HR approves the phone). Ask for a fix for a day. | Clock in and out alone. |

## 8. After go-live

- **Day 1**: stand with the branches and the warehouse for the first order cycle (order → accept → load → deliver → receive).
- **First week**: each morning, check that every branch sent its order and confirmed its receiving, that the CFO's approval list is cleared, and that the GR board has no red.
- **End of first week**: ask each role what was unclear and send the answers as a **Message** to that role, so everyone with the job gets it.
- **First month end**: sit with the accountant for Month-End and the books check, and with HR for the first payroll.
