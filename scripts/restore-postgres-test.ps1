param(
  [string]$BackupFile
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$BackupDir = Join-Path $ProjectRoot 'backups'
$TestDb = 'restaurantos_restore_test'

if (-not $BackupFile) {
  $latest = Get-ChildItem -Path $BackupDir -Filter 'restaurantos_db_*.dump' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $latest) {
    throw "No backup files found in $BackupDir"
  }
  $BackupFile = $latest.FullName
}

if (-not (Test-Path $BackupFile)) {
  throw "Backup file not found: $BackupFile"
}

Push-Location $ProjectRoot
try {
  Write-Output "Testing restore of $BackupFile into isolated database '$TestDb'..."

  docker compose exec -T postgres psql -U restaurantos -d postgres -c "DROP DATABASE IF EXISTS $TestDb;" | Out-Null
  docker compose exec -T postgres psql -U restaurantos -d postgres -c "CREATE DATABASE $TestDb OWNER restaurantos;" | Out-Null

  cmd /c "docker compose exec -T postgres pg_restore -U restaurantos -d $TestDb --no-owner --no-acl < `"$BackupFile`""
  if ($LASTEXITCODE -ne 0) {
    throw "pg_restore failed with exit code $LASTEXITCODE"
  }

  $verifyOutput = docker compose exec -T postgres psql -U restaurantos -d $TestDb -t -A -c "SELECT (SELECT COUNT(*) FROM pg_tables WHERE schemaname='public'), (SELECT COUNT(*) FROM owners), (SELECT COUNT(*) FROM food_items), (SELECT COUNT(*) FROM meal_food_assignments);"
  Write-Output "Restored DB verification (tables|owners|food_items|assignments): $verifyOutput"

  docker compose exec -T postgres psql -U restaurantos -d postgres -c "DROP DATABASE IF EXISTS $TestDb;" | Out-Null
  Write-Output "Isolated restore test PASSED and temporary database '$TestDb' cleaned up."
} finally {
  Pop-Location
}
