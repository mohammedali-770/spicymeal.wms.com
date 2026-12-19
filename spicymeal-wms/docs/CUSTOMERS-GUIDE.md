# Customers & Campaigns — owner guide

The system builds one profile per customer mobile number from LazyWait orders and prepares WhatsApp campaign
files one level at a time. **It never sends a message.** You send each file from LazyWait's campaign screen with
SpicyMeal's WhatsApp Business number.

## Before the first use (once, on the server)

Four settings go in the server's secrets file `/etc/spicymeal/secrets.env` (one `NAME=value` per line,
`sudo chmod 600`, then `sudo systemctl restart spicymeal`). Never put them in the code or in chat:

| Setting | What it is |
|---|---|
| `LW_MCP_URL` | LazyWait's address for the ERP (ask LazyWait; the same one the Driver Tracker uses) |
| `LW_MCP_TOKEN` | A **read-only** key from LazyWait |
| `CRM_PHONE_HASH_KEY` | 64 random hex characters. Links new orders to existing customers |
| `CRM_PHONE_ENC_KEY` | 64 random hex characters. Encrypts the stored numbers |

Make each key with `openssl rand -hex 32`. **Keep an offline copy of both keys, apart from the backups.** If the
hash key is lost, new orders can no longer be linked to existing customers; if the encryption key is lost, no file
can be made from the stored numbers.

Optional: `CRM_CALLS_PER_NIGHT` (default 40000) and `CRM_CALL_GAP_MS` (default 50) limit how hard the nightly pull
reads LazyWait. Ask LazyWait what limit they want. At the default, the history from 1 January 2026 takes a few weeks
of nights; the newest 14 days are pulled again every night first.

Give the marketing person a login with the role **Marketing** (Users screen).

## Running one level

1. **Customers & Campaigns → Campaigns → Build.** Build Campaign 4 first (Campaigns 1, 2 and 3 leave out its
   customers). The list is frozen on the newest complete day and split at random into levels.
2. For a discount campaign, **create the discount in LazyWait first** (BACK10, SAVE15, "WhatsApp 15%").
   The system cannot create it.
3. Open the campaign and press **Get the file** on the level marked *Next*. Give the planned send day when asked
   (the offer's last valid day is printed in the file). The level is checked again and the file downloads (.xlsx).
   Do not save it as CSV: Excel breaks the numbers.
4. In LazyWait, upload the file, choose the approved template, and **name the campaign with the level's code**,
   for example `SM-C3-L02`. Send between 12:00 and 21:00.
5. The next morning the level shows as *Sent* with LazyWait's delivery counts (or press **Mark as sent**).
6. **14 days later**, press **Measure**. You see how many of the messaged people came back, against people of the
   same campaign not messaged yet. "Unclear" means the difference could be chance.
7. Press **Decide**: run the next level, change one thing and test it on the next level, or stop.

## What the numbers mean

- Revenue is before VAT and after discounts. It is not profit. Spend is incl. VAT.
- Customer figures cover only orders that carry a customer's number (see "Sales that carry a customer number").
- A result shows who came back. Only the comparison with people not messaged says whether the message helped.

## Opt-outs

Customers & Campaigns → Opt-outs. Paste the numbers that asked to stop, one per line. An opt-out is permanent.
