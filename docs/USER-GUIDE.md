# vemail user guide

This walks the **administrator** through connecting vemail to Resend and a domain, then
covers everyday use for all users. No programming required.

## The idea

vemail turns Resend into a full inbox on your own domain: it **receives** mail (Resend
delivers inbound mail to a webhook vemail listens on) and **sends** mail (vemail calls
Resend's API). One Resend account powers the whole instance; you configure it once.

---

## 1. Create the admin account

On a brand-new instance the landing page offers **"Create the admin account"** — the first
account becomes the administrator. After that the page is sign-in only, and new people join
by invite.

## 2. Connect Resend

1. Create a free account at [resend.com](https://resend.com) and an **API key**
   (Dashboard → API Keys).
2. In vemail: **Settings → Administration → Resend connection**, paste the API key, and
   Connect. vemail validates the key, then stores it **encrypted**.

## 3. Add and verify your domain

1. In vemail: **Settings → Administration → Domains**, enter your domain (e.g.
   `example.com`) and Add. vemail registers it with Resend and shows the exact DNS records.
2. At your domain registrar / DNS host, add each record vemail lists:
   - an **MX** record (so mail for the domain is delivered to Resend),
   - a **TXT (SPF)** record authorising Resend to send for you,
   - **CNAME (DKIM)** records that sign your outgoing mail,
   - a **TXT (DMARC)** record telling receivers how to handle failures.
   Copy each value from the table (use the copy button).
3. Back in vemail, press **verify** on the domain until it flips to **verified** (DNS can
   take a few minutes to propagate).

You can add **multiple domains** — vemail only ever processes mail for domains you've added
here, so it's safe to reuse one Resend account for other things.

## 4. Set up the inbound webhook

Resend delivers received mail to vemail over a webhook.

1. In Resend: **Webhooks → Add Webhook**, and set the endpoint URL to
   **`<your public Convex HTTP endpoint>/resend-webhook`**. That HTTP endpoint is the
   Convex **site** origin (port 3211), which your deployment exposes publicly (see the
   README's "Expose both Convex ports"). It is **not** the same as the dashboard/API URL.
2. Subscribe the webhook to the email events (inbound `email.received` plus the delivery
   events `email.sent` / `email.delivered` / `email.bounced` / `email.complained`).
3. Copy the webhook's **signing secret** and paste it into vemail:
   **Settings → Administration → Resend connection → Webhook signing secret**. vemail uses
   it to verify every inbound request.

> **Why a signing secret matters:** Resend fans every account webhook out to *all* your
> endpoints regardless of domain. vemail verifies the signature and only processes mail for
> domains you've added, ignoring everything else.

## 5. Claim your addresses

**Settings → Your addresses** → pick a prefix and a verified domain (e.g. `me` +
`example.com` → `me@example.com`) and Claim. You can own several addresses (they all land in
your one inbox, and you can send from any of them). Give each a **signature** under
Signatures.

## 6. Invite other people

**Settings → Administration → Invites** → enter their email, Create invite, and share the
one-time link. They open it, set their own password and 2FA, and get their own private
inbox. They then claim their own addresses on your verified domains.

---

## Everyday use

- **Compose** (sidebar, or press `c`): pick the address to send from, write with the rich
  editor, attach files, and Send. There's a short **Undo** window after sending.
- **Read**: click a message for the full thread. Remote images are blocked until you choose
  to load them; a badge shows whether the sender passed SPF/DKIM/DMARC.
- **Reply** inline from the thread.
- **Organize**: star, archive, trash (auto-purged after 30 days), and colored **labels**.
  Select multiple messages for bulk actions.
- **Search** (`/`): full-text plus operators — `from:`, `to:`, `is:unread`,
  `has:attachment`, `label:name`.
- **Preferences** (Settings): display name, theme, undo-send window, and whether to block
  remote images by default.
- **Security** (Settings): enable TOTP two-factor and manage sessions. Backup codes are
  your email-free recovery path.

## Resend free-tier notes

Resend's free tier has daily/monthly **sending** limits and requires a verified domain.
For a personal or small-team inbox this is usually plenty; check your Resend plan if you
send at volume.
