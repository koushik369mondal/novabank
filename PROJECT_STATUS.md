# NovaBank — Project Status Report

**Last Updated:** December 7, 2026  
**Repository:** https://github.com/koushik369mondal/novabank

---

## 1. Completed Modules

### Frontend (`client/`)
- **Routing & Guards:** `/login`, `/dashboard`, `/manage`, `/admin` (role-protected `403 Access Denied` for non-admins) in `src/App.jsx` and `src/components/layout/ProtectedRoute.jsx`.
- **Layout:** Full-width responsive banking shell with desktop sidebar (`src/components/layout/AppLayout.jsx`) and print-safe `.no-print` rules.
- **Authentication & State:** `src/context/AuthContext.jsx` + `src/services/apiClient.js` with Bearer JWT headers, client-side `exp` detection, and `401` auto-logout (`novabank:auth-expired`).
- **Banking Dashboard & Passbook:** `DashboardPage.jsx`, `TransactionTable.jsx`, `PassbookView.jsx`, `Pagination.jsx` (`10` records/page), `QuickTransactionModal.jsx`, and Transaction Receipt modal.
- **Account Management & Admin:** `ManagePage.jsx`, `CreateAccountForm.jsx` (1 account/mobile enforced), `EditAccountForm.jsx`, `DepositWithdrawForms.jsx`, `IdProofUpload.jsx`, and `AdminControls.jsx`.
- **Service & Domain Layer:** `bankService.js` (dual mock/AWS mode), `bankingRules.js` (integer-paise monetary engine + shared filtering/pagination), and `mockApi.js`.

### Backend (`server/`)
- **Infrastructure (`server/template.yaml`):**
  - `FrontendBucket` (private S3) + `FrontendOAC` + `FrontendDistribution` (CloudFront HTTPS, SPA `403/404 -> /index.html`).
  - `NovaBankHttpApi` (API Gateway HTTP API with production CORS and route throttling).
  - `UsersTable` (`NovaBank-Users`), `AccountsTable` (`NovaBank-Accounts`, `mobile-index` GSI), `TransactionsTable` (`NovaBank-Transactions`, `accountId-createdAt-index` GSI).
  - `KycBucket` (private S3 with `BucketOwnerEnforced`, `AES256`, versioning).
  - 13 least-privilege Node.js 22 (`arm64`) Lambda functions.
- **Business Logic & Security (`server/src/`):**
  - `scrypt` salted password hashing + HS256 JWT auth (`lib/auth.js`).
  - Integer-paise validation (`lib/validation.js`).
  - Conditional writes (`attribute_not_exists(mobile)`), atomic `TransactWriteCommand` account creation, deposits, and withdrawals (`mobile`, `#status = :active`, `balancePaise >= :amt`), and `Idempotency-Key` deduplication.
  - S3 Presigned POST (`PDF`/`JPEG`, max `2 MB`), `HeadObject` metadata verification, and authorized 60s download URLs.

---

## 2. Verification Status

| Check | Status | Details |
|---|---|---|
| `server/` syntax & lint (`npm run check`) | **PASS** | 0 errors across all 9 handler/lib modules |
| `server/` tests (`npm test`) | **PASS** | **14/14 tests passed** (`backend.test.js`, `examiner.test.js`, `uploads.test.js`) with in-memory DynamoDB/S3 mocks |
| `server/` SAM validation (`sam validate --lint`) | **PASS** | Valid SAM template (`template.yaml`) |
| `client/` tests (`npm test`) | **PASS** | **18/18 tests passed** (`bankingRules.test.js`, `mockApi.test.js`, `apiIntegration.test.js`) |
| `client/` lint (`oxlint`) | **PASS** | 0 warnings, 0 errors |
| `client/` production build (`vite build`) | **PASS** | Clean `client/dist/` bundle generated |
| AWS Deployment (`novabank`) | **PENDING** | Awaiting confirmation to run `.\deploy.ps1` |
| Live Browser DOM & Live AWS Verification | **PENDING** | Run after AWS deployment and with Chrome open |

---

## 3. Remaining Pre-Submission Actions

1. Deploy stack to AWS (`.\deploy.ps1 -StackName novabank -StageName prod -Region ap-south-1`).
2. Verify the live CloudFront HTTPS URL, test all flows end-to-end against real API Gateway/DynamoDB/S3, and confirm direct S3 URLs return `403 AccessDenied`.
3. Record a short demo video and paste the **Hosted Website URL** and **Demo Video Link** into `README.md`.
