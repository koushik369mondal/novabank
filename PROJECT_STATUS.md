# NovaBank — Project Status & Technical Audit

**Audit Date:** December 7, 2026  
**Project Root:** `novabank` (`package.json`: `novabank@0.0.0`, private)  
**Stack:** React `^19.3.1`, Vite `^8.4.0`, Tailwind CSS `^4.3.5` (`@tailwindcss/vite`), React Router DOM `^7.18.7`, Axios `^1.22.0`, Lucide React `^1.88.0`, Oxlint `^1.94.0`

---

## 1. Existing Functionality

### 1.1 Architecture Overview
The frontend follows a layered React SPA structure:
- **Entry & Routing:** `src/main.jsx` mounts `src/App.jsx`, which wraps `BrowserRouter` inside `AuthProvider`.
- **Global Auth & Banking State:** `src/context/AuthContext.jsx` and `src/context/useAuth.js` manage `user`, `accounts`, `primaryAccount`, `transactions`, `initializing`, `overviewLoading`, `isAuthenticated`, and `isAdmin`.
- **Service Abstraction:** `src/services/bankService.js` routes all API calls either to `src/services/mockApi.js` (when `isMockMode` is true) or `src/services/apiClient.js` (Axios instance configured for `VITE_API_BASE_URL`).
- **Layout & Guards:** `src/components/layout/ProtectedRoute.jsx` gates authenticated routes; `src/components/layout/AppLayout.jsx` provides the responsive header, navigation, sandbox indicator, user badge, and footer.
- **UI Primitives & Utilities:** `src/components/ui/` (`Alert`, `Badge`, `Button`, `Card`, `Input`, `Modal`, `Select`), `src/utils/formatters.js`, and `src/utils/validators.js`.

### 1.2 Implemented Features (Mock Mode)
- **Authentication & Sandbox Access (`src/pages/LoginPage.jsx`, `src/services/mockApi.js`):**
  - Sign In and Register tabs with `Customer` (`user`) and `Administrator` (`admin`) role selection.
  - Client-side validation for full name, 10-digit mobile number, and password (with show/hide toggle).
  - SHA-256 password hashing via Web Crypto (`digestSecret`) in `mockApi.js` and `localStorage` session persistence (`novabank_mock_session`).
  - One-click Sandbox Quick Sign-In (`Demo Customer` / `Demo Admin`) when `isMockMode` is enabled.
- **Customer Dashboard (`src/pages/DashboardPage.jsx`):**
  - Multi-account switcher dropdown when a user holds more than one account.
  - Hero balance card with balance hide/reveal toggle, account number mask/reveal toggle, copy-to-clipboard button, and account status badge (`Active` / `Frozen`).
  - Quick Deposit and Withdraw modal (`src/components/banking/QuickTransactionModal.jsx`) with preset amounts (`$100`, `$250`, `$500`, `$1000`), channel selection, remarks, and frozen-account guard.
  - Account Holder Information card displaying holder name, formatted mobile, branch/routing (`NVBK...`), and KYC verification badge.
  - **Transactions View (`src/components/banking/TransactionTable.jsx`):** Responsive desktop table and mobile card list with search (ID, remarks, mode, amount), type filter (`All Types`, `Deposits`, `Withdrawals`), status filter (`Completed`, `Flagged`, `Reversed`), and pagination (`10` per page via `src/components/banking/Pagination.jsx`).
  - **Digital Passbook View (`src/components/banking/PassbookView.jsx`):** Chronological debit/credit/running-balance table with filtered summary totals, CSV export, and browser print support (`@media print` / `.no-print`).
- **Account Management (`src/pages/ManagePage.jsx`):**
  - Section filter tabs (`All Controls`, `Accounts & Transfers`, `KYC & Profile`, `Admin Controls`).
  - **Create Bank Account (`src/components/manage/CreateAccountForm.jsx`):** Provision new accounts (`Premier Savings`, `Platinum Checking`, `Salary Direct`, `Business Reserve`) with branch selection, optional nickname, and opening deposit (`$0`–`$500,000`).
  - **Deposit & Withdraw Forms (`src/components/manage/DepositWithdrawForms.jsx`):** Dedicated side-by-side deposit and withdrawal forms with validation and account selection.
  - **ID Proof & KYC Upload (`src/components/manage/IdProofUpload.jsx`):** Document type/number inputs, drag-and-drop/file picker (`.pdf`, `.png`, `.jpg`, `.webp`, max 5 MB), and KYC status display (`Not Submitted`, `Pending Review`, `Verified`).
  - **Edit Account Details (`src/components/manage/EditAccountForm.jsx`):** Update full name, mobile number, email, residential address, and primary account nickname.
- **Admin Controls (`src/components/manage/AdminControls.jsx`):**
  - Role check displaying an informational guard card for non-admin users.
  - Global account table with Freeze (with reason modal) / Unfreeze controls and one-click KYC `Approve` for `Pending Review` accounts.
  - Global transaction oversight table with status tabs (`All`, `Completed`, `Flagged`, `Reversed`) and `Approve`, `Flag`, and `Reverse` actions (with balance adjustment in `mockApi.js`).

### 1.3 Build & Lint Health
- `npm run lint` (`oxlint`): **0 warnings, 0 errors** across 31 files.
- `npm run build` (`vite build`): **succeeds** (`dist/` generated in ~572ms).

---

## 2. Missing Functionality

### 2.1 Core Banking Features
- **Account-to-Account / Peer-to-Peer Transfers:** Only self-deposits and self-withdrawals exist; there is no internal transfer between a user's own accounts or external transfer to another account number/recipient.
- **Full Statement / Passbook Export:** `PassbookView` receives `paginatedTransactions` (max 10 rows) instead of `filteredTransactions`, so CSV export, print view, and credit/debit summary cards only reflect the current page rather than the full statement.
- **Date Range & Amount Range Filtering:** Transaction search/filtering lacks date-range (`from` / `to`) filtering.
- **Account Lifecycle Management:** No option to close/deactivate a bank account or request account statements by month.

### 2.2 KYC & Profile Features
- **Actual File Upload & Document Inspection:** `IdProofUpload.jsx` validates `selectedFile` locally but only sends metadata (`fileName`, `fileSize`) to `bankService.uploadIdProof`. No `FormData` upload or S3 presigned URL flow exists, and admins cannot preview/download uploaded KYC documents.
- **KYC Rejection Workflow:** `AdminControls.jsx` can only approve (`Verified`) pending KYC submissions; there is no `Reject` action or rejection-reason feedback loop.
- **Multi-Account KYC & Nickname Editing:** `IdProofUpload.jsx` and `EditAccountForm.jsx` are hardcoded to `primaryAccount` (`accounts[0]`), preventing management of secondary accounts.
- **Auth Self-Service:** No "Forgot Password", password reset, change password, or email/OTP verification flows.

### 2.3 Admin & Operations Features
- **Admin Pagination & Search:** `AdminControls.jsx` hard-slices transactions to the first 12 records (`.slice(0, 12)`) with no search bar, account filter, or pagination.
- **User Directory:** Admins cannot view registered users who have not yet provisioned a bank account, nor manage user roles/suspension.
- **Audit Trail:** No admin activity log tracking who froze/unfroze accounts, approved KYC, or reversed transactions.

### 2.4 Backend & Testing Infrastructure
- **No Backend Implementation:** No AWS API Gateway / Lambda backend code exists in the repository; `.env` is absent and `VITE_API_BASE_URL` in `.env.example` is blank.
- **No Automated Tests:** No unit, integration, or end-to-end test suite (`vitest`, `@testing-library/react`, `playwright`) is configured.

---

## 3. Technical Problems

### 3.1 Security & Authentication Bugs
1. **Self-Assignable Admin Role on Registration (`src/pages/LoginPage.jsx`, `src/services/mockApi.js`):** Anyone can select the `Administrator` tab on the Register screen and create an admin account (`role: 'admin'`). Even in a demo, this is a privilege escalation risk if mirrored by the backend.
2. **No 401 / Token Expiry Interceptor (`src/services/apiClient.js`):** The Axios response interceptor normalizes HTTP errors but does not clear `novabank_auth_token` or trigger logout when a backend returns `401 Unauthorized`.
3. **Auth / Overview Partial Failure (`src/context/AuthContext.jsx`):**
   - `loadOverview` has `try ... finally` with no `catch`. If `getAccountOverview` fails during `restoreSession`, `user` remains set while `accounts`/`transactions` stay empty.
   - `bankService.getSession()` assumes `/auth/me` returns the `user` object directly (`return { token, user }`), whereas `/auth/login` and `/auth/register` are assumed to return `{ token, user }`. Any wrapper mismatch breaks session restore.
4. **No Admin Route/Service Guard:** `ProtectedRoute.jsx` only verifies `isAuthenticated`. Non-admin users can still navigate to `/manage` and open the Admin tab (only hidden behind a client-side `if (!isAdmin)` render check).

### 3.2 Routing & Navigation Bugs
1. **Deep-Link Redirect Lost After Login (`src/pages/LoginPage.jsx`):** `ProtectedRoute.jsx` passes `state={{ from: location.pathname }}` when redirecting to `/login`, but `LoginPage.jsx` ignores `location.state?.from` and always navigates to `/dashboard`.
2. **Root & Fallback Routing (`src/App.jsx`):**
   - `/` always redirects to `/login` even for signed-in users (causing a double redirect via `LoginPage`'s `useEffect`).
   - `*` redirects unknown URLs to `/dashboard` rather than rendering a dedicated 404 page.
3. **SPA Static Hosting Rewrite Needed:** `BrowserRouter` requires server/CDN fallback rules (`/* -> /index.html`) to avoid 404s on direct page refreshes in production.

### 3.3 Service Separation & API Contract Issues
1. **`userId` Leakage in `bankService` Signatures (`src/services/bankService.js`):** Methods like `getAccountOverview(userId)`, `createAccount(userId, ...)`, `deposit(userId, ...)`, and `withdraw(userId, ...)` require `userId` solely for `mockApi.js`; real API calls ignore `userId` and rely on the JWT. `mockApi.js` should read the active user from `SESSION_KEY` internally.
2. **Broken Profile Update Route When User Has No Account (`src/components/manage/EditAccountForm.jsx`, `src/services/bankService.js`):** `EditAccountForm` calls `bankService.updateAccountDetails(user.id, primaryAccount?.id || '', payload)`. In real API mode, this sends `PATCH /accounts/` (missing `:accountId`) for users who haven't opened a bank account yet, and mixes user profile fields with account nickname updates.
3. **Inconsistent Ledger Balance After Reversal (`src/services/mockApi.js`):** `adminUpdateTransactionStatus` adjusts `account.balance` when reversing a transaction, but does not recompute `balanceAfter` on subsequent transactions or append a compensating reversal entry, and silently clamps negative balances with `Math.max(0, ...)`.

### 3.4 UI, Configuration & Unused Assets
1. **Passbook Receives Paginated Data (`src/pages/DashboardPage.jsx:502-505`):** Passing `paginatedTransactions` instead of `filteredTransactions` to `<PassbookView />` breaks CSV exports, printed statements, and credit/debit totals whenever there are more than 10 transactions.
2. **Missing Loading State on Dashboard & Admin Initial Load:**
   - `DashboardPage.jsx` does not display a skeleton/spinner while `overviewLoading` is true.
   - `AdminControls.jsx` `useEffect` fetches data without toggling `loading` state.
3. **Missing Tailwind Animation Plugin (`src/components/ui/Modal.jsx:19`):** Uses `animate-in fade-in zoom-in-95 duration-150`, which requires `tailwindcss-animate` (not installed in `package.json`), so modal entrance animations do not run.
4. **Misplaced / Unused Dependencies (`package.json`):**
   - `tailwindcss` and `@tailwindcss/vite` are listed under `dependencies` instead of `devDependencies`.
   - `@types/react` and `@types/react-dom` are installed in `devDependencies` despite the project using plain JavaScript (`.js`/`.jsx`) with no `tsconfig.json`.
5. **Unused Files & Template Leftovers:**
   - `public/favicon.svg` and `public/icons.svg` are not linked in `index.html`.
   - `src/assets/` is an empty directory.
   - `screenshoot/project-structure.png` and `screenshoot/starting.png` are unreferenced screenshot assets tracked in Git (with a typo in the directory name).
   - `README.md` is still the default React + Vite template README.
6. **Vite Configuration (`vite.config.js`):** No `server.proxy` configured for local backend API development, and no chunk-splitting or environment validation.

---

## 4. Recommended Implementation Order

### Phase 1 — Fix Immediate Frontend Bugs & Clean Up Config
1. **Fix `PassbookView` data scope** in `DashboardPage.jsx` (pass `filteredTransactions` to `PassbookView` so totals, print, and CSV export cover the full filtered ledger; optionally keep pagination only for `TransactionTable` or paginate display separately from export).
2. **Fix post-login redirect** in `LoginPage.jsx` to respect `location.state?.from || '/dashboard'`, and add a clean 404 fallback route.
3. **Add `overviewLoading` UI state** in `DashboardPage.jsx` and initial `loading` state in `AdminControls.jsx`.
4. **Clean up `package.json`, `index.html`, and Vite config:**
   - Move `tailwindcss` and `@tailwindcss/vite` to `devDependencies`.
   - Link `public/favicon.svg` in `index.html` (or remove unused `public/icons.svg` and empty `src/assets/`).
   - Remove unused `animate-in` classes in `Modal.jsx` or replace with native Tailwind/CSS transitions.

### Phase 2 — Harden Service Boundary & Auth Contracts
1. **Decouple `userId` from `bankService.js`:** Have `mockApi.js` resolve the current user from `SESSION_KEY` so `bankService` signatures match JWT-authenticated backend endpoints cleanly.
2. **Split User Profile vs. Account Nickname Updates:** Separate `PATCH /users/me` (`fullName`, `mobile`, `email`, `address`) from `PATCH /accounts/:accountId` (`nickname`) so profile edits work even before an account is created.
3. **Harden `apiClient.js` & `AuthContext.jsx`:**
   - Add `401` handling to clear stale tokens and reset auth state.
   - Add `catch` handling in `loadOverview` and standardize expected response shapes (`/auth/me`, `/auth/login`, `/auth/register`).
   - Disable self-service `admin` role selection on registration in non-mock mode (or require an invite/admin endpoint).

### Phase 3 — Backend Integration (AWS API Gateway + Lambda)
1. **Deploy Auth & User Endpoints:** `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`, `PATCH /users/me` (with Cognito or JWT + bcrypt/Argon2).
2. **Deploy Account & Ledger Endpoints:** `GET /accounts/me`, `POST /accounts`, `PATCH /accounts/:accountId`, `POST /transactions/deposit`, `POST /transactions/withdraw` with DynamoDB/PostgreSQL atomic transactions and `Idempotency-Key` support.
3. **Deploy S3 KYC Upload Pipeline:** `POST /accounts/:accountId/kyc/upload-url` (presigned S3 PUT), `POST /accounts/:accountId/kyc` (commit metadata), and `GET /admin/accounts/:accountId/kyc/document` (presigned S3 GET).
4. **Deploy Admin Endpoints:** `GET /admin/accounts`, `PATCH /admin/accounts/:accountId/status`, `PATCH /admin/accounts/:accountId/kyc` (supporting both `Verified` and `Rejected`), `GET /admin/transactions` (with server-side pagination/filtering), and `PATCH /admin/transactions/:txId` (creating proper reversal ledger entries).
5. **Configure `.env` & `vite.config.js`:** Set `VITE_USE_MOCK_API=false`, `VITE_API_BASE_URL`, and add `server.proxy` for local backend testing.

### Phase 4 — Feature Completion & Verification
1. **Add Internal / P2P Transfers:** `POST /transactions/transfer` and UI modal/form.
2. **Enhance Passbook & Admin Views:** Date-range filtering, admin search/pagination, and KYC rejection reason display.
3. **Add Automated Testing:** Set up `vitest` + `@testing-library/react` for `validators.js`, `formatters.js`, `AuthContext`, and critical banking/admin flows, plus update `README.md` with setup and deployment docs.
