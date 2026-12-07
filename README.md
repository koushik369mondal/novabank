# NovaBank — Serverless Digital Banking Platform

Full-stack serverless digital banking application built with **React + Vite + Tailwind CSS** (`client/`) and **AWS SAM + Lambda + API Gateway HTTP API + DynamoDB + Private S3 + CloudFront OAC** (`server/`).

---

## Architecture Overview

- **Frontend (`client/`):**
  - Built with React 19, Vite, React Router, Axios, and Tailwind CSS v4.
  - Static bundle (`client/dist/`) hosted in a **private S3 bucket** (`FrontendBucket`) with `BlockPublicAcls`, `IgnorePublicAcls`, `BlockPublicPolicy`, and `RestrictPublicBuckets` enabled.
  - Served over **HTTPS** via **Amazon CloudFront** using **Origin Access Control (OAC)** (`redirect-to-https`, SPA `403/404 -> /index.html` fallback).
- **Backend (`server/`):**
  - **API Gateway HTTP API** (`NovaBankHttpApi`) with production CORS locked to the CloudFront HTTPS domain (plus optional local dev origin) and route throttling.
  - **13 AWS Lambda functions** (`nodejs22.x`, `arm64`) with least-privilege IAM policies.
  - **3 Amazon DynamoDB tables** (`UsersTable`, `AccountsTable`, `TransactionsTable`) with `PAY_PER_REQUEST`, encryption at rest, Point-in-Time Recovery, conditional uniqueness writes, and `TransactWriteItems` for atomic ledger updates.
  - **Private KYC S3 Bucket** (`KycBucket`) with AES-256 encryption, versioning, Block Public Access enabled, and S3 Presigned POST (`PDF`/`JPEG` only, max `2 MB`).

---

## Project Structure

```text
novabank/
├── client/                  # React + Vite frontend
│   ├── src/
│   ├── tests/
│   ├── .env.example
│   └── package.json
├── server/                  # AWS SAM serverless backend & CloudFront infra
│   ├── src/
│   │   ├── handlers/        # auth, accounts, transactions, admin, uploads
│   │   └── lib/             # auth (scrypt + JWT), db, http, validation
│   ├── tests/
│   ├── template.yaml        # Complete AWS SAM infrastructure definition
│   └── package.json
├── deploy.ps1               # End-to-end AWS SAM + S3 + CloudFront deploy script
└── .gitignore
```

---

## Local Development (Mock Mode or Connected)

### Frontend (`client/`)
```powershell
cd client
npm install
npm test
npm run lint
npm run dev
```
By default (without `.env`), `client/` runs in standalone **Mock API** mode.

### Backend (`server/`)
```powershell
cd server
npm install
npm run check
npm test
sam validate --lint
```

---

## AWS Deployment Instructions

### Prerequisites
- AWS CLI configured (`aws sts get-caller-identity`)
- AWS SAM CLI installed (`sam --version`)
- Node.js 22+ installed

### Automated Deployment (`deploy.ps1`)
Run from the repository root (`novabank/`):

```powershell
.\deploy.ps1 -StackName novabank-backend -StageName prod -Region ap-south-1
```

You will be prompted securely for `JwtSecret` (minimum 16 characters; or set `$env:NOVABANK_JWT_SECRET` in your current PowerShell session). **Never commit `.env`, `.env.production`, or JWT secrets to Git.**

The script will:
1. Run backend & frontend tests + lint + `sam validate --lint`.
2. Run `sam build` and `sam deploy` to provision CloudFront, private S3 buckets, API Gateway HTTP API, Lambda functions, DynamoDB tables, and IAM roles.
3. Read `ApiUrl`, `FrontendBucketName`, and `CloudFrontDistributionId` from CloudFormation outputs.
4. Generate `client/.env.production` with `VITE_USE_MOCK_API=false` and `VITE_API_URL=<ApiUrl>`.
5. Run `npm run build` in `client/`, sync `client/dist/` to the private `FrontendBucket`, and invalidate the CloudFront cache.

### Post-Deployment Verification
1. Open the printed **Frontend HTTPS URL** (`https://<distribution>.cloudfront.net`).
2. Verify direct S3 bucket access returns `403 AccessDenied` (confirming both S3 buckets remain private).
3. Test registration, login, account creation, deposit/withdrawal, 10-per-page search/pagination, admin freeze/unfreeze (`403` for non-admins), and KYC PDF/JPG upload (`<= 2 MB`).
