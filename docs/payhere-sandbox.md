# PayHere Sandbox integration

Only `https://sandbox.payhere.lk/pay/checkout` is used. There is no production switch. Source references: https://support.payhere.lk/api-&-mobile-sdk/checkout-api and https://support.payhere.lk/sandbox-and-testing.

## Configuration required

Set these in your uncommitted .env (no credentials are currently configured):

    PAYHERE_SANDBOX=true
    PAYHERE_MERCHANT_ID=
    PAYHERE_MERCHANT_SECRET=
    APP_BASE_URL=
    PAYHERE_NOTIFY_BASE_URL=
    PLATFORM_COMMISSION_BPS=500
    BANK_ACCOUNT_ENCRYPTION_KEY=

Use a PayHere **sandbox** account. In its Integrations section obtain your Merchant ID, register the actual testing domain/app, obtain approval where required, and copy its domain-specific Merchant Secret. Never use NEXT_PUBLIC for the secret. APP_BASE_URL is the browser-facing app origin; PAYHERE_NOTIFY_BASE_URL must be a publicly reachable HTTPS origin routing to this same app/database. A local localhost origin alone cannot receive PayHere notifications. Configure a HTTPS preview deployment or tunnel yourself and register the matching domain with PayHere; no domain or credentials have been invented. Restart Next after changing .env.

Generate `BANK_ACCOUNT_ENCRYPTION_KEY` locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. Keep this base64-encoded 32-byte key stable and secret in your deployment secret store; losing or replacing it makes saved bank numbers and payout snapshots undecryptable. Never commit the generated value.

Before changing an existing bank encryption key, check whether `sitter_bank_account` contains encrypted records and whether any `sitter_payout` bank snapshots are encrypted. Retain the original key until all records are decrypted and re-encrypted under the new key in a controlled migration with a backup. If the original key is lost, existing encrypted account numbers cannot be recovered; ask sitters to provide bank details again and keep affected payouts on hold until verified. Never replace the key merely to fix an invalid configuration value.

`DATABASE_URL` and `AUTH_SECRET` are required. `PAYHERE_SANDBOX=true` uses sandbox credentials; set it to `false` only with production merchant credentials and a production HTTPS application URL. `PAYHERE_MERCHANT_ID` and `PAYHERE_MERCHANT_SECRET` must match the chosen environment. `APP_BASE_URL` is the browser-facing origin; `PAYHERE_NOTIFY_BASE_URL` must be a publicly reachable HTTPS origin for callbacks. `PLATFORM_COMMISSION_BPS=500` means 5% platform commission and 95% sitter share; the stored rate is snapshotted per verified payment. `DISPUTE_PERIOD_DAYS` defaults to the finance rule's configured fallback when omitted. Apply migrations with `npx prisma migrate deploy` and regenerate the client with `npx prisma generate`; never use `migrate reset` on an existing finance database.

## Files and routes

- `modules/payments/payhere-rules.mjs`: official uppercase MD5 initiation/notification checksums and constant-time signature comparison, sandbox endpoint and monotonic payment state rules.
- `modules/payments/payhere.service.js`: server configuration, owner-scoped initiation, booking-row serialization, authoritative outstanding amount, pending attempt reuse, verified callbacks, invoice references, notification idempotency.
- `app/api/payments/payhere/initiate/route.js`: authenticated POST with bookingId and validated billing phone/address/city/country. Identity/name/email come from the stored owner.
- `app/api/payments/payhere/notify/route.js`: public form-encoded POST, checksum/merchant/amount/currency/order/payment-ID validation; no session is expected from PayHere.
- `app/api/owner/payments/route.js`: owner-scoped real payment history/status polling.
- `app/api/owner/payments/invoice/route.js`: owner-scoped paid invoice details; unpaid/failed/other-owner references return no invoice.
- `components/bookings/payhere-button.tsx`: minimal billing inputs and official hosted POST form; no card collection.
- Existing checkout client retains summary and payment cards/layout, replacing mock card inputs with PayHere. Actual paid/outstanding amounts remain visible.
- Existing owner Payment History retains table/filter/pagination with persisted attempts instead of mock transactions.
- Existing invoice page retains layout/print controls, renders all saved service lines, and uses Print / Save PDF instead of a fake download alert.
- `app/(dashboard)/owner/payments/result/page.tsx`: return/cancel landing state polls the owner's persisted attempt, never writes payment success from a browser redirect.
- Existing booking formatter/checkout eligibility and payment panel display verified status and owner invoice links. The sitter's existing payment panel sees the same record without card data.
- `prisma/schema.prisma` and `prisma/migrations/20261120150000_payhere_sandbox/migration.sql`: existing payment model extended, no duplicate payment/invoice tables.
- `tests/bookings.integration.test.mjs`: isolated gateway scenarios alongside existing booking/inbox tests.

## Persistence and reliability

Payment fields added: unique gateway_order_id, unique gateway_payment_id, currency (LKR), gateway_status, verified_at and JSON billing customer. Existing transaction_ref is the gateway payment reference and invoice_number is the stable invoice ID (`INV-PH-<payment ID>`), assigned only on verified success. No card number/CVV/expiry or merchant secret is saved. Existing booking service snapshots supply invoice itemization. Owner/sitter names and pet profiles remain current related profiles; no extra historical profile snapshot model is introduced.

Pending attempts are reused with the same order and authoritative amount, so double-clicking or reopening checkout does not create competing attempts. Do not manually mark pending attempts paid/cancelled from the return URL. If a gateway callback never arrives, retry resumes that pending attempt; manual merchant reconciliation may be needed. Failed/cancelled verified attempts permit new attempts; pending/failed callbacks cannot overwrite success. Chargebacks use a separate payment status and block release. Refunds are administered through the finance APIs and completed only after manual confirmation of the PayHere reference. A callback causing overpayment is rejected for reconciliation rather than silently credited.

## Earnings release and sitter payouts

Verified payment creates one held sitter earning with a transaction-level commission snapshot. Booking completion records `completed_at`; it does not itself make funds withdrawable. An admin explicitly releases funds from `/admin/finance` after the backend confirms a completed booking, verified payment, held earning, and no active dispute or unresolved refund. The operation locks the booking, atomically updates the earning, records the admin and timestamp, writes an audit entry, and notifies the sitter. It makes the earning available inside PetSphere only; it does not transfer money.

Sitters manage one bank account from `/sitter/earnings`. Account numbers are encrypted with AES-256-GCM and ordinary responses expose only the last four digits. Each payout request snapshots the encrypted destination and its display details, so editing the sitter's current bank account cannot change an existing request. Sitter requests accept a positive partial amount, can allocate across multiple released earnings, reserve the balance immediately, and use a UUID idempotency key.

Admins review requests from `/admin/finance`, may reveal a request's full bank destination only through an audited admin endpoint, and can mark it processing, reject it with a reason, or confirm a manual transfer with its actual bank reference and transfer date. Rejection, cancellation, and failure release reservations; partial completed payouts do not mark an earning fully paid until its remaining balance is exhausted. Pending refunds/disputes cancel unprocessed requests and flag in-progress requests for review. A completed transfer is never erased or reversed by refund/chargeback reconciliation; any overpayment is surfaced as a payout recovery liability.

The booking remains confirmed/in_progress/etc. independently from payment. Success creates exactly one payment notification to the owner, not email/SMS. Duplicate callbacks do not duplicate invoice references or notifications. Queries use session ownership; callback queries use the verified merchant signature and stored order. Old non-gateway payments remain supported under the existing paid/completed conventions.

Service fees, taxes and discounts were not separately stored on bookings, so unknown breakdowns are labeled/omitted instead of fabricated. Invoice total paid is the payment amount (including partial payments); line itemization reflects the saved full booking service amounts. The persisted booking amount is never rewritten.

## Migration and testing

Migration commands:

    npx prisma migrate deploy
    npm run prisma:generate

Automated checks:

    node --test tests/bookings.integration.test.mjs tests/finance-rules.test.mjs tests/payhere-finance.test.mjs
    npx prisma validate
    npx eslint modules/finance/finance.service.js app/api/sitter/finance app/api/admin/payouts
    npm run build

The integration tests run actual Prisma queries and services against disposable PostgreSQL, with synthetic merchant credentials only in the isolated test. They cover booking/payment flows, fund release, the LKR 5,000.00 to LKR 4,750.00 earning split, partial and multi-earning payouts, idempotency, reservation restoration, encrypted bank snapshots, audited reveal, refund/chargeback blocking, and recovery liability. They do not contact PayHere or your live database.

No hosted PayHere transaction or real public callback was tested because all five required environment variables are missing. Follow the official Sandbox & Testing page for test cards (e.g. its Visa success test card), enter test data only on PayHere, and verify return, cancellation, failure and duplicate notifications after configuring credentials/public HTTPS. Never use a real card. No real money is charged by the sandbox. Live browser end-to-end success must not be claimed until that setup is complete.

## Validation scope

The migration must be applied to each configured database with `npx prisma migrate deploy` before deploying the new payout code. Local automated checks use a disposable PostgreSQL-compatible database and do not apply migrations to a configured or production database. Hosted PayHere sandbox end-to-end tests were not run; no live payment or bank transfer is performed by this workflow.
