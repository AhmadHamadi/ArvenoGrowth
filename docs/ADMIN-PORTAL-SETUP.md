# Admin portal: setup and use

The portal has three parts: the admin area at `/admin`, client signing at `/sign/<token>`, and their API (`api/admin.js`, `api/sign.js`). The code is in `lib/admin/`, `src/admin/` and `src/sign/`.

## Run it on your computer

Use Node 22.

```bash
npm ci
npm run dev
```

Open http://localhost:5173/admin. `npm run dev` serves the website, the portal and every `/api` route together. Restart it after editing anything in `api/` or `lib/`.

- **Database:** the first visit creates an embedded Postgres in `.data/pglite/` and adds the tables. Nothing to install. The data stays there between restarts.
- **Login:** put `CONTRACT_ADMIN_USERNAME` and `CONTRACT_ADMIN_PASSWORD` in `.env.local`. Without them, the username is `Admin` and a random password is saved in `.data/admin-password`.
- `.env.local` and `.data/` are ignored by git. Never commit them.
- `npm run db:status` shows the row count of each table, and `npm run db:migrate` applies pending migrations. Stop `npm run dev` first when using the embedded database, because only one program can open it at a time.

## Go live: one-time steps

### 1. Create the database (Neon, through the existing Vercel account)

```bash
npm i -g vercel
vercel link            # pick team "ArvenoGrowth", project "arveno-growth"
vercel integration add neon --name arveno-contracts-db --plan free -e production -e preview
```

Or in the dashboard: Vercel, then Storage, then **Neon**, Free plan, connected to `arveno-growth` for Production and Preview. If Vercel asks for billing confirmation, stop and check with Ahmad.

This adds `DATABASE_URL` / `POSTGRES_URL` to Vercel. The tables are created on the first request. Until then the portal shows "Database not connected yet" and saves nothing.

Preview and Production share this database unless you give Preview its own Neon branch, so test contracts made on a preview also appear in production.

### 2. Add the environment variables in Vercel

| Variable | Needed | Value |
|---|---|---|
| `CONTRACT_ADMIN_USERNAME` | Yes | `Admin` (case-sensitive) |
| `CONTRACT_ADMIN_PASSWORD` | Yes | A strong password that is not used anywhere else |
| `ADMIN_SESSION_SECRET` | Yes | 32+ random characters. Make one with the command below |
| `GOOGLE_DRIVE_CONTRACTS_FOLDER_ID` | For Drive | The Contracts folder ID: the last part of its Drive address. Keep it out of the code, because the repository is public |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | For Drive | See step 3 |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN` | For Drive | Alternative, see step 3 |
| `RESEND_API_KEY`, `RESEND_FROM`, `MAIL_TO` | For email | Already used by the website. Sends the signing link to the client and a notice to you when they sign |

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Redeploy after adding them. Changing the password or the session secret signs everyone out.

### 3. Connect Google Drive (optional)

Without this, signing still works and every signed PDF can be downloaded from `/admin`.

**Option A: service account**
1. In Google Cloud, create or choose a project and enable the **Google Drive API**.
2. Create a service account, then create a JSON key for it.
3. Put the whole JSON (or its base64) in `GOOGLE_SERVICE_ACCOUNT_JSON`.
4. In Google Drive, open the **Contracts** folder, choose Share, add the service account's `client_email`, and give it the **Editor** role (Content manager in a shared drive).

A service account has no storage of its own. If Contracts is in a normal My Drive, PDF uploads can fail with a storage-quota error. Use Option B, or move Contracts to a shared drive.

**Option B: sign in as the Google account that owns the folder**
1. In the same Google Cloud project, set up the OAuth consent screen and create an OAuth client. Publish the app: refresh tokens for an app left in "Testing" expire after 7 days.
2. Authorize it once as the folder owner with the scope `https://www.googleapis.com/auth/drive` and offline access, and copy the refresh token.
3. Set the three `GOOGLE_OAUTH_*` variables. They are used instead of the service account when all three are present.

### How Drive is organized

```
Contracts/
├── <Client Business Name>/
│   ├── YYYY-MM-DD - <Client> - <Package or "Marketing Services"> - Signed Agreement.pdf
│   └── YYYY-MM-DD - <Client> - <Package> - Signed Agreement (Google Doc)
└── _Unfiled (upload errors)/     only if a client folder could not be created
```

The date is the signing date in Eastern Time. A second contract with the same name gets its reference added, such as `(AG-2026-0007)`. The PDF is the official record and the Google Doc is a copy for reference. **Retry Drive filing** adds only what is missing, and moves files out of `_Unfiled` once the client folder exists.

## Using the portal

1. **Settings:** choose the default signer, draw or upload the Arveno signatures, and set the starting values for the setup discount (percent, date, on or off). You can change them on each contract.
2. **New contract:** enter the client, tick the services (or start from a package, or add your own service), and type the monthly and setup fee. The fees are split evenly across the services. Open **Change the price of each service** to set them yourself, and the total updates. An agreement can't be created unless the prices add up.
   - The agreement's **Scope of Work and Price Breakdown** lists what each service includes, its setup price, its monthly price, any discount, and what the client pays and when.
   - Switch on only what applies: **Setup in 7 days, or setup is free**, the **ROI Guarantee** (a pause in billing, not a refund; it needs CRM and lead tracking) and a **setup discount** with its own sign-by date.
   - The preview is the exact agreement. **Create and email to client** freezes the text, signs it for Arveno and emails the client a link that lasts 7 days. **Create link only** gives you the link to send yourself.
   - Emails only go out from the live site, so a test copy can never email a client.
3. **Copy the link right away.** Only a fingerprint of the link is stored, so it can't be shown again after you reload. If you lose it, use **Renew link** or **Email signing link**. Both replace the old link.
4. The client reads and signs on any device, then downloads the signed PDF.
5. The client moves from Lead to Contract Sent to Active Client automatically. You can change the status at any time.

Good to know:
- **Setup offer:** the discount counts only if the client signs by the deadline. After that, the client is shown the regular setup fee and has to review the agreement again before signing.
- **Revoking a signed agreement's link** only stops the client's download. The agreement stays signed.
- **USD and CAD** totals are shown separately and never added together.
- **7-day promise:** the clock starts on the setup start date, or once the client has signed and made the first setup payment, whichever is later.
- The service descriptions and the template live in `lib/admin/contract-model.js`. Changing it affects new agreements only. The repository is public, so never put real prices in it: they are typed on each contract.

## Later: Stripe

Version 1 has no payments. A later version could create a Stripe Checkout link for the setup fee after signing. The place for it is `afterSigning()` in `lib/admin/filing.js`, as one more step that can fail without affecting the signature. Store the link in new nullable columns on `arveno_contracts`, added by a new file in `db/migrations/`. Don't reuse or change the existing `STRIPE_*` variables without checking with Ahmad.
