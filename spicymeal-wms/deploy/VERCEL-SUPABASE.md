# Running on Vercel and Supabase

The same code runs in two ways:

- **On one computer** (`npm start`): SQLite file in `data/`, timers inside the server, daily backup files. Nothing changes here.
- **On Vercel with Supabase Postgres**: set `DATABASE_URL` and the server uses Postgres instead.

## How it works

- `pg/schema.sql` holds the tables for Postgres. It is built from the SQLite tables: after changing tables in `src/db.js`, run `npm run pg:schema` and commit the result. The server applies it on start when it has changed.
- `pg/compat.sql` adds the few SQLite functions the queries use (`date(x, '+3 hours')`, `strftime`, `julianday`, `printf`, case-insensitive `NOCASE`).
- `src/pgsync.js` gives Postgres the same `db.prepare(sql).get/all/run` calls as SQLite, so the rest of the code is unchanged. A worker thread (`src/pgworker.js`) holds the connection and the server waits for each answer.
- Photos and documents are kept in the `file_store` table (Vercel has no lasting disk).
- Backups: Supabase keeps daily backups of the database (Pro plan). `npm run backup` does nothing on Postgres.

## Supabase

Project `spicymeal-wms` (Frankfurt, eu-central-1). Everything lives in the schema `wms`, owned by the login role `wms_app`
(not the `public` schema, so the Supabase Data API does not expose it).

`DATABASE_URL` uses the **session** pooler (port 5432), not the transaction pooler (6543): the server uses a session lock while it sets up the database.

## Vercel

- Root directory: `spicymeal-wms`. No build step. `api/index.js` answers every request (`vercel.json` sends all paths to it). Region `fra1`, next to the database.
- Environment variables:

| Name | Value |
|---|---|
| `DATABASE_URL` | `postgresql://wms_app.<project-ref>:<password>@<pooler-host>:5432/postgres` |
| `DATABASE_SSL` | optional. Not set: the database server's certificate is checked, and if the check fails the server still connects and says so in the log. `verify`: only a valid certificate is accepted (recommended once the log shows no such line). `no-verify`: not checked |
| `CRON_SECRET` | a long random value |
| `PUBLIC_URL` | the address people open, for example `https://erp.example.com`: links the system sends always use it |
| `COOKIE_SECURE` | `1` |
| `TRUST_PROXY` | `1` |
| `NODEJS_HELPERS` | `0` (the server reads request bodies itself) |
| `ZATCA_LIVE` | leave it out while the ERP's POS is a test system. `1` lets the office choose ZATCA's real system in Branch POS, ZATCA. From then on each linked till reports its sales as real tax invoices, so set it only on the day a branch stops reporting from LazyWait |
| `MAIL_KEY` | a long random value (encrypts the mailbox passwords of the Email screen; never change it once mailboxes are connected, or everyone must enter their mailbox password again) |

WhatsApp (optional, for notifications and quotation requests to suppliers): `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`,
`WHATSAPP_APP_SECRET` and `WHATSAPP_VERIFY_TOKEN`. To send quotation requests from separate numbers, add
`WHATSAPP_PHONE_NUMBER_ID_WAREHOUSE` and/or `WHATSAPP_PHONE_NUMBER_ID_FACTORY` (numbers of the same WhatsApp Business
account). Then switch each use on under Administration, WhatsApp.
Campaigns are sent from `WHATSAPP_PHONE_NUMBER_ID_MARKETING` when it is set, otherwise from the company number. A separate number is safer:
if customers block or report offers, the number that carries staff and supplier messages is not touched. They also need `CRM_PHONE_ENC_KEY`,
the `/api/cron/minute` job, and the administrator's switch in Customers & Campaigns, Campaigns.

LazyWait needs no environment variable: the administrator presses **Connect LazyWait** in Settings once, and the sign-in is kept
encrypted in the database with a key derived from `CRON_SECRET` (so changing `CRON_SECRET` means connecting LazyWait again).
Optional: `LW_TOKEN_KEY` (64 hex characters) to use a separate key, and `PUBLIC_URL` (e.g. `https://spicymeal-wms.vercel.app`)
if LazyWait must send the browser back to an address other than the one the administrator opened.
`PUBLIC_URL` is also the address the AI gives customers for the public information pages (`/info/...`); without it the AI
answers from the pages but gives no link.
`LINKS_URL` (optional, e.g. `https://links.example.com`) is a shorter web address for Marketing's short links (`/go/...`) and link
page (`/links`), pointed at this same project; without it the links use the address the person opened the ERP at.
`LINKS_PAGE_URL` (optional) is the public website's links page that the Links tab opens and copies; without it, `https://www.spicymeal.com.sa/links`.

## Upload size

Vercel refuses any request body over 4.5 MB before the ERP sees it, with its own error page. Every screen that sends a file in one
request (finance documents, HR documents, statement and LazyWait imports) keeps the body under 4 MB (`UPLOAD_MAX` in `public/app.js`):
photos are made smaller in the browser first, and a file still too large is refused with a clear message. Larger files go up in parts
(menu screens, maintenance media). A larger route limit in `src/server.js` (`maxBody`) only matters on one computer.

## Scheduled jobs

What the timers did on one computer is called from Supabase (`pg_cron` + `pg_net`):

- every hour: `GET https://<app>/api/cron/hourly` (maintenance due, recurring payments, books, reminders)
- every minute: `GET https://<app>/api/cron/minute` (reminders, WhatsApp messages waiting)

Both send `Authorization: Bearer <CRON_SECRET>`; without it they answer 401.

## Passwords

On the first start every account that still has the built-in default password gets a random one. Issue real temporary passwords with
`DATABASE_URL=... npm run reset-password -- --all` (they are shown and saved in `data/new-passwords.txt` on the computer that runs it).

## Tests on Postgres

```bash
psql -d wms_test -f pg/compat.sql         # once
TEST_DATABASE_URL=postgresql://localhost/wms_test npm test
```

Each test gets its own empty schema. The SQLite file-backup test is skipped there.
If the local Postgres asks for a password, put the user and password in the address (`postgresql://user:password@localhost/wms_test`).

## One writer at a time

SQLite lets one write transaction run at a time. On Postgres every app transaction (`BEGIN IMMEDIATE` in `src/db.js`) takes the
same transaction lock (`pg_advisory_xact_lock(727002)`, added in `src/pgsync.js`), so two Vercel functions that change stock at the
same moment run one after the other instead of both reading the old quantity. The lock ends with the transaction.

## Authenticator codes

Administrators, the CFO, the HR manager and accountants need an authenticator code at sign-in (`src/mfa.js`; the last
three since 26 December 2026). Right after this is deployed, each of them should sign in on the website and scan the QR code at once: until they do, their password alone opens the setup screen.

Locked out (lost phone, and no other administrator to reset it): set `ADMIN_MFA=off` on the server, sign in, have the
authenticator reset or set up again, then remove `ADMIN_MFA` at once. The tests run with it off (`test/setup.js`),
except `test/mfa.test.js`.

## Spicy Meal App

The Spicy Meal App screens read the customer app's own Supabase project. Set, on the server only (never `VITE_` or in
code): `SMA_SUPABASE_URL` (`https://<ref>.supabase.co` of the app) and `SMA_SERVICE_ROLE_KEY` (the app's service key,
mark it sensitive). Without them the screens say the app is not connected and nothing else changes.

`SMA_SUPABASE_URL` with `SMA_PUBLIC_KEY` (the app's publishable key, `sb_publishable_...`, which every copy of the app already
carries; not a secret, but kept out of the code) is enough for the branches and opening hours on the public pages `/info/branches`
and `/info/hours` and in the AI's answers. It reads only what any visitor of the app may read.

Edits also need an app administrator account for the ERP, set up by the app owner in the app (not by code):

1. In the app, create a user (for example `erp@spicymeal.com.sa`) with a strong password and give it the admin role.
2. Enrol one authenticator (TOTP) factor for it and keep its secret (the base32 text behind the QR code).
3. Have another app administrator confirm (pin) that factor, as for any new admin.
4. Set on the ERP server, all sensitive: `SMA_ERP_EMAIL`, `SMA_ERP_PASSWORD`, `SMA_ERP_TOTP_SECRET`.

Without these the Spicy Meal App screens stay view only.

The delivery map (`#/sma-map`) is Google Maps and needs `GOOGLE_MAPS_KEY`, a **browser** key (the app console's own key can be
used). Everybody who may open the map can see this key, so its protection is in Google Cloud: under **Credentials**, open the
key, and under **Application restrictions > Websites** add `https://<this site>/*`. Under **API restrictions** it needs Maps
JavaScript API and Places API (New). Without the key the map page says it is missing; the other screens are not affected.

## Menu screens file storage

The pictures and videos of the menu screens can be kept in Supabase Storage instead of the database, so the TVs download
them straight from Supabase and videos pass through neither Postgres nor the Vercel function. Set, on the server only
(never in code), for Production:

- `MS_STORAGE_URL`: the ERP project's own address, `https://<ref>.supabase.co` (Supabase → Project Settings → Data API).
- `MS_STORAGE_KEY`: a secret key of that project (Supabase → Project Settings → API keys → secret key, or the legacy
  `service_role` key). Mark it sensitive.
- `MS_STORAGE_BUCKET` (optional): the bucket's name; `menu-screens` when left out.

Then deploy. The server makes the bucket itself, private, the first time a file is uploaded; nothing has to be created in
Supabase by hand. Without the two settings nothing changes: files stay in the `file_store` table. Files uploaded before
the settings were added stay where they are and keep playing; new uploads go to the storage. If the settings are
removed later, files kept in the storage cannot be read until they are back.

The same bucket holds what each linked TV plays, as two small files per screen under `feeds/` (the feed and its version).
A TV reads the version file once a minute straight from Supabase and reports to the ERP every 5 minutes, which keeps the
ERP inside Vercel's free function calls: about 8,640 calls a month per TV. Without the two settings a linked TV asks
the ERP every minute instead (about 43,200 calls a month per TV), so set them before many TVs are linked.

## AI (Claude)

The AI features (Daily Brief, reading receipts, email helper, Ask the ERP) call the Claude API from the server only. Set `ANTHROPIC_API_KEY` (from the Claude
Console, mark it sensitive) in Vercel, then switch AI on in **AI Settings**. Without the key, or while AI is off, nothing
is sent and nothing is spent. The monthly cap in AI Settings stops calls once it is reached. The brief is written by
the hourly job.

## Customer Inbox (Instagram, Google Maps reviews, WhatsApp)

Off until the keys are set and the administrator connects the accounts under **Customer Inbox, Connections**, which also
shows the exact addresses to enter at Meta and Google.

| Name | Value |
|---|---|
| `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` | the Meta app's own App ID and App secret, from App settings, Basic (sensitive). Not the separate Instagram app ID |
| `INSTAGRAM_LOGIN_CONFIG_ID` | the number of the login configuration (Use cases, Instagram, API setup with Unified login). Not a secret |
| `INSTAGRAM_VERIFY_TOKEN` | a password you choose; the same one goes in the Meta webhook form |
| `GOOGLE_BUSINESS_CLIENT_ID`, `GOOGLE_BUSINESS_CLIENT_SECRET` | an OAuth web client in Google Cloud (sensitive), after Google approves access to the Business Profile APIs |
| `SOCIAL_TOKEN_KEY` | optional, 64 hex characters: a separate key for the saved sign-ins. Without it the key comes from `CRON_SECRET`, so changing that means connecting again |

- WhatsApp uses the four `WHATSAPP_*` keys above. Only one system can receive a number's messages: disconnect any other
  system first. In Meta, set the webhook to `/api/whatsapp/webhook` and subscribe to `messages`.
- Instagram needs a professional account inside the business portfolio that owns the Meta app. New Meta apps only offer "Unified login":
  its configuration needs `instagram_basic`, `instagram_manage_messages` and `instagram_manage_comments`, the Instagram account as asset and
  a system-user token that never expires. Add the sign-in address there, and the webhook with the fields `messages` and `comments`.
  To publish the posts of the Post plan, add `instagram_content_publish` and `pages_read_engagement` to that configuration and connect again;
  the files need the file storage (`MS_STORAGE_URL`, `MS_STORAGE_KEY`), from which Instagram fetches them. "Allow access to messages" must be on in the Instagram app. Our own account needs no App Review.
- Google: the OAuth app must be published, because sign-ins of an app left in "Testing" end after 7 days.
- Reviews are read, and the AI answers prepared, inside `/api/cron/minute`. The AI also needs `ANTHROPIC_API_KEY` and its switch in AI Settings.

## Call Centre (Yeastar P-Series phone system)

Works without any key: calls are then written down by hand. It needs the customer keys `CUSTOMER_KEY_SECRET` and
`CRM_PHONE_ENC_KEY` (the same ones Customers & Campaigns uses).

To have calls appear by themselves, add a webhook in the phone system (Integrations, API, Webhook) to
`/api/calls/webhook`, method POST, events 30011 and 30012, with a secret, and set the same secret here as
`YEASTAR_WEBHOOK_SECRET` (sensitive). Messages without the right signature are refused. Then add one extension per phone
under **Call Centre, Settings**. The reminders run inside `/api/cron/minute`.
## Loyalty Cards
The cards need `CUSTOMER_KEY_SECRET` and `CRM_PHONE_ENC_KEY` (the keys of Customers & Campaigns, `docs/CUSTOMERS-GUIDE.md`). Without them
no card can be opened. Marketing then sets the rules and switches the cards on. The phone wallets are kept up to date from the
address the rules were saved from, so save them on the live site.
The phone wallets are optional. Each button stays hidden until all of its keys are set (all sensitive; a certificate or key may be the
PEM text or base64 of it):
| `APPLE_PASS_TYPE_ID`, `APPLE_TEAM_ID` | the Pass Type ID (`pass.…`) made in the company's Apple developer account, and the team's ID |
| `APPLE_PASS_CERT`, `APPLE_PASS_KEY` | the certificate made for that Pass Type ID and its private key. It ends after about a year: renew it before then |
| `APPLE_WWDR_CERT` | Apple's own intermediate certificate (Worldwide Developer Relations, G4) |
| `GOOGLE_WALLET_ISSUER_ID` | the issuer number of the company's Google Wallet issuer account (free; Google approves it before customers can use it) |
| `GOOGLE_WALLET_KEY` | the JSON key of a Google Cloud service account that was added to that issuer account |

## LazyWait jobs (Delivery drivers, Sales Intelligence, Customers & Campaigns)

They run inside `/api/cron/minute` and do nothing until the administrator connects LazyWait in Settings (or a fixed key is set).
Customer insights also needs its own keys (see `src/crmcore.js`). A call has 60 seconds, so the sync works in pieces: each call
works for at most `LW_BUDGET_MS` (default 40000 ms, never past the minute job's own deadline, `MINUTE_BUDGET_MS`, default 50000 ms), keeps where it stopped on its run (`lw_sync_runs.resume`), and the next minute
goes on from there. A call that Vercel cuts off is continued too, once its heartbeat is older than 75 seconds. Order each minute:
an unfinished pass, the hourly pass, the backfill (one week per run), then after 05:30 Riyadh the night detail pass (up to
`SI_DETAIL_PER_NIGHT`, default 20000 orders, over as many minutes as it needs), the day check, and the menu with the alerts.
Till Sales (`src/lwdays.js`) takes every second (odd) minute while it has a day to read: yesterday from 05:30 Riyadh, then the days
back to the first of the month (`LW_DAYS_FROM`, YYYY-MM-DD, starts it earlier).
While a delivery drivers history rebuild is running (asked for on its Collection tab), every second minute reads one of its days
instead of the orders sync.

## Watching it from outside

`GET https://<address>/api/health` needs no sign-in. It answers 200 when the database answers and both jobs ran lately, and
503 when not. Point an uptime monitor at it (every 5 minutes) and give it the e-mail or phone of the person who should hear.
The bell inside the ERP cannot tell anybody when the ERP itself is down.
