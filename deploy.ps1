param(
  [string]$StackName = "novabank-backend",
  [ValidateSet("dev", "staging", "prod")]
  [string]$StageName = "prod",
  [string]$Region = "ap-south-1",
  [string]$AllowedOrigin = "http://localhost:5173",
  [string]$JwtSecret = $env:NOVABANK_JWT_SECRET,
  [switch]$SkipTests
)

$ErrorActionPreference = "Stop"

if (-not $JwtSecret) {
  $secure = Read-Host "Enter JWT signing secret (min 16 characters, not stored in repo)" -AsSecureString
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    $JwtSecret = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  } finally {
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

if (-not $JwtSecret -or $JwtSecret.Length -lt 16) {
  throw "JwtSecret must be at least 16 characters."
}

$RootDir = $PSScriptRoot
$ServerDir = Join-Path $RootDir "server"
$ClientDir = Join-Path $RootDir "client"

if (-not $SkipTests) {
  Write-Host "==> Running server unit/integration checks..." -ForegroundColor Cyan
  Push-Location $ServerDir
  try {
    npm run check
    if ($LASTEXITCODE -ne 0) { throw "Server syntax check failed." }
    npm test
    if ($LASTEXITCODE -ne 0) { throw "Server tests failed." }
  } finally {
    Pop-Location
  }

  Write-Host "==> Running client lint and tests..." -ForegroundColor Cyan
  Push-Location $ClientDir
  try {
    npm run lint
    if ($LASTEXITCODE -ne 0) { throw "Client lint failed." }
    npm test
    if ($LASTEXITCODE -ne 0) { throw "Client tests failed." }
  } finally {
    Pop-Location
  }
}

Write-Host "==> Validating and building AWS SAM template..." -ForegroundColor Cyan
Push-Location $ServerDir
try {
  sam validate --lint --region $Region
  if ($LASTEXITCODE -ne 0) { throw "SAM template validation failed." }

  sam build
  if ($LASTEXITCODE -ne 0) { throw "SAM build failed." }

  Write-Host "==> Deploying AWS SAM stack '$StackName' in '$Region'..." -ForegroundColor Cyan
  sam deploy `
    --stack-name $StackName `
    --region $Region `
    --resolve-s3 `
    --s3-prefix $StackName `
    --capabilities CAPABILITY_IAM `
    --no-fail-on-empty-changeset `
    --parameter-overrides "StageName=$StageName JwtSecret=$JwtSecret AllowedOrigin=$AllowedOrigin"
  if ($LASTEXITCODE -ne 0) { throw "SAM deploy failed." }
} finally {
  Pop-Location
}

Write-Host "==> Reading CloudFormation stack outputs..." -ForegroundColor Cyan
$outputsJson = aws cloudformation describe-stacks `
  --stack-name $StackName `
  --region $Region `
  --query "Stacks[0].Outputs" `
  --output json
if ($LASTEXITCODE -ne 0) { throw "Failed to read CloudFormation outputs." }

$outputs = @{}
foreach ($item in ($outputsJson | ConvertFrom-Json)) {
  $outputs[$item.OutputKey] = $item.OutputValue
}

$ApiUrl = $outputs["ApiUrl"]
$FrontendBucket = $outputs["FrontendBucketName"]
$DistributionId = $outputs["CloudFrontDistributionId"]
$FrontendUrl = $outputs["FrontendUrl"]

if (-not $ApiUrl -or -not $FrontendBucket -or -not $DistributionId -or -not $FrontendUrl) {
  throw "Missing expected CloudFormation outputs (ApiUrl, FrontendBucketName, CloudFrontDistributionId, FrontendUrl)."
}

Write-Host "==> Writing client/.env.production (public VITE_API_URL only, zero secrets)..." -ForegroundColor Cyan
$envProdPath = Join-Path $ClientDir ".env.production"
@(
  "VITE_USE_MOCK_API=false"
  "VITE_API_URL=$ApiUrl"
) | Set-Content -Path $envProdPath -Encoding UTF8

Write-Host "==> Building React frontend (npm run build)..." -ForegroundColor Cyan
Push-Location $ClientDir
try {
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "Frontend build failed." }
} finally {
  Pop-Location
}

$DistDir = Join-Path $ClientDir "dist"
$AssetsDir = Join-Path $DistDir "assets"

Write-Host "==> Uploading dist/ to private S3 bucket s3://$FrontendBucket ..." -ForegroundColor Cyan
if (Test-Path $AssetsDir) {
  aws s3 sync $AssetsDir "s3://$FrontendBucket/assets" `
    --region $Region `
    --delete `
    --cache-control "public,max-age=31536000,immutable"
  if ($LASTEXITCODE -ne 0) { throw "S3 assets sync failed." }
}

aws s3 sync $DistDir "s3://$FrontendBucket" `
  --region $Region `
  --delete `
  --exclude "assets/*" `
  --cache-control "no-cache,no-store,must-revalidate"
if ($LASTEXITCODE -ne 0) { throw "S3 root sync failed." }

Write-Host "==> Invalidating CloudFront distribution $DistributionId ..." -ForegroundColor Cyan
aws cloudfront create-invalidation `
  --distribution-id $DistributionId `
  --paths "/*" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "CloudFront invalidation failed." }

Write-Host ""
Write-Host "Deployment Complete!" -ForegroundColor Green
Write-Host "  Frontend HTTPS URL : $FrontendUrl"
Write-Host "  API Gateway URL    : $ApiUrl"
Write-Host "  Frontend S3 Bucket : $FrontendBucket (private via OAC)"
Write-Host "  KYC S3 Bucket      : $($outputs['KycBucketName']) (private)"
