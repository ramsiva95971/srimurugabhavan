$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $PSScriptRoot

Push-Location $ProjectRoot
try {
  Write-Output "Waiting for Docker PostgreSQL container..."
  $maxRetries = 30
  for ($i = 1; $i -le $maxRetries; $i++) {
    try {
      docker compose up -d --wait postgres | Out-Null
      docker compose exec -T postgres pg_isready -U restaurantos -d restaurantos_db | Out-Null
      if ($LASTEXITCODE -eq 0) {
        Write-Output "PostgreSQL is healthy."
        break
      }
    } catch {
      Write-Output "Waiting for Docker/PostgreSQL ($i/$maxRetries)..."
    }
    if ($i -eq $maxRetries) {
      throw "PostgreSQL did not become healthy within timeout."
    }
    Start-Sleep -Seconds 3
  }

  Write-Output "Applying pending Prisma migrations (non-destructive)..."
  npx prisma migrate deploy
  if ($LASTEXITCODE -ne 0) {
    throw "prisma migrate deploy failed"
  }

  Write-Output "Starting RestaurantOS production server..."
  $env:NODE_ENV = 'production'
  $env:SERVE_FRONTEND = 'true'
  node dist/server.js
} finally {
  Pop-Location
}
