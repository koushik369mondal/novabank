# NovaBank — Engineering Mistakes & Fixes Log

This log documents real bugs, design flaws, and integration mismatches encountered during the development of NovaBank and how each one was resolved.

---

## 1. Floating-Point Monetary Calculations & UI-Only Duplicate Account Guard

- **What Went Wrong:**
  - Early calculations in `mockApi.js`, `PassbookView.jsx`, `DashboardPage.jsx`, `DepositWithdrawForms.jsx`, and `QuickTransactionModal.jsx` added and subtracted currency using standard JavaScript floating-point numbers (`Number((balance + amount).toFixed(2))`), which risks IEEE-754 precision drift (such as `0.1 + 0.2 = 0.30000000000000004` or `19.99 * 100 = 1998.9999999999998`).
  - `CreateAccountForm.jsx` originally allowed creating multiple accounts for the same mobile number, and `mockApi.createAccount` did not enforce single-account-per-mobile in the service layer.
- **How It Was Fixed:**
  - Created an integer-paise monetary engine (`toPaise`, `fromPaise`, `addPaise`, `subtractPaise`, `computeDeposit`, `computeWithdrawal`, `computeReversalBalance`) in `client/src/services/bankingRules.js` and `server/src/lib/validation.js` using exact string decimal parsing.
  - Enforced `assertSingleAccountPerMobile` in both `bankingRules.js` / `mockApi.js` and atomically in DynamoDB via `TransactWriteCommand` (`attribute_not_exists(accountId)` on `UsersTable`).

---

## 2. Truncated Passbook Export/Totals & Narrow Centered Layout (`max-w-7xl`)

- **What Went Wrong:**
  - `DashboardPage.jsx` passed `paginatedTransactions` (only 10 items) to `PassbookView.jsx`, causing "Total Credits", "Total Debits", CSV exports, and printed passbooks to reflect only the active page instead of all filtered transactions.
  - `AppLayout.jsx` wrapped the header, `<main>`, and footer in `max-w-7xl mx-auto`, leaving wide empty margins on the left and right sides of desktop screens.
- **How It Was Fixed:**
  - Updated `PassbookView.jsx` to accept both `transactions` (10-per-page on-screen rows) and `allTransactions={filteredTransactions}` (used for summary totals, CSV export, and `@media print` full-statement output).
  - Replaced `max-w-7xl mx-auto` in `AppLayout.jsx` with a full-width desktop left banking sidebar (`lg:w-64 xl:w-68`) and fluid `w-full` main workspace.

---

## 3. Frontend Service Calling Non-Existent Backend Routes & Dropping KYC File Binary

- **What Went Wrong:**
  - The initial `bankService.js` stubbed real API calls to `/auth/me`, `/accounts/me`, `PATCH /accounts/${accountId}`, `/admin/accounts`, `/admin/transactions`, and `POST /accounts/${accountId}/kyc`. When audited against the actual SAM template (`server/template.yaml`), those routes did not match (`GET /accounts`, `GET /transactions`, `PUT /accounts/{id}`, `POST /accounts/{id}/freeze`, `POST /upload/presigned-url`).
  - `IdProofUpload.jsx` originally passed only `{ fileName, fileSize }` to `bankService.uploadIdProof`, dropping the actual `File` object needed for S3 upload.
- **How It Was Fixed:**
  - Aligned every method in `client/src/services/bankService.js` strictly with the verified routes in `server/template.yaml`, added data normalizers (`balancePaise -> balance`, `accountId -> id`, `transactionId -> id`), and implemented the 3-step KYC upload (`POST /upload/presigned-url` -> direct `FormData` S3 Presigned POST -> `PUT /accounts/{id}` with server-side `HeadObject` verification).
  - Created `client/tests/apiIntegration.test.js` wiring `bankService` + `apiClient` directly into the `server/src/handlers/*` Lambdas to catch contract drift automatically.

---

## 4. `samconfig.toml` Parameter Override Mix-Up & Windows Glob Script Failure

- **What Went Wrong:**
  - During `sam deploy --guided`, `server/samconfig.toml` saved `StageName="novabank_super_secret_jwt_key_2026"` instead of setting `JwtSecret`, which would fail CloudFormation parameter validation (`AllowedValues: [dev, staging, prod]`) and leave `JwtSecret` unset.
  - Running `npm run check` (`node --check src/lib/*.js src/handlers/*.js`) in `server/` failed on Windows `cmd.exe` with `ERR_MODULE_NOT_FOUND` because `cmd.exe` does not expand `*` globs before passing arguments to `node`.
- **How It Was Fixed:**
  - Fixed `server/samconfig.toml` (`StageName="prod"`) and created `deploy.ps1` to pass `StageName`, `JwtSecret` (prompted securely or via `$env:NOVABANK_JWT_SECRET`), and `AllowedOrigin` explicitly without storing secrets in files.
  - Updated `server/package.json`'s `check` script to list the explicit module paths so `npm run check` works across Windows, macOS, and Linux.

---

## 5. Missing `/admin` Role Route, Transaction Idempotency & Node ESM Import Extensions

- **What Went Wrong:**
  - Navigating to `/admin` as a customer hit the wildcard `<Route path="*" element={<Navigate to="/dashboard" />} />` instead of rendering an explicit `403 Access Denied` boundary.
  - Repeated transaction retries lacked `Idempotency-Key` deduplication in `server/src/handlers/transactions.js`.
  - In `client/src/services/bankService.js`, imports omitted `.js` extensions (causing `ERR_MODULE_NOT_FOUND` in Node ESM tests), and `apiIntegration.test.js` initially passed a plain `{ name, type, size }` object to `FormData` instead of a real `File` instance.
- **How It Was Fixed:**
  - Added `requiredRole` support in `ProtectedRoute.jsx` (rendering `HTTP 403 • Access Denied`) and registered `/admin` in `App.jsx`.
  - Added `Idempotency-Key` support (`TXN-<sha256>` deterministic key + `idempotentReplay` response) and `ExclusiveStartKey` paging loops in `server/src/handlers/transactions.js`.
  - Added explicit `.js` ESM extensions in `bankService.js` and used a real `new File(...)` in `apiIntegration.test.js`.
