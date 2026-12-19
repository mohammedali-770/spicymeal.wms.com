# Putting SpicyMeal ERP online

The goal: everyone opens **https://wms.spicymeal.com.sa** from any phone or computer.
Three people are involved; each step is short.

| Who | What | Time |
|---|---|---|
| You | Rent a small server | 10 minutes |
| Whoever manages spicymeal.com.sa | Add one address record | 2 minutes |
| You or IT | Run the setup on the server | 15 minutes |

---

## Step 1 — Rent a server (you)

Any provider with **Ubuntu 24.04** works. Simple choices:

| Provider | Plan | About | Where |
|---|---|---|---|
| DigitalOcean | Basic Droplet, 1 GB RAM | $6 / month (+ $1.20 for weekly backups) | Frankfurt or London |
| Hetzner | CX22 | €4–5 / month (+20% for backups) | Germany or Finland |

1. Create the account and add a payment card.
2. Create the server: **Ubuntu 24.04**, the smallest plan, the location nearest Saudi Arabia.
3. **Turn on the provider's automatic backups** (the extra $1–2). This keeps a copy of the whole server
   off the machine, in addition to the system's own daily backups.
4. Write down the server's **IP address** (four numbers, e.g. `164.90.12.34`).

> If company policy says data must stay in Saudi Arabia, ask IT first. Google Cloud (Dammam)
> and Oracle Cloud (Jeddah, Riyadh) have Saudi regions; the setup below works there too, but the
> accounts are more involved.

## Step 2 — Point the address at the server (domain manager)

Forward this message to whoever manages **spicymeal.com.sa**:

> Please add one DNS record for our new warehouse system:
>
> **Type:** A  **Name:** `wms`  **Value:** `<the server IP address>`  **TTL:** default
>
> This creates wms.spicymeal.com.sa. Nothing else on the domain changes.

> الرجاء إضافة سجل DNS واحد لنظام المستودع الجديد:
>
> **النوع:** A  **الاسم:** `wms`  **القيمة:** `<عنوان IP للخادم>`
>
> هذا ينشئ العنوان wms.spicymeal.com.sa ولا يغيّر أي شيء آخر في النطاق.

It can take from a few minutes to a few hours to take effect. Step 3 can run before that.

## Step 3 — Run the setup (you or IT)

Open the server's console (the provider's website has a **Console** button). The code on GitHub
is private, so the server first gets its own read-only key.

**3a. Make the server's key** — paste this, then copy the line it shows (starts with `ssh-ed25519`):

```bash
sudo apt-get update -y && sudo apt-get install -y git openssh-client && sudo mkdir -p -m 700 /root/.ssh && sudo ssh-keygen -q -t ed25519 -N "" -C spicymeal-server -f /root/.ssh/spicymeal_deploy && sudo cat /root/.ssh/spicymeal_deploy.pub
```

**3b. Allow it on GitHub** (you, as the owner): open the repository → **Settings** → **Deploy keys** →
**Add deploy key**. Title: `SpicyMeal server`. Paste the line. Leave **Allow write access** off.

**3c. Download and set up** — paste:

```bash
sudo env GIT_SSH_COMMAND="ssh -i /root/.ssh/spicymeal_deploy -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new" git clone -b development git@github.com:AhmedAldawood2025/spicymeal.wms.com.git /opt/spicymeal
sudo bash /opt/spicymeal/spicymeal-wms/deploy/setup-server.sh wms.spicymeal.com.sa
```

It installs everything, starts the system, and switches on HTTPS (the padlock) by itself as soon
as Step 2 has taken effect. At the end it shows:

- whether the address already points to the server, and
- **the temporary password for every account.** Copy them somewhere safe.

## Step 4 — Hand out the passwords

Give each person their own username and temporary password. At their first sign-in they choose
their own password. The list stays on the server in `/var/lib/spicymeal/new-passwords.txt`;
delete it once everyone has signed in:

```bash
sudo rm /var/lib/spicymeal/new-passwords.txt
```

---

## Later

| Task | Command (on the server) |
|---|---|
| Install the latest version | `sudo bash /opt/spicymeal/spicymeal-wms/deploy/update.sh` (backs up first) |
| Forgotten password | `sudo -u spicymeal -H env DB_FILE=/var/lib/spicymeal/wms.db node /opt/spicymeal/spicymeal-wms/scripts/reset-password.js jish` |
| Is it running? | `systemctl status spicymeal` |
| What went wrong? | `journalctl -u spicymeal -n 50` |

**Where things are**

- Database: `/var/lib/spicymeal/wms.db`
- Daily backups (newest 30): `/var/lib/spicymeal/backups/`
- Program: `/opt/spicymeal`
- The system restarts by itself if it stops, and starts by itself after the server reboots.

**Moving existing data to the server** (instead of starting empty): stop the service
(`sudo systemctl stop spicymeal`), copy your `wms.db` to `/var/lib/spicymeal/wms.db`, run
`sudo chown spicymeal:spicymeal /var/lib/spicymeal/wms.db`, then start it again (`sudo systemctl start spicymeal`).
For a real go-live, starting empty and entering an opening stock count is cleaner than using the demo data.

**Customers & Campaigns** needs four more settings on the server (LazyWait's address and read-only key, and two
keys that protect customer numbers). See `docs/CUSTOMERS-GUIDE.md`. Keep an offline copy of the two keys.
