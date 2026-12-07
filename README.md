# NovaBank — Serverless Digital Banking Platform

NovaBank is a full-stack digital banking web application built with **React + Vite + Tailwind CSS** on the frontend and an **AWS Serverless** backend powered by **AWS Lambda, API Gateway HTTP API, Amazon DynamoDB, Amazon S3 (Presigned POST + Origin Access Control), Amazon CloudFront, and AWS SAM**.

It supports customer onboarding, single-account-per-mobile enforcement, atomic deposits and withdrawals using **integer paise** arithmetic, digital passbook viewing with CSV/print export, search and 10-per-page pagination, administrator freeze/unfreeze controls, and private S3 KYC ID proof uploads.

---

## Links & Project Metadata

- **GitHub Repository URL:** https://github.com/koushik369mondal/novabank
- **Hosted Website URL:** Pending AWS deployment (run `.\deploy.ps1` to provision CloudFront HTTPS URL)
- **Demo Video Link:** Pending recording (`[Add Demo Video URL before final submission]`)
- **Actual Development Time:** ~2 hours (Git commits from `2026-12-07 11:20:03 +0530` to `2026-12-07 13:15 +0530`)

---

## Features

- **Authentication & Role-Based Access Control:** Mobile + password registration and login with per-user salted `scrypt` hashing, HS256 JWT authentication, automatic expired-token logout, and strict `user` / `admin` separation (including `/admin` route guard).
- **Account Management:** Atomic account provisioning (one bank account per mobile number), profile and nickname editing, and live KYC status tracking.
- **Banking Dashboard & Digital Passbook:**
  - Welcome header, account switcher, masked/revealable account number with copy-to-clipboard, and balance hide/show toggle.
  - Quick Deposit & Withdraw modals with live projected balance preview.
  - Recent Transactions strip, Transaction Receipt modal, full Transaction History, and printable/CSV-exportable Digital Passbook.
  - Multi-filter search (Transaction ID, remarks, mode, amount), type/status/date-range/sort filters, and 10-records-per-page pagination.
- **Atomic Financial Ledger:** Integer-paise monetary calculations (`1` unit = `100` paise) with DynamoDB `TransactWriteItems` pairing balance updates and passbook entries, overdraft protection, frozen-account blocking, and `Idempotency-Key` deduplication.
- **Admin Operations:** Global account and transaction oversight, account freeze (with required compliance reason) and unfreeze controls.
- **Private S3 KYC Uploads:** Direct-to-S3 Presigned POST restricted to `PDF` and `JPEG/JPG` files up to `2 MB`, verified server-side via `HeadObject` before attaching `s3Key` to the account, and served via 60-second authorized presigned download URLs.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19 (`^19.3.1`), Vite 8 (`^8.4.0`), Tailwind CSS v4 (`^4.3.5`), React Router DOM (`^7.18.7`), Axios (`^1.22.0`), Lucide React (`^1.88.0`) |
| **Backend Runtime** | Node.js 22 (`nodejs22.x`, `arm64`), AWS SDK v3 (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`, `@aws-sdk/client-s3`, `@aws-sdk/s3-presigned-post`, `@aws-sdk/s3-request-presigner`), `jsonwebtoken` |
| **AWS Infrastructure** | AWS SAM, API Gateway HTTP API, AWS Lambda, Amazon DynamoDB, Amazon S3, Amazon CloudFront (OAC + HTTPS), AWS IAM |
| **Testing & Linting** | Node.js built-in test runner (`node --test`), `oxlint`, `sam validate --lint` |

---

## Architecture Diagram

```mermaid
flowchart LR
    User["Browser (React + Vite SPA)"]
    CF["Amazon CloudFront (HTTPS + OAC)"]
    S3FE["Private S3 Bucket (Frontend dist/)"]
    APIGW["API Gateway HTTP API (CORS + Throttling)"]
    Lambda["AWS Lambda (Node.js 22, JWT + Scrypt + Validation)"]
    DDB["Amazon DynamoDB (Users, Accounts, Transactions)"]
    S3KYC["Private S3 Bucket (KYC PDF/JPG <= 2 MB)"]

    User -->|HTTPS GET| CF
    CF -->|SigV4 OAC| S3FE
    User -->|HTTPS REST + Bearer JWT| APIGW
    APIGW --> Lambda
    Lambda -->|TransactWriteItems / Conditional Writes| DDB
    Lambda -->|Presigned POST & HeadObject| S3KYC
    User -->|Direct FormData POST| S3KYC
```

---

## Folder Structure

```text
novabank/
├── .gitignore
├── deploy.ps1                             # Automated SAM + S3 + CloudFront deploy script
├── MISTAKES.md                            # Documented engineering issues & fixes
├── PROJECT_STATUS.md                      # Current project status & audit summary
├── README.md                              # Project documentation
├── client/
│   ├── .env.example
│   ├── .oxlintrc.json
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   ├── public/
│   │   └── favicon.svg
│   ├── screenshoot/                       # Verification screenshots
│   ├── src/
│   │   ├── App.jsx                        # Routes (/login, /dashboard, /manage, /admin)
│   │   ├── main.jsx
│   │   ├── index.css
│   │   ├── components/
│   │   │   ├── banking/                   # Pagination, PassbookView, QuickTransactionModal, TransactionTable
│   │   │   ├── layout/                    # AppLayout, ProtectedRoute (auth + role guard)
│   │   │   ├── manage/                    # AdminControls, CreateAccountForm, DepositWithdrawForms, EditAccountForm, IdProofUpload
│   │   │   └── ui/                        # Alert, Badge, Button, Card, Input, Modal, Select
│   │   ├── context/                       # AuthContext, useAuth
│   │   ├── pages/                         # LoginPage, DashboardPage, ManagePage
│   │   ├── services/                      # apiClient, bankService, bankingRules, mockApi
│   │   └── utils/                         # formatters, validators
│   └── tests/
│       ├── apiIntegration.test.js         # Client -> Lambda integration + JWT expiry tests
│       ├── bankingRules.test.js           # Integer-paise & rule tests
│       └── mockApi.test.js                # Mock API 12-scenario QA tests
└── server/
    ├── package.json
    ├── samconfig.toml
    ├── template.yaml                      # SAM template (CloudFront, S3, HTTP API, Lambda, DynamoDB)
    ├── src/
    │   ├── handlers/                      # auth.js, accounts.js, transactions.js, admin.js, uploads.js
    │   └── lib/                           # auth.js, db.js, http.js, validation.js
    └── tests/
        ├── backend.test.js                # 12-scenario serverless handler tests
        ├── examiner.test.js               # Adversarial Trap 1-5 + concurrency/idempotency tests
        └── uploads.test.js                # S3 Presigned POST & metadata security tests
```

---

## Installation Instructions

### Prerequisites
- Node.js `v22+` and `npm`
- AWS CLI and AWS SAM CLI (for AWS deployment)

### 1. Run Frontend Locally (Mock Sandbox Mode)
```powershell
cd client
npm install
npm test
npm run lint
npm run dev
```
Open `http://localhost:5173/`. Without `client/.env`, the app defaults to local **Mock API** mode (`VITE_USE_MOCK_API=true`).

### 2. Run Backend Checks Locally
```powershell
cd server
npm install
npm run check
npm test
sam validate --lint --region ap-south-1
```

### 3. Deploy Full Stack to AWS (Private S3 + CloudFront HTTPS + Lambda + DynamoDB)
From the repository root (`novabank/`):
```powershell
.\deploy.ps1 -StackName novabank-backend -StageName prod -Region ap-south-1
```
Enter a 16+ character JWT signing secret when prompted (or pass via `$env:NOVABANK_JWT_SECRET`).

---

## Environment Variables

### Frontend (`client/.env.example` / `client/.env.production`)
| Variable | Purpose | Example |
|---|---|---|
| `VITE_USE_MOCK_API` | Toggle local mock API (`true`) vs AWS API (`false`) | `false` |
| `VITE_API_URL` | Public API Gateway HTTP API base URL | `https://abc123.execute-api.ap-south-1.amazonaws.com/prod` |

*(No AWS credentials or JWT signing secrets are ever placed in `VITE_*` variables.)*

### Backend (`server/template.yaml` Globals)
| Variable | Purpose |
|---|---|
| `USERS_TABLE` | DynamoDB Users table name |
| `ACCOUNTS_TABLE` | DynamoDB Accounts table name |
| `TRANSACTIONS_TABLE` | DynamoDB Transactions table name |
| `KYC_BUCKET` | Private S3 bucket for KYC ID documents |
| `JWT_SECRET` | HS256 signing secret (`NoEcho` SAM parameter, min 16 chars) |
| `JWT_EXPIRES_IN` | Token lifetime (`8h`) |

---

## AWS Architecture

- **No EC2:** 100% serverless compute (`AWS::Serverless::Function` on `nodejs22.x` / `arm64`).
- **Private Frontend Hosting:** `FrontendBucket` blocks all public access (`BlockPublicAcls`, `IgnorePublicAcls`, `BlockPublicPolicy`, `RestrictPublicBuckets`) and serves `client/dist/` solely through `FrontendDistribution` (CloudFront) via SigV4 **Origin Access Control (`FrontendOAC`)** with `redirect-to-https` and `403/404 -> /index.html` SPA routing.
- **Private KYC Storage:** `KycBucket` blocks all public access, enforces `BucketOwnerEnforced`, enables `AES256` encryption and versioning, and restricts browser CORS to the CloudFront HTTPS domain + optional local dev origin.
- **Least-Privilege IAM:** Each Lambda function is scoped to only the exact DynamoDB tables and S3 key prefixes (`${KycBucket.Arn}/kyc/*`) required for its operation.

---

## API Documentation

| Method & Path | Auth | Request Body / Query | Response |
|---|---|---|---|
| `POST /auth/register` | Public | `{ name, mobile, password }` | `201` `{ token, user }` (`409` on duplicate mobile) |
| `POST /auth/login` | Public | `{ mobile, password, role? }` | `200` `{ token, user }` (`401` invalid credentials) |
| `POST /accounts` | Bearer JWT | `{ accountType, branchName, nickname, initialDeposit \| initialDepositPaise }` | `201` `{ account, openingTransaction? }` (`409` duplicate) |
| `GET /accounts` | Bearer JWT | Query (admin): `?status=&mobile=&search=&page=&limit=` | `200` `{ accounts, pagination? }` |
| `GET /accounts/{id}` | Bearer JWT | Path: `id` | `200` `{ account }` (`403` non-owner, `404` missing) |
| `PUT /accounts/{id}` | Bearer JWT | `{ name?, email?, address?, nickname?, kyc? }` | `200` `{ account }` (owner only) |
| `POST /transactions/deposit` | Bearer JWT | `{ accountId, amount \| amountPaise, mode, remarks }` + optional `Idempotency-Key` | `201` `{ account, transaction }` (`200` idempotent replay) |
| `POST /transactions/withdraw` | Bearer JWT | `{ accountId, amount \| amountPaise, mode, remarks }` + optional `Idempotency-Key` | `201` `{ account, transaction }` (`400` Insufficient Funds) |
| `GET /transactions` | Bearer JWT | `?accountId=&type=&status=&search=&sortOrder=&page=&limit=10` | `200` `{ transactions, pagination }` |
| `POST /accounts/{id}/freeze` | JWT (`admin`) | `{ reason }` (`5–200` chars) | `200` `{ account }` (`403` non-admin) |
| `POST /accounts/{id}/unfreeze` | JWT (`admin`) | — | `200` `{ account }` (`403` non-admin) |
| `POST /upload/presigned-url` | Bearer JWT | `{ accountId?, fileName, contentType, fileSize, docType? }` | `200` `{ method: 'POST', uploadUrl, fields, s3Key }` |
| `GET /accounts/{id}/kyc/download` | Bearer JWT | Path: `id` | `200` `{ downloadUrl, s3Key, expiresIn: 60 }` (owner/admin) |

---

## Database Design (Amazon DynamoDB)

1. **`UsersTable` (`novabank-users-${StageName}`)**
   - **PK:** `mobile` (String)
   - **Fields:** `mobile`, `name`, `passwordHash` (`scrypt$<salt>$<hex>`), `role` (`user` | `admin`), `email`, `address`, `accountId`, `createdAt`, `updatedAt`.
2. **`AccountsTable` (`novabank-accounts-${StageName}`)**
   - **PK:** `accountId` (String) | **GSI:** `mobile-index` (`mobile`)
   - **Fields:** `accountId`, `mobile`, `accountNumber`, `holderName`, `accountType`, `nickname`, `branchName`, `ifscOrRouting`, `balancePaise`, `status` (`Active` | `Frozen`), `freezeReason`, `kyc`, `createdAt`, `updatedAt`.
3. **`TransactionsTable` (`novabank-transactions-${StageName}`)**
   - **PK:** `transactionId` (String) | **GSI:** `accountId-createdAt-index` (`accountId` + `createdAt`)
   - **Fields:** `transactionId`, `accountId`, `mobile`, `accountNumber`, `type` (`Deposit` | `Withdrawal`), `amountPaise`, `balanceAfterPaise`, `mode`, `remarks`, `status`, `createdAt`.

---

## Banking Business Rules

- **One account per mobile number:** Enforced via conditional `PutCommand` on `UsersTable` (`attribute_not_exists(mobile)`) and atomic `TransactWriteCommand` (`attribute_exists(mobile) AND attribute_not_exists(accountId)`) on account creation.
- **No floating-point money drift:** All balances and transactions are calculated in **integer paise** (`client/src/services/bankingRules.js`, `server/src/lib/validation.js`).
- **No negative balance / Insufficient Funds:** Withdrawals check `amountPaise <= balancePaise` and enforce `balancePaise >= :amt` inside DynamoDB `TransactWriteCommand`.
- **Frozen account lock:** Frozen accounts reject deposits and withdrawals (`403 ACCOUNT_FROZEN` and `#status = :active` conditional check).
- **Role isolation:** Only `admin` users can freeze/unfreeze or list global records; only the account owner (`account.mobile === claims.mobile`) can edit profile details or initiate deposits/withdrawals.
- **Idempotency & Concurrency:** Optimistic concurrency (`balancePaise = :expectedBalance`) blocks concurrent double-spends (`409`), and `Idempotency-Key` prevents duplicate charges on retries.

---

## Mandatory Traps & Where Implemented

| Trap | Requirement | Implementation Locations |
|---|---|---|
| **TRAP 1 — DUPLICATE** | Reject duplicate mobile registration & duplicate accounts | [server/src/handlers/auth.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/server/src/handlers/auth.js) (`attribute_not_exists(mobile)`), [server/src/handlers/accounts.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/server/src/handlers/accounts.js) (`attribute_not_exists(accountId)`), [CreateAccountForm.jsx](file:///c:/NewFolder/College/Interview/FinTrack/novabank/client/src/components/manage/CreateAccountForm.jsx), [bankingRules.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/client/src/services/bankingRules.js) |
| **TRAP 2 — NEGATIVE BALANCE** | Block overdrafts (`Insufficient Funds`) without altering balance | [server/src/handlers/transactions.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/server/src/handlers/transactions.js) (`balancePaise >= :amt`), [server/src/lib/validation.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/server/src/lib/validation.js), [DepositWithdrawForms.jsx](file:///c:/NewFolder/College/Interview/FinTrack/novabank/client/src/components/manage/DepositWithdrawForms.jsx) |
| **TRAP 3 — ROLE CHECK** | Block `USER` from `/admin` and admin APIs (`403`) | [ProtectedRoute.jsx](file:///c:/NewFolder/College/Interview/FinTrack/novabank/client/src/components/layout/ProtectedRoute.jsx), [App.jsx](file:///c:/NewFolder/College/Interview/FinTrack/novabank/client/src/App.jsx), [server/src/lib/auth.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/server/src/lib/auth.js) (`requireRole`), [server/src/handlers/admin.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/server/src/handlers/admin.js) |
| **TRAP 4 — TRANSACTION INTEGRITY** | Atomic deposits/withdrawals, unique IDs, passbook sync, freeze lock | [server/src/handlers/transactions.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/server/src/handlers/transactions.js) (`TransactWriteCommand`), [server/src/lib/db.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/server/src/lib/db.js) (`generateId`, `nextIsoTimestamp`), [PassbookView.jsx](file:///c:/NewFolder/College/Interview/FinTrack/novabank/client/src/components/banking/PassbookView.jsx) |
| **TRAP 5 — SEARCH, PAGINATION & UPLOAD** | 200+ records, 10/page pagination, filters, PDF/JPG `<= 2 MB` private S3 upload | [DashboardPage.jsx](file:///c:/NewFolder/College/Interview/FinTrack/novabank/client/src/pages/DashboardPage.jsx), [Pagination.jsx](file:///c:/NewFolder/College/Interview/FinTrack/novabank/client/src/components/banking/Pagination.jsx), [IdProofUpload.jsx](file:///c:/NewFolder/College/Interview/FinTrack/novabank/client/src/components/manage/IdProofUpload.jsx), [uploads.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/server/src/handlers/uploads.js) |

---

## Testing Results

- **Backend Automated Suite (`server/npm test`):** **14/14 passed** across 3 suites ([backend.test.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/server/tests/backend.test.js), [examiner.test.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/server/tests/examiner.test.js), [uploads.test.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/server/tests/uploads.test.js)) covering TRAP 1–5, 206-record pagination, concurrent withdrawals, idempotent retries, and S3 Presigned POST policies (using in-memory DynamoDB/S3 test doubles).
- **Frontend Automated Suite (`client/npm test`):** **18/18 passed** across 5 suites ([bankingRules.test.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/client/tests/bankingRules.test.js), [mockApi.test.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/client/tests/mockApi.test.js), [apiIntegration.test.js](file:///c:/NewFolder/College/Interview/FinTrack/novabank/client/tests/apiIntegration.test.js)).
- **Lint, Syntax & Build:** `oxlint` (`0` warnings, `0` errors), `node --check` (`0` errors), `vite build` (passed), and `sam validate --lint` (valid SAM template).
- **Pending Live Checks:** Live AWS CloudFront/API Gateway verification awaits deploying the stack (`.\deploy.ps1`), and live Chrome DevTools DOM check awaits enabling Chrome remote debugging.
