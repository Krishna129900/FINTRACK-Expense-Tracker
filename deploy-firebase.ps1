param(
    [string]$ApiUrl = "https://fintrack-expense-tracker-eta.vercel.app"
)

$ErrorActionPreference = "Stop"

Write-Host "==> 1. Verifying backend test suite..."
Push-Location backend
try {
    & .\.venv\Scripts\python.exe -m pytest -q
    if ($LASTEXITCODE -ne 0) { throw "Backend tests failed. Aborting Firebase deploy." }
} finally {
    Pop-Location
}

Write-Host "==> 2. Building optimized Vite production bundle (VITE_API_URL=$ApiUrl)..."
Push-Location frontend
try {
    $env:VITE_API_URL = $ApiUrl
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Frontend production build failed. Aborting Firebase deploy." }
} finally {
    Remove-Item Env:\VITE_API_URL -ErrorAction SilentlyContinue
    Pop-Location
}

Write-Host "==> 3. Verifying PWA & SPA assets in frontend/dist..."
$required = @(
    "frontend/dist/index.html",
    "frontend/dist/manifest.webmanifest",
    "frontend/dist/sw.js",
    "frontend/dist/offline.html",
    "frontend/dist/icons/icon-192x192.png",
    "frontend/dist/icons/icon-512x512.png"
)
foreach ($f in $required) {
    if (-not (Test-Path $f)) { throw "Missing required production build asset: $f" }
}

Write-Host "==> 4. Deploying to Firebase Hosting..."
firebase deploy --only hosting
if ($LASTEXITCODE -ne 0) { throw "Firebase Hosting deploy failed." }
Write-Host "==> Deployment completed successfully!"
